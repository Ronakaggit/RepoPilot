'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {inspectProject,accepts}=require('./checks');
const run=(p,files=[],version='22.1.0')=>inspectProject({
  exists:key=>files.includes(key)||key==='package.json'&&p!==undefined,
  read:key=>{assert.equal(key,'package.json');return typeof p==='string'?p:JSON.stringify(p);}
},version);
const check=(name,p,files,pattern)=>test(name,async()=>assert.match(JSON.stringify(await run(p,files)),pattern));
check('wrong root',undefined,[],/No supported/);
check('invalid JSON','{',[],/Cannot parse/);
check('Python environment',undefined,['requirements.txt','.venv/pyvenv.cfg'],/environment found/);
check('lockfile conflict',{packageManager:'pnpm@9'},['package-lock.json'],/Conflicting/);
check('missing install',{dependencies:{x:'1'}},['package-lock.json'],/No local node_modules/);
check('scoped package',{dependencies:{'@lib/a':'1'}},['node_modules','node_modules/@lib/a'],/1 package folders present/);
check('broken Electron',{dependencies:{electron:'1'}},['node_modules','node_modules/electron'],/marker missing/);
check('runtime mismatch',{engines:{node:'>=25'}},[],/version mismatch/);
check('template only',{},['.env.example'],/template found/);
test('private fields stay local',async()=>{
  const rows=await run({name:'PRIVATE',scripts:{start:'PRIVATE'},dependencies:{PRIVATE:'PRIVATE'},engines:{node:'PRIVATE'}},['.env','node_modules']);
  assert.doesNotMatch(JSON.stringify(rows),/PRIVATE/);
});
test('unsupported ranges remain undecided',()=>assert.equal(accepts('^20 || ^22','22.1.0'),null));
test('bounded range',()=>assert.equal(accepts('>=20 <23','22.1.0'),true));
test('no misleading install hint for Yarn Plug and Play',async()=>{
  assert.doesNotMatch(JSON.stringify(await run({dependencies:{a:'1'}},['.pnp.cjs','yarn.lock'])),/node_modules/);
});
test('browser demo renders and enables export',async()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const elements={};
  const make=()=>({children:[],append(...items){this.children.push(...items);},replaceChildren(){this.children=[];}});
  const context=vm.createContext({document:{getElementById:id=>elements[id]??=make(),createElement:make}});
  for(const file of ['checks.js','ui.js'])vm.runInContext(fs.readFileSync(require.resolve('./'+file),'utf8'),context);
  await elements.demo.onclick();
  assert.match(elements.status.textContent,/Demo . 2 to review/);
  assert.equal(elements.save.hidden,false);
  elements.filter.onclick();
  assert.equal(elements.list.children.filter(row=>!row.hidden).length,2);
  elements.filter.onclick();
  assert.equal(elements.list.children.filter(row=>!row.hidden).length,5);
  const report=JSON.parse(vm.runInContext('jsonReport',context));
  assert.equal(report.demo,true);
  assert.equal(report.findings.length,5);
});

