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

function fixture(files,options={},dirs=[]){
  return inspectProject({
    exists:key=>Object.hasOwn(files,key),
    read:key=>files[key],
    directories:()=>dirs
  },undefined,options).then(rows=>JSON.stringify(rows));
}
test('package details are opt-in and optional overrides are excluded',async()=>{
  const files={'package.json':JSON.stringify({dependencies:{'@scope/mod':'1',gone:'*',opt:'1'},optionalDependencies:{opt:'1'}}),
    node_modules:true,'node_modules/@scope/mod':true,'node_modules/@scope/mod/package.json':'{"version":"2.0.1"}'};
  assert.doesNotMatch(await fixture(files),/@scope|gone|2\.0\.1/);
  const report=await fixture(files,{details:true});
  assert.match(report,/@scope\/mod \(2.0.1 installed, expected 1\)/);
  assert.match(report,/Packages: gone\./);
  assert.match(report,/1 of 2 package folders absent/);
});
test('invalid sections report errors without echoing data',async()=>{
  const report=await fixture({'package.json':'{"scripts":["hidden"],"dependencies":false,"engines":{"node":5}}'});
  assert.match(report,/Invalid scripts/);
  assert.match(report,/Invalid dependencies/);
  assert.match(report,/Invalid engines/);
  assert.doesNotMatch(report,/hidden/);
});
test('default scan never reads local env files',async()=>{
  const reads=[];
  await inspectProject({exists:x=>x.startsWith('.env'),read:x=>reads.push(x)});
  assert.deepEqual(reads,[]);
});
test('opt-in compares names and excludes all values',async()=>{
  const report=await fixture({'.env.example':'KEY=HIDDEN\nDB_URL=PRIVATE\n# COMMENT=abc','.env':'export KEY=SECRET\nKEY=PRIVATE'},{env:true});
  assert.match(report,/DB_URL/);
  assert.match(report,/Duplicate environment keys/);
  assert.doesNotMatch(report,/HIDDEN|PRIVATE|SECRET|COMMENT/);
});
test('unreadable environment metadata is never a clean result',async()=>{
  const rows=await inspectProject({exists:key=>key.startsWith('.env'),read(){throw Error('secret');}},undefined,{env:true});
  assert.ok(rows.some(r=>r.level==='warn'&&r.title.includes('unavailable')));
  assert.doesNotMatch(JSON.stringify(rows),/secret/);
});
const pythonFiles={'pyproject.toml':'[project]\nrequires-python = ">=3.11,<3.14"',
  '.venv/pyvenv.cfg':'version = 3.10.2\n','requirements.txt':'my-pkg==2.0\nmissing\nFlask>=3\nother; python_version < "3.8"\n',
  '.venv/lib/python3.10/site-packages':true};
test('Python metadata detects missing, incompatible and unsupported requirements',async()=>{
  const report=await fixture(pythonFiles,{details:true},['my_pkg-2.0.0.dist-info','flask-2.0.dist-info']);
  assert.match(report,/Python version mismatch/);
  assert.match(report,/Packages: missing\./);
  assert.match(report,/Packages: Flask\./);
  assert.match(report,/requirements skipped/);
  assert.doesNotMatch(report,/my-pkg|other;/);
});
test('Windows venv with compatible versions',async()=>{
  const report=await fixture({...pythonFiles,'.venv/pyvenv.cfg':'version = 3.12.1\r\n',
    '.venv/Lib/site-packages':true,'requirements.txt':'my-pkg==2.0'}, {},['my_pkg-2.0.0.dist-info']);
  assert.match(report,/Python version matches/);
  assert.match(report,/Python requirements matched/);
});
test('directory enumeration is bounded',async()=>{
  await assert.rejects(require('./checks').directoryNames(Array(3001).fill({kind:'directory'})),/limit/);
});
test('CLI identifies a busy port and releases a free one',async()=>{
  const server=require('node:net').createServer();
  const cli=(port)=>require('node:child_process').spawnSync(process.execPath,
    [require.resolve('./cli.js'),__dirname,'--port',String(port),'--json'],{encoding:'utf8',timeout:10000});
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const port=server.address().port;
  try{assert.match(cli(port).stdout,/in use/);}
  finally{await new Promise(resolve=>server.close(resolve));}
  assert.match(cli(port).stdout,/available/);
  assert.match(cli(port).stdout,/available/);
  assert.equal(cli(65536).status,2);
});


test('real local scan reads standard distribution folders without executing code',async t=>{
  const fs=require('node:fs'),path=require('node:path');
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'pilot-python-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(path.join(root,'.venv','Lib','site-packages','example-1.2.dist-info'),{recursive:true});
  fs.writeFileSync(path.join(root,'.venv','pyvenv.cfg'),'version = 3.12.1');
  fs.writeFileSync(path.join(root,'requirements.txt'),'example>=2\n');
  const rows=await require('./local').scan(root,undefined,{details:true});
  assert.ok(rows.some(r=>r.title==='Python package version mismatch'&&r.advice.includes('example')));
});
test('environment comparison skips multiline templates rather than reporting value fragments',async()=>{
  const rows=await fixture({'.env.example':'KEY="a\nPRIVATE=value\nb"'},{env:true});
  assert.doesNotMatch(rows,/PRIVATE/);
  assert.match(rows,/unavailable/);
});

