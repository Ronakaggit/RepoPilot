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
      const display=async()=>{
        const rows=await scan(root);
        output.clear();
        output.appendLine('RepoPilot | '+folder.name);
        for(const row of rows) output.appendLine('['+row.level+'] '+row.title+'\n  '+row.advice);
        output.show(true);
        return rows;
      };
      const rows=await display();
      const options=rows.filter(r=>r.repair).map(row=>({label:'Create '+row.repair,row}));
      if(!options.length)return;
      const pick=await vscode.window.showQuickPick(options,{placeHolder:'Optional repairs. Escape to skip.'});
      if(pick && await vscode.window.showWarningMessage(pick.label+' in '+folder.name+'?',{modal:true,detail:repairText(pick.row)},'Create')==='Create'){
        await repair(root,pick.row);
        await display();
      }
    }catch{vscode.window.showErrorMessage('RepoPilot could not finish. Check permissions and rescan.');}
  }));
};