async function npmScan(pkg,lock,extra=[]){
  const reads=[];
  const rows=await inspectProject({
    exists:name=>['package.json','package-lock.json','.env',...extra].includes(name),
    read(name){
      reads.push(name);
      if(name==='package.json')return JSON.stringify(pkg);
      if(lock instanceof Error)throw lock;
      return typeof lock==='string'?lock:JSON.stringify(lock);
    }
  });
  assert.ok(reads.every(name=>['package.json','package-lock.json','npm-shrinkwrap.json'].includes(name)));
  return rows;
}
const locked=root=>({packages:{'':root}});
const sample={dependencies:{PRIVATE:'1'}};
for(const group of ['dependencies','devDependencies','optionalDependencies','peerDependencies']){
  for(const [label,left,right] of [['added',{PRIVATE:'1'},{}],['removed',{},{PRIVATE:'1'}],['changed',{PRIVATE:'1'},{PRIVATE:'2'}]]){
    test(group+' '+label,async()=>{
      const rows=await npmScan({[group]:left},locked({[group]:right}));
      assert.ok(rows.some(row=>row.title==='Dependency declarations differ'));
      assert.doesNotMatch(JSON.stringify(rows),/PRIVATE|npm ci/);
    });
  }
}
test('matching declarations permit reviewed npm ci suggestion',async()=>{
  assert.match(JSON.stringify(await npmScan(sample,locked(sample))),/npm ci/);
});
for(const [label,lock] of [['invalid','{'],['unreadable',Error('PRIVATE')],['legacy',{lockfileVersion:1}]]){
  test(label+' lock never recommends npm ci',async()=>{
    const rows=await npmScan(sample,lock);
    assert.doesNotMatch(JSON.stringify(rows),/PRIVATE|npm ci/);
    assert.ok(rows.some(row=>/comparison unavailable|Cannot compare/.test(row.title)));
  });
}
check('conflicting Python managers',undefined,['pyproject.toml','uv.lock','poetry.lock'],/Multiple Python lockfiles/);
check('one Python lock',undefined,['requirements.txt','pdm.lock'],/Python lockfile found/);
test('CLI fails on malformed JSON and leaves the manifest intact',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const folder=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'repopilot-'));
  const manifest=path.join(folder,'package.json');
  try {
    fs.writeFileSync(manifest,'{PRIVATE');
    const run=require('node:child_process').spawnSync(process.execPath,[require.resolve('./cli.js'),folder,'--json'],{encoding:'utf8'});
    assert.equal(run.status,1);
    assert.equal(JSON.parse(run.stdout)[0].level,'error');
    assert.doesNotMatch(run.stdout,/PRIVATE/);
    assert.equal(fs.readFileSync(manifest,'utf8'),'{PRIVATE');
  } finally {fs.unlinkSync(manifest);fs.rmdirSync(folder);}
});
for(const [range,version,expected] of [['^0.2.1','0.3.0',false],['^1.0.0','1.7.0',true],['~1.0.0','1.1.0',false],['20 || 22','22.0.1',true]]){
  test(range+' against '+version,()=>assert.equal(accepts(range,version),expected));
}
for(const file of ['Cargo.toml','go.mod','pom.xml','build.gradle','build.gradle.kts']){
  check(file,undefined,[file],/project detected/);
}
test('installed dependency mismatch',async()=>{
  const rows=await inspectProject({exists:key=>['package.json','node_modules','node_modules/example','node_modules/example/package.json'].includes(key),
    read:key=>JSON.stringify(key==='package.json'?{dependencies:{example:'^1.0.0'}}:{version:'2.0.0'})});
  assert.match(JSON.stringify(rows),/1 mismatches in 1/);
});
test('repairs rescan and never replace existing files',async()=>{
  const fs=require('node:fs'),path=require('node:path'),local=require('./local');
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'pilot-'));
  const file=name=>path.join(dir,name);
  try{
    fs.writeFileSync(file('package.json'),JSON.stringify({engines:{node:'22.1.0'}}));
    fs.writeFileSync(file('.env'),'private');
    const rows=await local.scan(dir);
    const actions=rows.filter(r=>r.repair);
    assert.equal(actions.length,2);
    for(const action of actions)await local.repair(dir,action);
    assert.equal(fs.readFileSync(file('.nvmrc'),'utf8'),'22.1.0\n');
    assert.match(fs.readFileSync(file('.gitignore'),'utf8'),/node_modules/);
    fs.writeFileSync(file('.gitignore'),'keep');
    await assert.rejects(local.repair(dir,actions.find(x=>x.repair==='.gitignore')));
    assert.equal(fs.readFileSync(file('.gitignore'),'utf8'),'keep');
    assert.equal(fs.readFileSync(file('.env'),'utf8'),'private');
  }finally{for(const n of ['package.json','.env','.gitignore','.nvmrc'])if(fs.existsSync(file(n)))fs.unlinkSync(file(n));fs.rmdirSync(dir);}
});
