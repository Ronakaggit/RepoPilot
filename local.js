'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {inspectProject}=require('./checks');

function local(root){
    function lookup(file) {
      if(typeof file!=='string'||file.includes('\\')||file.includes(':')||
         file.split('/').some(part=>!part||part==='.'||part==='..'))return null;
      let item=root;
      for(const part of file.split('/')) {
        item=path.join(item,part);
        const stat=fs.lstatSync(item,{throwIfNoEntry:false});
        if(!stat || stat.isSymbolicLink()) return null;
      }
      return fs.statSync(item);
    }
    return {
      exists(file,dir=false){const s=lookup(file);return !!s && (dir?s.isDirectory():s.isFile());},
      async directories(file){
        if(!lookup(file)?.isDirectory())throw Error();
        return require('./checks').directoryNames(await fs.promises.opendir(path.join(root,file)));
      },
      read(file){const s=lookup(file);if(!s?.isFile()||s.size>2097152)throw Error();return fs.readFileSync(path.join(root,file),'utf8');}
    
    };
}
async function scan(root,runtime,options){
  return inspectProject(local(root),runtime,options);
}
async function repair(root,row){
  const fresh=(await scan(root)).find(x=>x.repair && x.repair===row.repair);
  if(!fresh || fresh.version!==row.version)throw Error('Scan again');
  fs.writeFileSync(path.join(root,fresh.repair),require('./checks').repairText(fresh),{flag:'wx',mode:0o600});
}
module.exports={scan,repair};
