'use strict';
const vscode=require('vscode');
const {scan,repair}=require('./local');
const {repairText}=require('./checks');
exports.activate=context=>{
  const output=vscode.window.createOutputChannel('RepoPilot');
  context.subscriptions.push(output,vscode.commands.registerCommand('repopilot.scan',async()=>{
    const folders=vscode.workspace.workspaceFolders;
    const folder=folders?.length===1?folders[0]:await vscode.window.showWorkspaceFolderPick();
    if(!folder || folder.uri.scheme!=='file' || !vscode.workspace.isTrusted)
      return vscode.window.showWarningMessage('Open a trusted local folder first.');
    const root=folder.uri.fsPath;
    try{
      let settings={};
      const display=async()=>{
        const rows=await scan(root,undefined,settings);
        output.clear();
        output.appendLine('RepoPilot | '+folder.name);
        for(const row of rows) output.appendLine('['+row.level+'] '+row.title+'\n  '+row.advice);
        output.show(true);
        return rows;
      };
      const rows=await display();
      const options=rows.filter(r=>r.repair).map(row=>({label:'Create '+row.repair,row}));
      options.push({label:'Advanced scan',description:'Select local metadata to include'});
      const pick=await vscode.window.showQuickPick(options,{placeHolder:'Advanced checks or optional repairs. Escape to skip.'});
      if(pick && !pick.row){
        const fields=await vscode.window.showQuickPick([
          {label:'Include package names in output',id:'details'},
          {label:'Read .env and .env.example locally to compare keys',id:'env'}
        ],{canPickMany:true,placeHolder:'Key names may appear in output. Values are omitted.'});
        if(!fields?.length)return;
        settings=Object.fromEntries(fields.map(x=>[x.id,true]));
        await display();
        return;
      }
      if(pick && await vscode.window.showWarningMessage(pick.label+' in '+folder.name+'?',{modal:true,detail:repairText(pick.row)},'Create')==='Create'){
        await repair(root,pick.row);
        await display();
      }
    }catch{vscode.window.showErrorMessage('RepoPilot could not finish. Check permissions and rescan.');}
  }));
};
