const fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process');
const APP=path.resolve(__dirname,'..','..');
const I=require(APP+'/scripts/install.js');
const T=fs.mkdtempSync(path.join(os.tmpdir(),'rehearse-')); const home=path.join(T,'home'); fs.mkdirSync(home);
const vault=path.join(T,'vault'); require(APP+'/sample/make-sample-vault.js').makeSampleVault(vault);
const snap=(d)=>require('crypto').createHash('sha1').update(fs.readdirSync(d,{recursive:true}).sort().map(f=>{const p=path.join(d,f);return fs.statSync(p).isFile()?f+fs.readFileSync(p):f}).join('')).digest('hex');
const before=snap(vault);
const pack=(v)=>{const d=path.join(T,'pkg-'+v);fs.cpSync(APP,d,{recursive:true,filter:s=>!/dev-data|node_modules|\.git/.test(s)});const j=JSON.parse(fs.readFileSync(d+'/package.json'));j.version=v;fs.writeFileSync(d+'/package.json',JSON.stringify(j));return d;};
const o={home,platform:'darwin',activate:false};
const P=I.paths(home,'darwin'); const cur=()=>fs.readFileSync(path.join(P.root,'current.txt'),'utf8');
const step=(n,v)=>console.log(String(n).padEnd(34),v);
(async()=>{
 I.install({...o,source:pack('1.0.0'),vaultPath:vault,employee:'Amos'}); step('1 install v1.0.0 -> running',cur());
 I.install({...o,source:pack('1.0.1')}); step('2 update to v1.0.1 -> running',cur());
 I.install({...o,source:pack('1.0.1')}).version; 
 try{ I.install({...o,source:pack('1.0.0')}); step('3 older package','ACCEPTED (bad)'); }catch(e){ step('3 older package refused',e.message); }
 step('4 settings kept', JSON.parse(fs.readFileSync(path.join(P.data,'config.json'))).employee);
 const cfg=JSON.parse(fs.readFileSync(path.join(P.data,'config.json'))); cfg.port=3298; cfg.requireKey=false; fs.writeFileSync(path.join(P.data,'config.json'),JSON.stringify(cfg));
 const run=async(label)=>{const c=spawn(process.execPath,[path.join(P.root,'versions',cur(),'server.js'),path.join(P.data,'config.json')],{stdio:'ignore'});await new Promise(r=>setTimeout(r,1500));let v='no answer';try{v=(await (await fetch('http://127.0.0.1:3298/api/health')).json()).version}catch{} c.kill();await new Promise(r=>setTimeout(r,500));step(label,v);};
 await run('5 installed copy answers');
 step('6 roll back ->',I.rollback({...o})); await run('7 rolled-back copy answers');
 I.uninstall({...o}); step('8 uninstall: program folder gone',!fs.existsSync(P.root));
 step('9 settings kept after uninstall',fs.existsSync(path.join(P.data,'config.json')));
 step('10 vault unchanged throughout',snap(vault)===before);
 fs.rmSync(T,{recursive:true,force:true});
})().catch(e=>{console.log('FAILED',e.message);process.exit(1)});
