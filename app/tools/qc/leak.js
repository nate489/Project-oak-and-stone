const fs=require('fs'),os=require('os'),path=require('path');const app=path.resolve(process.argv[2]||'.');
const {createApp}=require(app+'/lib/server');const {loadConfig}=require(app+'/lib/config');const {makeSampleVault}=require(app+'/sample/make-sample-vault');
(async()=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'oakleak-'));const v=makeSampleVault(path.join(d,'v'));fs.writeFileSync(path.join(d,'c.json'),JSON.stringify({vaultPath:v,port:0,requireKey:false}));
const s=createApp(loadConfig(path.join(d,'c.json'),{allowAnyPort:true}));await new Promise(r=>s.server.listen(0,'127.0.0.1',r));const p=s.server.address().port;
const heap=()=>{global.gc();return (process.memoryUsage().heapUsed/1048576).toFixed(1)};const out=[];
for(let round=0;round<6;round++){for(let i=0;i<1000;i++){if(i%50===0){fs.writeFileSync(path.join(v,'Calendar','x'+(i%5)+'.md'),'---\ndate: 2027-01-01\n---\n'+i);await s.snapshot(true);}await (await fetch(`http://127.0.0.1:${p}${['/','/calendar','/api/health','/api/version'][i%4]}`)).text();}out.push(heap());}
console.log('heap MB after each 1000 requests:',out.join(' '),'handles:',process.getActiveResourcesInfo().length);await s.close();})();
