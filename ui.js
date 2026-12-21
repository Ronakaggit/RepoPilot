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
    async read(path){
      const f=await (await handle(path)).getFile();
      if(f.size>2097152) throw Error();
      return f.text();
    }
  };
}
async function scan(demo){
  el('pick').disabled=el('demo').disabled=true;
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
    const fs=demo?sample:adapter(await window.showDirectoryPicker({mode:'read'}));
    const rows=await inspectProject(fs);
    jsonReport=JSON.stringify({demo,findings:rows},null,2);
    const count=rows.filter(r=>['warn','error'].includes(r.level)).length;
    el('status').textContent=(demo?'Demo':'Project')+' · '+count+' to review · '+rows.length+' findings';
    report=(demo?'DEMO ONLY':'RepoPilot')+'\n'+rows.map(r=>'['+r.level+'] '+r.title+' — '+r.advice).join('\n');
    for(const {level,title,advice} of rows){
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
      item.append(badge,body);
      el('list').append(item);
    }
    el('filter').hidden=count===0;
    el('tools').hidden=false;
    el('save').hidden=false;
  }catch(e){
    el('status').textContent=e.name==='AbortError'?'Selection cancelled':'Could not read folder. Try Chrome or Edge and allow read access.';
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
