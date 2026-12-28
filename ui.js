'use strict';
const el=id=>document.getElementById(id);
let report, jsonReport;
function adapter(root){
  async function handle(path,dir){
    const parts=path.split('/');
    const name=parts.pop();
    let folder=root;
    for(const part of parts) folder=await folder.getDirectoryHandle(part);
    return dir?folder.getDirectoryHandle(name):folder.getFileHandle(name);
  }
  return {
    async exists(path,dir){
      try {await handle(path,dir); return true;}
      catch(e){if(['NotFoundError','TypeMismatchError'].includes(e.name)) return false;throw e;}
    },
    async directories(path){
      const folder=await handle(path,true);
      return directoryNames(folder.values());
    },
    async read(path){
      const f=await (await handle(path)).getFile();
      if(!Number.isSafeInteger(f.size) || f.size<0 || f.size>2097152) throw Error();
      const bytes=await f.arrayBuffer();
      if(bytes.byteLength!==f.size) throw Error('File changed');
      return projectText(bytes);
    }
  };
}
async function scan(demo,selected){
  el('pick').disabled=el('demo').disabled=true;
  let root=selected;
  try{
    if(!demo && !root){
      if(typeof window.showDirectoryPicker!=='function'){
        el('status').textContent='Folder access is unavailable here. Open RepoPilot in desktop Chrome or Edge, or try the demo.';
        return;
      }
      root=await window.showDirectoryPicker({mode:'read'});
    }
  }catch(e){
    el('status').textContent=e.name==='AbortError'
      ? 'No new folder selected. Try again in desktop Chrome or Edge and allow read access.'
      : 'Folder access blocked. Open RepoPilot in desktop Chrome or Edge and grant read access.';
    return;
  }finally{
    if(!demo && !root)el('pick').disabled=el('demo').disabled=false;
  }
  el('tools').hidden=true;
  el('filter').ariaPressed='false';
  el('save').hidden=true;
  el('list').replaceChildren();
  el('status').textContent='Checking project…';
  try{
    const sample={
      exists:key=>['package.json','package-lock.json','yarn.lock','.env.example'].includes(key),
      read:()=>JSON.stringify({scripts:{dev:'vite'},dependencies:{vite:'*'}})
    };
    const fs=demo?sample:adapter(root);
    const options=demo?{}:{details:el('names').checked,env:el('env').checked};
    const rows=await inspectProject(fs,undefined,options);
    jsonReport=JSON.stringify({demo,findings:rows},null,2);
    const count=rows.filter(r=>['warn','error'].includes(r.level)).length;
    el('status').textContent=(demo?'Demo':'Project')+' · '+count+' to review · '+rows.length+' findings';
    report=(demo?'DEMO ONLY':'RepoPilot')+'\n'+rows.map(r=>'['+r.level+'] '+r.title+' — '+r.advice).join('\n');
    for(const row of rows){
      const {level,title,advice}=row;
      const item=document.createElement('article');
      item.className=level;
      const badge=document.createElement('span');
      badge.className='tag '+level;
      badge.textContent=level.toUpperCase();
      const body=document.createElement('div');
      const heading=document.createElement('strong');
      heading.textContent=title;
      const p=document.createElement('p');
      p.textContent=advice;
      body.append(heading,p);
      if(root && row.repair){
        const button=document.createElement('button');
        button.textContent='Create '+row.repair;
        button.onclick=async()=>{
          if(!confirm('Create '+row.repair+' in '+root.name+'?\n\n'+repairText(row)))return;
          button.disabled=el('pick').disabled=el('demo').disabled=true;
          try{
            if(await root.requestPermission({mode:'readwrite'})!=='granted')throw Error();
            const fresh=(await inspectProject(fs)).find(x=>x.repair===row.repair);
            if(!fresh || fresh.version!==row.version)throw Error();
            const handle=await root.getFileHandle(row.repair,{create:true});
            const stream=await handle.createWritable({mode:'exclusive'});
            try{
              if((await handle.getFile()).size)throw Error();
              await stream.write(repairText(fresh));
              await stream.close();
            }catch(e){await stream.abort().catch(()=>{});throw e;}
            await scan(false,root);
          }catch{
            button.textContent='Could not finish. Check permissions and rescan.';
          }finally{el('pick').disabled=el('demo').disabled=false;}
        };
        body.append(button);
      }
      item.append(badge,body);
      el('list').append(item);
    }
    el('filter').hidden=count===0;
    el('tools').hidden=false;
    el('save').hidden=false;
  }catch(e){
    el('status').textContent='The scan could not finish. Check folder permissions and try again.';
  }finally{el('pick').disabled=el('demo').disabled=false;}
}
el('pick').onclick=()=>scan(false);
el('demo').onclick=()=>scan(true);
el('filter').onclick=()=>{
  const active=el('filter').ariaPressed!=='true';
  el('filter').ariaPressed=String(active);
  for(const row of el('list').children) row.hidden=active && !['warn','error'].includes(row.className);
};
el('save').onclick=()=>download(report,'txt','text/plain');
el('json').onclick=()=>download(jsonReport,'json','application/json');
function download(data,ext,mime){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([data],{type:mime+';charset=utf-8'}));
  a.download='repopilot-report.'+ext;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
};
