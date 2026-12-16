'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const local = p => typeof p === 'string' && path.isAbsolute(p) && !/^(?:\\\\|\/\/)/.test(p);
async function dir(p) {
  if (!local(p)) return false;
  try { return (await fs.lstat(p)).isDirectory(); } catch { return false; }
}
async function vault(p) {
  return await dir(p) && await dir(path.join(p,'Jobs')) && await dir(path.join(p,'Calendar'));
}
function within(parent, child) {
  const r = path.relative(parent,child);
  return !r || (r !== '..' && !r.startsWith('..'+path.sep) && !path.isAbsolute(r));
}
// Only common local folders, bounded depth and count; do not read note contents.
async function diagnose(cfg,{home=os.homedir(),env=process.env}={}) {
  const cloud=[env.OneDriveCommercial,env.OneDriveConsumer,env.OneDrive,path.join(home,'OneDrive')].filter(local);
  // The home folder comes last: Teams and SharePoint libraries sync to a company folder directly inside it.
  const roots=[...new Set([...cloud,path.join(home,'Documents'),path.join(home,'Desktop'),home])];
  const likely=name=>/vault|oak|stone/i.test(name);
  const candidates=[], seen=new Set(), queue=roots.map(p=>({p,depth:0}));
  const started=Date.now();
  let checked=0;
  while(queue.length && checked<600 && candidates.length<8 && Date.now()-started<2500) {
    const {p,depth}=queue.shift();
    if(seen.has(p)||!await dir(p))continue;
    seen.add(p); checked++;
    if(cfg.dataDir && within(path.resolve(cfg.dataDir),path.resolve(p)))continue;
    if(await vault(p)) { candidates.push({id:'vault-'+(candidates.length+1),path:p,oneDriveHint:cloud.some(r=>within(r,p))}); continue; }
    if(depth>=3)continue;
    try {
      const handle=await fs.opendir(p);
      let count=0;
      for await(const entry of handle) {
        if(++count>500||Date.now()-started>=2500)break;
        if(!entry.isDirectory()||entry.name.startsWith('.')||['Jobs','Calendar','node_modules','AppData'].includes(entry.name))continue;
        const next={p:path.join(p,entry.name),depth:depth+1};
        // Folders that look like the vault are checked first and never dropped for being late in the list.
        if(likely(entry.name))queue.unshift(next); else if(queue.length<600)queue.push(next);
      }
    } catch {}
  }
  return {demoMode:!!cfg.demoMode,currentVaultReadable:await vault(cfg.vaultPath),oneDriveFolderDetected:(await Promise.all(cloud.map(dir))).some(Boolean),syncVerified:false,candidates,searchLimited:true};
}
function summarize(r) {
  return {demoMode:r.demoMode,currentVaultReadable:r.currentVaultReadable,oneDriveFolderDetected:r.oneDriveFolderDetected,syncVerified:false,searchLimited:true,candidates:r.candidates.map(({id,oneDriveHint})=>({id,oneDriveHint}))};
}
async function askClaude(question,report,{key=process.env.ANTHROPIC_API_KEY,model=process.env.OAK_CLAUDE_MODEL,workspace=process.env.ANTHROPIC_WORKSPACE_ID,request=fetch}={}) {
  if(typeof question!=='string'||!question.trim()||question.length>1500)throw Error('Enter a setup question of up to 1,500 characters.');
  if(!key||!model)throw Error('Claude API key and model are not configured. Local checks still work.');
  const headers={'content-type':'application/json','anthropic-version':'2026-10-21','x-api-key':key};
  if(workspace)headers['anthropic-workspace-id']=workspace;
  const response=await request('https://api.anthropic.com/v1/messages',{
    method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(20000),
    body:JSON.stringify({model,max_tokens:500,system:'You advise on Oak & Stone dashboard setup only. No tools, commands, file edits, sign-ins, or access to note contents. The limited diagnostics are not proof of ownership or cloud sync. Recommend at most one listed candidate ID. The user must inspect and approve the folder using the dashboard connection button. Never request secrets. Return only JSON with answer (plain text) and candidateId (listed ID or null).',messages:[{role:'user',content:JSON.stringify({question,diagnostics:summarize(report)})}]})
  });
  if(!response.ok)throw Error('Claude could not answer. Check API authorization, model and billing.');
  const data=await response.json();
  const raw=(Array.isArray(data.content)?data.content:[]).filter(x=>x.type==='text'&&typeof x.text==='string').map(x=>x.text).join('\n').trim();
  let out;
  try {out=JSON.parse(raw.replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi,''));}catch{throw Error('Claude returned an unusable answer. No settings changed.');}
  if(!out||typeof out.answer!=='string'||!out.answer.trim())throw Error('Claude returned an unusable answer. No settings changed.');
  return {answer:out.answer.slice(0,3000),candidateId:report.candidates.some(x=>x.id===out.candidateId)?out.candidateId:null};
}
module.exports={diagnose,summarize,askClaude};