test('result colors apply to badges without overriding themed card backgrounds',()=>{
  const html=require('node:fs').readFileSync(require.resolve('./RepoPilot.html'),'utf8');
  const css=html.split('<style>')[1].split('</style>')[0];
  for(const level of ['ok','warn','error']){
    assert.ok(css.includes('.tag.'+level+'{background:'));
    assert.doesNotMatch(css,new RegExp('(?:^|[},])\\s*(?:article)?\\.'+level+'\\s*\\{[^}]*background'));
  }
});
for(const scenario of ['AbortError','NotAllowedError','unsupported','scan interrupted']){
  test('folder picker recovery: '+scenario,async()=>{
    const vm=require('node:vm'),fs=require('node:fs');
    const elements={};
    const make=()=>({children:[],append(...items){this.children.push(...items);},replaceChildren(){this.children=[];}});
    const window={};
    if(scenario!=='unsupported')window.showDirectoryPicker=async()=>{
      if(scenario==='scan interrupted')return {getFileHandle(){throw {name:'AbortError'};}};
      throw {name:scenario};
    };
    const context=vm.createContext({window,document:{getElementById:id=>elements[id]??=make(),createElement:make}});
    for(const file of ['checks.js','ui.js'])vm.runInContext(fs.readFileSync(require.resolve('./'+file),'utf8'),context);
    await elements.demo.onclick();
    const previous=vm.runInContext('jsonReport',context);
    await elements.pick.onclick();
    assert.equal(elements.pick.disabled,false);
    assert.equal(elements.demo.disabled,false);
    if(scenario==='scan interrupted'){
      assert.match(elements.status.textContent,/scan could not finish/);
      assert.equal(elements.tools.hidden,true);
    }else{
      assert.match(elements.status.textContent,/Chrome or Edge/);
      assert.equal(elements.list.children.length,5);
      assert.equal(elements.tools.hidden,false);
      assert.equal(vm.runInContext('jsonReport',context),previous);
    }
  });
}

test("browser privacy defaults",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"RepoPilot.html"),"utf8")
 for(const directive of ["default-src 'none'","base-uri 'none'","form-action 'none'","connect-src 'none'","no-referrer"])assert.ok(html.includes(directive),directive)
 assert.doesNotMatch(html,/<script(?! src="[\w.-]+\.js")/i)
})
test('local scan rejects linked roots and ignores hard-linked manifests',async t=>{
  const fs=require('node:fs'),path=require('node:path'),local=require('./local')
  const base=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'pilot-guard-'))
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}))
  const root=path.join(base,'project'),alias=path.join(base,'alias')
  fs.mkdirSync(root)
  const original=fs.lstatSync
  try { fs.symlinkSync(root,alias,process.platform==='win32'?'junction':'dir') }
  catch(e){
    if(e.code!=='EPERM')throw e
    t.mock.method(fs,'lstatSync',(file,...args)=>file===alias ?
      {isDirectory:()=>true,isSymbolicLink:()=>true} : original(file,...args))
  }
  await assert.rejects(local.scan(alias),/real project folder/)
  t.mock.restoreAll()
  const source=path.join(base,'outside.json')
  fs.writeFileSync(source,'{"engines":{"node":"22.1.0"}}')
  const dest=path.join(root,'package.json')
  try { fs.linkSync(source,dest) }
  catch(e){
    if(e.code!=='EPERM')throw e
    fs.copyFileSync(source,dest)
    t.mock.method(fs,'lstatSync',(file,...args)=>{
      const stat=original(file,...args)
      if(file===dest)stat.nlink=2
      return stat
    })
  }
  const rows=await local.scan(root)
  assert.ok(!rows.some(r=>r.repair==='.nvmrc'))
  assert.equal(fs.readFileSync(source,'utf8'),'{"engines":{"node":"22.1.0"}}')
})

test('project readers only accept UTF-8 text and preserve the BOM',()=>{
  const {projectText}=require('./checks');
  assert.equal(projectText(Buffer.from('\uFEFF{}')),'\uFEFF{}');
  assert.throws(()=>projectText(Buffer.from([255])));
  assert.throws(()=>projectText(Buffer.from('A\0B')));
});
test('only the bundled stylesheet is allowed inline',()=>{
  const html=require('node:fs').readFileSync(require.resolve('./RepoPilot.html'),'utf8').replace(/\r\n?/g,'\n');
  const css=html.split('<style>')[1].split('</style>')[0];
  const hash=require('node:crypto').createHash('sha256').update(css).digest('base64');
  assert.ok(html.includes("style-src 'sha256-"+hash+"'"));
  assert.doesNotMatch(html,/unsafe-inline|\sstyle=/i);
});

test('browser entry points keep untrusted text out of HTML sinks and token storage',()=>{
 const fs=require('node:fs')
 for(const file of ['ui.js', 'checks.js']){
   const code=fs.readFileSync(require.resolve('./'+file),'utf8')
   assert.doesNotMatch(code,/\b(?:innerHTML|outerHTML|insertAdjacentHTML|localStorage|sessionStorage|eval)\b|document\.write\s*\(/,file)
 }
})
