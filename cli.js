#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const net=require('node:net');
const {scan}=require('./local');

// Check one explicitly requested loopback bind. Never connect to other services.
function checkPort(port){
  return new Promise(resolve=>{
    const server=net.createServer(socket=>socket.destroy());
    server.once('error',error=>{
      const busy=error.code==='EADDRINUSE';
      resolve({level:'warn',title:'TCP port '+port+(busy?' in use':' unavailable'),
        advice:busy?'Another local listener blocks this port. Choose another dev port or close your own previous server.':
          'Could not bind 127.0.0.1. Check permissions or choose another port.'});
    });
    server.listen({host:'127.0.0.1',port,exclusive:true},()=>{
      server.close(()=>resolve({level:'ok',title:'TCP port '+port+' available',
        advice:'The IPv4 loopback bind succeeded and was released. Availability can change.'}));
    });
  });
}

async function main(args){
  if(args.includes('--help')){
    console.log('node cli.js [folder] [--json] [--details] [--env] [--port 3000]\n'+
      '--details includes package names. --env reads .env and .env.example locally and reports missing key names.\n'+
      '--port briefly binds one IPv4 loopback TCP port. Exit 0 completed, 1 errors, 2 invalid arguments or scan failed.');
    return;
  }
  let folder,port;
  const options={};
  for(let i=0;i<args.length;i++){
    const arg=args[i];
    if(arg==='--port'){
      const value=args[++i];
      if(port||!/^[1-9]\d{0,4}$/.test(value)||Number(value)>65535)throw Error();
      port=Number(value);
    }else if(['--details','--env','--json'].includes(arg))options[arg.slice(2)]=true;
    else if(arg.startsWith('-')||folder!==undefined)throw Error();
    else folder=arg;
  }
  const root=fs.realpathSync(folder||'.');
  if(!fs.statSync(root).isDirectory())throw Error();
  const rows=await scan(root,process.versions.node,options);
  if(port)rows.push(await checkPort(port));
  console.log(options.json?JSON.stringify(rows,null,2):rows.map(r=>'['+r.level.toUpperCase()+'] '+r.title+'\n  '+r.advice).join('\n'));
  if(rows.some(r=>r.level==='error'))process.exitCode=1;
}
main(process.argv.slice(2)).catch(()=>{
  console.error('Scan failed. Check arguments, folder and permissions. See --help.');
  process.exitCode=2;
});
