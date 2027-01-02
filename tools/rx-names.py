import pickle,sys,glob,json
import numpy as np
D=pickle.load(open(glob.glob('/tmp/lab-data/**/ms.pkl',recursive=True)[0],'rb')); N=D['names']; lj=json.load(open('backtest/robot-log.json'))
need=set()
for b in lj['bots']:
    for t in b.get('T') or []: need.add(t['t'])
    for d in b['days']:
        for l in d['legs']:
            o=l[1]
            if isinstance(o,dict) and o.get('t'): need.add(o['t'])
need|={'QQQ','SPY','QLD','TQQQ','BULZ','UPRO','SOXL'}
print('ms names',len(N),[n for n in N if not n.endswith(('.KS','.KQ')) and n in need][:60]); print('ms 없음',sorted(t for t in need if t not in N)[:80]); print({k:(type(v).__name__,getattr(v,'shape',None) or (len(v) if hasattr(v,'__len__') else v)) for k,v in D.items() if k!='E'}); print({k:{a:len(b) for a,b in v.items()} for k,v in D['I'].items()})
for p in glob.glob('/tmp/lab-data2/**/*.pkl',recursive=True):
    X=pickle.load(open(p,'rb')); print(p,type(X).__name__)
    K=list(X.keys()) if isinstance(X,dict) else []
    print(K[:12])
    for k in K[:12]:
        v=X[k]
        if isinstance(v,dict): kk=list(v.keys()); print(' ',k,len(kk),kk[:5],'QQQ' in v,'TQQQ' in v,'QLD' in v, type(v[kk[0]]).__name__ if kk else ''); 
        else: print(' ',k,type(v).__name__)
