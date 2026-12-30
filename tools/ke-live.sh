#!/bin/bash
# 국장 실적 예정일 — 실제 야후 응답으로 한 번 확인(읽기 전용 · 갱신 때와 같은 yfinance 판)
set -e; pip install -q yfinance==1.5.2 pandas numpy exchange_calendars 2>&1 | tail -1; python3 tools/test-kr-earnings.py | tail -1
PYTHONDONTWRITEBYTECODE=1 python3 - <<'P'
import json,sys,time; sys.path.insert(0,'.'); import main as M; from datetime import datetime
d=json.load(open('signals.json',encoding='utf-8')); t=time.time(); e,f,s=M.fetch_kr_earnings(datetime.now(M._KST),[x['ticker'] for x in d['stocks']])
nm={x['ticker']:x['name'] for x in d['stocks']}; print('걸린 시간',round(time.time()-t,1),'초',s,'실패',f)
for k,v in sorted(e.items(),key=lambda x:x[1]['date']): print('@',v['date'],nm[k],k,'예상' if v['estimated'] else '확정','보류',v['hold_dates'][0],'~',v['hold_dates'][-1],'다시',v['release_session'])
P
