'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {inspectProject}=require('./checks');

function local(root){
    const base=fs.lstatSync(root);
    if(!base.isDirectory() || base.isSymbolicLink())throw Error('Select a real project folder');
    root=fs.realpathSync(root);
    function lookup(file) {
      if(typeof file!=='string'||file.includes('\\')||file.includes(':')||
         file.split('/').some(part=>!part||part==='.'||part==='..'))return null;
      let item=root;
      for(const part of file.split('/')) {
        item=path.join(item,part);
        const stat=fs.lstatSync(item,{throwIfNoEntry:false});
        if(!stat || stat.isSymbolicLink()) return null;
      }
      return fs.lstatSync(item);
    }
    return {
      exists(file,dir=false){const s=lookup(file);return !!s && (dir?s.isDirectory():s.isFile());},
      async directories(file){
        if(!lookup(file)?.isDirectory())throw Error();
        return require('./checks').directoryNames(await fs.promises.opendir(path.join(root,file)));
      },
      read(file){
        const before=lookup(file);
        if(!before?.isFile() || before.nlink!==1 || before.size>2097152)throw Error('Unsafe file');
        const fd=fs.openSync(path.join(root,file),fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW||0));
        try {
          const opened=fs.fstatSync(fd);
          if(!opened.isFile() || opened.nlink!==1 || opened.dev!==before.dev ||
             opened.ino!==before.ino || opened.size!==before.size)throw Error('File changed');
          const data=Buffer.alloc(opened.size);
          let offset=0;
          while(offset<data.length){
            const n=fs.readSync(fd,data,offset,data.length-offset,null);
            if(!n)throw Error('Short read');
            offset+=n;
          }
          return require('./checks').projectText(data);
        }finally{fs.closeSync(fd);}
      }
    
    };
}
async function scan(root,runtime,options){
  return inspectProject(local(root),runtime,options);
}
async function repair(root,row){
  const before=fs.lstatSync(root);
  if(!before.isDirectory() || before.isSymbolicLink())throw Error('Invalid project folder');
  root=fs.realpathSync(root);
  const fresh=(await scan(root)).find(x=>x.repair && x.repair===row.repair);
  if(!fresh || fresh.version!==row.version)throw Error('Scan again');
  const current=fs.lstatSync(root);
  if(!current.isDirectory() || current.dev!==before.dev || current.ino!==before.ino ||
     !['.gitignore','.nvmrc'].includes(fresh.repair))throw Error('Scan again');
  fs.writeFileSync(path.join(root,fresh.repair),require('./checks').repairText(fresh),{flag:'wx',mode:0o600});
}
module.exports={scan,repair};
