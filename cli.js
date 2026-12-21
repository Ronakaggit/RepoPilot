#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {inspectProject}=require('./checks');
const args=process.argv.slice(2);
if(args.includes('--help')) {
  console.log('node cli.js [folder] [--json]  |  exit 0 success, 1 errors, 2 scan failed');
} else {
  try {
    const root=fs.realpathSync(args.find(a=>a!=='--json')||'.');
    if (!fs.statSync(root).isDirectory()) throw Error();
    function lookup(file) {
      let item=root;
      for(const part of file.split('/')) {
        item=path.join(item,part);
        const stat=fs.lstatSync(item,{throwIfNoEntry:false});
        if(!stat || stat.isSymbolicLink()) return null;
      }
      return fs.statSync(item);
    }
    inspectProject({
      exists(file,dir=false){const s=lookup(file);return !!s && (dir?s.isDirectory():s.isFile());},
      read(file){const s=lookup(file);if(!s?.isFile()||s.size>2097152)throw Error();return fs.readFileSync(path.join(root,file),'utf8');}
    },process.versions.node).then(rows=>{
      console.log(args.includes('--json')?JSON.stringify(rows,null,2):rows.map(r=>'['+r.level.toUpperCase()+'] '+r.title+'\n  '+r.advice).join('\n'));
      if(rows.some(r=>r.level==='error')) process.exitCode=1;
    }).catch(fail);
  } catch {fail();}
}
function fail(){console.error('Scan failed. Check folder permissions and path.');process.exitCode=2;}
