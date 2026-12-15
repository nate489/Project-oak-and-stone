'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {diagnose,summarize,askClaude}=require('../lib/setup-assistant');
test('diagnostics find local vault and omit paths from provider summary',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'oak-setup-'));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const p=path.join(home,'OneDrive','Company');
  fs.mkdirSync(path.join(p,'Jobs'),{recursive:true});fs.mkdirSync(path.join(p,'Calendar'));
  const report=await diagnose({demoMode:true},{home,env:{}});
  assert.equal(report.candidates.length,1);assert.equal(report.candidates[0].path,p);
  assert.equal(report.syncVerified,false);assert.ok(!JSON.stringify(summarize(report)).includes(p));
});
test('Claude uses only summary, refuses unknown candidate, and requires key/model',async()=>{
  const report={demoMode:true,candidates:[{id:'vault-1',path:'PRIVATE PATH',oneDriveHint:true}]};
  await assert.rejects(askClaude('help',report,{key:'',model:''}));
  const out=await askClaude('help',report,{key:'fake-test',model:'test-model',request:async(url,opts)=>{
    assert.equal(url,'https://api.anthropic.com/v1/messages');assert.ok(!opts.body.includes('PRIVATE PATH'));
    return {ok:true,json:async()=>({content:[{type:'text',text:'{"answer":"Check the folder","candidateId":"unknown"}'}]})};
  }});
  assert.equal(out.candidateId,null);
});
