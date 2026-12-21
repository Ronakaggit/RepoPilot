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
check('missing install',{dependencies:{x:'1'}},['package-lock.json'],/npm ci/);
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
  const make=()=>({append(){},replaceChildren(){}});
  const context=vm.createContext({document:{getElementById:id=>elements[id]??=make(),createElement:make}});
  for(const file of ['checks.js','ui.js'])vm.runInContext(fs.readFileSync(require.resolve('./'+file),'utf8'),context);
  await elements.demo.onclick();
  assert.match(elements.status.textContent,/Demo . 2 to review/);
  assert.equal(elements.save.hidden,false);
});
