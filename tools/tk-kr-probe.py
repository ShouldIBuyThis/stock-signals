import yfinance as yf, pandas as pd, numpy as np
T=["356860.KQ","139480.KS"]
for q in ("TLB","356860","E-MART","Emart","139480"):
    try: print("검색",q,[(x.get("symbol"),x.get("shortname") or x.get("longname"),x.get("exchange")) for x in yf.Search(q,max_results=6).quotes][:6])
    except Exception as e: print("검색",q,str(e)[:80])
D={}
for t in T:
    k=yf.Ticker(t); d=k.history(period="max",interval="1d",auto_adjust=False); m=k.get_history_metadata() or {}; D[t]=d; d=d[d.Close>0]
    y=d[d.index>=d.index[-1]-pd.Timedelta(days=365)]; c=y.Close.pct_change()
    print(t,m.get("longName"),m.get("shortName"),m.get("exchangeName"),m.get("instrumentType"),m.get("currency"),"일봉",len(d),str(d.index[0])[:10],str(d.index[-1])[:10],"종가",d.Close.iloc[-1])
    print("  거래량0",[str(i)[:10] for i in y.index[y.Volume==0]][:8],"분할",[(str(i)[:10],float(v)) for i,v in d["Stock Splits"].items() if v],"배당(1년)",[(str(i)[:10],float(v)) for i,v in y.Dividends.items() if v])
    print("  ±15%",[(str(i)[:10],round(v*100,1),int(y.Volume[i])) for i,v in c.items() if abs(v)>=.15][:12],"최대",round(c.abs().max()*100,1),str(c.abs().idxmax())[:10],"52주고점",y.High.max(),str(y.High.idxmax())[:10],"저점",y.Low.min(),str(y.Low.idxmin())[:10],"거래대금 중앙(억)",round((y.Close*y.Volume).tail(60).median()/1e8))
P={"356860.KQ":["009150.KS","005930.KS","000660.KS","042700.KS","086390.KQ","067310.KQ","036540.KQ","240810.KQ","122640.KQ","403870.KQ","000990.KS","229200.KS","069500.KS"],"139480.KS":["069500.KS","034730.KS","078930.KS","003550.KS","000150.KS","079160.KS","352820.KS","030200.KS","017670.KS","105560.KS","023530.KS","004170.KS","282330.KS","005387.KS"]}
for t,ps in P.items():
    a=D[t].Close; a.index=a.index.strftime("%Y%m%d"); o=[]
    for p in ps:
        b=yf.Ticker(p).history(period="1y",interval="1d",auto_adjust=False).Close; b.index=b.index.strftime("%Y%m%d"); z=pd.concat([a,b],axis=1,join="inner").pct_change().dropna(); o.append((p,round(z.corr().iloc[0,1],2),round(z.tail(120).corr().iloc[0,1],2)))
    print(t,"상관(1년,120일)",sorted(o,key=lambda x:-x[1]))
for t in T+["005387.KS"]:
    try: e=yf.Ticker(t).get_earnings_dates(limit=8); print(t,"실적일",None if e is None else [str(i)[:10] for i in e.index])
    except Exception as x: print(t,"실적일",str(x)[:100])
