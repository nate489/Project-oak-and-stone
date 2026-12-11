import os, re, shutil, subprocess, tempfile, concurrent.futures as cf
APP=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..'))
FILES=['lib/server.js','lib/writeback.js','lib/vault.js','lib/config.js','lib/conflicts.js','lib/model.js','lib/notes.js','scripts/install.js','scripts/release.js','scripts/open.js','web/html.js','web/markdown.js','web/pages.js']
SWAPS=[(r' && ',' || '),(r' \|\| ',' && '),(r' === ',' !== '),(r' !== ',' === '),(r' < ',' <= '),(r' > ',' >= ')]
muts=[]
for f in FILES:
    lines=open(os.path.join(APP,f),encoding='utf-8').read().split('\n')
    for i,l in enumerate(lines):
        s=l.strip()
        if s.startswith(('//','*','/*','const MESSAGES')): continue
        for a,b in SWAPS:
            if re.search(a,l):
                muts.append((f,i,re.sub(a,b,l,count=1),s)); break
        if re.match(r'if \(.*\) (return|throw)\b.*;(\s*//.*)?$',s):
            muts.append((f,i,'',s))
print('mutants',len(muts))
def run(k_m):
    k,(f,i,new,old)=k_m
    d=tempfile.mkdtemp(prefix='oakmut-')
    t=os.path.join(d,'app'); shutil.copytree(APP,t,ignore=shutil.ignore_patterns('dev-data','node_modules'))
    p=os.path.join(t,f); L=open(p,encoding='utf-8').read().split('\n'); L[i]=new; open(p,'w',encoding='utf-8').write('\n'.join(L))
    try:
        r=subprocess.run(['node','--test','--test-timeout=20000'],cwd=t,capture_output=True,timeout=90); alive=r.returncode==0
    except subprocess.TimeoutExpired: alive=False
    subprocess.run(['pkill','-f',d],capture_output=True)
    shutil.rmtree(d,ignore_errors=True)
    return (alive,f,i+1,old[:150])
with cf.ThreadPoolExecutor(5) as ex: res=list(ex.map(run,enumerate(muts)))
surv=[r for r in res if r[0]]
print('killed',len(res)-len(surv),'survived',len(surv))
for _,f,n,o in surv: print(f'{f}:{n}  {o}')
