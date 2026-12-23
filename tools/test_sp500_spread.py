#!/usr/bin/env python3
"""tools/sp500-spread.py 회귀 시험(네트워크 없음 · 가짜 야후 응답 · 답을 미리 아는 숫자)"""
import importlib.util, os, types, pandas as pd
sp=importlib.util.spec_from_file_location('s',os.path.join(os.path.dirname(os.path.abspath(__file__)),'sp500-spread.py')); M=importlib.util.module_from_spec(sp); sp.loader.exec_module(M)
syms=[f'T{i}' for i in range(100)]
class GB:
    wiki_tables=staticmethod(lambda n:[pd.DataFrame({'Symbol':syms,'GICS Sector':['x']*100})]); ysym=staticmethod(lambda x:x)
class L: 
    def exec_module(self,m): pass
M.importlib=types.SimpleNamespace(util=types.SimpleNamespace(spec_from_file_location=lambda *a:types.SimpleNamespace(loader=L()),module_from_spec=lambda s:GB))
days=pd.DatetimeIndex(['2026-12-18','2026-12-21','2026-12-22']).tz_localize('America/New_York')
def ret(k):
    if k in M.IDX: return -.01
    if k in M.SEC: return .02 if list(M.SEC).index(k)<4 else -.02
    return .01 if int(k[1:])<30 else -.005 if int(k[1:])<50 else -.02
calls={}
class T:
    def __init__(s,k): s.k=k; calls[k]=calls.get(k,0)+1
    def bad(s):      # 하루 늦은 응답을 주는 경우
        return {'지수가 두 번 늦음':s.k in M.IDX and calls[s.k]<3,'지수가 계속 늦음':s.k in M.IDX,'^GSPC만 늦음(^SPX로 대신)':s.k=='^GSPC','종목 10개가 계속 늦음':s.k[0]=='T' and int(s.k[1:])<10,'지수 날짜만 늦고 일봉은 있음':s.k in M.IDX}.get(MODE,False)
    def history(s,**k): return pd.DataFrame({'Close':[90,100,100*(1+ret(s.k)) if MODE in('일봉까지 있음','지수 날짜만 늦고 일봉은 있음') else None]},index=days)
    @property
    def history_metadata(s):
        t=pd.Timestamp('2026-12-21 16:00' if s.bad() else '2026-12-22 16:00',tz='America/New_York')
        return {'regularMarketTime':int(t.timestamp()) if MODE=='시각이 숫자' else t,'regularMarketPrice':100 if s.bad() else 100*(1+ret(s.k))}
M.yf=types.SimpleNamespace(Ticker=T); M.time=types.SimpleNamespace(sleep=lambda x:None)
for MODE in ('시각이 Timestamp','시각이 숫자','일봉까지 있음','지수가 두 번 늦음','지수 날짜만 늦고 일봉은 있음','^GSPC만 늦음(^SPX로 대신)'):
    calls.clear(); d=M.spread('2026-12-22'); assert (d['date'],d['index'],d['n'],d['up'],d['beat'],d['sectors_up'])==('2026-12-22',-1.0,100,30.0,50.0,4),(MODE,d); print('통과',MODE)
for MODE in ('지수가 계속 늦음','종목 10개가 계속 늦음'):
    calls.clear()
    try: M.spread('2026-12-22')
    except RuntimeError as e: assert max(calls.values())==4; print('통과',MODE,'→ 숫자를 내지 않음:',e)
    else: raise SystemExit('실패: '+MODE)
print('모두 통과')
