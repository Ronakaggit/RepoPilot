#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const {scan}=require('./local');
const args=process.argv.slice(2);
if(args.includes('--help')) {
  console.log('node cli.js [folder] [--json]  |  exit 0 success, 1 errors, 2 scan failed');
} else {
  try {
    const root=fs.realpathSync(args.find(a=>a!=='--json')||'.');
    if (!fs.statSync(root).isDirectory()) throw Error();
    scan(root,process.versions.node).then(rows=>{
      console.log(args.includes('--json')?JSON.stringify(rows,null,2):rows.map(r=>'['+r.level.toUpperCase()+'] '+r.title+'\n  '+r.advice).join('\n'));
      if(rows.some(r=>r.level==='error')) process.exitCode=1;
    }).catch(fail);
  } catch {fail();}
}
function fail(){console.error('Scan failed. Check folder permissions and path.');process.exitCode=2;}
