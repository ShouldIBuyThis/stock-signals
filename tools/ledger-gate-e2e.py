#!/usr/bin/env python3
"""원장 연속성 관문의 끝단 시험 — 실제 야후 응답으로 main.main()을 돌려 본다(연구·검증용, 저장소 밖 복사본에서만).

  normal        그대로 실행 → 끝까지 가야 하고, 관문이 멈추면 안 된다
  drop          미장 전 종목 응답에서 '직전 거래일' 봉을 지운다(2026-12-23 사고 재현) → 원장에 쓰기 전에 멈춰야 한다
  drop:KO,WMT   그 종목만 지운다 → 그 종목만 직전 값 유지, 나머지는 정상 기록

저장소 안에서는 돌지 않는다(.git 이 있으면 거부) — signals.json·history/ 를 실제로 쓰기 때문이다.
lab-quick 에서: rm -rf /tmp/e2e && mkdir /tmp/e2e && git archive HEAD | tar -x -C /tmp/e2e && cd /tmp/e2e && python tools/ledger-gate-e2e.py drop
"""
import os, sys, json, hashlib
if os.path.exists(".git"):
    sys.exit("저장소 안에서는 실행하지 않음 — 복사본에서 돌릴 것")
mode = sys.argv[1] if len(sys.argv) > 1 else "normal"
os.environ["RUN_SCOPE"] = "us"; os.environ["FORCE_RESNAP"] = "false"
sys.path.insert(0, os.getcwd())
import main as M

only = set(mode.split(":", 1)[1].split(",")) if mode.startswith("drop:") else None
exp = M.latest_closed_us_session()
sess = [M._session_str(x) for x in M._US_CAL.sessions_in_range(M.pd.Timestamp(exp) - M.pd.Timedelta(days=10), M.pd.Timestamp(exp))]
DROP = sess[-2]
print(f"E2E mode={mode} expected={exp} drop_day={DROP}")
before = json.load(open("signals.json"))
bh = hashlib.sha256(open("signals.json", "rb").read()).hexdigest()[:12]
dropped = set()
if mode != "normal":
    _T = M.yf.Ticker
    class T:
        def __init__(self, tk, *a, **k):
            self._t, self._tk = _T(tk, *a, **k), str(tk)
        def history(self, *a, **k):
            df = self._t.history(*a, **k)
            tk = self._tk
            hit = (not M.is_kr_ticker(tk)) and not tk.endswith(".HK") and (only is None or tk in only)
            if hit and k.get("interval", "1d") == "1d" and df is not None and len(df) > 3:
                keep = [d.strftime("%Y-%m-%d") != DROP for d in df.index]
                if not all(keep):
                    dropped.add(tk); df = df[keep]
            return df
        def __getattr__(self, n):
            return getattr(self._t, n)
    M.yf.Ticker = T
try:
    M.main()
    done = "끝까지 실행됨"
except RuntimeError as e:
    done = "멈춤: " + str(e)[:400]
except SystemExit as e:
    done = f"종료 코드 {e.code}"
ah = hashlib.sha256(open("signals.json", "rb").read()).hexdigest()[:12]
print(f"E2E 결과 [{mode}] {done}")
print(f"E2E 봉을 지운 종목 {len(dropped)}개 · signals.json {'그대로' if ah == bh else '바뀜'} ({bh}→{ah})")
if ah != bh:
    after = json.load(open("signals.json")); gs = after.get("generation_status") or {}
    print("E2E generation_status", json.dumps({k: gs.get(k) for k in ("scope", "carried_after_fetch_error", "carried_incomplete_bars", "ledger_warnings")}, ensure_ascii=False)[:900])
    F = after["hist_fields"]; iD, iP, iC = F.index("date"), F.index("price"), F.index("change_1d")
    old = {r["ticker"]: r for r in before["stocks"]}
    grew = chg = same = 0; ex = []
    for r in after["stocks"]:
        if M.is_kr_ticker(r["ticker"]) or r["ticker"] not in old: continue
        a, b = old[r["ticker"]]["hist"], r["hist"]
        if b[-1][iD] != a[-1][iD]: grew += 1
        elif (b[-1][iP], b[-1][iC]) != (a[-1][iP], a[-1][iC]):
            chg += 1
            if len(ex) < 4: ex.append((r["ticker"], a[-1][iP], a[-1][iC], b[-1][iP], b[-1][iC]))
        else: same += 1
    print(f"E2E 미장 마지막 원장 행: 새 날짜 {grew} · 같은 날 값 다름 {chg} · 그대로 {same} {ex}")
    st = [(r["ticker"], r.get("data_status"), r.get("last_date")) for r in after["stocks"] if str(r.get("data_status") or "").startswith("carried_incomplete")]
    print("E2E carried_incomplete_bars 행", st[:6])
