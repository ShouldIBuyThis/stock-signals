#!/usr/bin/env python3
"""옵션·경제 탭 자료 — 일일 옵션 수급 추적 · 실물경제 추적(LEVEL 4) · 지정학 · 교차 분석 · 검증
2026-12-15 (원호스트 허락 요청). 원장이 아니다(backtest/ 연구 자료).

지키는 것
  · 화면 판정(evaluate)·매수/매도·기존 테마 점수·전체순위·과거 승률·원장(signals.json hist, history/)을 바꾸지 않는다.
    기존 테마 순위는 index.html의 themeRowsAt()을 하네스로 그대로 읽는다(tools/econ-tech.js, 재구현 없음).
  · 순위는 전부 '관찰 순위'다. 검증(아래 validate)을 통과하기 전에는 상승 확률·예측 점수라고 부르지 않는다.
  · 숫자를 지어내지 않는다. 못 받은 자료는 '수집 불가'·'준비 중'·'누적 중'으로 남긴다.
  · 미국·한국 순위는 따로 낸다. 국내 상장 ETF를 미국 테마 입력에 넣지 않는다.
  · 공개 출처만, 키 없이. 요청 헤더는 일반 브라우저 문자열뿐(프로젝트명·개인 정보 없음).
  · 각 부분은 독립 실행 — 하나가 실패해도 나머지 결과는 쓴다. 기존 가격·기술 갱신(update.yml)과는 다른 워크플로우다.
저장
  backtest/option_daily.json      일일 옵션 수급(오늘 스냅샷·변화·순위)
  backtest/alternative_data.json  실물경제·대체자료·지정학(지표·테마 점수·순위·출처 상태)
  backtest/cross_analysis.json    기술×옵션×실물경제 교차 순위·시각화 자료·검증 결과
  backtest/option_history/YYYY/MM/YYYY-MM-DD.json   거래일별 옵션 스냅샷(요약 필드만 · 원시 옵션 체인은 저장 안 함 · 연·월 폴더)
  backtest/economic_history/<지표>.json     관측일·최초 수집일·개정일을 따로 적은 지표 이력(실시간 검증용)
  backtest/econ_rank_history.json  순위 이력(전일·전주 대비 순위 변화)
사용: python tools/econ-daily.py --repo . --out DIR [--parts options,econ,geo,cross] [--force] [--selftest]
  --selftest 는 네트워크 없이 합성 자료로 코드 경로만 점검한다(synthetic=true, 저장소에 올리지 않는다).
"""
import argparse, importlib.util, json, math, os, re, subprocess, sys, threading, time, traceback, warnings
import datetime as dt
from concurrent.futures import ThreadPoolExecutor, as_completed
from zoneinfo import ZoneInfo
import numpy as np, pandas as pd
from scipy import stats as sst

warnings.filterwarnings("ignore")
pd.set_option("mode.chained_assignment", None)
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import econ_sources as ES

_spec = importlib.util.spec_from_file_location("opexstudy", os.path.join(HERE, "opex-study.py"))
OX = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(OX)            # 옵션 역산·그릭스·체인 정리·통계 함수 재사용(같은 계산을 두 번 짜지 않는다)
_spec = importlib.util.spec_from_file_location("theme_env", os.path.join(HERE, "theme-env.py"))
TE = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(TE)            # 표시 전용 '테마별 경제 환경'이 더 쓰는 계열 이름표(G17X·PXX)와 저장 함수 — 순위·점수 계산과 무관
SIDE = {}                                # 이미 받은 파일에서 더 꺼낸 값(새 요청 없음) → theme_side.json

ET = ZoneInfo("America/New_York")
T0 = time.time()
ERR = []                                 # 부분 실패 기록(화면에 그대로 노출)
NO_GDELT = False                         # 누락분 보완 실행(--supplement): 뉴스 보도량은 요청하지 않고 쌓아 둔 자료만 쓴다

def log(*a):
    print(f"[{time.time() - T0:6.0f}s]", *a, flush=True)

def rnd(x, d=2):
    try:
        if x is None or not np.isfinite(float(x)):
            return None
        return round(float(x), d)
    except Exception:
        return None

def fail(part, e):
    msg = f"{type(e).__name__}: {str(e)[:200]}"
    ERR.append({"part": part, "error": msg})
    log("  ✗", part, msg)
    if os.environ.get("ECON_DEBUG"):
        traceback.print_exc()

def jload(p, default=None):
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default

def jsave(p, obj):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False, default=_jdef)

def _jdef(o):
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (np.floating,)):
        return rnd(o, 6)
    if isinstance(o, (pd.Timestamp, dt.date)):
        return str(o)[:10]
    if isinstance(o, np.bool_):
        return bool(o)
    raise TypeError(type(o))

