"""손절 뒤 차트 비교 — 연구 도구의 같은 함수로 기준별 판 날·판 값을 계산한다(표시용 JSON)."""
import importlib.util, json, sys, numpy as np
R="/home/user/stock-signals/"; SP="$SP/"
s=importlib.util.spec_from_file_location("xsl",R+"tools/xs-lab.py"); L=importlib.util.module_from_spec(s); sys.modules["xsl"]=L; s.loader.exec_module(L)
S={x["ticker"]:x for m in [json.load(open(R+"signals.json"))] for v in m.values() if isinstance(v,list) for x in v if isinstance(x,dict) and "ticker" in x}
C={(d["t"],d["s"]):d for d in map(json.loads,(l for l in open(SP+"xs/cases.jsonl") if l[0]=="{"))}; A=json.load(open(SP+"xs/after.json")); out=[]
for t,sd in (("204320.KS","2026-11-02"),("FXO","2026-11-16")):
    a=next(x for x in A if x["t"]==t and x["s"]==sd); c=C[(t,int(sd.replace("-","")))]; kr=t.endswith(("KS","KQ")); atr,l20,l60,l120,sw,zn=c["lv"]; site=S[t]["ohlc60"]
    iso=lambda d:f"{str(d)[:4]}-{str(d)[4:6]}-{str(d)[6:]}"; B={iso(b[0]):b[1:5] for b in c["b"]}; 
    for r in site:
        if r[0] in B and abs(B[r[0]][3]/r[4]-1)>.002: print("종가 다름",t,r[0],B[r[0]],r[1:5])
        B[r[0]]=r[1:5]
    K=sorted(B); i=K.index(a["b"]); e=K.index(a["end"]); tick=50 if kr else .01; gap=.1 if kr else .5; W=np.array([B[k] for k in K[i:i+24]],float)[None]; n=W.shape[1]
    w=dict(o=W[:,:,0],h=W[:,:,1],l=W[:,:,2],c=W[:,:,3],tv=np.ones((1,n),bool),tk=np.array([tick]),dn=np.zeros((1,n),bool)); cost=(1+a["r"]/100)/(a["px"]/a["bp"]); res=[]
    sg=B[sd][3]; buy=sg-.5*atr
    for nm,lv in (("지금(변동폭 1.5배)",None),("20일 저점 아래",l20),("60일 저점 아래",l60),("120일 저점 아래",l120),("매물대 아래(추정)",zn)):
        if lv is None: trig=a["px"]+gap*atr if False else buy-1.5*atr
        else: trig=lv-.5*atr
        g,d,h,m=L.simstop(w,np.array([trig]),np.array([trig-gap*atr]),20); res.append(dict(n=nm,trig=round(float(trig),2),px=round(float(g[0]),2),d=K[i+int(d[0])],how=int(h[0]),r=round((float(g[0])/a["bp"]*cost-1)*100,1)))
    if not zn: res=[x for x in res if "매물" not in x["n"]]
    j=min(i+20,len(K)-1); res.append(dict(n="손절 없이 20거래일",trig=None,px=B[K[j]][3],d=K[j],how=0,r=round((B[K[j]][3]/a["bp"]*cost-1)*100,1)))
    print(t,a["n"],"산 값",a["bp"],"실제 시험",a["end"],a["px"],round(a["r"],1)); [print("  ",x) for x in res]
    out.append(dict(a=a,res=res,bars=[[k]+B[k] for k in K[max(0,i-26):e+21]],kr=kr,atr=atr))
json.dump(out,open(SP+"mk3/cases.json","w"),ensure_ascii=False)