def clean(o):
    """JSON에 NaN·inf가 들어가지 않게 재귀 정리(allow_nan=False로 저장)."""
    if isinstance(o, dict):
        return {str(k): clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if isinstance(o, (float, np.floating)):
        return None if not np.isfinite(o) else float(o)
    if isinstance(o, (np.integer,)):
        return int(o)
    return o

def now_et():
    return dt.datetime.now(ET)

# ───────────────────────── 거래일 ─────────────────────────
def nyse_cal():
    import exchange_calendars as xc
    return xc.get_calendar("XNYS", start="2014-01-01", end="2031-12-31")

def last_complete_session(cal, now=None):
    """정규장 마감(조기 폐장 포함) + 20분이 지난 마지막 거래일. 서머타임은 거래소 달력이 UTC로 처리한다."""
    now = now or now_et()
    ss = cal.sessions
    ss = pd.DatetimeIndex(ss.tz_localize(None) if ss.tz is not None else ss)
    today = pd.Timestamp(now.date())
    done = ss[ss <= today]
    if len(done) and done[-1] == today:
        close = cal.session_close(today).tz_convert(ET)
        if now < close + pd.Timedelta(minutes=20):
            done = done[:-1]
    return done[-1], ss

# ───────────────────────── 테마·종목 ─────────────────────────
THEMES = OX.THEMES
TH = {t["key"]: t for t in THEMES}
INDEX_OPT = ["SPY", "QQQ", "IWM", "DIA"]
SAFE_OPT = ["GLD", "SLV", "TLT", "USO"]
# 지정학·안전자산·원자재·운임(야후 공개 시세 — 사이트 기존 가격 출처와 같다)
MACRO_PX = ["^VIX", "^VXN", "^RVX", "^GVZ", "^OVX", "^TNX", "^IRX", "DX-Y.NYB", "UUP", "CL=F", "NG=F", "GC=F", "SI=F", "HG=F",
            "TLT", "IEF", "HYG", "LQD", "GLD", "SLV", "GDX", "FXY", "FXF", "IBIT", "URA", "BDRY", "JETS", "XLE", "USO",
            "KRW=X", "069500.KS", "XLU", "XLP", "XLV", "ITA"]

def theme_reps(repo):
    """대표 종목 = 네 마녀 분석(opex-core)의 시가총액 상위 3 — 없으면 정의 순서 앞 3."""
    core = jload(os.path.join(repo, "backtest", "opex-core.json"), {}) or {}
    top = {t["key"]: t.get("top") or [] for t in core.get("themes", [])}
    site = {f["key"]: (f.get("site_cat"), f.get("site_rank_after")) for f in core.get("final", [])}
    out = {}
    for t in THEMES:
        r = [x for x in top.get(t["key"], []) if x] or t["stocks"][:3]
        out[t["key"]] = r[:3]
    return out, site

def opt_universe(reps):
    m = {}
    for t in THEMES:
        tk = ([t["etf"][0]] if t["etf"] else []) + reps[t["key"]]
        m[t["key"]] = list(dict.fromkeys(tk))
    allt = sorted(set(sum(m.values(), [])) | set(INDEX_OPT) | set(SAFE_OPT))
    return m, allt

def price_universe():
    s = set(MACRO_PX) | set(OX.BENCH)
    for t in THEMES:
        s |= set(t["etf"]) | set(t["stocks"])
    return sorted(s)

def closes(px):
    return pd.DataFrame({t: d["Close"] for t, d in px.items() if "Close" in d}).sort_index()

def _index(C, etfs, stocks, since="2016-06-30"):
    """가격 지수: 상장 이력이 긴 ETF가 있으면 ETF, 없으면 구성 종목 동일가중(현재 종목 소급 — 생존 편향)."""
    for e in etfs:
        if e in C and C[e].first_valid_index() is not None and C[e].first_valid_index() <= pd.Timestamp(since):
            return C[e].dropna(), f"ETF:{e}"
    mem = [m for m in stocks if m in C]
    if len(mem) < 2:
        for e in etfs:
            if e in C:
                return C[e].dropna(), f"ETF:{e}(짧은 이력)"
        return None, "자료 없음"
    R = pd.concat({m: C[m].dropna().pct_change() for m in mem}, axis=1)   # 종목마다 자기 거래일 기준(날짜 합집합의 휴장일 공백 무시)
    r = R.mean(axis=1, skipna=True)
    r = r[R.notna().sum(axis=1) >= 2]
    return (1 + r.fillna(0)).cumprod(), f"동일가중 {len(mem)}종목(생존 편향)"

def theme_index(C, key):
    return _index(C, TH[key]["etf"], TH[key]["stocks"])

def ai_since(repo, C, asof):
    """표시 전용 — AI 종합 분석(v2)이 실제 운영에서 마지막으로 고른 테마의 선정 이후 수익률. 고른 적이 없으면 None.
    고르는 일은 하지 않는다: 주간 전진 기록(liquidity-forward.json)에 적힌 픽을 읽기만 한다.
    계산은 그 기록의 채점(tools/liquidity-research.py forward_update)과 같다 — 선정일 다음 거래일 종가 진입, 최대 h거래일, 왕복 비용 차감,
    테마 지수는 연구 파일에 적힌 방식(ETF 또는 구성 종목 동일가중) 그대로."""
    bt = os.path.join(repo, "backtest")
    es = [e for e in (jload(os.path.join(bt, "liquidity-forward.json"), {}) or {}).get("entries", [])
          if e.get("mkt") == "us" and e.get("fam") == "composite2" and e.get("picks")]
    if not es:
        return None
    e = max(es, key=lambda x: x["signal"])
    R = jload(os.path.join(bt, "liquidity-research.json"), {}) or {}
    how = {t["key"]: t.get("how") or "" for t in R["markets"]["us"]["themes"]}
    cost = float(R["meta"]["cost_pct"]["us"]) / 100
    B = C["SPY"].dropna().loc[:asof]
    after = B.index[B.index > pd.Timestamp(e["signal"])]
    o = {"signal": e["signal"], "h": e["h"], "entry": None, "asof": None, "n": None, "done": False, "ret": None, "bench": None, "cost": cost * 100,
         "picks": [{"key": k, "ret": None} for k in e["picks"]]}
    if not len(after):
        return o                                                     # 아직 진입 전(선정일 다음 거래일 종가를 기다리는 중)
    n = min(len(after) - 1, int(e["h"]))
    d0, d1 = after[0], after[n]
    o.update(entry=str(d0.date()), asof=str(d1.date()), n=n, done=n >= int(e["h"]), bench=rnd((B[d1] / B[d0] - 1) * 100, 2))
    for x in o["picks"]:
        m = re.match(r"ETF:([^(]+)", how.get(x["key"], ""))
        s = C[m.group(1)].dropna() if m and m.group(1) in C else None if m or x["key"] not in TH else _index(C, [], TH[x["key"]]["stocks"])[0]
        if s is None:
            continue
        s = s.reindex(B.index).ffill(limit=3)
        if np.isfinite(s[d0]) and np.isfinite(s[d1]):
            x["ret"] = rnd((s[d1] / s[d0] - 1 - cost) * 100, 2)
    r = [x["ret"] for x in o["picks"]]
    o["ret"] = rnd(sum(r) / len(r), 2) if None not in r else None    # 하나라도 가격이 없으면 평균을 만들지 않는다
    return o

def theme_year(C, asof):
    """테마별 S&P500 대비 초과수익률(표시 전용): 20·60·120·250거래일 차이(%p)와 250거래일 테마 수익률(%). 순위·점수에는 쓰지 않는다."""
    if C is None or "SPY" not in C or not asof:
        return None
    spy = C["SPY"].dropna().loc[:asof]
    if len(spy) < 251:
        return None
    ch = lambda s, n: (s.iloc[-1] / s.iloc[-n - 1] - 1) * 100
    out = {"from": str(spy.index[-251].date()), "to": str(spy.index[-1].date()), "n": 250, "spy": round(float(ch(spy, 250)), 1), "th": {}}
    for k in TH:
        s, _ = theme_index(C, k)
        s = s.loc[:asof].dropna() if s is not None else None
        if s is None or len(s) < 251 or s.index[-1] != spy.index[-1]:
            continue
        out["th"][k] = [round(float(ch(s, n) - ch(spy, n)), 1) for n in (20, 60, 120, 250)] + [round(float(ch(s, 250)), 1)]
    return out


# ═════════════════════════ 1. 일일 옵션 수급 추적 ═════════════════════════
SNAP_F = ["spot", "oi_call", "oi_put", "vol_call", "vol_put", "pcr_oi", "pcr_vol", "gexA_adv", "gexB_adv", "gexD_adv", "dexA_adv",
          "flipA", "flipA_gap", "call_wall", "call_wall_gap", "put_wall", "put_wall_gap", "max_pain_gap", "iv30", "iv90", "rv20",
          "iv_rv", "skew30", "t0_share", "notional", "greeks_ok", "iv_cov", "mid_share", "n_ctr", "n_stale", "n_ivbad", "n_exp"]
OI_BASED = {"oi_call", "oi_put", "pcr_oi", "gexA_adv", "dexA_adv", "flip_gap", "cw_gap", "pw_gap", "t0_share", "oi"}

def pick_expiries(exps, asof, monthlies, max_dte=120, near=10, cap=12):
    """10일 이내 만기 전부 + 120일 이내 월물(셋째 금요일). 매일 같은 규칙이라 날짜 간 비교가 된다."""
    out = [e for e in exps if 0 <= (e - asof).days <= max_dte and ((e - asof).days <= near or e in monthlies)]
    return sorted(set(out))[:cap]

# 옵션 받기 자동 복구(2027-01-01 사용자 요청). 2026-12-31: 야후 접속 토큰 요청이 429로 막힌 뒤 159종목이 모두 빈 응답으로 왔는데, 기다리지 않고 0건을 성공으로 저장했다.
# yfinance는 막혔을 때의 오류 문구를 토큰 자리에 남긴다 — 그것이 빈 응답의 원인인지는 재현되지 않았다(2027-01-01 실제 시험). 그래서 둘 다 대비한다: 점점 길게 기다리고, 토큰도 새로 받는다.
OPT_WAIT = (60, 180, 420, 900)           # 다시 받기 전 대기(초) — 갈수록 길게
OPT_MIN = 0.5                            # 이 비율에 못 미치면 실패로 보고 직전 정상 자료를 둔다
OPT_GAP = 3600                           # 실패한 뒤 다음 실행이 다시 시도하기까지 최소 간격(초)

class OptionsFail(RuntimeError):
    """옵션 자료를 새 자료로 인정할 수 없다. why = limit(요청 과다) · empty(빈 응답) · few(절반 미만) · open(다음 장이 열림)"""
    def __init__(self, why, text, n_ok=0, n=0):
        super().__init__(text)
        self.why, self.n_ok, self.n = why, n_ok, n

def rate_limited(e):
    s = f"{type(e).__name__} {e}"
    return any(x in s for x in ("429", "Too Many Requests", "RateLimit", "Rate limited"))

def fresh_token():
    """야후 접속 토큰을 버려 다음 요청에서 새로 받게 한다."""
    try:
        from yfinance.data import YfData
        d = YfData()
        with d._cookie_lock:
            d._crumb = d._cookie = None
    except Exception as e:
        log(f"  토큰 비우기 건너뜀 {type(e).__name__}")

def fetch_chains(tickers, asof, monthlies, budget=2700, waits=OPT_WAIT, make=None, sleep=time.sleep):
    if make is None:
        import yfinance as yf
        make = yf.Ticker
    out, miss, why, t0, lock = {}, {}, {}, time.time(), threading.Lock()
    run = {"bad": 0}                     # 잇달아 막힌 종목 수 — 많아지면 그 회차는 멈추고 기다린다

    def blocked(t, kind):
        with lock:
            run["bad"] += 1
        return t, None, kind, None

    def one(t):
        if time.time() - t0 > budget:
            return t, None, "시간 제한", None
        if run["bad"] >= 10:
            return t, None, "요청 과다로 멈춤", None
        try:
            tk = make(t)
            exps = [pd.Timestamp(e) for e in tk.options]
        except Exception as e:
            return blocked(t, "요청 과다(429)") if rate_limited(e) else (t, None, f"만기 목록 실패: {str(e)[:60]}", None)
        if not exps:
            return blocked(t, "빈 응답")
        sel = pick_expiries(exps, asof, set(monthlies))
        mm = [m for m in monthlies if 0 < (m - asof).days <= 120 and m not in exps]
        ch = {}
        for e in sel:
            for att in range(3):
                try:
                    oc = tk.option_chain(e.strftime("%Y-%m-%d"))
                    cols = [x for x in ("strike", "openInterest", "volume", "impliedVolatility", "bid", "ask", "lastPrice", "lastTradeDate") if x in oc.calls.columns]
                    if len(oc.calls) + len(oc.puts):
                        ch[e] = (oc.calls[cols].copy(), oc.puts[cols].copy())
                    break
                except Exception as x:
                    if rate_limited(x):          # 만기 일부만 받은 종목은 어제와 비교할 수 없으므로 통째로 다시 받는다
                        return blocked(t, "요청 과다(429)")
                    sleep(1.5 * (att + 1))
            sleep(0.12)
        if ch:
            with lock:
                run["bad"] = 0
        return t, ch, None, mm

    for n in range(len(waits) + 1):
        left = [t for t in tickers if t not in out]
        if n:
            w = waits[n - 1]
            if not left or time.time() - t0 + w > budget:
                break
            log(f"  옵션 다시 받기 {n}/{len(waits)} — {len(left)}종목 · {w}초 기다림({why.get(left[0])})")
            sleep(w)
            fresh_token()
            run["bad"] = 0
        with ThreadPoolExecutor(4 if not n else 2) as ex:
            for f in as_completed([ex.submit(one, t) for t in left]):
                t, ch, err, mm = f.result()
                if ch:
                    out[t] = ch
                    miss[t] = [str(x.date()) for x in (mm or [])]
                    why.pop(t, None)
                else:
                    why[t] = err or "체인 없음"
        few = len(tickers) - len(out)
        if not few or (n and few <= len(tickers) * 0.1 and not any("429" in x or "멈춤" in x for x in why.values())):
            break                        # 다 받았거나, 한 번 더 물어도 몇 종목만 비어 있으면 그 종목 문제다
    return out, [[t, why[t]] for t in tickers if t in why], miss

def options_ok(n_ok, n, failed):
    """새 자료로 인정할 수 없으면 OptionsFail — 0건·절반 미만은 성공이 아니다."""
    if n_ok >= max(1, math.ceil(n * OPT_MIN)):
        return
    lim = any("429" in str(x[1]) or "멈춤" in str(x[1]) for x in failed)
    why = "limit" if lim else ("few" if n_ok else "empty")
    raise OptionsFail(why, f"옵션 {n_ok}/{n}종목만 받음 · {(failed or [['', '']])[0][1]}", n_ok, n)

def md(d):
    return f"{int(str(d)[5:7])}.{int(str(d)[8:10])}"

def keep_options(repo, session, e):
    """직전 정상 옵션 자료를 그대로 두고, 어느 날 갱신이 왜 실패했는지만 적는다. 기준일(meta.session)은 바꾸지 않아 다음 실행이 다시 받는다."""
    prev = jload(os.path.join(repo, "backtest", "option_daily.json"), None)
    if not prev or not (prev.get("meta") or {}).get("session"):
        return None
    m, old = prev["meta"], (prev["meta"].get("fail") or {})
    why = getattr(e, "why", "error")
    m["fail"] = {"session": session, "why": why, "n_ok": getattr(e, "n_ok", 0), "n": getattr(e, "n", 0),
                 "tries": (old.get("tries") or 0) + 1 if old.get("session") == session else 1,
                 "at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    txt = {"limit": "야후 요청 한도", "empty": "빈 응답", "few": "받은 종목 부족", "open": "다음 장이 열림"}.get(why, "수집 오류")
    m["stale"] = f"{md(session)} 갱신 실패({txt}) — {md(m['session'])} 자료를 보여 줘요"
    return prev

def recover_state(prev_opt, prev_cx, asof, now=None):
    """'' 처음 도는 날 · 'recover' 옵션만 빠져 있어 다시 받을 차례 · 'wait' 방금 실패해 아직 이르다."""
    m = prev_opt.get("meta") or {}
    if not m.get("session") or m["session"] >= asof or prev_cx.get("asof") != asof or (m.get("fail") or {}).get("session") != asof:
        return ""
    try:
        at = dt.datetime.strptime(m["fail"]["at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
        return "wait" if ((now or dt.datetime.now(dt.timezone.utc)) - at).total_seconds() < OPT_GAP else "recover"
    except Exception:
        return "recover"

def quote_quality(chains, S, asof, r):
    """현재가 ±20% 계약만 센다: 호가 사용·체결가 사용·둘 다 없음(장외 호가 공백/오래된 체결)·IV 역산 실패·비정상 IV."""
    n = n_mid = n_last = n_stale = n_bad = 0
    for e, (c, p) in chains.items():
        Ty = max((e - asof).days, 1) / 365
        for d, call in ((c, True), (p, False)):
            if not len(d):
                continue
            g = OX.clean_chain(d, S, Ty, r, call, asof)
            band = (g["strike"] > S * 0.8) & (g["strike"] < S * 1.2)
            bid, ask, last = (pd.to_numeric(g[c_], errors="coerce") for c_ in ("bid", "ask", "lastPrice"))
            q = (bid > 0) & (ask > 0) & (ask >= bid) & ((ask - bid) <= 0.25 * (ask + bid))
            fresh = pd.Series(True, index=g.index)
            if "lastTradeDate" in g:
                ltd = pd.to_datetime(g["lastTradeDate"], errors="coerce", utc=True)
                fresh = (ltd.dt.tz_convert("America/New_York").dt.tz_localize(None).dt.normalize() >= asof).fillna(False)
            has_px = q | (fresh & (last > 0))
            n += int(band.sum())
            n_mid += int((band & (g["src"] == "mid")).sum())
            n_last += int((band & (g["src"] == "last")).sum())
            n_stale += int((band & ~has_px).sum())
            n_bad += int((band & has_px & (g["iv"].isna() | (g["iv"] > 3) | (g["iv"] < 0.03))).sum())
    return dict(n_ctr=n, mid_share=rnd(n_mid / (n_mid + n_last), 3) if (n_mid + n_last) else None, n_stale=n_stale, n_ivbad=n_bad)

def iv_at(term, days):
    """기간구조(만기별 ATM IV)에서 분산-시간 선형 보간. 범위 밖으로 늘리지 않는다."""
    pts = sorted((d, v) for _, d, v in (term or []) if v is not None and d and d > 0)
    if not pts:
        return None
    if days <= pts[0][0]:
        return pts[0][1] if pts[0][0] <= days * 1.6 else None
    if days >= pts[-1][0]:
        return pts[-1][1] if pts[-1][0] >= days * 0.6 else None
    for (d1, v1), (d2, v2) in zip(pts, pts[1:]):
        if d1 <= days <= d2:
            w1, w2 = (v1 / 100) ** 2 * d1, (v2 / 100) ** 2 * d2
            w = w1 + (w2 - w1) * (days - d1) / max(d2 - d1, 1)
            return math.sqrt(max(w, 0) / days) * 100
    return None

def zmap(vals, minn=6):
    v = pd.Series({k: x for k, x in vals.items() if x is not None and np.isfinite(x)}, dtype=float)
    if len(v) < minn:
        return {}
    med = v.median()
    sd = (v - med).abs().median() * 1.4826
    sd = sd if sd > 0 else v.std()
    return ((v - med) / sd).clip(-3, 3).to_dict() if sd and sd > 0 else {}

def composite(rows, comps, need=2):
    zs = {f: zmap({k: (r or {}).get(f) for k, r in rows.items()}) for f, _, _ in comps}
    out = {}
    for k, r in rows.items():
        parts = [(sg * zs[f][k], f, lab) for f, sg, lab in comps if k in zs[f]]
        if len(parts) >= need:
            out[k] = (float(np.mean([p[0] for p in parts])), sorted(parts, reverse=True))
    return out

STRONG = [("pcr_oi", -1, "풋/콜 미결제 비율 낮음"), ("pcr_vol", -1, "풋/콜 거래량 비율 낮음"),
          ("gexA_adv", 1, "양(+)감마 — 시나리오 A"), ("flip_gap", -1, "현재가가 감마 전환 가격 위")]
VOLRISK = [("iv30", 1, "30일 내재변동성 높음"), ("gexA_adv", -1, "음(−)감마 — 시나리오 A"),
           ("skew30", 1, "풋 스큐 가파름"), ("t0_share", 1, "근월물 미결제 쏠림")]
FMT = {"pcr_oi": ("PCR(OI)", "{:.2f}"), "pcr_vol": ("PCR(거래량)", "{:.2f}"), "gexA_adv": ("감마/거래대금", "{:+.1f}%"),
       "flip_gap": ("감마 전환까지", "{:+.1f}%"), "iv30": ("IV30", "{:.1f}%"), "skew30": ("스큐", "{:+.1f}%p"),
       "t0_share": ("근월물 비중", "{:.0f}%"), "flip_sig": ("일간 변동폭 대비", "{:.1f}배")}

def fmtv(f, v):
    if v is None:
        return "—"
    lab, fm = FMT.get(f, (f, "{:.2f}"))
    try:
        return f"{lab} {fm.format(v)}"
    except Exception:
        return f"{lab} {v}"

def theme_opt_rows(m, per):
    rows = {}
    for key, tks in m.items():
        R = [per[t] for t in tks if t in per]
        if not R:
            rows[key] = None
            continue
        tot = lambda f: float(sum((x.get(f) or 0) for x in R))
        oc, op, vc, vp = tot("oi_call"), tot("oi_put"), tot("vol_call"), tot("vol_put")
        G = [x for x in R if x.get("greeks_ok") and x.get("gexA") is not None and x.get("adv")]
        adv = sum(x["adv"] for x in G)
        w = lambda x: x.get("notional") or 0

        def wm(f, rr=R):
            a = [(x[f], w(x)) for x in rr if x.get(f) is not None and w(x) > 0]
            return sum(v * k for v, k in a) / sum(k for _, k in a) if a else None
        o = dict(n=len(R), n_need=len(tks), n_g=len(G), tickers=[x["ticker"] for x in R],
                 pcr_oi=op / oc if oc else None, pcr_vol=vp / vc if vc else None,
                 gexA_adv=sum(x["gexA"] for x in G) / adv * 100 if adv else None,
                 dexA_adv=sum((x.get("dexA") or 0) for x in G) / adv * 100 if adv else None,
                 flip_gap=wm("flipA_gap", G), cw_gap=wm("call_wall_gap"), pw_gap=wm("put_wall_gap"),
                 iv30=wm("iv30"), rv20=wm("rv20"), skew30=wm("skew30"), t0_share=wm("t0_share"),
                 oi=oc + op, vol=vc + vp, vol_oi=(vc + vp) / (oc + op) if oc + op else None,
                 mid_share=wm("mid_share"), notional=sum(w(x) for x in R))
        o["iv_rv"] = o["iv30"] - o["rv20"] if o["iv30"] is not None and o["rv20"] is not None else None
        o["flip_sig"] = (abs(o["flip_gap"]) / (o["rv20"] / math.sqrt(252))) if (o["flip_gap"] is not None and o["rv20"]) else None
        flags = []
        if o["n"] < o["n_need"]:
            flags.append(f"옵션 자료 {o['n']}/{o['n_need']}종목")
        if o["n_g"] < o["n"]:
            flags.append("감마 산출 불가 종목 있음(IV 표면 부족)")
        if o["mid_share"] is not None and o["mid_share"] < 0.5:
            flags.append("호가 대신 체결가 비중 높음(장외 호가 공백)")
        o["flags"] = flags
        o["q"] = "높음" if (o["n"] == o["n_need"] and o["n_g"] == o["n"] and (o["mid_share"] or 0) >= 0.5) else ("보통" if o["n_g"] else "낮음")
        rows[key] = o
    return rows

def opt_history_files(repo):
    """backtest/option_history의 거래일 파일 경로를 날짜순으로. 2026-12-16부터 YYYY/MM/YYYY-MM-DD.json(연·월 폴더)에 쓴다
    (용량 2단계 — 한 폴더에 몇 년치가 쌓이지 않게). 예전 평평한 경로도 같이 읽는다."""
    d = os.path.join(repo, "backtest", "option_history")
    fs = []
    if os.path.isdir(d):
        for r, _, names in os.walk(d):
            fs += [os.path.join(r, f) for f in names if f.endswith(".json") and re.match(r"\d{4}-\d{2}-\d{2}\.json$", f)]
    return sorted(fs, key=os.path.basename)

def opt_history_path(base, day):
    """day(YYYY-MM-DD) 스냅샷의 저장 경로 — base/option_history/YYYY/MM/YYYY-MM-DD.json"""
    return os.path.join(base, "option_history", day[:4], day[5:7], f"{day}.json")

def load_opt_history(repo, before):
    out = []
    for p in opt_history_files(repo):
        if os.path.basename(p)[:10] < before:
            j = jload(p)
            if j and j.get("th"):
                out.append(j)
    return out

def prev_snap(hist, k, cur_oi=None):
    if cur_oi is None:
        return hist[-k] if len(hist) >= k else None
    by = {}
    for h in hist:
        if (h.get("oi_asof") or "") < cur_oi:
            by[h["oi_asof"]] = h
    hs = [by[x] for x in sorted(by)]
    return hs[-k] if len(hs) >= k else None

def rank_rows(scores, rows, names, reps, prev_rank, fresh, valfmt, reverse=True, why=None, top=10):
    keys = sorted(scores, key=lambda k: scores[k], reverse=reverse)
    out = []
    for i, k in enumerate(keys, 1):
        r = rows.get(k) or {}
        out.append({"key": k, "name": names[k], "rank": i, "prev": prev_rank.get(k), "val": rnd(scores[k], 2),
                    "why": (why(k) if why else []), "rep": reps.get(k, []), "q": r.get("q"), "flags": r.get("flags", []),
                    "fresh": fresh, "vals": {f: rnd(r.get(f), 2) for f in ("pcr_oi", "pcr_vol", "gexA_adv", "flip_gap", "flip_sig", "iv30", "rv20", "skew30", "t0_share")}})
    return {"rows": out, "top": top}

def run_options(repo, px, asof, sess_all, rank_hist, reps, synthetic=False):
    names = {t["key"]: t["name"] for t in THEMES}
    m, tickers = opt_universe(reps)
    C = closes(px)
    spot, adv, rv = {}, {}, {}
    for t in tickers:
        if t in px and len(px[t]) > 25:
            d = px[t].loc[:asof]
            spot[t] = float(d["Close"].iloc[-1])
            adv[t] = float((d["Close"] * d["Volume"]).tail(20).mean()) if "Volume" in d else None
            lr = np.log(d["Close"]).diff().dropna()
            rv[t] = float(lr.tail(20).std() * math.sqrt(252)) if len(lr) > 20 else None
    exps = [e for e, q, tf in OX.expirations(sess_all[(sess_all >= asof - pd.Timedelta(days=5)) & (sess_all <= asof + pd.Timedelta(days=200))])]
    monthlies = [e for e in exps if e > asof]
    target = monthlies[0] if monthlies else asof + pd.Timedelta(days=30)
    try:
        r = float(C["^IRX"].loc[:asof].dropna().iloc[-1]) / 100
    except Exception:
        r = 0.04
    now = now_et()
    today = pd.Timestamp(now.date())
    prev_sess = sess_all[sess_all < asof][-1]
    oi_asof = prev_sess if today == asof else asof
    intraday = bool(today in set(sess_all) and asof < today and now.time() >= dt.time(9, 30))
    log(f"옵션 {len(tickers)}종목 · 기준 {asof.date()} · OI {oi_asof.date()} · 근월물 {target.date()}")
    if synthetic:
        chains, failed = OX.fetch_options([t for t in tickers if t in spot], target, spot, synthetic=True)
        miss = {}
    else:
        if intraday:
            raise OptionsFail("open", "다음 장이 열려 지난 거래일 마감 옵션을 받을 수 없음", 0, len(tickers))
        chains, failed, miss = fetch_chains([t for t in tickers if t in spot], asof, monthlies)
    per = {}
    for t, ch in chains.items():
        try:
            S = spot[t]
            res = OX.options_analysis(t, ch, S, target, asof, r, adv.get(t), None, rv.get(t))
            res.update(quote_quality(ch, S, asof, r))
            res["iv30"] = rnd(iv_at(res.get("term"), 30), 1)
            res["iv90"] = rnd(iv_at(res.get("term"), 90), 1)
            res["adv"] = adv.get(t)
            res["miss_monthly"] = miss.get(t, [])
            res.pop("prof", None)
            res.pop("strikes", None)
            per[t] = res
        except Exception as e:
            failed.append([t, f"계산 실패: {str(e)[:60]}"])
    log(f"  옵션 계산 {len(per)}종목 · 실패 {len(failed)}")
    if not synthetic:
        options_ok(len(per), len(tickers), failed)
    rows = theme_opt_rows(m, per)
    ok = {k: v for k, v in rows.items() if v}
    hist = load_opt_history(repo, str(asof.date()))
    p1, p5, p20 = prev_snap(hist, 1), prev_snap(hist, 5), prev_snap(hist, 20)
    q1 = prev_snap(hist, 1, str(oi_asof.date()))
    strong = composite(ok, STRONG)
    volr = composite(ok, VOLRISK)
    for k, o in ok.items():
        o["strong"] = strong.get(k, (None,))[0]
        o["volrisk"] = volr.get(k, (None,))[0]
        ch = {}
        for lab, ps in (("1", p1), ("5", p5), ("20", p20)):
            th = (ps or {}).get("th", {}).get(k)
            if not th:
                continue
            for f in ("strong", "volrisk", "pcr_vol", "iv30", "rv20", "skew30"):
                if o.get(f) is not None and th.get(f) is not None:
                    ch.setdefault(lab, {})[f] = rnd(o[f] - th[f], 3)
        th = (q1 or {}).get("th", {}).get(k)
        if th:
            for f in ("pcr_oi", "gexA_adv", "flip_gap", "oi", "t0_share", "cw_gap", "pw_gap"):
                if o.get(f) is not None and th.get(f) is not None:
                    ch.setdefault("oi1", {})[f] = rnd((o[f] / th[f] - 1) * 100 if f == "oi" and th[f] else o[f] - th[f], 3)
        o["chg"] = ch
    prev = rank_hist.get("opt", {})
    pk = sorted(k for k in prev if k < str(asof.date()))
    prank = {lst: {key: i + 1 for i, key in enumerate(prev[pk[-1]].get(lst, []))} for lst in ("strong", "improve", "worsen", "volrisk", "flip")} if pk else {}
    fresh = f"가격·거래량·IV {asof.date()} · 미결제약정 {oi_asof.date()}"
    why = lambda parts_of: (lambda k: [f"{lab} ({fmtv(f, ok[k].get(f))})" for z, f, lab in parts_of[k][1][:2] if z > 0])
    rank = {}
    rank["strong"] = dict(title="옵션 수급 강세", unit="점(표준점수 평균)", status="ok" if strong else "산출 불가",
                          **rank_rows({k: v[0] for k, v in strong.items()}, ok, names, reps, prank.get("strong", {}), fresh, None, why=why(strong)))
    rank["volrisk"] = dict(title="변동성 위험", unit="점(표준점수 평균)", status="ok" if volr else "산출 불가",
                           **rank_rows({k: v[0] for k, v in volr.items()}, ok, names, reps, prank.get("volrisk", {}), fresh, None, why=why(volr)))
    fl = {k: o["flip_sig"] for k, o in ok.items() if o.get("flip_sig") is not None}
    rank["flip"] = dict(title="감마 전환 가격 접근", unit="일간 변동폭 대비 거리(배, 작을수록 가까움)", status="ok" if fl else "산출 불가",
                        **rank_rows(fl, ok, names, reps, prank.get("flip", {}), fresh, None, reverse=False,
                                    why=lambda k: [f"전환가까지 {ok[k]['flip_gap']:+.1f}% · 20일 실현변동성 {ok[k]['rv20']:.0f}%"]))
    d1 = {k: o["chg"]["1"]["strong"] for k, o in ok.items() if o.get("chg", {}).get("1", {}).get("strong") is not None}
    for lst, rev, title in (("improve", True, "옵션 수급 개선"), ("worsen", False, "옵션 수급 악화")):
        if d1:
            rank[lst] = dict(title=title, unit="강세 점수 전일 대비 변화", status="ok",
                             **rank_rows(d1, ok, names, reps, prank.get(lst, {}), fresh, None, reverse=rev,
                                         why=lambda k: [f"강세 점수 {ok[k]['chg']['1']['strong']:+.2f}" + (f" · 5일 {ok[k]['chg']['5']['strong']:+.2f}" if ok[k]['chg'].get('5', {}).get('strong') is not None else "")]))
        else:
            rank[lst] = dict(title=title, status="누적 중", rows=[], top=10,
                             note=f"전 거래일 스냅샷이 아직 없다(누적 {len(hist) + 1}일째). 다음 미국 거래일 갱신부터 산출한다.")
    for v in rank.values():
        v["na"] = [names[k] for k in m if k not in {r["key"] for r in v.get("rows", [])}]
    idx = {}
    VI = {"SPY": "^VIX", "QQQ": "^VXN", "IWM": "^RVX", "GLD": "^GVZ"}
    for t in INDEX_OPT + SAFE_OPT:
        if t in per:
            x = {f: per[t].get(f) for f in SNAP_F + ["exp_target", "top_strikes", "max_pain", "next_exp", "miss_monthly"]}
            vi = VI.get(t)
            if vi and vi in C:
                s = C[vi].loc[:asof].dropna().tail(252)
                if len(s) > 60:
                    x["vix"] = rnd(s.iloc[-1], 2)
                    x["vix_name"] = vi
                    x["vix_pctl"] = rnd((s < s.iloc[-1]).mean() * 100, 0)
            idx[t] = x
    snap = {"session": str(asof.date()), "oi_asof": str(oi_asof.date()), "fetched_et": now.strftime("%Y-%m-%d %H:%M ET"),
            "front_exp": str(target.date()), "fields": SNAP_F,
            "t": {t: [rnd(per[t].get(f), 4) if not isinstance(per[t].get(f), bool) else per[t].get(f) for f in SNAP_F] for t in per},
            "th": {k: {f: rnd(o.get(f), 4) for f in ("strong", "volrisk", "pcr_oi", "pcr_vol", "gexA_adv", "flip_gap", "cw_gap", "pw_gap",
                                                      "iv30", "rv20", "skew30", "t0_share", "oi", "vol")} for k, o in ok.items()}}
    nq = sum(per[t].get("n_ctr") or 0 for t in per)
    meta = {"session": str(asof.date()), "oi_asof": str(oi_asof.date()), "fetched_et": snap["fetched_et"], "intraday": intraday,
            "front_exp": str(target.date()), "rule": "10일 이내 만기 전부 + 120일 이내 월물(최대 12개)", "r_free": rnd(r, 4),
            "n_tickers": len(tickers), "n_ok": len(per), "failed": failed[:40], "history_days": len(hist) + 1,
            "quality": {"contracts": nq, "stale": sum(per[t].get("n_stale") or 0 for t in per), "ivbad": sum(per[t].get("n_ivbad") or 0 for t in per),
                        "mid_share": rnd(np.mean([per[t]["mid_share"] for t in per if per[t].get("mid_share") is not None]), 3) if per else None,
                        "greeks_fail": sorted(t for t in per if not per[t].get("greeks_ok")),
                        "missing_monthly": {t: v for t, v in miss.items() if v}},
            "notes": ["미결제약정(OI)은 OCC가 장 마감 뒤 집계해 다음 날 아침 공개한다 — 장 마감 직후 수집분의 OI는 전 거래일 기준이다(가격·거래량·IV보다 하루 늦다).",
                      "IV는 야후 표시값이 아니라 옵션 가격(호가 중간값, 없으면 그 거래일 체결가)에서 블랙-숄즈로 역산한다. 호가 폭이 중간값의 50%를 넘으면 버린다.",
                      "장외 시간에는 호가가 비어 체결가를 쓴다(체결 시각이 제각각 — 스큐가 기울 수 있다). 그 거래일 체결이 없는 계약은 뺀다(오래된 체결).",
                      "감마·델타 노출은 딜러 포지션 가정(시나리오 A: 딜러 콜 매수·풋 매도)에 따른 추정이다. 실제 딜러 포지션은 공개 자료로 확정할 수 없다.",
                      "콜 거래량 증가를 매수 우위로 해석하지 않는다 — 공개 자료로는 매수·매도 주체를 구분할 수 없다.",
                      "모든 옵션 순위는 서술형 관찰 순위다. 과거 옵션 이력이 쌓여 검증되기 전에는 상승 확률이 아니다."]}
    out = {"meta": meta, "index": idx, "themes": {k: {**{f: rnd(o.get(f), 3) for f in ("pcr_oi", "pcr_vol", "gexA_adv", "dexA_adv", "flip_gap", "flip_sig",
                                                                                     "cw_gap", "pw_gap", "iv30", "rv20", "iv_rv", "skew30", "t0_share", "vol_oi",
                                                                                     "mid_share", "strong", "volrisk")},
                                                     "oi": int(o["oi"]), "vol": int(o["vol"]), "n": o["n"], "n_need": o["n_need"], "n_g": o["n_g"],
                                                     "tickers": o["tickers"], "flags": o["flags"], "q": o["q"], "chg": o["chg"], "name": names[k], "rep": reps[k]}
                                                 for k, o in ok.items()},
           "tickers": {t: {f: (rnd(per[t].get(f), 3) if not isinstance(per[t].get(f), (bool, list, str)) else per[t].get(f))
                           for f in SNAP_F + ["top_strikes", "exp_target", "iv_src", "miss_monthly"]} for t in per},
           "rank": rank, "label": "서술형 관찰 순위 — 상승 확률 아님 · 예측력 미확인(옵션 이력 누적 중)"}
    rank_hist.setdefault("opt", {})[str(asof.date())] = {lst: [r_["key"] for r_ in v.get("rows", [])] for lst, v in rank.items()}
    return out, snap

# ═════════════════════════ 2. 실물경제 추적기(LEVEL 4) ═════════════════════════
# 출처 — 이용 조건은 각 기관 안내문 기준(재배포는 파생 수치·출처 표기 범위). 원자료 파일을 저장소에 다시 올리지 않는다.
SRC = {
    "census": dict(org="미국 인구조사국(Census Bureau)", name="신규주택 착공·허가·판매, 민간 건설지출, 소매판매", url="https://www.census.gov/economic-indicators/",
                   terms="미국 연방정부 공공 자료 — 출처 표기 후 재사용 가능"),
    "freddie": dict(org="Freddie Mac", name="PMMS 30년 고정 모기지 금리(주간)", url="https://www.freddiemac.com/pmms", terms="출처 표기 조건 공개 자료"),
    "realtor": dict(org="Realtor.com 리서치", name="전국 주택 매물 수·중위 호가(월간)", url="https://www.realtor.com/research/data/", terms="출처 표기 조건 공개 자료"),
    "eia": dict(org="미국 에너지정보청(EIA)", name="원유·천연가스 재고·생산·현물가격", url="https://www.eia.gov/petroleum/data.php", terms="미국 연방정부 공공 자료 — 출처 표기 후 재사용 가능"),
    "fed": dict(org="미국 연준(Federal Reserve) G.17", name="산업생산 지수(업종별, 계절조정)", url="https://www.federalreserve.gov/releases/g17/", terms="미국 연방정부 공공 자료 — 출처 표기 후 재사용 가능"),
    "bls": dict(org="미국 노동통계국(BLS) 공개 API v1", name="업종별 고용·구인, 소비자물가", url="https://www.bls.gov/developers/", terms="미국 연방정부 공공 자료 — 키 없는 v1은 하루 요청 수 제한"),
    "nyfed": dict(org="뉴욕 연은", name="글로벌 공급망 압력지수(GSCPI)", url="https://www.newyorkfed.org/research/policy/gscpi", terms="출처 표기 조건 공개 자료"),
    "gpr": dict(org="Caldara·Iacoviello", name="지정학적 위험 지수(GPR, 일간·월간)", url="https://www.matteoiacoviello.com/gpr.htm", terms="연구용 공개 자료 — 출처(논문) 표기"),
    "portwatch": dict(org="IMF PortWatch", name="해협·운하 일별 통과 선박", url="https://portwatch.imf.org/", terms="IMF 공개 자료 — 출처 표기"),
    "gdelt": dict(org="GDELT Project", name="공개 뉴스 보도량(제재·분쟁·공급 차질 키워드)", url="https://www.gdeltproject.org/", terms="공개 자료 — 출처 표기, 기사 본문은 저장하지 않음"),
    "customs": dict(org="관세청 수출입무역통계(공공데이터포털)", name="한국 품목별(HS) 월간 수출입 금액·중량", url="https://www.data.go.kr/data/15100475/openapi.do",
                    terms="공공데이터 — 출처 표기. 무료 서비스 키 필요(GitHub 비밀값 DATA_GO_KR_KEY로만 사용)"),
    "eurostat": dict(org="유럽통계청(Eurostat Comext)", name="EU가 한국에서 사 간 품목별(HS) 월간 금액 — 표시 전용", url="https://ec.europa.eu/eurostat/web/international-trade-in-goods/database",
                     terms="출처(Eurostat)와 가공 사실을 적으면 무료로 재사용 가능 — EU가 집계한 값만 사용"),
    "nrc": dict(org="미국 원자력규제위원회(NRC)", name="원전 일별 출력(최근 365일)", url="https://www.nrc.gov/reading-rm/doc-collections/event-status/reactor-status/",
                terms="미국 연방정부 공공 자료"),
    "jobs": dict(org="기업 공개 채용 게시판(Greenhouse·Lever 공개 API)", name="상장사 채용 공고 수(직무별)", url="https://developers.greenhouse.io/job-board.html", terms="공개 게시판 API — 공고 수만 집계, 본문 저장 안 함"),
    "tsa": dict(org="미국 교통안전청(TSA)", name="공항 검색대 통과 인원(일간)", url="https://www.tsa.gov/travel/passenger-volumes", terms="미국 연방정부 공공 자료"),
    "yahoo": dict(org="야후 파이낸스(사이트 기존 가격 출처)", name="원자재·환율·운임 ETF·변동성 지수 시세", url="https://finance.yahoo.com/", terms="사이트 기존 가격 수집 경로와 동일 — 점수에는 쓰지 않고 표시만"),
}
BLOCKED = [  # 시도했지만 키 없이·약관 안에서 못 받는 것 — 화면에 그대로 적는다(지어내지 않는다)
    dict(name="FRED(세인트루이스 연은)", why="GitHub 실행 서버에서 응답 없음(시간 초과) — 무료 키를 써도 같은 서버라 보류", alt="인구조사국·연준 원 파일로 대체"),
    dict(name="인구조사국 API(EITS)", why="키 요구(Missing Key)", alt="인구조사국 공개 엑셀 파일로 대체(주택·건설·소매)"),
    dict(name="UN Comtrade", why="라이선스가 자동 내려받기·재배포·공표를 제한(comtradeplus.un.org/LicenseAgreement) — 공개 사이트 게시 보류", alt="관세청 API(무료 키) 경로로 대체"),
    dict(name="관세청 수출입무역통계(data.go.kr)", why="무료 서비스 키 필요(SERVICE_KEY_IS_NULL) — 키가 GitHub 비밀값에 들어오면 자동으로 수집 시작", alt="키 등록 전까지 한국 수출 지표는 '키 필요·준비 중' · 그동안은 EU가 한국에서 사 간 금액(유럽통계청)만 따로 표시"),
    dict(name="NRC 원전 출력 일일 보고", src="nrc", why="옛 주소는 2026 개편으로 이동, 새 주소도 GitHub 실행 서버에 자주 403(접근 거부) — 우회하지 않고 하루 한 번만 시도", alt="연준 G.17 원자력·전력 생산지수로 대체"),
    dict(name="Redfin 데이터 센터", why="접근 거부(403)", alt="Realtor.com 매물 자료"),
    dict(name="펜타곤 피자 지수(PizzINT·Pentagon Pizza Alert·pentagon.pizza)", why="문서화된 공개 API·재사용 허락 없음 + 원자료가 구글 지도 혼잡도(구글 약관이 추출·재배포 금지) — 주문량 자료도 아님",
         alt="재무부 DTS 국방부 일일 현금 지출(⑦·지정학 카드) · GPR · GDELT 보도량"),
    dict(name="IMF PortWatch 항만별 자료", why="원자료 680MB — 매일 받기에 과함, 질의 API는 사용량 한도 초과가 잦음", alt="해협·운하 통과 자료만 사용"),
    dict(name="해외 마트 재고·품절·할인", why="허가된 공개 상품 API 없음(크롤링은 약관 위반)", alt="미국 소매판매 공식 통계 + 한국 K-푸드·K-뷰티 수출(관세청 · 키 등록 시)"),
    dict(name="위성사진(Copernicus Sentinel·NASA)", why="계정·키 필요 + 생산·가동률 추정은 검증 전 금지", alt="방법론만 정리(준비 중)"),
]

def I(id, name, src, unit, tf, kind, cl, th, lag, cat="industry", sub=None, mkt="us", note=None, how="mean"):
    return dict(id=id, name=name, src=src, unit=unit, tf=tf, kind=kind, cl=cl, th=th, lag=lag, cat=cat, sub=sub, mkt=mkt, note=note, how=how)

KIND = {"export": "수출", "prod": "생산", "hire": "채용·고용", "capex": "설비투자·건설", "demand": "수요", "sales": "판매",
        "supply": "재고·공급", "finance": "금융", "price": "가격"}
TFNAME = {"yoy": "전년 대비", "yoy3": "3개월 평균 전년 대비", "dev5y": "5년 같은 달 평균 대비", "diff3": "3개월 변화(%p)", "diff12": "전년 같은 달 대비 변화", "lvl": "수준"}

REG = [
    # 주택
    I("us_starts", "주택 착공(연율)", "census", "천 호", "yoy3", "prod", "housing_act", {"homebuilder": 1, "industrials": 0.2}, 20, sub="주택"),
    I("us_permits", "건축 허가(연율)", "census", "천 건", "yoy3", "capex", "housing_act", {"homebuilder": 1}, 20, sub="주택"),
    I("us_newsales", "신규주택 판매(월간·계절조정 전)", "census", "천 호", "yoy3", "sales", "housing_act", {"homebuilder": 1}, 28, sub="주택"),
    I("us_forsale", "신규주택 판매 대기 재고(계절조정 전)", "census", "천 호", "yoy", "supply", "housing_inv", {"homebuilder": -0.5}, 28, sub="주택", how="last"),
    I("us_supply", "신규주택 재고 개월수(계절조정 전)", "census", "개월", "diff12", "supply", "housing_inv", {"homebuilder": -0.5}, 28, sub="주택", how="last"),
    I("us_mortgage", "30년 모기지 금리", "freddie", "%", "diff3", "finance", "rates", {"homebuilder": -1, "reit": -0.5, "fintech": -0.3}, 3, sub="주택"),
    I("us_listings", "기존주택 매물 수(Realtor.com)", "realtor", "건", "yoy", "supply", "housing_inv", {"homebuilder": -0.3}, 10, sub="주택", how="last"),
    I("us_c30_res", "민간 주거용 건설지출(연율)", "census", "백만 달러", "yoy3", "capex", "housing_act", {"homebuilder": 0.7}, 35, sub="주택"),
    # 건설·설비투자
    I("us_c30_dc", "데이터센터 건설지출(연율)", "census", "백만 달러", "yoy3", "capex", "dc_capex",
      {"datacenter": 1, "ai_infra": 0.7, "grid": 0.5, "utilities": 0.3, "optical": 0.3, "network": 0.3}, 35, sub="전력·데이터센터"),
    I("us_c30_mfg", "제조업 공장 건설지출(연율)", "census", "백만 달러", "yoy3", "capex", "mfg_capex", {"industrials": 0.5, "semi_equip": 0.3, "robotics": 0.3}, 35, sub="산업·설비"),
    I("us_c30_power", "전력 시설 건설지출(연율)", "census", "백만 달러", "yoy3", "capex", "power_capex", {"grid": 1, "utilities": 0.5, "solar": 0.3, "ess": 0.3}, 35, sub="전력·데이터센터"),
    # 산업생산(연준 G.17)
    I("us_ip_semi", "반도체·전자부품 생산", "fed", "지수", "yoy3", "prod", "semi_prod", {"ai_semi": 1, "semi_equip": 0.5, "hbm": 0.5}, 20, sub="반도체"),
    I("us_ip_comp", "컴퓨터·주변기기 생산", "fed", "지수", "yoy3", "prod", "hw_prod", {"ai_infra": 0.7, "bigtech": 0.2}, 20, sub="반도체"),
    I("us_ip_def", "방산·우주 장비 생산", "fed", "지수", "yoy3", "prod", "def_prod", {"defense": 1, "space": 0.5, "drone": 0.5}, 20, sub="조선·방산"),
    I("us_ip_autos", "자동차 생산", "fed", "지수", "yoy3", "prod", "auto_prod", {"autonomous": 0.3, "discretionary": 0.3}, 20, sub="산업·설비"),
    I("us_ip_power", "발전량(전력 생산지수)", "fed", "지수", "yoy3", "demand", "power_dem", {"utilities": 1, "grid": 0.5, "nuclear": 0.3, "datacenter": 0.3}, 20, sub="전력·데이터센터"),
    I("us_ip_nuclear", "원자력 발전 생산", "fed", "지수", "yoy3", "prod", "nuc_prod", {"nuclear": 0.7, "uranium": 0.7, "smr": 0.3}, 20, sub="원전"),
    I("us_ip_crude", "원유 생산(산업생산)", "fed", "지수", "yoy3", "prod", "oil_prod", {"oil": 0.5}, 20, sub="에너지"),
    I("us_ip_gas", "천연가스·NGL 생산", "fed", "지수", "yoy3", "prod", "oil_prod", {"oil": 0.3}, 20, sub="에너지"),
    I("us_ip_gold", "금·은 광산 생산", "fed", "지수", "yoy3", "prod", "metal_prod", {"gold": 0.5, "silver": 0.5}, 20, sub="산업·설비"),
    I("us_ip_copper", "구리·니켈·아연 광산 생산", "fed", "지수", "yoy3", "prod", "metal_prod2", {"copper": 0.7, "critical_min": 0.3}, 20, sub="산업·설비"),
    I("us_ip_pharma", "의약품 생산", "fed", "지수", "yoy3", "prod", "pharma_prod", {"healthcare": 0.5, "biotech": 0.3, "obesity": 0.3}, 20, sub="소비"),
    I("us_ip_bizeq", "기업 설비(장비) 생산", "fed", "지수", "yoy3", "capex", "bizeq", {"industrials": 0.7, "robotics": 0.5}, 20, sub="산업·설비"),
    I("us_ip_eleq", "전기장비 생산", "fed", "지수", "yoy3", "prod", "elec_eq", {"grid": 0.7, "ess": 0.3}, 20, sub="전력·데이터센터"),
    I("us_ip_total", "산업생산 전체", "fed", "지수", "yoy3", "prod", "macro", {"industrials": 0.3, "smallcap": 0.5, "financials": 0.2}, 20, sub="산업·설비"),
    # 에너지(EIA)
    I("us_crude_stk", "원유 재고(전략비축 제외)", "eia", "천 배럴", "dev5y", "supply", "oil_inv", {"oil": -0.5}, 7, sub="에너지"),
    I("us_ng_stor", "천연가스 저장량", "eia", "Bcf", "dev5y", "supply", "oil_inv", {"oil": -0.3}, 7, sub="에너지"),
    I("us_crude_prod", "원유 생산(주간)", "eia", "천 배럴/일", "yoy3", "prod", "oil_prod", {"oil": 0.5}, 7, sub="에너지"),
    I("us_nuc_util", "원전 평균 출력(NRC, 일별)", "nrc", "%", "yoy", "prod", "nuc_prod", {"nuclear": 0.5, "uranium": 0.3}, 3, sub="원전"),
    I("us_wti", "WTI 현물 가격", "eia", "$/배럴", "yoy", "price", "oil_px", {"oil": 1}, 3, sub="에너지"),
    I("us_hh", "헨리허브 천연가스 현물", "eia", "$/MMBtu", "yoy", "price", "oil_px", {"oil": 0.3}, 3, sub="에너지"),
    # 소비(소매판매 — 실질은 소비자물가로 나눈 값)
    I("us_retail", "소매판매(실질)", "census", "백만 달러(물가 조정)", "yoy3", "sales", "retail", {"discretionary": 1, "staples": 0.3, "fintech": 0.3}, 20, cat="retail", sub="소비"),
    I("us_ret_nonstore", "온라인 소매판매", "census", "백만 달러", "yoy3", "sales", "retail_online", {"bigtech": 0.3, "discretionary": 0.3}, 20, cat="retail", sub="소비"),
    I("us_ret_food", "식음료 소매판매", "census", "백만 달러", "yoy3", "sales", "retail_staples", {"staples": 0.7}, 20, cat="retail", sub="소비"),
    I("us_ret_health", "건강·개인용품 소매판매", "census", "백만 달러", "yoy3", "sales", "retail_staples", {"staples": 0.3, "healthcare": 0.2}, 20, cat="retail", sub="소비"),
    I("us_ret_autos", "자동차·부품 판매", "census", "백만 달러", "yoy3", "sales", "retail_autos", {"discretionary": 0.3, "autonomous": 0.2}, 20, cat="retail", sub="소비"),
    I("us_ret_building", "건자재·정원용품 판매", "census", "백만 달러", "yoy3", "sales", "retail_home", {"homebuilder": 0.3, "discretionary": 0.3}, 20, cat="retail", sub="소비"),
    # 고용(BLS)
    I("us_emp_semi", "반도체 제조 고용", "bls", "천 명", "yoy3", "hire", "semi_hire", {"ai_semi": 0.5, "semi_equip": 0.5}, 10, cat="hiring", sub="반도체"),
    I("us_emp_aero", "항공우주 제조 고용", "bls", "천 명", "yoy3", "hire", "def_hire", {"defense": 0.5, "space": 0.5}, 10, cat="hiring", sub="조선·방산"),
    I("us_emp_power", "전력 발전·송배전 고용", "bls", "천 명", "yoy3", "hire", "power_hire", {"utilities": 0.5, "grid": 0.3, "nuclear": 0.2}, 10, cat="hiring", sub="전력·데이터센터"),
    I("us_emp_oilgas", "석유·가스 채굴 고용", "bls", "천 명", "yoy3", "hire", "oil_hire", {"oil": 0.5}, 10, cat="hiring", sub="에너지"),
    I("us_emp_resbuild", "주거용 건축 고용", "bls", "천 명", "yoy3", "hire", "housing_hire", {"homebuilder": 0.7}, 10, cat="hiring", sub="주택"),
    I("us_emp_csd", "컴퓨터 시스템 설계 고용", "bls", "천 명", "yoy3", "hire", "sw_hire", {"software": 0.5, "cyber": 0.3, "bigtech": 0.2}, 10, cat="hiring", sub="산업·설비"),
    I("us_emp_autos", "자동차·부품 제조 고용", "bls", "천 명", "yoy3", "hire", "auto_hire", {"autonomous": 0.2}, 10, cat="hiring", sub="산업·설비"),
    I("us_emp_fin", "금융·보험 고용", "bls", "천 명", "yoy3", "hire", "fin_hire", {"financials": 0.3, "fintech": 0.2}, 10, cat="hiring", sub="금융"),
    I("us_jolts_mfg", "제조업 구인 건수(JOLTS)", "bls", "천 건", "yoy3", "hire", "mfg_hire", {"industrials": 0.3, "robotics": 0.2}, 40, cat="hiring", sub="산업·설비"),
]
G17 = {"us_ip_semi": "G3344", "us_ip_comp": "G3341", "us_ip_def": "B52300", "us_ip_autos": "G3361", "us_ip_power": "G22111",
       "us_ip_nuclear": "N221113", "us_ip_crude": "G21112", "us_ip_gas": "G21113", "us_ip_gold": "G21222", "us_ip_copper": "G21223",
       "us_ip_pharma": "G3254", "us_ip_bizeq": "B52100", "us_ip_eleq": "G335", "us_ip_total": "B50001"}
BLS = {"us_emp_semi": "CES3133440001", "us_emp_aero": "CES3133640001", "us_emp_power": "CES4422110001", "us_emp_oilgas": "CES1021100001",
       "us_emp_resbuild": "CES2023610001", "us_emp_csd": "CES6054150001", "us_emp_autos": "CES3133600101", "us_emp_fin": "CES5552000001",
       "us_jolts_mfg": "JTS300000000000000JOL", "_cpi": "CUSR0000SA0"}
# 한국 수출(관세청 품목별 수출입실적, HS 품목) — 금액(달러)·순중량(kg)을 따로 받아 '금액 vs 물량'을 나눈다. 근무일 = 한국거래소 개장일(근사).
# HS 품목 수출은 '품목 통계'다 — 특정 기업·업종 실적으로 바꿔 부르지 않는다(화면에도 '품목 기준 추정'으로 표시).
KR_HS = [("8542", "반도체(집적회로)", {"kr:반도체": 1, "kr:반도체 장비": 0.5, "hbm": 0.5, "ai_semi": 0.3}),
         ("8541", "반도체 소자·LED·태양전지", {"kr:전자부품": 0.5}), ("8532", "콘덴서(MLCC 등)", {"kr:전자부품": 1}),
         ("8507", "2차전지", {"kr:2차전지·배터리": 1, "ess": 0.3}), ("8703", "승용차", {"kr:자동차·로봇": 1}),
         ("8708", "자동차 부품", {"kr:자동차·로봇": 0.5}), ("8504", "변압기·전력변환기", {"kr:전력기기·원전": 1, "grid": 0.5}),
         ("8544", "전선·케이블(광케이블 포함)", {"kr:전력기기·원전": 0.5, "grid": 0.2}), ("8401", "원자로·부품", {"kr:전력기기·원전": 0.3}),
         ("2710", "석유제품", {"kr:정유": 1}), ("72", "철강", {"kr:철강·금속": 1}), ("3002", "바이오의약품(백신·혈액제제 등)", {"kr:바이오": 1}),
         ("8901", "선박(조선)", {}), ("93", "무기·탄약(방산)", {"defense": 0.2}), ("3304", "화장품(K-뷰티)", {}),
         ("1902", "면류(라면 등, K-푸드)", {}), ("2103", "소스·조미료(K-푸드)", {}), ("2106", "조제 식료품(K-푸드)", {}), ("9001", "광섬유·광학 부품", {})]
KR_IMP = [("8486", "반도체 제조장비 수입(국내 설비투자 대리)", {"kr:반도체 장비": 1, "semi_equip": 0.3})]
for hs, nm, th in KR_HS:
    REG.append(I(f"kr_x_{hs}", f"{nm} 수출(근무일당)", "customs", "달러/근무일", "yoy3", "export", f"kr_{hs}", th, 60, cat="trade", sub="한국 수출", mkt="kr"))
for hs, nm, th in KR_IMP:
    REG.append(I(f"kr_m_{hs}", nm, "customs", "달러/근무일", "yoy3", "capex", f"kr_m_{hs}", th, 60, cat="trade", sub="한국 수입", mkt="kr"))
REGI = {r["id"]: r for r in REG}
KR_THEMES = ["반도체", "반도체 장비", "2차전지·배터리", "자동차·로봇", "전력기기·원전", "정유", "철강·금속", "바이오", "전자부품",
             "해운", "항공", "인터넷·소프트웨어", "은행·증권·보험", "통신", "지주회사", "영화·엔터"]
JOB_BOARDS = [("greenhouse", "rocketlab", "RKLB", "space"), ("greenhouse", "astspacemobile", "ASTS", "space"), ("greenhouse", "planetlabs", "PL", "space"),
              ("greenhouse", "coreweave", "CRWV", "ai_infra"), ("greenhouse", "asteralabs", "ALAB", "ai_semi"), ("greenhouse", "oklo", "OKLO", "smr"),
              ("greenhouse", "ionq", "IONQ", "quantum"), ("greenhouse", "archer56", "ACHR", "drone"), ("greenhouse", "cloudflare", "NET", "cyber"),
              ("greenhouse", "datadog", "DDOG", "software"), ("greenhouse", "mongodb", "MDB", "software"), ("greenhouse", "robinhood", "HOOD", "fintech"),
              ("greenhouse", "coinbase", "COIN", "crypto"), ("greenhouse", "sofi", "SOFI", "fintech"), ("greenhouse", "affirm", "AFRM", "fintech"),
              ("greenhouse", "toast", "TOST", "fintech"), ("lever", "palantir", "PLTR", "software")]
JOB_CAT = [("prod", "생산·제조", r"manufactur|production|assembl|technician|machinist|weld|operator|quality|fabricat|plant|factory|supply chain|procure|logistic"),
           ("fac", "시설·건설", r"facilit|construction|electrician|data ?cent|hvac|site (lead|manager|engineer)|real estate|critical environment"),
           ("rnd", "연구개발·엔지니어", r"engineer|scientist|research|r&d|firmware|hardware|physicist|chemist|architect|developer")]

def to_monthly(s, how="mean"):
    s = s.dropna()
    if not len(s):
        return s
    g = s.groupby(s.index.to_period("M"))
    m = g.mean() if how == "mean" else g.last()
    m.index = m.index.to_timestamp()
    return m.asfreq("MS")

def transform(m, tf):
    if tf == "yoy":
        return (m / m.shift(12) - 1) * 100
    if tf == "yoy3":
        a = m.rolling(3).mean()
        return (a / a.shift(12) - 1) * 100
    if tf == "diff3":
        return m - m.shift(3)
    if tf == "diff12":                   # 계절조정 전 자료는 같은 달끼리 비교해야 계절성이 빠진다(재고 개월수 등)
        return m - m.shift(12)
    if tf == "dev5y":
        out = {}
        for d, v in m.dropna().items():
            pv = [m.get(pd.Timestamp(d.year - k, d.month, 1)) for k in range(1, 6)]
            pv = [x for x in pv if x is not None and np.isfinite(x)]
            if len(pv) >= 3:
                out[d] = (v / np.mean(pv) - 1) * 100
        return pd.Series(out, dtype=float)
    return m

def rz(x, win=60, minn=24):
    """이동 로버스트 z(중앙값·MAD, 그 시점까지 자료만) — 이상치에 덜 흔들린다. ±3에서 자른다."""
    x = x.dropna()

    def f(a):
        med = np.median(a)
        sd = np.median(np.abs(a - med)) * 1.4826
        sd = sd if sd > 1e-9 else np.std(a)
        return (a[-1] - med) / sd if sd > 1e-9 else 0.0
    return x.rolling(win, min_periods=minn).apply(f, raw=True).clip(-3, 3)

def usual(t, win=60, minn=24):
    """평소 범위(표시 전용): 최근 5년 가운데 값, 흩어진 정도의 절반만큼 아래·위, 10년 가운데 값(10년이 다 있을 때만). rz와 같은 중앙값·MAD."""
    x = t.dropna()
    a = x.iloc[-win:]
    if len(a) < minn:
        return None
    md = float(a.median())
    sd = float((a - md).abs().median() * 1.4826)
    sd = sd if sd > 1e-9 else float(np.std(a.values))
    r = lambda v: round(v, 2) + 0.0
    return [r(md), r(md - .5 * sd), r(md + .5 * sd)] + ([r(float(x.iloc[-2 * win:].median()))] if len(x) >= 2 * win else [])


NORM5 = ("us_crude_stk", "us_ng_stor", "us_crude_prod")
GPR_C = ("USA", "CHN", "TWN", "KOR", "JPN", "RUS", "UKR", "ISR", "SAU", "TUR", "IND", "DEU")
def norm5(s):
    """평년 비교(표시 전용) — 마지막 주와 같은 때(±3일)의 지난 5년 값으로 평균·최소·최대. 5년이 다 있어야 낸다."""
    last, v = s.index[-1], []
    for n in range(1, 6):
        t = last - pd.DateOffset(years=n)
        w = s[(s.index >= t - pd.Timedelta(days=3)) & (s.index <= t + pd.Timedelta(days=3))]
        if not len(w):
            return None
        v.append(float(w.iloc[int(np.argmin(np.abs((w.index - t).days)))]))
    return {"last": str(last.date()), "v": rnd(s.iloc[-1], 1), "avg": rnd(np.mean(v), 1), "min": rnd(min(v), 1), "max": rnd(max(v), 1), "y": [last.year - 5, last.year - 1]}

def vintage_update(repo, out_dir, iid, s, meta, today, flags=None):
    """관측일별 [현재값, 최초 수집일, 최초값, 개정일들]. 저장소 이력 위에 덧붙이고 값이 바뀌면 개정일만 추가한다."""
    p_in = os.path.join(repo, "backtest", "economic_history", f"{iid}.json")
    st = jload(p_in, None) or {"id": iid, "tracking_since": today, "obs": {}}
    st.update({k: v for k, v in meta.items() if k in ("src", "unit", "name", "daily")})
    obs = st["obs"]
    cut = today[:10] if meta.get("daily") else today[:7]
    bad = [k for k in obs if k > cut]       # 관측일이 오늘 뒤인 칸은 있을 수 없다(2026-12-15 건설지출 'Dec-99'→2099 해석 오류로 들어간 것 정리)
    for k in bad:
        del obs[k]
    if bad:
        st.setdefault("purged_future", []).append({"date": today, "n": len(bad), "range": [min(bad), max(bad)]})
    for d, v in s.items():
        if d < pd.Timestamp("2005-01-01") or not np.isfinite(v):
            continue
        if d.strftime("%Y-%m-%d" if meta.get("daily") else "%Y-%m") > cut:
            continue
        k = d.strftime("%Y-%m-%d") if meta.get("daily") else d.strftime("%Y-%m")     # 일·주 단위 자료는 날짜, 월 자료는 월로 키를 잡는다
        v = float(v)
        if k not in obs:
            obs[k] = [v, today, v, []]
        elif abs(obs[k][0] - v) > 1e-9 * max(1.0, abs(v)):
            obs[k][0] = v
            if today not in obs[k][3]:
                obs[k][3].append(today)
    if flags:
        st["flags"] = flags
    jsave(os.path.join(out_dir, "economic_history", f"{iid}.json"), st)
    idx = pd.to_datetime(list(obs.keys()))
    return pd.Series([x[0] for x in obs.values()], index=idx, dtype=float).sort_index(), st

def synthetic_econ(seed=3):
    rng = np.random.default_rng(seed)
    idx = pd.date_range("2012-01-01", "2026-11-01", freq="MS")
    raw = {}
    for r in REG:
        x = 100 * np.exp(np.cumsum(rng.normal(0.002, 0.02, len(idx))))
        raw[r["id"]] = pd.Series(x, index=idx)
    raw["_cpi"] = pd.Series(250 * np.exp(np.cumsum(np.full(len(idx), 0.002))), index=idx)
    return raw

def collect_customs(repo, out_dir, today, key, budget=60):
    """관세청 품목별 수출입(월). 키가 없으면 아무것도 받지 않고 '키 필요'로 남긴다(지어내지 않는다)."""
    p = os.path.join(repo, "backtest", "economic_history", "customs_kr.json")
    st = jload(p, None) or {"hs": {}, "tracking_since": today}
    if not key:
        return st, 0, ["키 없음"]
    y = int(today[:4])
    calls, log_ = 0, []
    for hs in [h for h, _, _ in KR_HS] + [h for h, _, _ in KR_IMP]:
        have = st["hs"].setdefault(hs, {})
        for yy in range(y - 3, y + 1):
            if calls >= budget:
                break
            done = all(f"{yy}{m:02d}" in have for m in range(1, 13))
            if done and yy < y - 1:
                continue
            try:
                calls += 1
                for r in ES.customs_kr(key, hs, f"{yy}01", f"{yy}12"):
                    have[r["ym"]] = [r["exp_usd"], r["exp_kg"], r["imp_usd"], r["imp_kg"]]
                time.sleep(0.3)
            except Exception as e:
                msg = re.sub(r"serviceKey=[^&\s'\"]+", "serviceKey=***", str(e).replace(key, "***"))   # 키가 오류 문구에 섞여 저장되지 않게
                log_.append(f"{hs}/{yy}: {type(e).__name__} {msg[:80]}")
                if calls <= 2:
                    break
    jsave(os.path.join(out_dir, "economic_history", "customs_kr.json"), st)
    return st, calls, log_

def kr_workdays(months):
    try:
        import exchange_calendars as xc
        ss = xc.get_calendar("XKRX", start="2014-01-01", end="2031-12-31").sessions
        ss = pd.DatetimeIndex(ss.tz_localize(None) if ss.tz is not None else ss)
        c = pd.Series(1, index=ss).groupby(ss.to_period("M")).sum()
        return {m: int(c.get(pd.Period(m, "M"), 0)) or None for m in months}
    except Exception:
        return {m: None for m in months}

def customs_series(st):
    out = {}
    for hs_list, pre, col in ((KR_HS, "kr_x_", 0), (KR_IMP, "kr_m_", 2)):
        for hs, _, _ in hs_list:
            rec = st.get("hs", {}).get(hs, {})
            ms = sorted(rec)
            wd = kr_workdays([f"{m[:4]}-{m[4:]}" for m in ms])
            v = {}
            for m in ms:
                n = wd.get(f"{m[:4]}-{m[4:]}")
                x = rec[m][col] if rec[m] else None
                if x and n:
                    v[pd.Timestamp(int(m[:4]), int(m[4:]), 1)] = x / n
            if v:
                out[pre + hs] = pd.Series(v).sort_index().asfreq("MS")
    return out

def collect_jobs(repo, out_dir, today):
    import hashlib
    sp = os.path.join(repo, "backtest", "economic_history", "_jobs_state.json")
    dp = os.path.join(repo, "backtest", "economic_history", "_jobs_daily.json")
    state = jload(sp, None) or {"ids": {}, "closed": {}}
    daily = jload(dp, None) or {}
    rows, fails = [], []
    for kind, tok, tk, theme in JOB_BOARDS:
        try:
            jobs = ES.greenhouse_jobs(tok) if kind == "greenhouse" else ES.lever_jobs(tok)
            time.sleep(0.5)
        except Exception as e:
            fails.append(f"{tk}: {type(e).__name__} {str(e)[:60]}")
            continue
        old = state["ids"].get(tk, {})
        closed = state["closed"].get(tk, {})
        cur, keys, cats = {}, {}, {c: set() for c, _, _ in JOB_CAT}
        for j in jobs:
            key = hashlib.md5((re.sub(r"\W+", " ", j["title"].lower()).strip() + "|" + j["loc"].lower()).encode()).hexdigest()[:8]
            cur[j["id"]] = [old.get(j["id"], [today])[0], key, j.get("first") or ""]
            keys.setdefault(key, j["title"])
        for key, title in keys.items():
            for c, _, rx in JOB_CAT:
                if re.search(rx, title, re.I):
                    cats[c].add(key)
                    break
        new = [i for i in cur if i not in old] if old else []
        gone = [i for i in old if i not in cur]
        for i in gone:
            closed[old[i][1]] = today
        closed = {k: d for k, d in closed.items() if (pd.Timestamp(today) - pd.Timestamp(d)).days <= 30}
        repost = sum(1 for i in new if cur[i][1] in closed)
        age = lambda v: (pd.Timestamp(today) - pd.Timestamp(v[2] or v[0])).days if (v[2] or v[0]) else 0
        ever = sum(1 for v in cur.values() if age(v) > 90)
        state["ids"][tk] = cur
        state["closed"][tk] = closed
        rec = [len(keys), len(cats["prod"]), len(cats["fac"]), len(cats["rnd"]), len(new), len(gone), ever, repost, len(cur)]
        daily.setdefault(tk, {})[today] = rec
        daily[tk] = dict(sorted(daily[tk].items())[-400:])
        hist = daily[tk]
        ds = sorted(hist)
        def ago(n):
            past = [d for d in ds if (pd.Timestamp(today) - pd.Timestamp(d)).days >= n]
            return hist[past[-1]] if past else None
        a28 = ago(28)
        rows.append({"ticker": tk, "theme": theme, "board": kind, "n": rec[0], "prod": rec[1], "fac": rec[2], "rnd": rec[3],
                     "new": rec[4] if old else None, "closed": rec[5] if old else None, "evergreen": rec[6], "repost": rec[7],
                     "raw_ids": rec[8], "chg28": rnd((rec[0] / a28[0] - 1) * 100, 1) if a28 and a28[0] else None,
                     "days": len(ds)})
    jsave(os.path.join(out_dir, "economic_history", "_jobs_state.json"), state)
    jsave(os.path.join(out_dir, "economic_history", "_jobs_daily.json"), daily)
    return rows, fails

def collect_econ(repo, out_dir, today, synth=False):
    raw, st, extra = {}, {}, {}

    def run(src, fn, label):
        s = st.setdefault(src, {"ok": [], "fail": []})
        try:
            r = fn()
            if r is None or (hasattr(r, "__len__") and len(r) == 0):     # 받았는데 비었으면(파일 형식 변경 등) 실패로 센다
                s["fail"].append(f"{label}: 빈 결과(파일 형식이 바뀌었을 수 있음)")
                return None
            s["ok"].append(label)
            return r
        except Exception as e:
            s["fail"].append(f"{label}: {type(e).__name__} {str(e)[:120]}")
            return None
    if synth:
        raw = synthetic_econ()
        for k in SRC:
            st[k] = {"ok": ["합성"], "fail": []}
        raw["us_retail_nom"] = raw["us_retail"]
        return raw, st, {"synthetic": True}
    C = "https://www.census.gov/construction/nrc/xls/"
    for iid, f in (("us_starts", "starts_cust.xlsx"), ("us_permits", "permits_cust.xlsx")):
        r = run("census", lambda f=f: ES.census_cust(C + f), iid)
        if r is not None and len(r):
            raw[iid] = r
    r = run("census", ES.census_nrs, "신규주택 판매")
    if r:
        for k, iid in (("sold", "us_newsales"), ("forsale", "us_forsale"), ("supply", "us_supply")):
            if k in r:
                raw[iid] = r[k]
    # 장기 이력: 열을 추측하지 않고 newressales(같은 발표, 계절조정 전 월간)와 겹치는 달이 맞는 열만 쓴다 — 연율 열이 섞이지 않게
    r = run("census", lambda: ES.census_sold_hist("https://www.census.gov/construction/nrs/xls/sold_cust.xlsx", raw.get("us_newsales")),
            "신규주택 판매 이력")
    if r is not None and len(r) > 60:
        raw["us_newsales"] = raw["us_newsales"].combine_first(r)
    r = run("nrc", ES.nrc_power, "원전 출력")
    if r is not None and len(r):
        raw["us_nuc_util"] = r
    r = run("census", ES.census_c30, "건설지출")
    if r:
        ser, flags = r
        extra["c30_flags"] = flags
        for k, iid in (("residential", "us_c30_res"), ("data_center", "us_c30_dc"), ("manufacturing", "us_c30_mfg"), ("power", "us_c30_power")):
            if k in ser:
                raw[iid] = ser[k]
    r = run("census", ES.census_mrts, "소매판매")
    if r:
        for k, iid in (("total", "us_retail_nom"), ("nonstore", "us_ret_nonstore"), ("food_bev", "us_ret_food"), ("health", "us_ret_health"),
                       ("autos", "us_ret_autos"), ("building", "us_ret_building")):
            if k in r:
                raw[iid] = r[k]
        SIDE["x_ret_general"] = r.get("general")
    r = run("freddie", ES.freddie_pmms, "PMMS")
    if r is not None:
        raw["us_mortgage"] = r
    r = run("realtor", ES.realtor_national, "매물")
    if r:
        if "active_listing_count" in r:
            raw["us_listings"] = r["active_listing_count"]
        if "median_listing_price" in r:
            extra["us_list_price"] = r["median_listing_price"]
    for k, iid in (("crude_stocks", "us_crude_stk"), ("crude_prod", "us_crude_prod"), ("ng_storage", "us_ng_stor"), ("wti", "us_wti"), ("henry_hub", "us_hh")):
        r = run("eia", lambda k=k: ES.eia_series(k), iid)
        if r is not None and len(r):
            raw[iid] = r
    extra["eu_kr"] = eu_kr(run)
    r = run("fed", lambda: ES.fed_g17(sorted(set(G17.values()) | set(TE.G17X.values()))), "G.17")
    if r:
        ser, names = r
        extra["g17_names"] = names
        for iid, code in G17.items():
            if code in ser:
                raw[iid] = ser[code]
            else:
                st["fed"]["fail"].append(f"{iid}: 계열 {code} 없음")
        SIDE.update({iid: ser[code] for iid, code in TE.G17X.items() if code in ser})
    y = int(today[:4])
    r = run("bls", lambda: ES.bls_v1([v for v in BLS.values()], y - 9, y), "BLS")
    if r:
        ser, msg = r
        if msg:
            extra["bls_msg"] = msg[:300]
        for iid, sid in BLS.items():
            if sid in ser:
                raw[iid] = ser[sid]
    return raw, st, extra

def eu_kr(run):
    """유럽통계청이 공개하는 'EU ↔ 한국' 품목별 금액 — 표시 전용. 한국 전체 수출이 아니라 EU 몫이라 점수·순위에는 넣지 않는다."""
    rows, upd = [], None
    for flow, L in ((1, KR_HS), (2, KR_IMP)):
        r = run("eurostat", lambda: ES.comext_kr([h for h, _, _ in L], flow), "EU의 한국산 수입" if flow == 1 else "EU의 한국행 수출")
        if not r:
            continue
        ser, upd = r
        for hs, nm, _ in L:
            s = ser.get(hs)
            if s is None:
                continue
            m = s.asfreq("MS")
            lo, y = m.index[-1], pd.DateOffset(months=12)
            b = m.get(lo - y)
            q, qb = m.iloc[-3:], m.reindex(m.index[-3:] - y)
            full = len(q) == 3 and q.notna().all() and qb.notna().all() and qb.sum() > 0
            rows.append({"hs": hs, "name": nm.split(" 수입(")[0], "flow": flow, "obs": lo.strftime("%Y-%m"), "value": rnd(m.iloc[-1], 0),
                         "yoy": rnd((m.iloc[-1] / b - 1) * 100, 1) if b and b > 0 else None,
                         "yoy3": rnd((q.sum() / qb.sum() - 1) * 100, 1) if full else None,
                         "spark": [[d.strftime("%Y-%m"), rnd(v, 0)] for d, v in m.tail(36).items()]})
    return {"updated": upd, "rows": rows} if rows else None

def native_daily(s):
    return len(s) > 3 and s.index.to_series().diff().median() <= pd.Timedelta(days=8)

def build_indicators(raw, repo, out_dir, today, extra, synth):
    cpi = raw.pop("_cpi", None)
    if "us_retail_nom" in raw:
        nom = raw.pop("us_retail_nom")
        if cpi is not None and len(cpi):
            c = cpi.reindex(nom.index)
            raw["us_retail"] = (nom / (c / c.dropna().iloc[-1])).dropna()
            extra["retail_real"] = True
        else:
            raw["us_retail"] = nom
            extra["retail_real"] = False
    IND, Z, M = {}, {}, {}
    cur_month = pd.Timestamp(today[:7] + "-01")
    for r in REG:
        iid = r["id"]
        s = raw.get(iid)
        rec = {k: r[k] for k in ("name", "src", "unit", "tf", "kind", "sub", "mkt", "cat")}
        rec.update(tfname=TFNAME[r["tf"]], kindname=KIND[r["kind"]], themes=r["th"], flags=[])
        if s is None or not len(s.dropna()):
            rec["status"] = "수집 실패" if r["src"] != "customs" else "키 필요 — 준비 중(관세청 무료 키를 GitHub 비밀값에 넣으면 시작)"
            IND[iid] = rec
            continue
        s = s.dropna().sort_index()
        nfut = int((s.index > pd.Timestamp(today) + pd.offsets.MonthEnd(0)).sum())
        if nfut:                                 # 미래 날짜 관측은 해석 오류다 — 버리고 표시한다
            s = s[s.index <= pd.Timestamp(today) + pd.offsets.MonthEnd(0)]
            rec["flags"].append(f"날짜 해석 오류로 미래 관측 {nfut}개 제외")
            if not len(s):
                rec["status"] = "수집 실패"
                IND[iid] = rec
                continue
        dly = native_daily(s)
        vs = None
        if not synth and r["src"] != "customs":
            keep = s[s.index >= pd.Timestamp("2019-01-01")] if dly else s
            stored, vs = vintage_update(repo, out_dir, iid, keep, {"src": r["src"], "unit": r["unit"], "name": r["name"], "daily": bool(dly)}, today)
            if not dly and len(stored):
                s = s.combine_first(stored)      # 짧은 창만 주는 자료(신규주택 판매 등)는 저장소 누적분으로 이력을 잇는다
        m = to_monthly(s, r["how"])
        if dly and len(m) and m.index[-1] >= cur_month:
            m = m.iloc[:-1]                      # 진행 중인 달의 월평균은 불완전 → 뺀다
        t = transform(m, r["tf"])
        z = rz(t).dropna()
        M[iid] = m
        if len(z):
            Z[iid] = z
        md = m.dropna()
        lo = md.index[-1]
        key = lo.strftime("%Y-%m")
        yoy = (md.iloc[-1] / md.get(lo - pd.DateOffset(months=12)) - 1) * 100 if md.get(lo - pd.DateOffset(months=12)) else None
        c2b = md.get(lo - pd.DateOffset(months=24))
        cagr2 = ((md.iloc[-1] / c2b) ** 0.5 - 1) * 100 if c2b and c2b > 0 and md.iloc[-1] > 0 else None
        td = t.dropna()
        rec.update(obs=key, value=rnd(md.iloc[-1], 3), native_obs=str(s.index[-1].date()), native_value=rnd(s.iloc[-1], 3),
                   tval=rnd(td.iloc[-1], 2) if len(td) else None, tobs=td.index[-1].strftime("%Y-%m") if len(td) else None,
                   z=rnd(z.iloc[-1], 2) if len(z) else None, zobs=z.index[-1].strftime("%Y-%m") if len(z) else None,
                   yoy=rnd(yoy, 1), cagr2=rnd(cagr2, 1), n_obs=int(len(md)),
                   release_est=str((lo + pd.offsets.MonthEnd(0) + pd.Timedelta(days=r["lag"])).date()),
                   # lo는 그달 1일이라 MonthEnd(1)은 같은 달 말일이다 → 다음 달 말일은 MonthEnd(2)(2026-12-24 수정: 받은 지표에 지연 경고가 잘못 떴다)
                   # 감사 D(2026-12-16): release_est는 '이미 받은 달'의 추정 발표일이라 지난 날짜다 → 화면은 다음 달 추정(release_next)을 쓴다.
                   release_next=str((lo + pd.offsets.MonthEnd(2) + pd.Timedelta(days=r["lag"])).date()),
                   usual=usual(t),               # 표시 전용(tools/theme-env.py → 전문가 화면). 점수에는 쓰지 않는다
                   spark=[[d.strftime("%Y-%m"), rnd(v, 3)] for d, v in md.tail(36).items()],
                   tspark=[[d.strftime("%Y-%m"), rnd(v, 2)] for d, v in td.tail(36).items()])
        if iid in NORM5:
            rec["norm5"] = norm5(s)
        if vs:
            ob = vs["obs"].get(key) or vs["obs"].get(str(s.index[-1].date()))
            rec["tracking_since"] = vs.get("tracking_since")
            if ob:
                rec["first_seen"] = ob[1]
                rec["revised"] = ob[3][-3:]
                rec["first_value"] = rnd(ob[2], 3)
        if iid in ("us_c30_res", "us_c30_dc", "us_c30_mfg", "us_c30_power") and extra.get("c30_flags", {}).get(key):
            rec["flags"].append({"p": "잠정치(다음 달 개정 예정)", "r": "개정치"}[extra["c30_flags"][key]])
        if yoy is not None and cagr2 is not None and np.sign(yoy) != np.sign(cagr2) and abs(yoy) > 5:
            rec["flags"].append("기저효과 주의 — 2년 누적 증가율과 방향이 다름")
        if iid == "us_retail" and not extra.get("retail_real", True):
            rec["flags"].append("물가 자료 실패 — 명목 금액")
        if (cur_month - lo).days > 200:
            rec["flags"].append("최근 관측이 6개월 넘게 없음")
        rec["status"] = "ok" if len(z) else "이력 부족(표시만 — 점수 제외)"
        IND[iid] = rec
    return IND, Z, M

def avail(zs, lag, d):
    ok = zs[(zs.index + pd.offsets.MonthEnd(0) + pd.Timedelta(days=lag)) <= d]
    return (ok.index[-1], float(ok.iloc[-1])) if len(ok) else (None, None)

def theme_scores_at(d, Z, keys, kinds=None):
    res = {}
    for key in keys:
        cl, n_map, latest = {}, 0, None
        for ind in REG:
            w = ind["th"].get(key)
            if not w or (kinds and ind["kind"] not in kinds):
                continue
            n_map += 1
            if ind["id"] not in Z:
                continue
            m, z = avail(Z[ind["id"]], ind["lag"], d)
            if z is None or (d - m).days > 550:
                continue
            cl.setdefault(ind["cl"], []).append((w, z, ind["id"]))
            latest = max(latest, m) if latest is not None else m
        if not cl:
            res[key] = {"n_map": n_map, "n": 0} if n_map else None
            continue
        num = den = 0.0
        contrib = {}
        for c, arr in cl.items():
            W = max(abs(w) for w, _, _ in arr)
            sw = sum(abs(w) for w, _, _ in arr)
            num += W * sum(w * z for w, z, _ in arr) / sw
            den += W
            for w, z, i in arr:
                contrib[i] = W * w * z / sw
        res[key] = {"z": num / den, "wsum": den, "n": sum(len(a) for a in cl.values()), "n_map": n_map,
                    "contrib": {i: v / den for i, v in contrib.items()}, "latest": latest}
    return res

def econ_market(Z, IND, keys, names, reps, today, rank_hist, mkt, val_label):
    d = pd.Timestamp(today)
    now = theme_scores_at(d, Z, keys)
    ago = theme_scores_at(d - pd.Timedelta(days=91), Z, keys)
    subs = {"D": theme_scores_at(d, Z, keys, {"export", "prod"}), "E": theme_scores_at(d, Z, keys, {"hire", "capex"}),
            "F": theme_scores_at(d, Z, keys, {"demand", "sales"})}
    rh = rank_hist.setdefault("econ", {})
    pk = sorted(k for k in rh if k < today)
    pd1 = rh[pk[-1]].get(mkt, {}) if pk else {}
    nh = rank_hist.setdefault("econ_n", {})          # 날짜별 '테마가 쓴 지표 수' — 직전 순위 기록(pk[-1])과 같은 날짜끼리만 비교한다
    pn = (nh.get(pk[-1]) or {}).get(mkt, {}) if pk else {}
    pw = [k for k in pk if (d - pd.Timestamp(k)).days >= 7]
    pd7 = rh[pw[-1]].get(mkt, {}) if pw else {}
    rk = lambda h, lst: {key: i + 1 for i, key in enumerate(h.get(lst, []))}
    ok = lambda v: v and v.get("z") is not None and v.get("wsum", 0) >= 0.5
    for k, v in now.items():
        if ok(v):
            a = ago.get(k)
            v["accel"] = v["z"] - a["z"] if ok(a) else None

    def row(k, v, i, lst, val):
        c = v["contrib"]
        pos = max(c, key=c.get)
        neg = min(c, key=c.get)
        srcs = sorted({SRC[REGI[x]["src"]]["org"].split("(")[0].strip() for x in c})
        cov = v["n"] / v["n_map"] if v["n_map"] else 0
        fresh_days = (d - (v["latest"] + pd.offsets.MonthEnd(0))).days if v.get("latest") is not None else 999
        q = "높음" if (v["n"] >= 3 and cov >= 0.7 and fresh_days <= 75) else ("보통" if v["n"] >= 2 else "낮음")
        acc = v.get("accel")
        return {"key": k, "name": names[k], "rank": i, "prev": rk(pd1, lst).get(k), "prevw": rk(pd7, lst).get(k),
                "score": rnd(100 * sst.norm.cdf(v["z"]), 0), "z": rnd(v["z"], 2), "val": rnd(val, 2),
                "accel": rnd(acc, 2), "acc_lab": None if acc is None else ("가속" if acc > 0.25 else "둔화" if acc < -0.25 else "보합"),
                "up": {"id": pos, "name": IND[pos]["name"], "c": rnd(c[pos], 2)} if c[pos] > 0 else None,
                "down": {"id": neg, "name": IND[neg]["name"], "c": rnd(c[neg], 2)} if c[neg] < 0 else None,
                "rep": reps.get(k, []), "n": v["n"], "n_map": v["n_map"], "cov": rnd(cov * 100, 0),
                "n_prev": pn.get(k) if lst in "ABC" else None,      # 전체 점수 목록(A·B·C)만 — D·E·F는 일부 지표만 써서 수가 다르다
                "latest": v["latest"].strftime("%Y-%m") if v.get("latest") is not None else None, "src": srcs, "q": q, "valid": val_label}
    lists = {}
    spec = [("A", "실물경제 강세", now, "z", True), ("B", "성장 가속", now, "accel", True), ("C", "둔화", now, "accel", False),
            ("D", "수출·생산 개선", subs["D"], "z", True), ("E", "채용·설비투자 개선", subs["E"], "z", True), ("F", "수요·판매 개선", subs["F"], "z", True)]
    for lst, title, sc, fld, rev in spec:
        cand = [(k, v) for k, v in sc.items() if ok(v) and (v.get(fld) if fld != "z" else v["z"]) is not None]
        if fld == "accel":
            cand = [(k, now[k]) for k in now if ok(now[k]) and now[k].get("accel") is not None]
        cand.sort(key=lambda kv: kv[1]["accel" if fld == "accel" else "z"], reverse=rev)
        rows = [row(k, v, i, lst, v["accel"] if fld == "accel" else v["z"]) for i, (k, v) in enumerate(cand, 1)]
        if lst == "C":
            rows = [r for r in rows if (r["accel"] or 0) < 0]
        if lst == "B":
            rows = [r for r in rows if (r["accel"] or 0) > 0]
        na = [names[k] for k in keys if k not in {r["key"] for r in rows}]
        lists[lst] = {"title": title, "rows": rows, "top": 10, "na": na}
    rh.setdefault(today, {})[mkt] = {lst: [r["key"] for r in v["rows"]] for lst, v in lists.items()}
    nh.setdefault(today, {})[mkt] = {k: v["n"] for k, v in now.items() if ok(v)}
    detail = {k: {"name": names[k], "score": rnd(100 * sst.norm.cdf(v["z"]), 0) if ok(v) else None, "z": rnd(v["z"], 2) if ok(v) else None,
                  "accel": rnd(v.get("accel"), 2) if ok(v) else None, "n": (v or {}).get("n", 0), "n_map": (v or {}).get("n_map", 0),
                  "contrib": {i: rnd(c, 3) for i, c in sorted((v or {}).get("contrib", {}).items(), key=lambda kv: -abs(kv[1]))} if ok(v) else {},
                  "status": "ok" if ok(v) else ("순위 산출 불가 — 연결 지표 없음" if not v else "순위 산출 불가 — 근거 지표 부족")}
              for k, v in ((k, now.get(k)) for k in keys)}
    return lists, detail

# ═════════════════════════ 3. 기술(가격) 테마 순위 — 화면 산식(themeRowsAt) 그대로 ═════════════════════════
def site_const_set(repo, name):
    """index.html 상수(Set 리터럴)를 그대로 읽는다 — 목록을 두 번 적지 않는다."""
    try:
        h = open(os.path.join(repo, "index.html"), encoding="utf-8").read()
        m = re.search(r"const %s\s*=\s*new Set\(\[(.*?)\]\)" % re.escape(name), h, re.S)
        return set(re.findall(r'"([^"]+)"', m.group(1))) if m else set()
    except Exception:
        return set()

def is_kr(t):
    return bool(re.search(r"\.(KS|KQ)$", t, re.I) or re.fullmatch(r"\d{6}", t))

def kr_universe(repo):
    """국장 업종 = 사이트 분류(category). 국내 상장 미국테마 ETF(THEME_ONLY_TICKERS)·'국장'(지수) 분류는 뺀다."""
    only = site_const_set(repo, "THEME_ONLY_TICKERS")
    raw = jload(os.path.join(repo, "signals.json"), {}) or {}
    g = {}
    for st in raw.get("stocks", []):
        t = st.get("ticker") or ""
        if not is_kr(t) or t in only or st.get("category") in (None, "", "국장") or st.get("_benchmark"):
            continue
        g.setdefault(st["category"], []).append(t)
    return g

GEO_EXTRA = {   # 지정학 순위에만 쓰는 보조 업종(사이트 43개 테마·기존 순위에는 넣지 않는다)
    "g_airlines": dict(name="항공(보조)", etf=["JETS"], stocks=["DAL", "UAL", "AAL", "LUV"]),
    "g_travel": dict(name="여행·레저(보조)", etf=["PEJ"], stocks=["BKNG", "EXPE", "RCL", "CCL"]),
    "g_shipping": dict(name="해운(보조)", etf=[], stocks=["ZIM", "MATX", "DAC", "GSL"]),
}
GEO_PX = ["BZ=F", "REMX", "PEJ", "ZIM", "MATX", "DAC", "GSL", "DAL", "UAL", "AAL", "LUV", "BKNG", "EXPE", "RCL", "CCL"]

def tech_rows(C, groups, dates):
    """{업종: [티커]} → 날짜별 [키, 업종, 종가, 20일선, 20일 수익률(%), 5일 수익률(%)].
    화면 행과 같은 정의(각 종목 자기 거래일 기준 20일 단순이동평균·20거래일·5거래일 수익률)."""
    feats = {}
    for t in sorted({x for v in groups.values() for x in v}):
        if t not in C:
            continue
        s = C[t].dropna()
        if len(s) < 25:
            continue
        feats[t] = pd.DataFrame({"p": s, "ma": s.rolling(20).mean(), "r20": (s / s.shift(20) - 1) * 100, "r5": (s / s.shift(5) - 1) * 100})
    rows = {}
    for d in dates:
        out = []
        for cat, mem in groups.items():
            for t in mem:
                f = feats.get(t)
                if f is None or d not in f.index:
                    continue
                x = f.loc[d]
                if not (np.isfinite(x["p"]) and np.isfinite(x["ma"]) and np.isfinite(x["r20"]) and np.isfinite(x["r5"])):
                    continue
                out.append([f"{t}#{cat}", cat, rnd(x["p"], 4), rnd(x["ma"], 4), rnd(x["r20"], 3), rnd(x["r5"], 3)])
        rows[str(d.date())] = out
    return rows

def tech_dates(idx, asof, n_recent=130, since="2016-01-01"):
    idx = pd.DatetimeIndex(sorted(set(idx[idx <= asof])))
    rec = list(idx[-n_recent:])
    me = pd.Series(idx, index=idx)
    me = list(me[me >= pd.Timestamp(since)].groupby(me[me >= pd.Timestamp(since)].dt.to_period("M")).max())
    return sorted(set(rec) | set(me))

def run_tech(repo, C, asof, kr_groups, tmp):
    us_groups = {TH[k]["name"]: [t for t in TH[k]["stocks"] if not is_kr(t)] for k in TH}
    us_idx = C.index[C["SPY"].notna()] if "SPY" in C else C.index
    kr_cols = [t for v in kr_groups.values() for t in v if t in C]
    kr_idx = C.index[C[kr_cols].notna().mean(axis=1) >= 0.6] if kr_cols else pd.DatetimeIndex([])
    sets = {"us43": {"dates": [str(d.date()) for d in tech_dates(us_idx, asof)]}}
    sets["us43"]["rows"] = tech_rows(C, us_groups, pd.to_datetime(sets["us43"]["dates"]))
    if len(kr_idx):
        kd = tech_dates(kr_idx, C.index[-1])
        sets["kr"] = {"dates": [str(d.date()) for d in kd], "rows": tech_rows(C, kr_groups, kd)}
    fin, fout = os.path.join(tmp, "tech_in.json"), os.path.join(tmp, "tech_out.json")
    json.dump({"sets": sets}, open(fin, "w"))
    r = subprocess.run(["node", os.path.join(HERE, "econ-tech.js"), "--in", fin, "--out", fout], capture_output=True, text=True, timeout=900)
    if r.returncode:
        raise RuntimeError("econ-tech.js 실패: " + (r.stderr or r.stdout)[-300:])
    log(" ", r.stdout.strip()[-200:])
    res = json.load(open(fout))
    name2key = {TH[k]["name"]: k for k in TH}
    us = {d: {name2key[x["name"]]: x for x in rows if x["name"] in name2key} for d, rows in res["sets"].get("us43", {}).items()}
    kr = res["sets"].get("kr", {})
    kr = {d: {x["name"]: x for x in rows} for d, rows in kr.items()}
    return {"site": res["site"], "us": us, "kr": kr}

def rank_change(series_by_date, key, n_back):
    """series_by_date: {date: {key: row}} — 최근 거래일 순위와 n_back 거래일 전 순위의 차(양수 = 순위 상승)."""
    ds = sorted(series_by_date)
    if len(ds) <= n_back:
        return None
    a, b = series_by_date[ds[-1]].get(key), series_by_date[ds[-1 - n_back]].get(key)
    return (b["rank"] - a["rank"]) if a and b else None


# ═════════════════════════ 4. 지정학적 위험·이색 대체지표 ═════════════════════════
PIZZA = {
    "links": [{"name": "PizzINT(펜타곤 피자 지수 대시보드)", "url": "https://www.pizzint.watch/"},
              {"name": "pentagon.pizza", "url": "https://pentagon.pizza/"},
              {"name": "Pentagon Pizza Alert", "url": "https://pentagonpizzaalert.com/"},
              {"name": "조선일보 해설 기사(2026-03-02)", "url": "https://www.chosun.com/international/international_general/2026/03/02/52YH5I2VOJF5HGAHOPXFWCQJPE/"}],
    # 2026-12-16 원호스트 허락 요청 — 공개 API·약관·robots.txt를 직접 확인한 결과(확인일 2026-12-16). 자동 수집·재게시하지 않는 이유를 그대로 적는다.
    "checked": "2026-12-16",
    "basis": "실제 피자 주문량을 공개하는 출처는 없다(가게·배달 앱 내부 자료). 세 사이트 모두 구글 지도의 '붐빔'(인기 시간대·실시간 혼잡도) "
             "추정치를 모아 보여 준다 — 주문량이 아니라 지도 서비스가 추정한 방문 혼잡도다.",
    "sources": [
        {"name": "PizzINT (pizzint.watch)", "basis": "지도 서비스 혼잡도 추정 — 약관에 '제3자 API를 통한 Google Maps Popular Times'라고 적음",
         "update": "실시간(대시보드)",
         "api": "소개 글은 'API 제공'이라 하지만 문서화된 공개 엔드포인트 없음(/api·/api/docs·/docs·/developers 모두 404) — 화면은 비공개 백엔드에서 받음",
         "terms": "스스로 '오락용, 정식 정보원 아님'이라 밝힘 · 공개 API를 적당한 빈도로 쓰는 것만 허용하고 그 밖의 수집 금지 · 이 자료만으로 금융·전략 결정 금지 · "
                  "저작권 보유 · robots.txt는 AI 학습 금지(ai-train=no)·AI 수집기 차단",
         "verdict": "자동 수집·재게시 안 함(허용된 공개 엔드포인트 없음 + 원자료가 구글 지도)"},
        {"name": "Pentagon Pizza Alert (pentagonpizzaalert.com)",
         "basis": "지도 서비스 실시간 혼잡도를 평소 같은 요일·시각과 비교(30분 간격 · 피자 70% + 심야 술집 반전 30% · 1.5~4σ 단계) — 스스로 '정답 자료 없음'이라 밝힘",
         "update": "30분", "api": "공개 자료 API 없음(지도 타일만) · 이용약관 페이지 없음",
         "terms": "재사용·재배포 허락 문구 없음", "verdict": "자동 수집·재게시 안 함(허락 없음)"},
        {"name": "pentagon.pizza", "basis": "지도 서비스 혼잡도(앱 화면)", "update": "앱 화면 기준",
         "api": "공개 API·robots.txt·약관 없음(단일 페이지 앱)", "terms": "재사용 허락 문구 없음", "verdict": "자동 수집·재게시 안 함(허락 없음)"},
        {"name": "구글 지도(세 사이트의 원자료)", "basis": "'붐빔' 혼잡도 추정 — 주문량 아님", "update": "—",
         "api": "공식 Places API 필드 목록에 혼잡도(인기 시간대) 항목 없음",
         "terms": "Google Maps Platform 약관 3.2.3: 지도 콘텐츠의 추출·스크래핑·저장(캐싱)·재배포 금지", "verdict": "수집 불가"},
    ],
    "notes": ["실제 주문량과 혼잡도는 다르다 — 위 사이트들은 모두 구글 지도 '붐빔' 추정치(혼잡도)이고, 피자 주문량 공개 자료는 없다.",
              "전쟁·군사 행동 확률로 바꾸지 않는다. 군사 활동을 추정하는 데 쓰지 않는다.",
              "검증된 지표가 아니어서 종합 점수·판정·순위 어디에도 넣지 않는다.",
              "공식 대체 자료: 미 재무부 일일 현금표(DTS)의 국방부 현금 지출 — 실제 집행액(급여·연금·의료·조달 대금)이라 군사 활동 예측 지표가 아니다. "
              "⑦ 미국 유동성 추적기와 같은 자료이고, 지정학 위험은 GPR·GDELT 보도량을 함께 본다."]}

GDELT_Q = [("conflict", "군사 충돌·공습", '(airstrike OR "missile attack" OR "military strike")'),
           ("sanction", "제재·금수", "(sanctions OR embargo)"),
           ("tariff", "관세·무역 분쟁", '(tariff OR tariffs OR "trade war")'),
           ("sealane", "해상 운송로(홍해·호르무즈·수에즈·파나마)", '("red sea" OR "strait of hormuz" OR "suez canal" OR "panama canal")'),
           ("taiwan", "대만 해협", '"taiwan strait"'),
           ("cyber", "사이버 공격", "(cyberattack OR ransomware)"),
           ("drone", "드론 공격", '("drone attack" OR "drone strike")'),
           ("energy", "에너지 공급", '("oil supply" OR "gas supply" OR opec)')]

SAFE = [("GLD", "금"), ("SLV", "은"), ("GDX", "금광주"), ("TLT", "미국 장기채"), ("IEF", "미국 중기채"), ("UUP", "달러"),
        ("FXY", "엔화"), ("FXF", "스위스 프랑"), ("XLU", "유틸리티"), ("XLP", "필수소비재"), ("XLV", "헬스케어"), ("IBIT", "비트코인 현물 ETF")]
GEO_LINK = {"defense": "방산", "drone": "드론", "cyber": "사이버보안", "oil": "에너지", "gold": "금광", "g_shipping": "해운",
            "g_airlines": "항공", "g_travel": "여행", "ai_semi": "반도체", "hbm": "반도체", "semi_equip": "반도체"}

def ols_hac(y, X, lags=4):
    """최소제곱 + 뉴이-웨스트(HAC) 표준오차 — 자기상관·이분산에 덜 속는다."""
    y, X = np.asarray(y, float), np.asarray(X, float)
    n, k = X.shape
    XtXi = np.linalg.pinv(X.T @ X)
    b = XtXi @ X.T @ y
    e = y - X @ b
    Xe = X * e[:, None]
    S = Xe.T @ Xe
    for l in range(1, lags + 1):
        G = Xe[l:].T @ Xe[:-l]
        S += (1 - l / (lags + 1)) * (G + G.T)
    se = np.sqrt(np.maximum(np.diag(XtXi @ S @ XtXi), 0))
    with np.errstate(divide="ignore", invalid="ignore"):
        t = np.where(se > 0, b / se, np.nan)
    p = 2 * (1 - sst.t.cdf(np.abs(t), df=max(n - k, 1)))
    return b, t, p, n

def sens(y, mkt, f, lags=4, minn=150):
    """y(테마) = a + b·시장 + g·요인. g의 크기 = 요인 1표준편차 때 테마의 시장 대비 수익(%) · 전후반 부호 안정성."""
    d = pd.concat([y, mkt, f], axis=1, keys=["y", "m", "f"]).dropna()
    if len(d) < minn:
        return None
    X = np.column_stack([np.ones(len(d)), d["m"], d["f"]])
    b, t, p, n = ols_hac(d["y"], X, lags)
    h = len(d) // 2
    halves = []
    for part in (d.iloc[:h], d.iloc[h:]):
        bb, tt, _, _ = ols_hac(part["y"], np.column_stack([np.ones(len(part)), part["m"], part["f"]]), lags)
        halves.append((bb[2], tt[2]))
    sd = float(d["f"].std())
    return {"g": float(b[2]), "eff": float(b[2] * sd * 100), "t": float(t[2]), "p": float(p[2]), "n": int(n),
            "h1": rnd(halves[0][0] * sd * 100, 3), "h2": rnd(halves[1][0] * sd * 100, 3),
            "stable": bool(np.sign(halves[0][0]) == np.sign(halves[1][0]) and abs(halves[0][1]) >= 1 and abs(halves[1][1]) >= 1),
            "since": str(d.index[0].date())}

def wk_ret(s, last):
    w = s.dropna().resample("W-FRI").last()
    return np.log(w).diff()[lambda x: x.index <= last]

def mo_ret(s):
    m = s.dropna().resample("ME").last()
    return np.log(m).diff()

def geo_universe(C, reps):
    U = {}
    for t in THEMES:
        s, how = theme_index(C, t["key"])
        if s is not None:
            U[t["key"]] = dict(name=t["name"], s=s, how=how, rep=reps.get(t["key"], []), extra=False)
    for k, g in GEO_EXTRA.items():
        s, how = _index(C, g["etf"], g["stocks"])
        if s is not None:
            U[k] = dict(name=g["name"], s=s, how=how, rep=g["stocks"][:3], extra=True)
    return U

def sens_rank(U, factor, mkt, label, unit_note, reverse=True, freq="W", minn=150):
    rows = []
    for k, u in U.items():
        y = wk_ret(u["s"], factor.index[-1]) if freq == "W" else mo_ret(u["s"])
        r = sens(y, mkt, factor, lags=4 if freq == "W" else 3, minn=minn)
        if r:
            rows.append(dict(key=k, name=u["name"], rep=u["rep"], how=u["how"], extra=u["extra"], link=GEO_LINK.get(k), **r))
    if not rows:
        return {"rows": [], "na": [u["name"] for u in U.values()], "status": "산출 불가"}
    q = OX.bh([r["p"] for r in rows])
    for r, qq in zip(rows, q):
        r["q"] = rnd(qq, 3)
        r["sig"] = "유의(BH q<0.10)" if qq < 0.10 else "유의하지 않음"
        for f in ("g", "eff", "t", "p"):
            r[f] = rnd(r[f], 3)
    rows.sort(key=lambda r: r["eff"], reverse=reverse)
    for i, r in enumerate(rows, 1):
        r["rank"] = i
    got = {r["key"] for r in rows}
    return {"rows": rows, "top": 10, "label": label, "unit": unit_note, "status": "ok",
            "na": [u["name"] for k, u in U.items() if k not in got]}

def oos_stability(U, factor, mkt, split="2021-01-01", freq="W"):
    """민감도 순위의 표본 외 안정성 — 2016~2020년 추정치 순위와 2021년~ 추정치 순위의 스피어만 상관."""
    a, b = [], []
    for k, u in U.items():
        y = wk_ret(u["s"], factor.index[-1]) if freq == "W" else mo_ret(u["s"])
        r1 = sens(y[y.index < split], mkt, factor, minn=100 if freq == "W" else 36)
        r2 = sens(y[y.index >= split], mkt, factor, minn=100 if freq == "W" else 36)
        if r1 and r2:
            a.append(r1["g"])
            b.append(r2["g"])
    if len(a) < 8:
        return {"status": "표본 부족", "n": len(a)}
    rho, p = sst.spearmanr(a, b)
    return {"rho": rnd(rho, 2), "p": rnd(p, 3), "n": len(a), "split": split,
            "verdict": "순위가 표본 밖에서도 유지됨" if (rho > 0.3 and p < 0.05) else "표본 밖에서 순위 유지 미확인"}

def collect_geo_daily(repo, out_dir, today, synth):
    """GDELT 주제별 보도량·TSA 통과 인원은 원천이 짧은 창만 주므로 날짜별로 쌓는다(economic_history/_daily.json)."""
    p = os.path.join(repo, "backtest", "economic_history", "_daily.json")
    st = jload(p, None) or {"gdelt": {}, "tsa": {}, "since": today}
    fails, oks = [], []
    if not synth:
        # GitHub 실행 서버는 IP를 여럿이 같이 써서 GDELT가 429(요청 과다)를 자주 낸다(2026-12-15 첫 실행: 8개 중 5개).
        # → 오래된 주제부터 받고, 429가 두 번 이어지면 그날은 멈춘다. 못 받은 주제는 쌓아 둔 자료를 '마지막 날짜'와 함께 보여 준다.
        order = [] if NO_GDELT else sorted(GDELT_Q, key=lambda t: max(st["gdelt"].get(t[0]) or {"": 0}))
        if NO_GDELT:
            fails.append("GDELT: 누락분 보완 실행이라 요청하지 않음 — 쌓아 둔 자료를 마지막 날짜와 함께 사용")
        n429 = 0
        for i, (k, _, q) in enumerate(order):
            if n429 >= 2:
                fails.append(f"GDELT {k}: 요청 한도(429) — 다음 실행에서 먼저 받음")
                continue
            try:
                if i:
                    time.sleep(20)                     # GDELT 안내: 5초에 1회 이하(공유 IP라 429가 잦아 더 넉넉히 둔다)
                ser = ES.gdelt_volume(q, "6m")
                d = st["gdelt"].setdefault(k, {})
                for x, v in ser.items():
                    d[str(x.date())] = rnd(v, 4)
                st["gdelt"][k] = dict(sorted(d.items())[-1200:])
                oks.append(f"GDELT {k}")
                n429 = 0
            except Exception as e:
                n429 = n429 + 1 if "429" in str(e) else 0
                fails.append(f"GDELT {k}: {type(e).__name__} {str(e)[:80]}")
        for yr in (None, int(today[:4]) - 1):
            try:
                ser = ES.tsa_throughput(yr)
                for x, v in ser.items():
                    st["tsa"][str(x.date())] = int(v)
                if yr is None:
                    oks.append("TSA")
            except Exception as e:
                if yr is None:
                    fails.append(f"TSA: {type(e).__name__} {str(e)[:80]}")
        st["tsa"] = dict(sorted(st["tsa"].items())[-1200:])
    jsave(os.path.join(out_dir, "economic_history", "_daily.json"), st)
    return st, fails, oks

def run_geo(repo, out_dir, C, asof, reps, raw_econ, rank_hist, today, synth):
    src = {"ok": [], "fail": []}

    def get(label, fn):
        try:
            r = fn()
            src["ok"].append(label)
            return r
        except Exception as e:
            src["fail"].append(f"{label}: {type(e).__name__} {str(e)[:100]}")
            return None
    if synth:
        idx = pd.date_range("2005-01-01", asof, freq="D")
        rng = np.random.default_rng(5)
        gd = {"GPRD": pd.Series(100 * np.exp(rng.normal(0, .3, len(idx))), index=idx)}
        gd["GPRD_ACT"], gd["GPRD_THREAT"] = gd["GPRD"] * 0.8, gd["GPRD"] * 1.2
        gm = {"GPR": gd["GPRD"].resample("MS").mean()}
        gs = pd.Series(rng.normal(0, 1, 240), index=pd.date_range("2006-01-01", periods=240, freq="MS"))
        pw = {"Suez Canal": pd.DataFrame({"n_total": rng.integers(30, 60, 1100), "n_tanker": rng.integers(5, 20, 1100),
                                          "n_container": rng.integers(5, 20, 1100)}, index=pd.date_range("2023-01-01", periods=1100, freq="D"))}
    else:
        gd = get("GPR 일별", ES.gpr_daily) or {}
        gm = get("GPR 월별", ES.gpr_monthly) or {}
        gs = get("GSCPI", ES.nyfed_gscpi)
        pw = get("PortWatch 해협", lambda: retry_later(ES.portwatch_chokepoints, (0, 45))) or {}
    daily, dfail, dok = collect_geo_daily(repo, out_dir, today, synth)
    src["fail"] += dfail
    src["ok"] += dok
    last_fri = asof - pd.Timedelta(days=(asof.weekday() - 4) % 7)
    mkt = wk_ret(C["SPY"], last_fri)
    U = geo_universe(C, reps)
    out = {"asof": str(asof.date()), "pizza": PIZZA, "lists": {}, "state": {}, "validation": {}, "src": src}
    # ── 현재 상태(서술) ──
    if gd.get("GPRD") is not None and len(gd["GPRD"]):
        g = gd["GPRD"]
        m30 = g.rolling(30).mean()
        hist10 = m30[m30.index >= m30.index[-1] - pd.DateOffset(years=10)].dropna()
        out["state"]["gpr"] = {"last": str(g.index[-1].date()), "v": rnd(g.iloc[-1], 1), "ma7": rnd(g.tail(7).mean(), 1), "ma30": rnd(m30.iloc[-1], 1),
                               "pctl10y": rnd((hist10 < m30.iloc[-1]).mean() * 100, 0),
                               "act30": rnd(gd["GPRD_ACT"].tail(30).mean(), 1) if "GPRD_ACT" in gd else None,
                               "threat30": rnd(gd["GPRD_THREAT"].tail(30).mean(), 1) if "GPRD_THREAT" in gd else None,
                               "spark": [[str(d.date()), rnd(v, 1)] for d, v in g.rolling(7).mean().dropna().tail(180).iloc[::3].items()]}
    if gm.get("GPR") is not None and len(gm["GPR"]):
        # 나라별 위험(같은 파일의 GPRC_* · 표시 전용) — 비교 기준은 그 나라 자신의 직전 10년 평균과 1년 전 같은 달
        gc = []
        for c in GPR_C:
            s = gm.get("GPRC_" + c)
            if s is None or len(s) < 133 or not s.iloc[-121:-1].mean():
                continue
            gc.append({"c": c, "last": s.index[-1].strftime("%Y-%m"), "v": rnd(s.iloc[-1], 3), "avg10": rnd(s.iloc[-121:-1].mean(), 3), "ly": rnd(s.iloc[-13], 3),
                       "spark": [[d.strftime("%Y-%m"), rnd(v, 3)] for d, v in s.tail(36).items()]})
        if gc:
            out["state"]["gpr_c"] = gc
        out["state"]["gpr_m"] = {"last": gm["GPR"].index[-1].strftime("%Y-%m"), "v": rnd(gm["GPR"].iloc[-1], 1)}
    if gs is not None and len(gs):
        out["state"]["gscpi"] = {"last": gs.index[-1].strftime("%Y-%m"), "v": rnd(gs.iloc[-1], 2), "d3": rnd(gs.iloc[-1] - gs.iloc[-4], 2) if len(gs) > 4 else None,
                                 "spark": [[d.strftime("%Y-%m"), rnd(v, 2)] for d, v in gs.tail(36).items()]}
    cps = []
    for nm, d in (pw or {}).items():
        d = d.sort_index()
        if len(d) < 400 or "n_total" not in d:
            continue
        last = d.index[-1]
        w = d["n_total"][d.index > last - pd.Timedelta(days=7)].mean()
        ly = d["n_total"][(d.index > last - pd.Timedelta(days=372)) & (d.index <= last - pd.Timedelta(days=365))].mean()
        b23 = d["n_total"][d.index.year == 2023].mean()
        cps.append({"name": nm, "last": str(last.date()), "n7": rnd(w, 1), "ly7": rnd(ly, 1), "avg23": rnd(b23, 1), "yoy": rnd((w / ly - 1) * 100, 1) if ly else None,
                    "vs2023": rnd((w / b23 - 1) * 100, 1) if b23 else None,
                    "tanker7": rnd(d["n_tanker"].tail(7).mean(), 1) if "n_tanker" in d else None,
                    "container7": rnd(d["n_container"].tail(7).mean(), 1) if "n_container" in d else None})
    cps.sort(key=lambda x: -(x["n7"] or 0))
    if not cps and not synth:      # 오늘 못 받으면 이전 실행의 정리된 표를 그대로(날짜 표시) — 지어내지 않는다
        pg = ((jload(os.path.join(repo, "backtest", "alternative_data.json"), {}) or {}).get("geo") or {})
        prev = (pg.get("state") or {}).get("chokepoints") or []
        if prev:
            cps = prev
            out["state"]["chokepoints_stale"] = (pg.get("state") or {}).get("chokepoints_stale") or pg.get("asof")
    out["state"]["chokepoints"] = cps
    gdl = []
    for k, nm, _ in GDELT_Q:
        d = daily.get("gdelt", {}).get(k)
        if not d:
            gdl.append({"key": k, "name": nm, "status": "수집 실패"})
            continue
        s_ = pd.Series(d)
        s_.index = pd.to_datetime(s_.index)
        s_ = s_.sort_index()
        base = s_[s_.index <= s_.index[-1] - pd.Timedelta(days=7)].tail(180).mean()
        r7 = s_.tail(7).mean()
        gdl.append({"key": k, "name": nm, "last": str(s_.index[-1].date()), "v7": rnd(r7, 4), "base": rnd(base, 4),
                    "ratio": rnd(r7 / base, 2) if base else None, "days": int(len(s_)),
                    "spark": [[str(x.date()), rnd(v, 4)] for x, v in s_.rolling(7).mean().dropna().tail(120).iloc[::2].items()]})
    out["state"]["gdelt"] = gdl
    tsa = daily.get("tsa") or {}
    if tsa:
        s_ = pd.Series(tsa)
        s_.index = pd.to_datetime(s_.index)
        s_ = s_.sort_index()
        last = s_.index[-1]
        a7 = s_.tail(7).mean()
        ly = s_[(s_.index > last - pd.Timedelta(days=371)) & (s_.index <= last - pd.Timedelta(days=364))]
        out["state"]["tsa"] = {"last": str(last.date()), "v7": int(a7), "yoy": rnd((a7 / ly.mean() - 1) * 100, 1) if len(ly) >= 5 else None,
                               "days": int(len(s_))}
    px = {}
    for t, nm in (("CL=F", "WTI 선물"), ("BZ=F", "브렌트 선물"), ("NG=F", "천연가스 선물"), ("GC=F", "금 선물"), ("SI=F", "은 선물"),
                  ("HG=F", "구리 선물"), ("DX-Y.NYB", "달러 지수"), ("BDRY", "건화물 운임 ETF"), ("^OVX", "원유 변동성(OVX)"), ("^GVZ", "금 변동성(GVZ)")):
        if t in C:
            s_ = C[t].loc[:asof].dropna()
            if len(s_) > 61:
                px[t] = {"name": nm, "v": rnd(s_.iloc[-1], 3), "d20": rnd((s_.iloc[-1] / s_.iloc[-21] - 1) * 100, 1),
                         "d60": rnd((s_.iloc[-1] / s_.iloc[-61] - 1) * 100, 1), "last": str(s_.index[-1].date())}
    if "GC=F" in C and "SI=F" in C and "HG=F" in C:
        a = (C["GC=F"] / C["SI=F"]).loc[:asof].dropna()
        b = (C["HG=F"] / C["GC=F"]).loc[:asof].dropna()
        if len(a) > 61 and len(b) > 61:
            px["ratios"] = {"gold_silver": rnd(a.iloc[-1], 1), "gold_silver_d60": rnd((a.iloc[-1] / a.iloc[-61] - 1) * 100, 1),
                            "copper_gold_x1000": rnd(b.iloc[-1] * 1000, 3), "copper_gold_d60": rnd((b.iloc[-1] / b.iloc[-61] - 1) * 100, 1)}
    out["state"]["prices"] = px
    # ── 순위 5종 ──
    names = {k: u["name"] for k, u in U.items()}
    if gd.get("GPRD") is not None and len(gd["GPRD"]) > 400:
        f = np.log(gd["GPRD"].resample("W-FRI").mean()).diff()
        f = f[(f.index >= "2016-01-01") & (f.index <= last_fri)]
        out["lists"]["georisk"] = sens_rank(U, f, mkt, "지정학적 위험 민감 테마",
                                            "GPR(지정학 위험 지수) 주간 상승 1표준편차일 때 그 주 시장 대비 수익(%) — 과거 상관, 인과 아님")
        out["validation"]["georisk"] = oos_stability(U, f, mkt)
    else:
        out["lists"]["georisk"] = {"rows": [], "status": "수집 실패 — GPR 자료 없음", "na": list(names.values())}
    oil = raw_econ.get("us_wti") if raw_econ.get("us_wti") is not None and len(raw_econ.get("us_wti")) > 500 else C.get("CL=F")
    gas = raw_econ.get("us_hh") if raw_econ.get("us_hh") is not None and len(raw_econ.get("us_hh")) > 500 else C.get("NG=F")
    comm = {}
    for nm, s_ in (("유가", oil), ("천연가스", gas), ("구리", C.get("HG=F"))):
        if s_ is not None:
            s_ = s_[s_ > 0]
            f = wk_ret(s_, last_fri)
            comm[nm] = f[f.index >= "2016-01-01"]
    best = {}
    for nm, f in comm.items():
        r = sens_rank(U, f, mkt, "", "")
        for row in r["rows"]:
            cur = best.get(row["key"])
            if cur is None or abs(row["t"] or 0) > abs(cur["t"] or 0):
                s20 = {"유가": oil, "천연가스": gas, "구리": C.get("HG=F")}[nm]
                s20 = s20.loc[:asof].dropna() if s20 is not None else None
                ch20 = float(np.log(s20.iloc[-1] / s20.iloc[-21])) if s20 is not None and len(s20) > 21 else None
                sdw = float(f.std())
                row = dict(row, factor=nm, ch20=rnd(ch20 * 100, 1) if ch20 is not None else None,
                           scen=rnd(row["g"] * ch20 * 100, 2) if ch20 is not None else None, sd=rnd(sdw * 100, 2))
                best[row["key"]] = row
    if best:
        rows = sorted(best.values(), key=lambda r: -abs(r["eff"] or 0))
        for i, r in enumerate(rows, 1):
            r["rank"] = i
        out["lists"]["commodity"] = {"rows": rows, "top": 10, "status": "ok", "label": "원자재 공급 변화 민감 테마",
                                     "unit": "유가·천연가스·구리 중 가장 뚜렷한 요인 1표준편차(주간) 변화 때 시장 대비 수익(%) — 가격 변화는 수요·공급이 섞여 있고, 셋 중 가장 뚜렷한 것을 골라 유의성이 과대평가될 수 있다",
                                     "na": [n for k, n in names.items() if k not in best]}
    else:
        out["lists"]["commodity"] = {"rows": [], "status": "산출 불가", "na": list(names.values())}
    sh = []
    spy = C["SPY"].loc[:asof].dropna()
    for t, nm in SAFE:
        if t in C:
            s_ = C[t].loc[:asof].dropna()
            if len(s_) > 61:
                r20 = (s_.iloc[-1] / s_.iloc[-21] - 1) * 100
                r60 = (s_.iloc[-1] / s_.iloc[-61] - 1) * 100
                m20 = (spy.iloc[-1] / spy.iloc[-21] - 1) * 100
                m60 = (spy.iloc[-1] / spy.iloc[-61] - 1) * 100
                sh.append({"key": t, "name": f"{nm} ({t})", "rs20": rnd(r20 - m20, 2), "rs60": rnd(r60 - m60, 2), "r20": rnd(r20, 2),
                           "last": str(s_.index[-1].date())})
    sh.sort(key=lambda r: -(r["rs20"] if r["rs20"] is not None else -1e9))
    for i, r in enumerate(sh, 1):
        r["rank"] = i
    out["lists"]["safehaven"] = {"rows": sh, "top": 10, "status": "ok" if sh else "산출 불가", "label": "안전자산 상대강도",
                                 "unit": "20일 수익률 − S&P500(SPY) 20일 수익률(%p)",
                                 "riskoff_share": rnd(np.mean([r["rs20"] > 0 for r in sh]) * 100, 0) if sh else None}
    if gs is not None and len(gs) > 60:
        f = gs.diff()
        f.index = f.index + pd.offsets.MonthEnd(0)
        mk = mo_ret(C["SPY"])
        f = f[f.index >= "2016-01-31"]
        out["lists"]["supply"] = sens_rank(U, f, mk, "공급망 악화 영향 테마",
                                           "뉴욕 연준 공급망 압력지수(GSCPI) 월간 상승 1표준편차일 때 그 달 시장 대비 수익(%) — 낮을수록 악화에 약함",
                                           reverse=False, freq="M", minn=60)
        out["validation"]["supply"] = oos_stability(U, f, mk, freq="M")
    else:
        out["lists"]["supply"] = {"rows": [], "status": "수집 실패 — GSCPI 자료 없음", "na": list(names.values())}
    comp = []
    if all(t in C for t in ("HG=F", "GC=F", "DX-Y.NYB")):
        comp.append(wk_ret(C["HG=F"] / C["GC=F"], last_fri))
        comp.append(-wk_ret(C["DX-Y.NYB"], last_fri))
    if "069500.KS" in C and "KRW=X" in C:
        comp.append(wk_ret((C["069500.KS"].ffill(limit=3) / C["KRW=X"].ffill(limit=3)).dropna(), last_fri))
    if len(comp) >= 2:
        z = pd.concat([c_ / c_.std() for c_ in comp], axis=1).mean(axis=1, skipna=False).dropna()
        z = z[z.index >= "2016-01-01"]
        lst = sens_rank(U, z, mkt, "글로벌 경제환경 개선 테마",
                        "글로벌 경기 요인(구리/금 비율 상승·달러 약세·한국 증시 달러 환산 상승의 평균) 주간 1표준편차 상승 때 시장 대비 수익(%)")
        s4 = z.rolling(4).sum().dropna()
        lst["state"] = {"sum4": rnd(s4.iloc[-1], 2), "pctl": rnd((s4 < s4.iloc[-1]).mean() * 100, 0), "last": str(z.index[-1].date()),
                        "read": "개선" if s4.iloc[-1] > 0.5 else ("악화" if s4.iloc[-1] < -0.5 else "보합")}
        out["lists"]["global"] = lst
        out["validation"]["global"] = oos_stability(U, z, mkt)
    else:
        out["lists"]["global"] = {"rows": [], "status": "산출 불가 — 가격 자료 부족", "na": list(names.values())}
    rh = rank_hist.setdefault("geo", {})
    pk = sorted(k for k in rh if k < today)
    prev = rh[pk[-1]] if pk else {}
    for lst, v in out["lists"].items():
        pr = {k: i + 1 for i, k in enumerate(prev.get(lst, []))}
        for r in v.get("rows", []):
            r["prev"] = pr.get(r["key"])
    rh[today] = {lst: [r["key"] for r in v.get("rows", [])] for lst, v in out["lists"].items()}
    out["universe"] = {k: {"name": u["name"], "how": u["how"], "extra": u["extra"]} for k, u in U.items()}
    out["notes"] = ["민감도는 과거 주간(공급망은 월간) 수익률 회귀에서 나온 상관 계수다 — 인과가 아니고 미래 수익 예측도 아니다.",
                    "시장(S&P500) 움직임을 함께 넣어 '시장 대비' 효과만 본다. 표준오차는 뉴이-웨스트(HAC), 여러 테마 동시 검정은 BH로 보정했다.",
                    "'전후반 안정'은 표본을 반으로 나눠 두 구간 모두 같은 부호(|t|≥1)였다는 뜻이다(§2 반쪽 검증).",
                    "ETF 이력이 짧은 테마는 현재 구성 종목의 동일가중 지수를 과거로 늘린 것이다(생존 편향).",
                    "항공·여행·해운은 사이트 테마에 없는 보조 업종이라 이 순위에만 나온다(기존 테마 순위에는 넣지 않는다).",
                    "펜타곤 피자 지수는 비공식 혼잡도 지표라 어떤 점수·순위에도 넣지 않는다."]
    return out


# ═════════════════════════ 5. 검증 ═════════════════════════
def fwd_excess(U_s, bench, dates, h):
    """dates 각 시점 종가 → h거래일 뒤 수익률(%) − 벤치마크 같은 기간 수익률."""
    out = {}
    b = bench.dropna()
    for d in dates:
        bi = b.index.searchsorted(d, side="right") - 1
        if bi < 0 or bi + h >= len(b):
            continue
        d0, d1 = b.index[bi], b.index[bi + h]
        rb = b.iloc[bi + h] / b.iloc[bi] - 1
        row = {}
        for k, s in U_s.items():
            a0, a1 = s.asof(d0), s.asof(d1)
            if a0 and a1 and np.isfinite(a0) and np.isfinite(a1) and s.index[0] <= d0:
                row[k] = ((a1 / a0 - 1) - rb) * 100
        out[d] = row
    return out

def eval_signal(sig, fwd, top=5, cost_bp=20):
    """sig: {date: {key: score}} (클수록 좋음) — IC·TOP5 적중률·TOP5/TOP10 초과수익·상하위 차·비용 차감·최대낙폭."""
    ic, t5, t10, sp, hit, turn = [], [], [], [], [], []
    prev = None
    for d in sorted(sig):
        if d not in fwd:
            continue
        ks = [k for k in sig[d] if sig[d][k] is not None and np.isfinite(sig[d][k]) and k in fwd[d]]
        if len(ks) < 12:
            continue
        sc = np.array([sig[d][k] for k in ks])
        fr = np.array([fwd[d][k] for k in ks])
        ic.append(sst.spearmanr(sc, fr)[0])
        o = np.argsort(-sc)
        top_k = [ks[i] for i in o[:top]]
        t5.append(fr[o[:top]].mean() - fr.mean())
        t10.append(fr[o[:10]].mean() - fr.mean())
        sp.append(fr[o[:top]].mean() - fr[o[-top:]].mean())
        hit.append(float((fr[o[:top]] > 0).mean()))
        turn.append(len(set(top_k) - set(prev)) / top if prev else 1.0)
        prev = top_k
    n = len(ic)
    if n < 12:
        return {"n": n, "status": "표본 부족"}
    ic = np.array(ic)
    lag = 3
    tt = ols_hac(ic, np.ones((n, 1)), lags=lag)
    net = np.array(t5) - np.array(turn) * cost_bp / 100
    eq = np.cumsum(net)
    mdd = float((eq - np.maximum.accumulate(eq)).min())
    h = n // 2
    return {"n": n, "ic": rnd(ic.mean(), 3), "ic_t": rnd(tt[1][0], 2), "p": rnd(tt[2][0], 4),
            "ic_h1": rnd(ic[:h].mean(), 3), "ic_h2": rnd(ic[h:].mean(), 3),
            "top5": rnd(np.mean(t5), 2), "top10": rnd(np.mean(t10), 2), "spread": rnd(np.mean(sp), 2),
            "hit5": rnd(np.mean(hit) * 100, 1), "top5_net": rnd(net.mean(), 2), "turnover": rnd(np.mean(turn) * 100, 0), "mdd": rnd(mdd, 1)}

def run_validation(C, tech, Zecon, asof, opt_days, keys):
    """모형 비교(같은 날짜·같은 테마·같은 지평) — A 기술 · C 실물경제 · E 기술+실물경제. B·D·F·G는 옵션 이력이 쌓여야 한다."""
    U_s = {}
    for k in keys:
        s, how = theme_index(C, k)
        if s is not None:
            U_s[k] = s.dropna()
    ds = sorted(tech["us"])
    me = sorted(pd.Timestamp(max(d for d in ds if d[:7] == m)) for m in {d[:7] for d in ds})   # 달마다 마지막 거래일
    me = [d for d in me if d >= pd.Timestamp("2016-06-30")]
    A = {d: {k: -r["score"] for k, r in tech["us"][str(d.date())].items()} for d in me}
    Cs = {d: {k: v.get("z") for k, v in theme_scores_at(d, Zecon, keys).items() if v and v.get("z") is not None and v.get("wsum", 0) >= 0.5}
          for d in me} if Zecon else {}

    def pct(dct):
        ks = [k for k in dct if dct[k] is not None and np.isfinite(dct[k])]
        if not ks:
            return {}
        r = sst.rankdata([dct[k] for k in ks]) / len(ks)
        return dict(zip(ks, r))
    E = {}
    for d in me:
        a, c = pct(A.get(d, {})), pct(Cs.get(d, {}))
        both = set(a) & set(c)
        E[d] = {k: (a[k] + c[k]) / 2 for k in both}
    common = {d: set(A[d]) & set(Cs.get(d, {})) for d in me}
    same = lambda sig: {d: {k: v for k, v in sig.get(d, {}).items() if k in common[d]} for d in me}
    res = {"horizons": [1, 3, 5, 10, 20, 60], "models": {}, "months": len(me),
           "first": str(me[0].date()) if me else None, "last": str(me[-1].date()) if me else None}
    allp = []
    fws = {h: fwd_excess(U_s, C["SPY"], me, h) for h in res["horizons"]}
    for nm, sig in (("A", same(A)), ("C", same(Cs)), ("E", E)):
        res["models"][nm] = {}
        for h in res["horizons"]:
            r = eval_signal(sig, fws[h])
            res["models"][nm][str(h)] = r
            if r.get("p") is not None:
                allp.append((nm, str(h), r["p"]))
    q = OX.bh([p for _, _, p in allp])
    for (nm, h, _), qq in zip(allp, q):
        r = res["models"][nm][h]
        r["q"] = rnd(qq, 3)
        ok = qq < 0.10 and r["n"] >= 50 and np.sign(r["ic_h1"] or 0) == np.sign(r["ic_h2"] or 0) == np.sign(r["ic"] or 0) and (r["ic"] or 0) > 0
        r["verdict"] = "예측력 확인(BH q<0.10·전후반 같은 부호)" if ok else "예측력 미확인"
    for nm in ("B", "D", "F", "G"):
        res["models"][nm] = {"status": f"예측력 미확인 — 옵션 이력 누적 중({opt_days}거래일, 최소 250거래일 필요)"}
    res["names"] = {"A": "기술(사이트 테마 산식)", "B": "옵션 수급", "C": "실물경제", "D": "기술+옵션", "E": "기술+실물경제",
                    "F": "옵션+실물경제", "G": "기술+옵션+실물경제"}
    res["notes"] = ["월말마다 그 시점에 발표됐을 자료만 쓴다(관측 월말 + 지표별 발표 지연일). 단, 과거 값은 현재 개정치다 — 최초 발표치 이력은 오늘부터 쌓는다(economic_history).",
                    "초과수익 = 테마 수익률 − S&P500(SPY) 같은 기간 수익률. TOP5 초과는 그날 전체 테마 평균 대비, 비용은 교체 비율 × 0.2%(왕복)로 뺐다.",
                    "IC = 점수 순위와 이후 수익 순위의 스피어만 상관(월평균). t값은 뉴이-웨스트, 여러 모형·지평 동시 검정은 BH 보정.",
                    "테마 지수는 ETF(이력 충분) 또는 현재 구성 종목 동일가중(생존 편향 — 과거 성적이 부풀 수 있다).",
                    "실물경제 가중치는 수익률에 맞춰 고른 값이 아니라 미리 정한 값이다. 그래도 설계 시점이 2026년이라 완전한 표본 외 검증은 아니다."]
    return res

def vol_validation(C, asof):
    """내재변동성 지수 vs 이후 20거래일 실현변동성(연율, %) — 변동성 위험 순위의 근거 확인."""
    out = []
    for iv, und in (("^VIX", "SPY"), ("^VXN", "QQQ"), ("^RVX", "IWM"), ("^GVZ", "GLD"), ("^OVX", "USO")):
        if iv not in C or und not in C:
            continue
        p = C[und].dropna()
        lr = np.log(p).diff()
        rv = lr.rolling(20).std().shift(-20) * math.sqrt(252) * 100
        d = pd.concat([C[iv].reindex(p.index), rv], axis=1, keys=["iv", "rv"]).dropna()
        d = d[(d.index >= "2016-01-01") & (d.index <= asof)]
        if len(d) < 500:
            continue
        hi = d["iv"] >= d["iv"].quantile(0.8)
        med = d["rv"].median()
        out.append({"iv": iv, "und": und, "n": int(len(d)), "rho": rnd(sst.spearmanr(d["iv"], d["rv"])[0], 2),
                    "prem": rnd((d["iv"] - d["rv"]).mean(), 1), "hit_hi": rnd((d.loc[hi, "rv"] > med).mean() * 100, 0), "base": 50})
    return out

def leadlag(Zecon, C, keys, max_lag=6):
    """실물경제 점수(월) ↔ 테마 월간 시장 대비 수익 — 시차별 상관(테마별 평균 제거). 상관이지 인과가 아니다."""
    if not Zecon:
        return None
    mk = mo_ret(C["SPY"])
    me = pd.date_range("2016-01-31", C.index[-1], freq="ME")
    sc = pd.DataFrame({d: {k: (v or {}).get("z") for k, v in theme_scores_at(d, Zecon, keys).items()} for d in me}).T.astype(float)
    rows = []
    for k in keys:
        s, _ = theme_index(C, k)
        if s is None or k not in sc:
            continue
        r = (mo_ret(s) - mk).reindex(me)
        rows.append(pd.DataFrame({"z": sc[k] - sc[k].mean(), "r": r - r.mean(), "k": k}))
    if not rows:
        return None
    out = []
    for L in range(-max_lag, max_lag + 1):
        xs, ys = [], []
        for d in rows:
            a = pd.concat([d["z"], d["r"].shift(-L)], axis=1).dropna()
            xs += list(a.iloc[:, 0])
            ys += list(a.iloc[:, 1])
        if len(xs) > 100:
            rho, p = sst.spearmanr(xs, ys)
            out.append({"lag": L, "rho": rnd(rho, 3), "p": rnd(p, 4), "n": len(xs)})
    return out


# ═════════════════════════ 6. 교차 분석(기술 × 옵션 × 실물경제) ═════════════════════════
CROSS_TYPES = [("triple", "① 삼중 교차 강세", "기술 상위 1/3 · 옵션 수급 상위 1/3 · 실물경제 점수 60 이상"),
               ("lead", "② 선행 발굴 후보", "실물경제 60 이상(가속 또는 70 이상)인데 기술 순위는 아래쪽 절반"),
               ("flow", "③ 수급 개선 후보", "옵션 수급 상위 40%(또는 전일 대비 개선)인데 기술 순위는 아래쪽 절반"),
               ("hot", "④ 과열·괴리 주의", "기술 상위 1/4인데 실물경제 40 이하이거나 변동성 위험 상위 20%"),
               ("rebound", "⑤ 기술적 반등 관찰", "20거래일 전 기술 하위 1/3에서 8계단 이상 올라옴(옵션 수급 악화 상위면 제외)"),
               ("weak", "⑥ 동반 약화 경고", "기술 하위 1/3 · 실물경제 40 이하 · 옵션 수급 하위 1/3(옵션 없으면 2중)")]

def run_cross(tech, opt, econ_detail, C, asof, reps, site, Zecon, keys, rank_hist, today):
    ds = sorted(tech["us"])
    if not ds:
        return {"status": "산출 불가 — 기술 순위 없음"}
    cur = tech["us"][ds[-1]]
    N = len(cur)
    otm = (opt or {}).get("themes", {})
    o_ok = {k: v for k, v in otm.items() if v.get("strong") is not None}
    o_rank = {k: i + 1 for i, k in enumerate(sorted(o_ok, key=lambda k: -o_ok[k]["strong"]))}
    v_rank = {k: i + 1 for i, k in enumerate(sorted([k for k in otm if otm[k].get("volrisk") is not None], key=lambda k: -otm[k]["volrisk"]))}
    worsen = {r["key"] for r in ((opt or {}).get("rank", {}).get("worsen", {}).get("rows", []) or [])[:10]}
    improve = {r["key"]: r for r in ((opt or {}).get("rank", {}).get("improve", {}).get("rows", []) or [])}
    e_ok = {k: v for k, v in (econ_detail or {}).items() if v.get("score") is not None}
    e_rank = {k: i + 1 for i, k in enumerate(sorted(e_ok, key=lambda k: -e_ok[k]["z"]))}
    site_cur = {}
    sd = sorted(tech["site"])
    if sd:
        site_cur = {r["name"]: r["rank"] for r in tech["site"][sd[-1]]}
    spy = C["SPY"].loc[:asof].dropna()
    rows = []
    for t in THEMES:
        k = t["key"]
        tr = cur.get(k)
        P_t = 1 - (tr["rank"] - 1) / max(N - 1, 1) if tr else None
        P_o = 1 - (o_rank[k] - 1) / max(len(o_rank) - 1, 1) if k in o_rank else None
        P_v = 1 - (v_rank[k] - 1) / max(len(v_rank) - 1, 1) if k in v_rank else None
        ed = e_ok.get(k)
        P_e = ed["score"] / 100 if ed else None
        acc = ed.get("accel") if ed else None
        ch20, ch60, ch120 = (rank_change(tech["us"], k, n) for n in (20, 60, 120))
        prev20 = None
        if len(ds) > 20 and tech["us"][ds[-21]].get(k):
            prev20 = 1 - (tech["us"][ds[-21]][k]["rank"] - 1) / max(len(tech["us"][ds[-21]]) - 1, 1)
        s, _ = theme_index(C, k)
        rs60 = None
        if s is not None:
            s = s.loc[:asof].dropna()
            if len(s) > 61 and len(spy) > 61:
                rs60 = (s.iloc[-1] / s.iloc[-61] - spy.iloc[-1] / spy.iloc[-61]) * 100
        typ, why = [], []
        d_imp = (improve.get(k) or {}).get("val")
        checks = {
            "triple": None if None in (P_t, P_o, P_e) else (P_t >= 2 / 3 and P_o >= 2 / 3 and P_e >= 0.6),
            "lead": None if None in (P_t, P_e) else (P_e >= 0.6 and ((acc or 0) >= 0.25 or P_e >= 0.7) and P_t <= 0.5),
            "flow": None if None in (P_t, P_o) else ((P_o >= 0.6 or (d_imp is not None and d_imp > 0 and k in improve and improve[k]["rank"] <= 10)) and P_t <= 0.5),
            "hot": None if P_t is None or (P_e is None and P_v is None) else (P_t >= 0.75 and ((P_e is not None and P_e <= 0.4) or (P_v is not None and P_v >= 0.8))),
            "rebound": None if (prev20 is None or ch20 is None) else (prev20 <= 1 / 3 and ch20 >= 8 and k not in worsen),
            "weak": None if None in (P_t, P_e) else (P_t <= 1 / 3 and P_e <= 0.4 and (P_o is None or P_o <= 1 / 3)),
        }
        for code, lab, _ in CROSS_TYPES:
            if checks[code]:
                typ.append(code)
        if tr:
            why.append(f"기술 {tr['rank']}/{N}위(20일 {tr['m20']:+.1f}% · 20일선 위 {tr['br']}%)")
        if k in o_rank:
            why.append(f"옵션 수급 {o_rank[k]}/{len(o_rank)}위")
        if ed:
            why.append(f"실물경제 {ed['score']:.0f}점" + (f"(가속 {acc:+.2f})" if acc is not None else ""))
        qs = [q for q in ((otm.get(k) or {}).get("q"), (econ_detail.get(k) or {}).get("q") if econ_detail else None) if q]
        pillars = sum(x is not None for x in (P_t, P_o, P_e))
        rel = ("높음" if pillars == 3 and all(q == "높음" for q in qs) else "보통" if pillars >= 2 else "낮음") + f" ({pillars}/3 자료)"
        sc_ = (site.get(k) or (None, None))[0]
        rows.append({"key": k, "name": t["name"], "rep": reps.get(k, []), "site_cat": sc_, "site_rank": site_cur.get(sc_) if sc_ else None,
                     "site_n": len(site_cur), "tech": tr["rank"] if tr else None, "tech_n": N, "tech_score": tr["score"] if tr else None,
                     "opt": o_rank.get(k), "opt_n": len(o_rank), "econ": e_rank.get(k), "econ_n": len(e_rank),
                     "econ_score": ed["score"] if ed else None, "accel": rnd(acc, 2), "acc_lab": (econ_detail.get(k) or {}).get("acc_lab") if econ_detail else None,
                     "types": typ, "checks": checks, "why": why, "rel": rel, "P": {"t": rnd(P_t, 3), "o": rnd(P_o, 3), "e": rnd(P_e, 3), "v": rnd(P_v, 3)},
                     "ch20": ch20, "ch60": ch60, "ch120": ch120, "rs60": rnd(rs60, 2),
                     "oz": rnd((o_ok.get(k) or {}).get("strong"), 2), "ez": (e_ok.get(k) or {}).get("z")})
    lists = {}
    sortkey = {"triple": lambda r: -(r["P"]["t"] + r["P"]["o"] + r["P"]["e"]), "lead": lambda r: -(r["econ_score"] or 0) + (r["P"]["t"] or 0),
               "flow": lambda r: -(r["P"]["o"] or 0), "hot": lambda r: -(r["P"]["t"] or 0), "rebound": lambda r: -(r["ch20"] or 0),
               "weak": lambda r: (r["P"]["t"] or 0) + (r["P"]["e"] or 0)}
    for code, lab, rule in CROSS_TYPES:
        sel = sorted([r for r in rows if code in r["types"]], key=sortkey[code])
        na = [r["name"] for r in rows if r["checks"][code] is None]
        lists[code] = {"title": lab, "rule": rule, "keys": [r["key"] for r in sel], "na": na,
                       "status": "ok" if len(na) < len(rows) else "판정 불가 — 필요한 자료 없음"}
    heat = [{"key": r["key"], "name": r["name"], "t": r["P"]["t"], "o": r["P"]["o"], "e": r["P"]["e"]} for r in rows]
    quad_oe = [{"key": r["key"], "name": r["name"], "x": r["oz"], "y": rnd(r["ez"], 2)} for r in rows if r["oz"] is not None and r["ez"] is not None]
    quad_re = [{"key": r["key"], "name": r["name"], "x": r["rs60"], "y": rnd(r["ez"], 2), "acc": r["accel"]} for r in rows if r["rs60"] is not None and r["ez"] is not None]
    div = []
    if Zecon:
        me = [d for d in ds if pd.Timestamp(d) >= pd.Timestamp(asof) - pd.DateOffset(months=25)]
        me = sorted({max(x for x in me if x[:7] == m) for m in {d[:7] for d in me}})
        tr_ = {}
        for d in me:
            sc = {k: v.get("z") for k, v in theme_scores_at(pd.Timestamp(d), Zecon, [t["key"] for t in THEMES]).items() if v and v.get("z") is not None}
            ek = sorted(sc, key=lambda k: -sc[k])
            ep = {k: 1 - i / max(len(ek) - 1, 1) for i, k in enumerate(ek)}
            tk = tech["us"][d]
            for k in ep:
                if k in tk:
                    tr_.setdefault(k, []).append([d[:7], rnd((1 - (tk[k]["rank"] - 1) / max(len(tk) - 1, 1) - ep[k]) * 100, 0)])
        big = sorted(tr_, key=lambda k: -abs(tr_[k][-1][1] or 0))[:8]
        div = [{"key": k, "name": TH[k]["name"], "pts": tr_[k]} for k in big]
    rh = rank_hist.setdefault("cross", {})
    rh[today] = {code: v["keys"] for code, v in lists.items()}
    return {"asof": str(pd.Timestamp(ds[-1]).date()), "rows": rows, "lists": lists, "types": CROSS_TYPES,
            "viz": {"heat": heat, "quad_oe": quad_oe, "quad_re": quad_re, "div": div},
            "notes": ["교차 유형은 규칙으로만 나눈다(아래 규칙 표). 점수를 새로 만들지 않고 세 순위의 백분위를 그대로 쓴다.",
                      "기존 테마 순위 = 지금 사이트 테마 순위(원장 그대로, 화면과 같은 함수). 43개 테마 중 사이트 분류와 이어진 16개만 값이 있다.",
                      "기술 순위 = 같은 화면 함수(20일 수익률 순위 + 20일선 위 비율 순위)를 43개 테마 구성 종목에 적용한 것.",
                      "자료가 없는 축은 '순위 산출 불가'로 남기고 순위를 아래로 밀지 않는다. 미국·한국은 따로 본다(국내 상장 ETF는 미국 입력에 넣지 않음).",
                      "교차 유형은 관찰 분류다 — 검증 전에는 매수·매도 신호가 아니다."]}

def run_cross_kr(tech, econ_kr, kr_groups):
    ds = sorted(tech.get("kr") or {})
    rows = []
    cur = tech["kr"][ds[-1]] if ds else {}
    N = len(cur)
    for cat, mem in sorted(kr_groups.items(), key=lambda kv: (cur.get(kv[0], {}).get("rank") or 999, kv[0])):
        tr = cur.get(cat)
        ed = (econ_kr or {}).get(f"kr:{cat}") or {}
        rows.append({"name": cat, "rep": mem[:3], "n": len(mem), "tech": tr["rank"] if tr else None, "tech_n": N,
                     "m20": tr["m20"] if tr else None, "br": tr["br"] if tr else None,
                     "ch20": rank_change(tech["kr"], cat, 20) if tr else None,
                     "econ": ed.get("score"), "econ_status": ed.get("status") or "연결 지표 없음",
                     "opt": None, "types": [], "why": ["기술 순위만 산출" if tr else "종목 3개 미만 — 순위 산출 불가"]})
    return {"asof": ds[-1] if ds else None, "rows": rows,
            "notes": ["국장은 미국과 따로 본다. 국내 개별주 옵션은 공개 자료가 없어 옵션 축은 '자료 없음'이다.",
                      "실물경제 축은 관세청 수출입 자료(무료 키)가 들어오면 채워진다 — 그 전에는 '키 필요 · 준비 중'."]}


# ═════════════════════════ 7. 상단 요약 · 실행 ═════════════════════════
def summary_line(opt, econ, geo, cross):
    s = {}
    try:
        spy = opt["index"].get("SPY", {})
        g, vp = spy.get("gexA_adv"), spy.get("vix_pctl")
        lab = "안정(양감마)" if (g is not None and g > 0 and (vp or 0) < 70) else ("불안(음감마·고변동)" if (g is not None and g < 0) or (vp or 0) >= 80 else "중립")
        s["flow"] = {"label": lab, "text": f"S&P500(SPY) {fmtv('gexA_adv', g)} · {fmtv('pcr_oi', spy.get('pcr_oi'))} (딜러 가정 시나리오)", "asof": opt["meta"]["session"]}
        top = (opt["rank"].get("volrisk", {}).get("rows") or [{}])[0]
        s["vol"] = {"label": f"VIX {spy.get('vix', '—')} ({vp if vp is not None else '—'}백분위)" if spy.get("vix") else "VIX 자료 없음",
                    "text": f"변동성 위험 1위 {top.get('name', '—')}", "asof": opt["meta"]["session"]}
    except Exception:
        s["flow"] = {"label": "자료 없음", "text": "옵션 자료 수집 실패 또는 누적 전"}
        s["vol"] = {"label": "자료 없음", "text": ""}
    try:
        dt_ = econ["us"]["detail"]
        sc = [v["score"] for v in dt_.values() if v.get("score") is not None]
        acc = [v.get("accel") for v in dt_.values() if v.get("accel") is not None]
        up, dn = sum(a > 0.25 for a in acc), sum(a < -0.25 for a in acc)
        med = float(np.median(sc)) if sc else None
        lab = "개선 우위" if up > dn * 1.5 else ("둔화 우위" if dn > up * 1.5 else "혼조")
        s["econ"] = {"label": lab, "text": f"테마 실물경제 점수 중앙값 {med:.0f} · 가속 {up} · 둔화 {dn}" if med is not None else "산출 불가",
                     "asof": econ["meta"]["updated"]}
    except Exception:
        s["econ"] = {"label": "자료 없음", "text": ""}
    ch = []
    try:
        for r in econ["us"]["lists"]["A"]["rows"][:10]:
            if r.get("prev") and abs(r["prev"] - r["rank"]) >= 3:
                ch.append((abs(r["prev"] - r["rank"]), f"실물경제 {r['name']} {r['prev']}→{r['rank']}위"))
        for r in opt["rank"]["strong"]["rows"][:10]:
            if r.get("prev") and abs(r["prev"] - r["rank"]) >= 3:
                ch.append((abs(r["prev"] - r["rank"]), f"옵션 수급 {r['name']} {r['prev']}→{r['rank']}위"))
    except Exception:
        pass
    try:
        g = geo["state"]["gpr"]
        ch.append((0, f"지정학 위험(GPR 30일) {g['ma30']} · 10년 {g['pctl10y']:.0f}백분위"))
    except Exception:
        pass
    s["changes"] = [x for _, x in sorted(ch, key=lambda x: -x[0])[:3]] or ["전일 대비 큰 순위 변화 없음(또는 전일 자료 누적 전)"]
    s["updated"] = {"options": (opt or {}).get("meta", {}).get("session"), "econ": (econ or {}).get("meta", {}).get("updated"),
                    "geo": (geo or {}).get("asof"), "cross": (cross or {}).get("asof")}
    return s

def src_status(k, ok, fail):
    if ok and not fail:
        return "정상"
    if ok:
        return "일부 실패"
    if k == "customs":
        return "키 필요"
    return "실패" if fail else "이번 실행에서 안 받음"

def retry_later(fn, waits=(0, 45)):
    """일시 거부(403·429·시간 초과)에 한 번 더 — 그래도 안 되면 예외를 그대로 올린다."""
    last = None
    for w in waits:
        if w:
            time.sleep(w)
        try:
            return fn()
        except Exception as e:
            last = e
    raise last

def merge_src_status(econ, geo, px_n, px_want, opt):
    """지정학(GPR·GSCPI·PortWatch·GDELT·TSA)과 야후는 run_econ 뒤에 받으므로 여기서 출처 상태를 채운다.
    (이전엔 이 다섯 곳과 야후가 받았는데도 '실패'로 찍혔다 — 2026-12-15 첫 실제 실행에서 발견)"""
    S = econ.get("sources") or {}
    if (econ.get("meta") or {}).get("synthetic"):
        return
    G = (geo or {}).get("src") or {}
    for k, pref in (("gpr", ("GPR",)), ("nyfed", ("GSCPI",)), ("portwatch", ("PortWatch",)), ("gdelt", ("GDELT",)), ("tsa", ("TSA",))):
        if k in S and geo is not None:
            ok = [x for x in G.get("ok", []) if x.startswith(pref)]
            fl = [x for x in G.get("fail", []) if x.startswith(pref)]
            S[k].update(ok=ok, fail=fl, status=src_status(k, ok, fl))
    if "yahoo" in S:
        ok = [f"가격 {px_n}/{px_want}종목"] if px_n else []
        fl = [f"가격 미수신 {px_want - px_n}종목"] if px_want - px_n > 0 else []
        if opt and opt.get("meta"):
            m = opt["meta"]
            if not m.get("stale"):
                ok.append(f"옵션 {m.get('n_ok')}/{m.get('n_tickers')}종목")
            if m.get("fail"):
                fl.append(f"옵션 {md(m['fail']['session'])} 갱신 실패")
            elif m.get("failed"):
                fl.append(f"옵션 실패 {len(m['failed'])}종목")
        S["yahoo"].update(ok=ok, fail=fl, status=src_status("yahoo", ok, fl))

def keep_prev(repo, name, err):
    """실패한 부분은 이전 결과를 그대로 두고 '이전 자료'로 표시한다(기존 갱신을 막지 않는다)."""
    prev = jload(os.path.join(repo, "backtest", name), None)
    if prev:
        prev.setdefault("meta", {})["stale"] = f"이번 갱신 실패 — 이전 자료 표시 ({err[:120]})"
    return prev

def seed_econ_n(repo, rank_hist, today):
    """저장된 직전 파일의 '쓴 지표 수'를 그 날짜 이력으로 옮긴다 — 이미 있는 날짜·오늘 날짜는 건드리지 않는다."""
    old = jload(os.path.join(repo, "backtest", "alternative_data.json"), None) or {}
    day = (old.get("meta") or {}).get("updated") or ""
    nh = rank_hist.setdefault("econ_n", {})
    if not day or day >= today or day in nh:
        return
    got = {m: {r["key"]: r["n"] for r in (((old.get(m) or {}).get("lists") or {}).get("A") or {}).get("rows", []) if r.get("n") is not None} for m in ("us", "kr")}
    if any(got.values()):
        nh[day] = got

def run_econ(repo, out_dir, today, reps, rank_hist, kr_groups, synth):
    raw, st, extra = collect_econ(repo, out_dir, today, synth)
    key = "" if synth else os.environ.get("DATA_GO_KR_KEY", "").strip()
    cst, calls, clog = collect_customs(repo, out_dir, today, key)
    st["customs"] = {"ok": [f"{calls}회 조회"] if calls and not clog else [], "fail": clog if key else ["키 없음 — 준비 중(관세청 무료 키를 GitHub 비밀값 DATA_GO_KR_KEY로 넣으면 시작)"]}
    raw.update(customs_series(cst))
    raw_copy = {k: v for k, v in raw.items()}
    if synth:
        jobs, jfail = [], ["합성 모드 — 채용 게시판 미조회"]
    else:
        jobs, jfail = collect_jobs(repo, out_dir, today)
    IND, Z, M = build_indicators(raw, repo, out_dir, today, extra, synth)
    us_keys = [t["key"] for t in THEMES]
    names = {t["key"]: t["name"] for t in THEMES}
    kr_keys = [f"kr:{c}" for c in KR_THEMES]
    names.update({f"kr:{c}": c for c in KR_THEMES})
    kreps = {f"kr:{c}": kr_groups.get(c, [])[:3] for c in KR_THEMES}
    lab = "서술형 관찰 순위 — 예측력 미확인(검증 참조)"
    seed_econ_n(repo, rank_hist, today)
    us_lists, us_detail = econ_market(Z, IND, us_keys, names, reps, today, rank_hist, "us", lab)
    kr_lists, kr_detail = econ_market(Z, IND, kr_keys, names, kreps, today, rank_hist, "kr", lab)
    for k, v in kr_detail.items():
        if v["status"] != "ok" and any(REGI[i]["src"] == "customs" for i in REGI if REGI[i]["th"].get(k)):
            v["status"] = "순위 산출 불가 — 관세청 키 필요(준비 중)"
    for k, v in us_detail.items():
        v["q"] = next((r["q"] for L in us_lists.values() for r in L["rows"] if r["key"] == k), None)
        v["acc_lab"] = None if v.get("accel") is None else ("가속" if v["accel"] > 0.25 else "둔화" if v["accel"] < -0.25 else "보합")
    if not synth:
        st["jobs"] = {"ok": [f"{len(jobs)}개 회사 게시판"] if jobs else [], "fail": list(jfail)}
    srcs = {}
    for k, v in SRC.items():
        s_ = st.get(k, {"ok": [], "fail": []})
        srcs[k] = dict(v, ok=s_["ok"], fail=s_["fail"], status=src_status(k, s_["ok"], s_["fail"]))
    jobs_out = {"rows": jobs, "fail": jfail, "status": "누적 중" if not any((r.get("days") or 0) >= 28 for r in jobs) else "ok",
                "notes": ["회사 채용 페이지가 공개한 공고 목록(Greenhouse·Lever 공개 게시판 API)에서 공고 '수'만 센다. 본문·지원자 정보는 저장하지 않는다.",
                          "같은 제목·근무지 공고는 하나로 센다(중복 제거). 30일 안에 닫혔다 다시 열린 공고는 '재게시', 90일 넘게 열린 공고는 '상시 공고'로 따로 센다.",
                          "게시판 API는 회사 자체 채용 페이지용이다 — 제3자 이용 조건을 확인하지 못해 원자료 대신 집계 수치만 보여 준다.",
                          "기업 몇 곳의 공고 수라 업종 전체를 대표하지 않는다. 점수·순위에는 넣지 않는다(28일 이상 쌓이면 변화율만 표시)."]}
    alt = {"meta": {"updated": today, "generated_et": now_et().strftime("%Y-%m-%d %H:%M ET"), "synthetic": bool(synth),
                    "label": lab, "retail_real": extra.get("retail_real"), "bls_msg": extra.get("bls_msg")},
           "sources": srcs, "indicators": IND,
           "blocked": [b for b in BLOCKED if not (b.get("src") and srcs.get(b["src"], {}).get("status") == "정상")],   # 간헐 차단 출처는 받은 날엔 빼고 보여 준다
           "us": {"lists": us_lists, "detail": us_detail}, "kr": {"lists": kr_lists, "detail": kr_detail},
           "jobs": jobs_out, "eu_kr": extra.get("eu_kr"),
           "method": {"transform": TFNAME, "kind": KIND,
                      "formula": ["각 지표를 월 단위로 맞춘 뒤(일·주 자료는 월평균, 진행 중인 달은 뺌) 전년 대비·3개월 평균 전년 대비·5년 같은 달 평균 대비 등으로 바꾼다(계절성·기저효과 완화).",
                                  "그 값을 지난 60개월(최소 24개월) 중앙값·중앙절대편차로 표준화한다(로버스트 z, ±3에서 자름 — 이상치 완화).",
                                  "방향을 통일한다: 재고·금리처럼 오르면 나쁜 지표는 음(−) 가중치로 넣는다.",
                                  "서로 겹치는 지표(같은 묶음, 예: 주택 착공·허가·판매)는 묶음 안에서 먼저 평균을 낸 뒤 묶음 하나로 센다(이중 반영 방지).",
                                  "테마 점수 z = Σ 묶음가중·묶음평균 / Σ 묶음가중, 0~100 점수 = 100 × 정규분포 누적확률(z). 50이 자기 역사 평균.",
                                  "가속도 = 지금 z − 91일 전 z(그때 발표됐던 자료 기준). +0.25 초과 '가속', −0.25 미만 '둔화'.",
                                  "가중치 합이 0.5 미만이면 순위를 내지 않는다('순위 산출 불가'). 미발표 달은 0 변화가 아니라 마지막 유효값 그대로 둔다.",
                                  "소매판매는 소비자물가지수로 나눈 실질값(물가 자료 실패 시 명목으로 표시). 한국 수출은 금액(달러)·근무일당 기준."],
                      "weights": [{"id": r["id"], "name": r["name"], "cluster": r["cl"], "th": r["th"], "kind": KIND[r["kind"]], "tf": TFNAME[r["tf"]],
                                   "lag": r["lag"], "mkt": r["mkt"]} for r in REG]},
           "satellite": {"status": "방법만 공개 — 생산량 추정은 검증 전까지 내지 않음",
                         "methods": ["야간 조명(NASA Black Marble VNP46) — 산업단지·항만 밝기 변화. 계정(Earthdata) 필요라 자동 수집 보류.",
                                     "Sentinel-2 광학·Sentinel-1 레이더(Copernicus) — 주차장·야적장·건설 현장 면적 변화. 계정 필요, 판독 모형 검증 전.",
                                     "산불·열원(NASA FIRMS) — 정유·제철 설비 열원 탐지. 공개 CSV는 받을 수 있으나 설비 가동률과의 관계 검증 전이라 쓰지 않는다.",
                                     "위성 자료로 만든 생산량·가동률 추정치는 공식 통계와 맞춰 검증한 뒤에만 화면에 올린다."]},
           "retail_inventory": {"status": "수집 불가 — 허용된 해외 매장 재고 API 없음",
                                "notes": ["해외 소매점 재고·품절을 자동으로 긁는 것은 대부분 이용약관이 금지한다. 허용된 공개 API를 찾지 못했다.",
                                          "대신 미국 인구조사국 월간 소매판매(공식 통계)를 쓴다. 단일 매장 품절을 업종 전체로 넓혀 해석하지 않는다.",
                                          "수요 때문인 품절과 공급 때문인 품절은 매장 자료만으로 구분할 수 없다."]}}
    return alt, Z, raw_copy

def lite_summary(opt, econ, cross, summ=None):
    """econ_summary.json — 옵션·경제 탭 첫 화면(요약줄·① 시장 종합 요약·아코디언 제목·⑥의 지정학 안정성)에 필요한 부분만.
    큰 파일 셋과 '같은 모양'의 부분 사본이라 econ.js가 같은 코드로 그린다. 새 계산 없음(값은 큰 파일 그대로 복사).
    2026-12-16 원호스트 허락 요청 — 탭을 열 때 수백 KB 대신 이것만 받고, 큰 파일은 해당 아코디언을 펼칠 때 받는다."""
    def pick(d, keys):
        return {k: d[k] for k in keys if isinstance(d, dict) and k in d}
    o_l = a_l = c_l = None
    if opt:
        rk = opt.get("rank") or {}
        st = rk.get("strong") or {}
        spy = (opt.get("index") or {}).get("SPY")
        o_l = {"meta": pick(opt.get("meta") or {}, ("session", "oi_asof", "intraday", "stale", "fail", "fetched_et")),
               "rank": {"strong": {**pick(st, ("title", "status", "note", "top")),
                                   "rows": [pick(r, ("key", "name", "rank", "prev", "val", "rep")) for r in (st.get("rows") or [])[:5]]},
                        # 2026-12-16 3단계 — ① 초보자 보기의 '볼 것·위험' 줄(이름 3개씩)
                        **{k: {"rows": [pick(r, ("key", "name", "rank")) for r in ((rk.get(k) or {}).get("rows") or [])[:3]]}
                           for k in ("improve", "volrisk") if rk.get(k)}}}
        if isinstance(spy, dict):   # ① 초보자 보기의 '지금' 문장(S&P500 옵션 분위기)
            o_l["index"] = {"SPY": pick(spy, ("pcr_oi", "gexA_adv", "flipA_gap", "iv30", "rv20", "vix_name", "vix", "vix_pctl"))}
    if econ:
        A = (((econ.get("us") or {}).get("lists") or {}).get("A")) or {}
        g = econ.get("geo") or {}
        sh = (g.get("lists") or {}).get("safehaven") or {}
        gpr = (g.get("state") or {}).get("gpr") or {}
        a_l = {"meta": pick(econ.get("meta") or {}, ("updated", "stale", "generated_et", "label")),
               "us": {"lists": {"A": {**pick(A, ("title", "status", "note", "top")),
                                      "rows": [pick(r, ("key", "name", "rank", "prev", "score", "acc_lab", "rep")) for r in (A.get("rows") or [])[:5]]},
                                "B": {"rows": [pick(r, ("key", "name", "rank")) for r in
                                               ((((econ.get("us") or {}).get("lists") or {}).get("B") or {}).get("rows") or [])[:3]]}}},
               "geo": {"asof": g.get("asof"),
                       "state": {"gpr": pick(gpr, ("last", "ma30", "pctl10y"))} if gpr else {},
                       "lists": {"safehaven": {**pick(sh, ("riskoff_share", "status")),
                                               "rows": [pick(r, ("key", "name", "rs20")) for r in (sh.get("rows") or [])]}} if sh else {},
                       "validation": g.get("validation")}}
    if cross:
        L = cross.get("lists") or {}
        keep = {}
        for code in ("triple", "lead", "hot", "rebound", "weak"):   # 앞 둘은 ① 카드, 뒤 셋은 ① 초보자 보기의 '볼 것·위험' 줄
            keep[code] = {"keys": list(((L.get(code) or {}).get("keys") or [])[:5])}
        want = {k for v in keep.values() for k in v["keys"]}
        c_l = {"asof": cross.get("asof"), "lists": keep,
               "rows": [pick(r, ("key", "name", "tech", "opt", "econ", "econ_score", "rep")) for r in (cross.get("rows") or []) if r.get("key") in want]}
        if isinstance(cross.get("meta"), dict):
            c_l["meta"] = pick(cross["meta"], ("stale",))
    summ = summ or (opt or {}).get("summary") or (econ or {}).get("summary") or (cross or {}).get("summary")
    return {"note": "옵션·경제 탭 첫 화면용 부분 사본(option_daily·alternative_data·cross_analysis에서 그대로 복사) — 연구 자료, 원장 아님",
            "summary": summ, "opt": o_l, "alt": a_l, "cx": c_l,
            "ver": {"options": (o_l or {}).get("meta", {}).get("session"), "econ": (a_l or {}).get("meta", {}).get("updated"),
                    "cross": (c_l or {}).get("asof")}}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=os.path.dirname(HERE))
    ap.add_argument("--out", default=None)
    ap.add_argument("--parts", default="options,econ,geo,cross")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--selftest", action="store_true")
    ap.add_argument("--summary-only", action="store_true", help="저장된 세 파일에서 econ_summary.json만 다시 만든다(수집 없음)")
    ap.add_argument("--supplement", action="store_true",
                    help="누락분 보완: 같은 거래일이어도 공식 실물경제 자료와 가격만 다시 받는다. 옵션 자료·뉴스 보도량은 요청하지 않고 저장분을 그대로 쓴다")
    a = ap.parse_args()
    repo = os.path.abspath(a.repo)
    out = os.path.abspath(a.out or os.path.join(repo, "backtest"))
    if a.summary_only:
        bt = os.path.join(repo, "backtest")
        lo = lite_summary(jload(os.path.join(bt, "option_daily.json"), None), jload(os.path.join(bt, "alternative_data.json"), None),
                          jload(os.path.join(bt, "cross_analysis.json"), None))
        os.makedirs(out, exist_ok=True)
        jsave(os.path.join(out, "econ_summary.json"), lo)
        log(f"econ_summary.json만 다시 만듦 · {lo['ver']}")
        return 0
    synth = a.selftest
    parts = set(a.parts.split(","))
    global NO_GDELT
    if a.supplement:
        NO_GDELT = True
        parts.discard("options")             # 옵션 사슬은 그날 마감 직후 한 번만 찍는다 — 나중에 다시 받으면 다른 시점 자료가 섞인다
    os.makedirs(os.path.join(out, "option_history"), exist_ok=True)
    os.makedirs(os.path.join(out, "economic_history"), exist_ok=True)
    cal = nyse_cal()
    asof, sess_all = last_complete_session(cal)
    today = str(now_et().date())
    log(f"기준 거래일 {asof.date()} · 오늘(뉴욕) {today} · 부분 {sorted(parts)}{' · 합성' if synth else ''}")
    prev_opt = jload(os.path.join(repo, "backtest", "option_daily.json"), {}) or {}
    if not a.force and not a.supplement and not synth and prev_opt.get("meta", {}).get("session") == str(asof.date()):
        log("같은 거래일 자료가 이미 있다 — 건너뜀(--force로 다시 실행)")
        print("SKIP_DUPLICATE")
        return 0
    recover = False
    if not a.force and not a.supplement and not synth and "options" in parts:
        st = recover_state(prev_opt, jload(os.path.join(repo, "backtest", "cross_analysis.json"), {}) or {}, str(asof.date()))
        n_ = now_et()
        if st and pd.Timestamp(n_.date()) in set(sess_all) and asof < pd.Timestamp(n_.date()) and n_.time() >= dt.time(9, 30):
            st = "open"                      # 장중 호가가 지난 거래일 자료에 섞이지 않게 한다
        if st in ("wait", "open"):
            log("옵션 자동 복구 — " + ("방금 실패해 다음 실행에서 다시 받음" if st == "wait" else "다음 장이 열려 지난 거래일 옵션은 받지 않음"))
            print("SKIP_RECOVER")
            return 0
        if st == "recover":
            log("옵션 자동 복구 — 빠진 옵션 자료를 다시 받음(뉴스 보도량은 저장분 그대로)")
            recover = NO_GDELT = True
    rank_hist = jload(os.path.join(repo, "backtest", "econ_rank_history.json"), {}) or {}
    reps, site = theme_reps(repo)
    kr_groups = kr_universe(repo)
    tickers = sorted(set(price_universe()) | set(GEO_PX) | {t for v in kr_groups.values() for t in v})
    sess = sess_all[(sess_all >= pd.Timestamp("2015-01-01")) & (sess_all <= asof)]
    log(f"가격 {len(tickers)}종목 내려받기")
    px = OX.fetch_prices(tickers, "2015-01-01", synthetic=synth, sess=sess)
    # 보완 실행은 국장도 기준 거래일까지만 쓴다 — 늦게 돌면 국장이 하루 더 진행돼 있어 날짜가 섞인다
    px = {t: d.loc[:asof] if (a.supplement or recover or not is_kr(t)) else d for t, d in px.items()}
    C = closes(px)
    log(f"  가격 {len(px)}/{len(tickers)}종목")
    opt = econ = geo = cross = None
    if "options" in parts:
        try:
            opt, snap = run_options(repo, px, asof, sess_all, rank_hist, reps, synthetic=synth)
            jsave(opt_history_path(out, str(asof.date())), snap)
        except Exception as e:
            fail("options", e)
            opt = keep_options(repo, str(asof.date()), e)
            print(f"::error::옵션 자료 수집 실패 — 새 자료로 저장하지 않음({str(e)[:120]})")
    elif a.supplement and prev_opt.get("meta", {}).get("session") == str(asof.date()):
        opt = prev_opt                       # 교차 비교에는 저장된 그날 옵션 자료를 그대로 쓴다(다시 저장하지 않는다)
    Z, raw_e = {}, {}
    if "econ" in parts:
        try:
            econ, Z, raw_e = run_econ(repo, out, today, reps, rank_hist, kr_groups, synth)
        except Exception as e:
            fail("econ", e)
            econ = keep_prev(repo, "alternative_data.json", str(e))
    if "geo" in parts:
        try:
            geo = run_geo(repo, out, C, asof, reps, raw_e, rank_hist, today, synth)
        except Exception as e:
            fail("geo", e)
            geo = (keep_prev(repo, "alternative_data.json", str(e)) or {}).get("geo")
    tech = None
    if "cross" in parts:
        try:
            tmp = os.path.join(out, "_tmp")
            os.makedirs(tmp, exist_ok=True)
            tech = run_tech(repo, C, asof, kr_groups, tmp)
            cross = run_cross(tech, opt, (econ or {}).get("us", {}).get("detail"), C, asof, reps, site, Z, [t["key"] for t in THEMES], rank_hist, today)
            cross["kr"] = run_cross_kr(tech, (econ or {}).get("kr", {}).get("detail"), kr_groups)
            # 같은 거래일을 다시 돌면 파일이 이미 있으므로 거래일 집합으로 센다(연·월 폴더 포함)
            days = {os.path.basename(f)[:10] for f in opt_history_files(repo)}
            if opt and (opt.get("meta") or {}).get("session") == str(asof.date()):      # 직전 자료로 대신한 날은 세지 않는다
                days.add(str(asof.date()))
            n_opt = len(days)
            val = run_validation(C, tech, Z, asof, n_opt, [t["key"] for t in THEMES])
            val["vol"] = vol_validation(C, asof)
            val["leadlag"] = leadlag(Z, C, [t["key"] for t in THEMES])
            core = jload(os.path.join(repo, "backtest", "opex-core.json"), {}) or {}
            val["expiry_price_only"] = {"source": "옵션만기일 직전 주가흐름 분석(opex-core.json, ② 아코디언)", "n_hyp": len(core.get("hyp") or []),
                                        "note": "가격만으로 본 만기 효과 검증 — 옵션 자료를 쓰지 않는다. 결과는 ② 옵션만기일 직전 주가흐름의 가설 표에 있다."}
            val["expiry_options"] = {"status": f"누적 중 — 실제 옵션 스냅샷 {n_opt}거래일(만기 4회·약 250거래일 이상 필요)"}
            val["strike_sr"] = {"status": f"누적 중 — 콜·풋 벽(최대 미결제 행사가) 지지·저항 검증은 스냅샷 20거래일 이상부터"}
            cross["validation"] = val
            try:
                cross["ai_since"] = ai_since(repo, C, asof)          # 첫 화면 표시용 — 순위·점수·판정 계산에는 쓰지 않는다
            except Exception as e:
                log(f"  AI 픽 이후 수익률 건너뜀 {type(e).__name__} {str(e)[:120]}")
            import shutil
            shutil.rmtree(tmp, ignore_errors=True)
        except Exception as e:
            fail("cross", e)
            cross = keep_prev(repo, "cross_analysis.json", str(e))
    if econ is not None and geo is not None:
        econ["geo"] = geo
    if econ is not None:
        merge_src_status(econ, geo, len(px), len(tickers), opt)
    if econ and cross and cross.get("validation"):
        mv = cross["validation"]["models"].get("C", {})
        best = [h for h, r in mv.items() if isinstance(r, dict) and r.get("verdict", "").startswith("예측력 확인")]
        lab = f"관찰 순위 — 실물경제 모형 예측력 확인 지평: {', '.join(best)}거래일(검증 참조)" if best else "서술형 관찰 순위 — 예측력 미확인(검증 참조)"
        for m_ in ("us", "kr"):
            for L in econ[m_]["lists"].values():
                for r in L["rows"]:
                    r["valid"] = lab
        econ["meta"]["label"] = lab
    for sec in rank_hist.values():
        for k in sorted(sec)[:-400]:
            sec.pop(k, None)
    summ = summary_line(opt, econ, geo, cross)
    if opt and "options" in parts:
        opt["summary"] = summ
        jsave(os.path.join(out, "option_daily.json"), opt)
    if SIDE:                                 # 표시 전용 '테마별 경제 환경'(tools/theme-env.py)이 읽는다 — 위 점수·순위 계산에는 쓰지 않는다
        try:
            side, yr = TE.side(SIDE, C, today), None
            try:
                yr = theme_year(C, cross and cross.get("asof"))
            except Exception as e:
                log(f"  1년 초과수익률 건너뜀 {type(e).__name__} {str(e)[:120]}")
            jsave(os.path.join(out, "theme_side.json"), dict(side, yr=yr))
        except Exception as e:
            log(f"  theme_side.json 건너뜀 {type(e).__name__} {str(e)[:120]}")
    if econ:
        econ["summary"] = summ
        econ["errors"] = ERR
        jsave(os.path.join(out, "alternative_data.json"), econ)
    if cross:
        cross["summary"] = summ
        jsave(os.path.join(out, "cross_analysis.json"), cross)
    jsave(os.path.join(out, "econ_rank_history.json"), rank_hist)
    # 첫 화면용 요약 — 이번에 못 만든 부분은 저장소의 직전 파일로 채운다(새 계산 없음)
    bt = os.path.join(repo, "backtest")
    jsave(os.path.join(out, "econ_summary.json"), lite_summary(
        opt or jload(os.path.join(bt, "option_daily.json"), None),
        econ or jload(os.path.join(bt, "alternative_data.json"), None),
        cross or jload(os.path.join(bt, "cross_analysis.json"), None), summ))
    log(f"완료 · 오류 {len(ERR)}건", "; ".join(f"{e['part']}: {e['error'][:80]}" for e in ERR))
    return 0

if __name__ == "__main__":
    sys.exit(main())
