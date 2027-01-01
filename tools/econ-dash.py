#!/usr/bin/env python3
"""econ_dash.json — 옵션·경제 탭 첫 화면(오늘의 시장 상황 · 핵심 순위 4 · 보조 순위 4 · 분석 모델 비교표)용 요약.

2026-12-16 원호스트 허락 요청(옵션·경제 탭 통합 개편). 연구 자료 — 원장 아님.
- 새 계산 없음: backtest/의 결과 파일(각 연구 도구가 만든 것)에서 값을 그대로 복사하고 문장만 만든다.
  순위·점수·승률은 원래 파일과 같은 값·같은 순서다(화면이 두 곳에서 다른 숫자를 보이지 않게).
- 운영 판정(evaluate)·매수/매도·테마 점수·고점판독기·원장·백테스트 결과는 읽기만 한다.
- 모델 비교표는 아래 어댑터(파일별) + 아무 backtest/*.json의 최상위 "model_cards" 목록을 자동으로 모은다
  → 새 연구가 model_cards를 내면 메뉴를 새로 만들지 않고 같은 표에 붙는다.

  python tools/econ-dash.py --repo .            # backtest/econ_dash.json · backtest/econ_models.json
"""
import argparse, glob, json, os, re, sys
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))


def J(bt, name):
    p = os.path.join(bt, name)
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def g(d, *ks, default=None):
    for k in ks:
        if not isinstance(d, dict) or k not in d:
            return default
        d = d[k]
    return d


def num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v else None


def grade(n):
    """docs/승률-검증-방법론.md §5-1 표본 등급."""
    n = n or 0
    return "사용 가능" if n >= 50 else "방향만" if n >= 30 else "참고" if n >= 15 else "신뢰 불가"


def st(s, lab, base=None, h=None, ci_key="ci"):
    """한 기간 성적을 표 한 칸 모양으로."""
    if not isinstance(s, dict) or not s.get("n"):
        return None
    ci = s.get(ci_key) or s.get("ci_abs")
    return {"lab": lab, "n": s.get("n"), "win": num(s.get("hit_abs")), "win_exc": num(s.get("hit_exc")), "exc": num(s.get("exc")),
            "mdd": num(s.get("mdd")), "mdd_k": "곡선", "ci": ci if isinstance(ci, list) else None, "p": num(s.get("p")), "base": num(base),
            "halves": s.get("halves") or ([s["h1_abs"], s["h2_abs"]] if "h1_abs" in s else None), "grade": grade(s.get("n")), "h": h}


def usd(b):
    if num(b) is None:
        return "—"
    return f"{abs(b) / 1000:.2f}조 달러" if abs(b) >= 1000 else f"{round(abs(b) * 10):,}억 달러"


def jo(s, a, b):
    """받침 따라 조사(이/가, 은/는) — econ.js jo()와 같은 규칙."""
    t = str(s).rstrip()
    while t.endswith(")") and "(" in t:
        t = t[:t.rfind("(")].rstrip()
    if not t:
        return s + b
    c = t[-1]
    if "가" <= c <= "힣":
        return s + (a if (ord(c) - 0xAC00) % 28 else b)
    if c.lower() in "lmnr" or c in "013678":
        return s + a
    return s + b


# ── 오늘의 시장 상황 ──
LQ_WORD = {1: "늘어나는 중", -1: "줄어드는 중", 0: "뚜렷한 방향 없음"}
LQ_CAUSE = {"walcl": ("연준 총자산 증가", "연준 총자산 감소"), "tga": ("재무부 계좌(TGA) 잔액 감소 — 시중으로 풀림", "재무부 계좌(TGA) 잔액 증가 — 시중에서 빠짐"),
            "onrrp": ("역레포(ON RRP) 잔액 감소 — 시중으로 나옴", "역레포(ON RRP) 잔액 증가 — 묶임")}
LQ_NM = {"walcl": "연준 총자산", "tga": "재무부 계좌(TGA)", "onrrp": "역레포(ON RRP)"}
LV_KO = {"strong": "강세장", "neutral": "중립장", "caution": "주의장", "weak": "약세장"}


def market(bt, repo):
    lq, sm, opt, alt = J(bt, "liquidity.json"), J(bt, "econ_summary.json"), J(bt, "option_daily.json"), J(bt, "alternative_data.json")
    out, say = {}, []
    if lq:
        R, nl = lq.get("regime") or {}, g(lq, "latest", "nl") or {}
        at = R.get("attr20") or {}
        drv = []
        for k in ("walcl", "tga", "onrrp"):
            a = num(at.get(k))
            if a is None:
                continue
            up, dn = LQ_CAUSE[k]
            # attr20 = 순유동성 20거래일 변화에 보탠 몫(+면 순유동성을 늘림). TGA·역레포는 잔액이 줄 때 +.
            drv.append({"k": k, "a": a, "t": (up if a >= 0 else dn).split(" — ")[0] if abs(a) >= 5 else f"{LQ_NM[k]} 변화 거의 없음",
                        "full": f"{(up if a >= 0 else dn)} ({'+' if a >= 0 else '−'}{usd(a)})" if abs(a) >= 5 else None})
        drv.sort(key=lambda x: -abs(x["a"]))
        out["liq"] = {"now": R.get("now"), "word": LQ_WORD.get(R.get("now"), "—"), "since": R.get("since"), "z20": R.get("z20"), "pct20": R.get("pct20"),
                      "nl": nl.get("v"), "chg": {k: (nl.get("chg") or {}).get(k) for k in ("1", "5", "20", "60")}, "drivers": drv,
                      "asof": g(lq, "meta", "asof"), "obs": {k: g(lq, "obs", k) for k in ("walcl", "tga", "onrrp") if g(lq, "obs", k)}}   # 구성 자료별 실제 기준일
        c20 = num((nl.get("chg") or {}).get("20"))
        big = [d for d in drv if abs(d["a"]) >= 5][:1]
        liq_s = (f"미국 유동성은 {out['liq']['word']}이에요"
                 + (f"(순유동성 최근 20거래일 {'+' if c20 >= 0 else '−'}{usd(c20)}" + (f", 주로 {big[0]['t']}" if big else "") + ")" if c20 is not None else "") + ".")
    summ = (sm or {}).get("summary") or {}
    spy = g(opt, "index", "SPY") or {}
    out["opt"] = {"flow": summ.get("flow"), "vol": summ.get("vol"), "session": g(opt, "meta", "session") or g(sm, "opt", "meta", "session"),
                  "spy": {k: spy.get(k) for k in ("pcr_oi", "gexA_adv", "iv30", "rv20", "vix", "vix_pctl") if k in spy}}
    fl, vo = (summ.get("flow") or {}).get("label"), (summ.get("vol") or {}).get("label")
    vp = num(spy.get("vix_pctl"))
    vlev = "" if vp is None else " — 높은 편" if vp >= 80 else " — 낮은 편" if vp <= 20 else " — 보통"
    if fl or vo:
        say.append(f"옵션 쪽 분위기는 '{fl or '자료 없음'}'이고, 변동성 위험은 {vo or '자료 없음'}{vlev}이에요.")
    L = g(alt, "us", "lists") or {}
    A, Bx = (L.get("A") or {}).get("rows") or [], (L.get("B") or {}).get("rows") or []
    out["econ"] = {"label": g(summ, "econ", "label"), "text": g(summ, "econ", "text"), "updated": g(alt, "meta", "updated"),
                   "strong": [r.get("name") for r in A[:3]], "accel": [r.get("name") for r in Bx[:3]]}
    # 통계가 가리키는 달(가장 이른 달·늦은 달). updated 는 모은 날짜라 자료 기준일이 아니다.
    mo = sorted(str(x["obs"])[:7] for x in (g(alt, "indicators") or {}).values() if isinstance(x, dict) and x.get("status") == "ok" and re.match(r"\d{4}-\d{2}", str(x.get("obs") or "")))
    if mo:
        out["econ"]["obs"] = [mo[0], mo[-1]]
    geo = (alt or {}).get("geo") or {}
    gp = g(geo, "state", "gpr") or {}
    sh = g(geo, "lists", "safehaven") or {}
    out["geo"] = {"ma30": gp.get("ma30"), "pctl10y": gp.get("pctl10y"), "last": gp.get("last"), "asof": geo.get("asof"),
                  "riskoff_share": sh.get("riskoff_share")}
    el = out["econ"]["label"]
    if el:
        pc = num(gp.get("pctl10y"))
        say.append(f"실물경제는 '{el}'{('(' + out['econ']['text'] + ')') if out['econ']['text'] else ''}"
                   + (f"이고, 지정학 위험은 지난 10년 중 {pc:.0f}백분위예요." if pc is not None else "이에요."))
    # 운영 시장 국면(읽기만 — main.py market_state 결과)
    try:
        with open(os.path.join(repo, "signals.json"), encoding="utf-8") as f:
            mk = json.load(f).get("market") or {}
        out["regime"] = {"level": mk.get("level"), "ko": LV_KO.get(mk.get("level")), "detail": mk.get("detail"), "date": mk.get("last_date"),
                         "ret20": mk.get("ret20")}
    except Exception:
        out["regime"] = None
    rg = out.get("regime") or {}
    if lq:
        say.insert(0, (f"나스닥(QQQ)은 운영 기준 '{rg['ko']}'({rg.get('detail') or ''})이고, " if rg.get("ko") else "") + (liq_s))
    rf = J(bt, "regime-formula.json")
    now = g(rf, "market", "now")
    if isinstance(now, dict):
        out["regime_lab"] = {"date": now.get("date"), "cmp": now.get("cmp"), "groups": now.get("groups"), "labels": now.get("labels"),
                             "note": "연구용 종합 점수 — 운영 국면에 반영하지 않음(별도 승인 전)"}
    out["say"] = say[:3]
    # 나스닥 중장기 전망 — 검증된 예측 모형이 없어 '미구현'으로 둔다(완료된 것처럼 보이지 않게)
    out["nasdaq"] = {"status": "미구현", "note": "나스닥 1·3·6·12개월 전망 모형은 아직 연구·검증 전이에요. 확률을 지어내지 않으려고 비워 둡니다."}
    return out


# ── 순위 카드 ──
def rows_of(L, n=10, th=False, full=False):
    out = []
    for r in (L or {}).get("rows") or []:
        if len(out) >= n:
            break
        o = {"rank": r.get("rank"), "prev": r.get("prev"), "key": r.get("key"), "name": r.get("name"),
             "reps": (r.get("reps") or r.get("rep") or [])[:3], "why": (r.get("why") or [])[:2], "risk": (r.get("risk") or [])[:1]}
        full and o.update(score=num(r.get("score")), whys=r.get("why") or [], risks=r.get("risk") or [])       # 전문가 화면의 순위 팝업용 — 원본 그대로
        if "pick" in r or "picked" in r:
            o["pick"] = bool(r.get("pick") if "pick" in r else r.get("picked"))
        if th and isinstance(r.get("th"), dict) and r["th"].get("n"):
            t = r["th"]
            o["th"] = {"n": t.get("n"), "win": num(t.get("hit_abs")), "exc": num(t.get("exc")), "ci": t.get("ci"), "grade": grade(t.get("n"))}
        out.append(o)
    return out


def lx_card(lx, cid, iid, title, defn, use):
    R = g(lx, "markets", "us") or {}
    L, I = g(R, "live", iid) or {}, g(R, "inter", iid) or {}
    f = L.get("final") or I.get("final") or {}
    h = f.get("h")
    b = g(R, "baseline_all", "hold", str(h)) or {}
    bw = g(R, "baseline_all", "dev", str(h)) or {}
    rows = rows_of(L, full=True)
    picks = sum(1 for r in rows if r.get("pick"))
    return {"id": cid, "title": title, "def": defn, "use": use, "src": f"lead-intersect.json · {iid}", "model": L.get("ko") or I.get("ko"),
            "asof": R.get("live_date"), "h": h, "rule": f, "adopted": bool(L.get("adopted")), "champion": bool(L.get("champion")),
            "why_not": (R.get("adopt_why") or []) if L.get("champion") else (g(R, "why", iid) or []),
            "ind": st(I.get("hold"), "숨긴 과거 2005~2011(독립)", b.get("hit_abs"), h),
            "wf": st(I.get("wf"), "워크포워드 2016~2020", bw.get("hit_abs"), h),
            "ref": st(I.get("ref"), "2021~ 참고(설계 시점과 겹침)", None, h),
            "n_qual": L.get("n_qual"), "picks": picks, "abstain": bool(rows) and picks == 0,
            "rows": rows, "theme_win": False}


def lq_card(lqr, cid, fam, title, defn, use):
    R = g(lqr, "markets", "us") or {}
    L, D = g(R, "live", fam) or {}, g(R, "display", fam) or {}
    h = D.get("h") or L.get("h")
    s = g(R, "selected", fam, str(h)) or {}
    b = g(R, "baselines", str(h)) or {}
    rows = rows_of(L, th=True, full=True)
    return {"id": cid, "title": title, "def": defn, "use": use, "src": f"liquidity-research.json · {fam}", "model": L.get("model_ko"),
            "asof": R.get("live_date"), "h": h, "rule": {"h": h, "q": D.get("q")}, "adopted": bool(D.get("adopted")),
            "why_not": s.get("why") or [],
            "ind": st(s.get("test"), "표본 외 2021~(사전 등록 시험)", g(b, "test", "all_hit_abs"), h),
            "wf": st(s.get("val"), "검증 2016~2020(재학습 26주)", g(b, "val", "all_hit_abs"), h),
            "picks": sum(1 for r in rows if r.get("pick")), "abstain": bool(L.get("abstain")),
            "rows": rows, "theme_win": True}


# 공식 주간 기록(2026-12-18~)이 시작되기 전의 주중 계산 — 그때 모델은 합격선(상승 적중 60%) 미달로 채택되지 않아 실제 선정으로 세지 않는다.
# 값: 커밋 2f2fc39의 backtest/liquidity-research.json(markets.us.live.composite2) · 적중률은 ai-model-versions.json v2-2026-12-15 rechecks.
AI_PRE = {"asof": "2026-12-14", "keys": ["hbm", "ai_infra", "biotech"], "win": 59.1, "need": 60}


def ai_record(bt, lqr, cx):
    """첫 화면 'AI 종합 분석(v2)' 표시용. 실제 운영 기록(live)과 과거 백테스트(bt)를 따로 담는다 — 두 값을 더하거나 섞지 않는다.
    live = liquidity-forward.json(주간 전진 기록 · 덧붙이기만) + cross_analysis.json ai_since(선정 이후 수익률) · bt = 연구 파일의 시험 구간(2021~) 값 그대로."""
    R = g(lqr, "markets", "us") or {}
    h = g(R, "live", "composite2", "h")
    t = g(R, "selected", "composite2", str(h), "test") or {}
    b = {"from": (g(lqr, "meta", "test_start") or "2021")[:4], "weeks": t.get("weeks"), "sig_weeks": t.get("sig_weeks"), "freq": num(t.get("freq"))} if t else None
    nm = {x["key"]: x.get("name") for x in R.get("themes") or []}
    F = J(bt, "liquidity-forward.json")
    if not F:
        return {"bt": b, "live": None}
    es = sorted((e for e in F.get("entries") or [] if e.get("mkt") == "us" and e.get("fam") == "composite2"), key=lambda e: e["signal"])
    pk = [e for e in es if e.get("picks")]
    sm = g(F, "summary", "us:composite2") or {}
    L = {"from": es[0]["signal"] if es else None, "to": es[-1]["signal"] if es else None, "weeks": len(es), "rest": len(es) - len(pk),
         "picks": sum(len(e["picks"]) for e in pk), "scored": sm.get("n") or 0, "win": num(sm.get("hit_abs")), "last": None,
         "pre": dict({k: v for k, v in AI_PRE.items() if k != "keys"}, names=[nm.get(k, k) for k in AI_PRE["keys"]])}
    if pk:
        e = pk[-1]
        q = g(cx, "ai_since") or {}
        q = q if q.get("signal") == e["signal"] else {}               # 새로 고른 직후에는 이전 픽의 수익률을 붙이지 않는다
        r = {x["key"]: x.get("ret") for x in q.get("picks") or []}
        L["last"] = {"signal": e["signal"], "h": e["h"], "picks": [{"key": k, "name": nm.get(k, k), "ret": num(r.get(k))} for k in e["picks"]],
                     **{k: q.get(k) for k in ("entry", "asof", "n", "done", "ret", "bench", "cost")}}
    return {"bt": b, "live": L}


def obs_card(cid, title, defn, use, L, src, asof, val_note, unit=None, keyv=None):
    rows = []
    for r in (L or {}).get("rows") or []:
        if len(rows) >= 10:
            break
        o = {"rank": r.get("rank"), "prev": r.get("prev") if r.get("prev") is not None else r.get("prevw"), "key": r.get("key"), "name": r.get("name"),
             "reps": (r.get("rep") or r.get("reps") or [])[:3], "why": (r.get("why") or [])[:2]}
        if keyv:
            o["v"] = r.get(keyv)
        if r.get("acc_lab"):
            o["acc"] = r.get("acc_lab")
        if r.get("up") and isinstance(r["up"], dict):
            o["why"] = o["why"] or [f"{r['up'].get('name')} 개선"]
        if r.get("down") and isinstance(r["down"], dict) and not o["why"]:
            o["why"] = [f"{r['down'].get('name')} 약함"]
        rows.append(o)
    return {"id": cid, "title": title, "def": defn, "use": use, "src": src, "asof": asof, "obs": True, "val_note": val_note, "unit": unit,
            "prev_w": "전일" if "option" in src else "지난 갱신", "rows": rows, "status": (L or {}).get("status"), "na": len((L or {}).get("na") or [])}


def cards(bt):
    lx, lqr, opt, alt, cx = J(bt, "lead-intersect.json"), J(bt, "liquidity-research.json"), J(bt, "option_daily.json"), J(bt, "alternative_data.json"), J(bt, "cross_analysis.json")
    core, sub = [], []
    if lx:
        core.append(lx_card(lx, "c1", "X5", "실물경제 강세 + 주가 미반영",
                            "실물경제 강세 상위인데 최근 60거래일 주가가 벤치마크보다 덜 오른 테마 — 실물이 좋은데 주가가 아직 따라오지 않은 곳",
                            "실물 개선이 주가에 늦게 반영되는 테마 후보를 좁힐 때"))
        core.append(lx_card(lx, "c2", "X9", "초기 상승 발굴",
                            "실물경제 강세 ∩ 실물경제 순위가 주가 순위보다 높음 ∩ 20일 상대강도가 막 플러스 ∩ 과열 아님 — 오르기 시작한 초입",
                            "막 움직이기 시작한 테마를 과열 전에 찾을 때"))
    if lqr:
        core.append(lq_card(lqr, "c3", "composite2", "AI 종합 분석(v2)",
                            "기술·옵션·실물경제·유동성 지표 전부를 트리 모형(GBM)이 함께 보고 60거래일 초과수익 가능성 순으로 줄 세운 순위",
                            "여러 지표를 한 번에 요약한 참고 순위로"))
        core[-1].update(ai_record(bt, lqr, cx))
    if lx:
        core.append(lx_card(lx, "c4", "N3", "다중조건 교집합",
                            "기술 모멘텀·옵션 흐름·실물경제 강세·성장 가속·지정학 다섯 조건 중 3개 이상이 동시에 맞는 테마",
                            "여러 근거가 한꺼번에 겹친 테마만 보고 싶을 때"))
    if lqr:
        sub.append(lq_card(lqr, "s1", "liquidity", "유동성 수혜",
                           "순유동성·M2·지준 변화와 테마별 민감도로 60거래일 초과수익 가능성을 본 로지스틱 모형 순위",
                           "유동성이 늘거나 줄 때 먼저 반응해 온 테마 확인"))
    o = g(opt, "rank", "strong")
    if o:
        sub.append(obs_card("s2", "일일 옵션 수급", "옵션 미결제약정·풋/콜·감마 전환 가격으로 본 상승 쪽 자리가 강한 테마(전일 대비 변화 포함)",
                            "단기 수급 분위기 확인 — 상승 확률 아님", o, "option_daily.json · strong", g(opt, "meta", "session"),
                            "서술형 관찰 순위 — 옵션 이력이 짧아 예측력 검증 전", "점", "val"))
    A, Bx = g(alt, "us", "lists", "A"), g(alt, "us", "lists", "B")
    cval = g(cx, "validation", "models", "C", "60") or {}
    vn = f"과거 월별 검증(2016~) 60거래일 IC {cval.get('ic')} · {cval.get('verdict', '예측력 미확인')}" if cval else "예측력 미확인"
    if A:
        sub.append(obs_card("s3", "실물경제 강세", "테마에 연결한 공식 실물 지표(생산·수출·채용·판매 등)가 자기 과거 대비 얼마나 높은지(0~100, 50=평균)",
                            "실물 체력이 좋은 테마 확인 — 주가 예측 순위 아님", A, "alternative_data.json · A", g(alt, "meta", "updated"), vn, "점", "score"))
    if Bx:
        sub.append(obs_card("s4", "실물경제 성장 가속", "실물 지표 점수가 최근 들어 빨라지는(가속) 테마",
                            "실물 개선이 막 빨라지는 곳 확인 — 주가 예측 순위 아님", Bx, "alternative_data.json · B", g(alt, "meta", "updated"), vn, "", "accel"))
    return core, sub


# ── 종합 테마 히트맵(사전 계산 · 2026-12-16 G) ──
# 값은 각 연구 파일의 순위를 그대로 옮긴다(새 점수 없음). 색은 그 지표 안 백분위 4등분이고, '관심 테마'는 진한 초록 칸 수로 고른 목록일 뿐
# 상승 확률이 아니다(검증 안 함). 기술·옵션·실물경제 = cross_analysis.json 전체 순위 · 유동성·AI 종합 = liquidity-research.json live TOP10.
HEAT_COLS = [("tech", "기술"), ("opt", "옵션"), ("econ", "실물경제"), ("liq", "유동성"), ("ai", "AI 종합")]
HEAT_RULE = ("관심 테마 = 다섯 지표 중 '진한 초록'(그 지표 안 상위 25%) 칸이 많은 순 → 같으면 기술·옵션·실물경제 순위 백분위 평균이 높은 순. "
             "여러 지표가 겹친 테마를 고른 목록이지 상승 확률이 아니에요(검증 안 함).")
CAT_KO = {"early": "경기 초기 반등형", "late": "경기 후반·원자재형", "growth": "성장·기술형", "defensive": "방어형", "rate": "금리 민감형",
          "policy": "정책·수주형", "safe": "안전자산형", "freight": "운임·물동량형"}


def _pct(r, n):
    return round(1 - (r - 1) / (n - 1), 3) if isinstance(r, int) and isinstance(n, int) and n >= 2 and 1 <= r <= n else None


def _cls(p):
    return None if p is None else "s" if p >= 0.75 else "g" if p >= 0.5 else "m" if p >= 0.25 else "w"


def _cell(r, n, top_rows=None, universe=False):
    """{r: 순위, n: 전체 수, p: 백분위, c: 색} · r=0 = 10위 밖(그 지표 순위 대상이지만 TOP10에 없음) · None = 자료 없음."""
    if top_rows is not None:   # TOP10만 있는 지표
        if r is None:
            return {"r": 0, "n": n, "c": "x"} if universe else None
    if not isinstance(r, int):
        return None
    p = _pct(r, n)
    return {"r": r, "n": n, "p": p, "c": _cls(p)}


def heat(bt, core, sub):
    cx, lqr, tl = J(bt, "cross_analysis.json"), J(bt, "liquidity-research.json"), J(bt, "theme-leadlag.json")
    TH = (tl or {}).get("themes") or {}
    out = {"rule": HEAT_RULE, "cols": [{"k": k, "lab": lab} for k, lab in HEAT_COLS]}
    for mk in ("us", "kr"):
        R = g(lqr, "markets", mk) or {}
        uni = {t.get("key") for t in (R.get("themes") or [])}
        N = len(uni)
        live = {f: {r.get("key"): r.get("rank") for r in (g(R, "live", f, "rows") or [])} for f in ("liquidity", "composite2")}
        src = (cx or {}).get("rows") if mk == "us" else g(cx, "kr", "rows")
        rows = []
        for r in src or []:
            key = r.get("key") or ("kr:" + r.get("name", ""))
            c = {"tech": _cell(r.get("tech"), r.get("tech_n")), "opt": _cell(r.get("opt"), r.get("opt_n")), "econ": _cell(r.get("econ"), r.get("econ_n")),
                 "liq": _cell(live["liquidity"].get(key), N, live["liquidity"], key in uni),
                 "ai": _cell(live["composite2"].get(key), N, live["composite2"], key in uni)}
            if mk == "kr" and c["tech"] is None and r.get("tech") is not None:
                c["tech"] = _cell(r.get("tech"), r.get("tech_n") or 0)
            strong = sum(1 for v in c.values() if v and v.get("c") == "s")
            ps = [c[k]["p"] for k in ("tech", "opt", "econ") if c[k] and c[k].get("p") is not None]
            rows.append({"key": key, "name": r.get("name"), "reps": (r.get("rep") or [])[:3], "cells": c, "strong": strong,
                         "avg": round(sum(ps) / len(ps), 3) if ps else None, "na": sum(1 for v in c.values() if v is None)})
        rows.sort(key=lambda x: (-x["strong"], -(x["avg"] if x["avg"] is not None else -1), x["name"] or ""))
        for i, x in enumerate(rows, 1):
            x["focus"] = i
        out[mk] = {"asof": {"cross": (cx or {}).get("asof") if mk == "us" else g(cx, "kr", "asof"), "live": R.get("live_date")},
                   "n": {"liq": N, "ai": N}, "rows": rows, "say": heat_say(rows, TH, mk)}
    return out


def _cw(k, c):
    lab = dict(HEAT_COLS)[k]
    return f"{lab} {c['r']}위" if c and c.get("r") else f"{lab} 10위 밖" if c else f"{lab} 자료 없음"


def heat_say(rows, TH, mk):
    """히트맵 아래 1~3문장 — 여러 지표가 강한 테마 · 지표끼리 엇갈린 테마(선후 특성으로 읽는 법) · 확률 아님."""
    say = []
    top = [x for x in rows if x["strong"] >= 3] or [x for x in rows if x["strong"] >= 2]
    if top:
        k = max(x["strong"] for x in top)
        nm = [f"{x['name']}({' · '.join(_cw(c, x['cells'][c]) for c, _ in HEAT_COLS if x['cells'][c] and x['cells'][c].get('c') == 's')})" for x in top[:3]]
        say.append(f"{'다섯 지표 중 ' if mk == 'us' else ''}{min(k, 3) if k >= 3 else 2}개 이상이 동시에 상위 25%인 테마는 {', '.join(nm)}{'예요' if len(top) <= 3 else f' 등 {len(top)}개예요'}.")
    else:
        say.append("여러 지표가 동시에 상위 25%인 테마는 지금 없어요 — 한 가지 지표만 강한 테마끼리는 순위가 엇갈려요.")
    best = None
    for x in rows:
        hi = [(c, x["cells"][c]) for c, _ in HEAT_COLS if x["cells"][c] and x["cells"][c].get("c") == "s"]
        lo = [(c, x["cells"][c]) for c in ("tech", "opt", "econ") if x["cells"][c] and x["cells"][c].get("c") == "w"]
        if hi and lo:
            gap = max(v["p"] for _, v in hi if v.get("p") is not None) - min(v["p"] for _, v in lo)
            if best is None or gap > best[0]:
                best = (gap, x, hi[0], lo[0])
    if best:
        _, x, (hk, hv), (lk, lv) = best
        t = TH.get(x["key"]) or {}
        cat = CAT_KO.get(t.get("cat"))
        cwn = lambda k, c: f"{dict(HEAT_COLS)[k]} {c['r']}/{c['n']}위" if c.get("r") and c.get("n") else _cw(k, c)
        s = f"{jo(x['name'], '은', '는')} {cwn(hk, hv)}인데 {cwn(lk, lv)}로 지표가 엇갈려요"
        if lk == "econ" and t.get("cat") == "early":
            s += f" — {cat}은 실물경제가 바닥일 때 주가가 먼저 오르는 경우가 많다고 알려져 있어 실물경제가 낮다고 곧 나쁜 신호는 아니에요(일반 특성 · 이 사이트 검증 통계 아님)"
        elif cat:
            s += f" — {jo(cat, '으로', '로')} 분류되는 테마라 지표마다 반응 시점이 다를 수 있어요(일반 특성)"
        et = (t.get("types") or {}).get("econ")
        if t.get("verified") and et in ("주가 선행", "양방향"):
            s += f". 이 사이트 연구에서는 실물경제와의 관계가 '{et}'{jo(et, '으로', '로')[len(et):]} 확인됐어요(검증 통계)"
        elif t:
            s += ". 이 테마의 실물경제 선후 관계는 이 사이트 연구에서 확인되지 않았어요(가설)"
        say.append(s + ".")
    say.append("겹친 지표 수는 관찰 결과일 뿐 상승 확률이 아니에요 — 테마 이름을 누르면 무엇이 먼저 움직였는지(선행지표 특성)를 볼 수 있어요.")
    return say[:3]


# 주간 순위 카드의 '지난주' 순위는 그때 저장해 둔 순위에서 읽는다. 연구 파일의 prev는 지금 자료로 지난주를 다시 계산한 값이라
# 그 주 화면·주간 브리핑에 실제로 적혔던 순위와 다를 수 있다. 순위·점수·픽은 건드리지 않는다.
WEEKLY = {"c1": "econ", "c3": "ai", "s1": "liq"}          # 카드 → 주간 브리핑 순위 기록(backtest/weekly/ranks.json)의 유형. 나머지 카드는 econ_rank_log.json의 cards에 남긴다


def stored_prev(bt, cards, LG, keep=60):
    """카드마다 바로 앞 주에 저장된 순위로 prev를 바꿔 적는다. 기록이 있는데 목록에 없으면 None(신규 · 상위만 저장된 주는 prev_cut위 밖), 기록 자체가 없으면 원래 값을 둔다."""
    W = (J(bt, os.path.join("weekly", "ranks.json")) or {}).get("weeks") or []
    K = LG.setdefault("cards", {})
    for c in cards:
        cid, asof = c.get("id"), c.get("asof")
        if c.get("obs") or not asof or "rows" not in c:          # 매일 바뀌는 관찰 순위는 전날 저장본과 이미 비교한다
            continue
        t = WEEKLY.get(cid)
        if t:
            past = {w["asof"]: [k for k in w["r"][t]] for w in W if w.get("asof") and w["asof"] < asof and (w.get("r") or {}).get(t)}
        else:
            past = {d: v for d, v in (K.get(cid) or {}).items() if d < asof}
            K.setdefault(cid, {})[asof] = [r["key"] for r in c["rows"]]
            for d in sorted(K[cid])[:-keep]:
                K[cid].pop(d)
        if not past:
            continue
        d = max(past)
        c["prev_asof"], c["prev_keys"] = d, past[d]           # 상세 표도 같은 기록을 보게 목록을 함께 남긴다
        if t in ("ai", "liq") and len(past[d]) < 30:          # 전체 테마를 줄 세우는 두 순위가 상위만 저장돼 있던 주 → 목록에 없으면 '신규'가 아니라 'N위 밖'
            c["prev_cut"] = len(past[d])
        for r in c["rows"]:
            r["prev"] = past[d].index(r["key"]) + 1 if r["key"] in past[d] else None


def movers(core, sub, k=4):
    """주요 순위 변화 — 핵심·보조 순위 카드 안 이전 기록 대비 가장 크게 오른/내린 테마(과거 변화, 예측 아님)."""
    L = []
    for c in core + sub:
        w = (c.get("prev_w") or "직전") if c.get("obs") else "지난주"
        for r in c.get("rows") or []:
            pv, rk = r.get("prev"), r.get("rank")
            if isinstance(pv, int) and isinstance(rk, int) and pv != rk:
                L.append({"card": c.get("title"), "cid": c.get("id"), "key": r.get("key"), "name": r.get("name"), "prev": pv, "rank": rk, "d": pv - rk, "w": w})
    up = sorted([x for x in L if x["d"] > 0], key=lambda x: (-x["d"], x["rank"]))
    dn = sorted([x for x in L if x["d"] < 0], key=lambda x: (x["d"], x["rank"]))
    seen, pick = set(), []
    for x in up:
        if x["key"] in seen:
            continue
        seen.add(x["key"])
        pick.append(x)
        if len(pick) >= k - 1:
            break
    return {"up": pick, "down": dn[:1]}


def updates(bt, repo, mkt):
    """마지막 갱신일 — 자료마다 기준일이 달라 한곳에 모은다."""
    lx, lqr, cx, alt, opt = J(bt, "lead-intersect.json"), J(bt, "liquidity-research.json"), J(bt, "cross_analysis.json"), J(bt, "alternative_data.json"), J(bt, "option_daily.json")
    U = [("시장 국면", g(mkt, "regime", "date")), ("옵션", g(opt, "meta", "session")), ("실물경제", g(alt, "meta", "updated")),
         ("유동성", g(mkt, "liq", "asof")), ("기술·교차", (cx or {}).get("asof")), ("AI 종합·유동성 순위", g(lqr, "markets", "us", "live_date")),
         ("교집합 순위", g(lx, "markets", "us", "live_date"))]
    return [{"k": k, "d": v} for k, v in U if v]


def load_log(bt):
    try:
        with open(os.path.join(bt, "econ_rank_log.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def rank_log(H, LG, keep=400):
    """히트맵 순위를 날짜별로 쌓는다(backtest/econ_rank_log.json · 연구 자료, 원장 아님) — 다음 날 히트맵의 '직전 대비' 변화에 쓴다."""
    LG.setdefault("note", "옵션·경제 종합 히트맵 순위 기록 — [기술, 옵션, 실물경제, 유동성, AI 종합] · 0 = 10위 밖 · null = 자료 없음 · 연구 자료(원장 아님)")
    D = LG.setdefault("days", {})
    for mk in ("us", "kr"):
        h = H.get(mk) or {}
        day = (h.get("asof") or {}).get("cross")
        if not day:
            continue
        snap = {x["key"]: [(x["cells"][c] or {}).get("r") if x["cells"][c] else None for c, _ in HEAT_COLS] for x in h.get("rows") or []}
        prevs = sorted(d for d in D if d < day and mk in D[d])
        if prevs:
            pd, P = prevs[-1], D[prevs[-1]][mk]
            h["prev_date"] = pd
            for x in h.get("rows") or []:
                pv = P.get(x["key"])
                if pv:
                    x["prev"] = pv
        D.setdefault(day, {})[mk] = snap
    for d in sorted(D)[:-keep]:
        D.pop(d, None)
    return LG


# ── 분석 모델별 예측력·활용도 비교 ──
LX_USE = {"pair": "두 조건이 겹친 테마 후보 압축", "early": "초입 테마 조기 발굴", "count": "여러 근거가 겹친 테마 확인", "triple": "세 조건 겹침 후보 압축"}


def models(bt):
    M = []
    lx = J(bt, "lead-intersect.json")
    R = g(lx, "markets", "us") or {}
    NK = g(lx, "names", "kind") or {}
    for iid, I in (R.get("inter") or {}).items():
        if I.get("kind") == "single":
            continue
        h = (I.get("final") or {}).get("h")
        why = (R.get("adopt_why") or []) if iid == R.get("champion") else (g(R, "why", iid) or [])
        M.append({"grp": "교집합 v2", "id": iid, "name": I.get("ko"), "unit": "테마", "h": h, "purpose": LX_USE.get(I.get("kind"), NK.get(I.get("kind"), "")),
                  "ind": st(I.get("hold"), "숨긴 과거 2005~2011", g(R, "baseline_all", "hold", str(h), "hit_abs"), h),
                  "wf": st(I.get("wf"), "워크포워드 2016~2020", g(R, "baseline_all", "dev", str(h), "hit_abs"), h),
                  "metric": (f"{h}거래일 뒤 " if h else "보유 기간 미정(워크포워드 픽 0) · ") + "플러스 비율(픽 기준) · 비용 뺀 S&P500 대비 초과수익",
                  "adopted": bool(R.get("adopted")) and iid == R.get("champion"),
                  "verdict": ("채택" if R.get("adopted") and iid == R.get("champion") else
                              ("챔피언 · 미채택 — " if iid == R.get("champion") else "워크포워드 통과 · 독립 시험 대상 아님(1등만 시험)" if not why else "미통과 — ") + re.sub(r"\bNone\b", "—", " · ".join(map(str, why[:2])))),
                  "src": "lead-intersect.json", "asof": R.get("live_date")})
    for fn, grp, fams in (("lead-research.json", "선행 테마 v1", {"tech": "기술 모멘텀 순위", "options": "옵션시장(변동성 지수) 순위", "econ": "실물경제 순위",
                                                                 "geo": "지정학 순위", "composite": "종합 고정가중 순위"}),
                          ("liquidity-research.json", "유동성 연구", {"liquidity": "유동성 수혜 순위", "composite2": "AI 종합 분석 v2(트리)",
                                                                      "tech_ref": "기술(참고 — 설계에 쓴 자료와 겹침)", "composite_v1_ref": "종합 v1(참고)"})):
        d = J(bt, fn)
        R = g(d, "markets", "us") or {}
        NM = g(d, "names", "model") or {}
        for fam, ko in fams.items():
            D = g(R, "display", fam)
            if not D:
                continue
            h = D.get("h")
            s = g(R, "selected", fam, str(h)) or {}
            bl = g(R, "baselines", str(h)) or {}
            M.append({"grp": grp, "id": fam, "name": f"{ko} — {NM.get(D.get('model'), D.get('model'))}", "unit": "테마", "h": h,
                      "purpose": "주간 테마 선행 순위", "ind": st(s.get("test"), "표본 외 2021~", g(bl, "test", "all_hit_abs"), h),
                      "wf": st(s.get("val"), "검증 2016~2020", g(bl, "val", "all_hit_abs"), h),
                      "metric": f"{h}거래일 뒤 플러스 비율(상위 픽) · 비용 뺀 초과수익",
                      "adopted": bool(D.get("adopted")), "verdict": "채택" if D.get("adopted") else "미채택 — " + " · ".join((s.get("why") or [])[:2]),
                      "src": fn, "asof": R.get("live_date")})
    cx = J(bt, "cross_analysis.json")
    V = g(cx, "validation") or {}
    for k, nm in (V.get("names") or {}).items():
        for h in ("20",):
            x = g(V, "models", k, h)
            if not x:
                continue
            M.append({"grp": "교차 분석", "id": f"cx-{k}", "name": f"{nm} 점수 상위 5", "unit": "테마", "h": int(h), "purpose": "테마 점수 순위의 월별 예측력 점검",
                      "all": {"lab": f"월별 {V.get('first', '')[:7]}~ 전체(표본 외 아님)", "n": x.get("n"), "win": num(x.get("hit5")), "exc": num(x.get("top5_net")),
                              "mdd": num(x.get("mdd")), "mdd_k": "누적", "p": num(x.get("p")), "grade": grade(x.get("n")), "unit_n": "개월"},
                      "metric": "상위 5 테마의 20거래일 플러스 비율 · 비용 뺀 전체 평균 대비 초과(%) · n=개월",
                      "adopted": False, "verdict": x.get("verdict") or "—", "src": "cross_analysis.json", "asof": V.get("last")})
    tl = J(bt, "theme-leadlag.json")
    sc = g(tl, "screen") or {}
    for k, v in (sc.get("combos") or {}).items():
        x = v.get("60") or {}
        if not x:
            continue
        M.append({"grp": "경기 바닥 발굴", "id": f"tl-{k}", "name": f"조건 {v.get('conds', k)}", "unit": "테마", "h": 60, "purpose": "악재 선반영·경기 바닥 후보",
                  "all": {"lab": "2012~ 주간(개발 ~2019 · 시험 2020~ 평균만 따로)", "n": x.get("n_weeks"), "win": num(x.get("win")), "exc": num(x.get("mean")),
                          "mdd": num(x.get("mdd60")), "mdd_k": "평균", "ci": [x.get("win_lo"), x.get("win_hi")], "p": num(x.get("p")), "grade": grade(x.get("n_weeks")),
                          "base": num(g(sc, "baseline", "60", "win")), "unit_n": "주"},
                  "metric": "S&P500 대비 초과 승률(60거래일) · 평균 초과수익",
                  "adopted": bool(x.get("pass")), "verdict": "표본 밖 기준 통과" if x.get("pass") else "미통과", "src": "theme-leadlag.json", "asof": sc.get("asof")})
    ox = J(bt, "opex-core.json")
    for k, v in (g(ox, "wf") or {}).items():
        M.append({"grp": "옵션만기일 직전 주가흐름", "id": f"opex-{k}", "name": v.get("label") or k, "unit": "테마", "h": None, "purpose": "만기 전후 테마 방향 점검",
                  "all": {"lab": "만기 이벤트 워크포워드", "n": v.get("n_ev"), "win": None, "exc": num(v.get("spread")), "auc": num(v.get("auc")),
                          "ci": [v.get("auc_lo"), v.get("auc_hi")], "grade": grade(v.get("n_ev")), "unit_n": "번(만기)"},
                  "metric": "AUC(0.5 = 동전 던지기) · 상하위 차이(%p) — 승률 기준 아님",
                  "adopted": False, "verdict": "예측력 없음(AUC 구간이 0.5를 품음)" if (num(v.get("auc_lo")) or 0) <= 0.5 <= (num(v.get("auc_hi")) or 1) else "AUC 구간이 0.5 밖",
                  "src": "opex-core.json", "asof": g(ox, "meta", "price_asof")})
    rr = J(bt, "regime-research.json")
    if rr:
        np_ = g(rr, "pairs", "n_pass_f20")
        M.append({"grp": "시장 국면", "id": "rr", "name": "국면 재검증(단일 19 · 짝 171 · 대안 국면 3)", "unit": "시장", "h": 20, "purpose": "주의장 세분·국면 대안 점검",
                  "all": {"lab": "2012~ 일별(개발 ~2019 · 시험 2020~)", "n": g(rr, "caution", "days"), "win": None, "exc": None, "grade": grade(g(rr, "caution", "days")), "unit_n": "일(주의장)"},
                  "metric": "20일 수익·20일 안 −7% 하락(D20) 차이 · BH 보정 — 승률 기준 아님",
                  "adopted": False, "verdict": f"운영 유지 — 짝 통과 {np_ if np_ is not None else '—'}개", "src": "regime-research.json", "asof": g(rr, "meta", "generated_et")})
    rf = J(bt, "regime-formula.json")
    S = g(rf, "stock")
    if isinstance(S, dict) and S.get("meta"):
        def rs(x, lab, base=None):
            t = (x or {}).get("20") or {}
            if not t.get("n"):
                return None
            return {"lab": lab, "n": t.get("n"), "win": num(t.get("win")), "exc": num(t.get("ex")), "mdd": num(t.get("mdd")), "mdd_k": "평균", "loss": num(t.get("loss")),
                    "base": num(base), "grade": grade(t.get("n")), "h": 20}
        B = S.get("B") or {}
        CB = B.get("compare") or {}
        M.append({"grp": "국면 재설계", "id": "rf-B", "name": "주의장 전용 산식(학습형)", "unit": "종목", "h": 20, "purpose": "주의장에서 고를 종목 순위",
                  "ind": rs(g(CB, "independent", "new"), "독립 2024~", g(CB, "independent", "ops_strong", "20", "win")),
                  "wf": rs(g(CB, "walkforward", "new"), "워크포워드 2019-07~2023", g(CB, "walkforward", "ops_strong", "20", "win")),
                  "metric": "20거래일 뒤 비용 뺀 수익 플러스 비율 · 같은 날 미국 종목 평균 대비 초과 · 기준선 = 운영 강한매수",
                  "adopted": False, "verdict": "채택 후보(운영 반영은 별도 승인)" if g(B, "judge", "candidate") else
                  "미통과 — " + ("독립 기간 유효 지표 0개라 선정 0건" if not g(CB, "independent", "new", "20", "n") else "독립 기간 기준 미달")
                  + (f" · 워크포워드 운영 강한매수 대비 20일 초과 {dd:+.2f}%p" if isinstance(dd := g(CB, "walkforward", "diff_new_vs_strong", "20", "diff"), (int, float)) else ""),
                  "src": "regime-formula.json",
                  "asof": g(S, "meta", "window", default=[None, None])[1]})
        AS = g(rf, "market", "schemes") or {}
        AF = g(S, "A_final", "CMP") or {}
        if AS.get("CMP") and AS.get("C0"):
            o1, o0 = AS["CMP"].get("oos") or {}, AS["C0"].get("oos") or {}
            yb = AS["CMP"].get("years_better_than_c0") or [None, None]
            fail = [k.split(")")[0] + ")" for k, v in (AF.get("rule") or {}).items() if v is False]
            M.append({"grp": "국면 재설계", "id": "rf-A", "name": "종합 국면 점수 CMP(추세·변동성·폭·신용·유동성·실물·옵션)", "unit": "시장", "h": 20,
                      "purpose": "시장 국면 판정 대안",
                      "ind": None, "wf": None,
                      "metric": f"20거래일 안 −7% 하락 예보 BSS {o1.get('bss')} vs 운영 {o0.get('bss')} · AUC {o1.get('auc')} vs {o0.get('auc')} · "
                                f"운영보다 나은 해 {yb[0]}/{yb[1]} — 승률 기준 아님",
                      "adopted": False, "verdict": "채택 후보(운영 반영은 별도 승인)" if AF.get("candidate") else
                      "미통과 — 예보는 개선, 같은 evaluate()에 넣은 매매 성적은 개선 없음" + (f"(규칙 {'·'.join(fail)})" if fail else ""),
                      "src": "regime-formula.json", "asof": g(rf, "market", "now", "date")})
        C = S.get("C") or {}
        CC = C.get("compare") or {}
        M.append({"grp": "국면 재설계", "id": "rf-C", "name": "국면별 맞춤 산식(국면마다 따로 학습)", "unit": "종목", "h": 20, "purpose": "국면에 따라 산식 바꾸기",
                  "ind": rs(g(CC, "independent", "total", "regime_switch"), "독립 2024~", g(CC, "independent", "total", "pooled_learned", "20", "win")),
                  "wf": rs(g(CC, "walkforward", "total", "regime_switch"), "워크포워드 2019-07~2023", g(CC, "walkforward", "total", "pooled_learned", "20", "win")),
                  "metric": "20거래일 비용 뺀 수익 · 기준선 = 같은 방식으로 학습한 공통 산식",
                  "adopted": False, "verdict": "채택 후보(운영 반영은 별도 승인)" if g(C, "judge", "candidate") else
                  "미통과 — 공통 산식 대비 20일 초과 차이 " + " · ".join(f"{lab} {x['diff']:+.2f}%p[{x['lo']:+.2f}~{x['hi']:+.2f}]" for lab, x in
                  (("독립", g(CC, "independent", "diff_switch_vs_pooled", "20")), ("워크포워드", g(CC, "walkforward", "diff_switch_vs_pooled", "20"))) if isinstance(x, dict) and x.get("diff") is not None)
                  + " — 둘 다 하한 > 0이어야 함",
                  "src": "regime-formula.json",
                  "asof": g(S, "meta", "window", default=[None, None])[1]})
    # 자동 연동 — 새 연구가 model_cards를 내면 그대로 합류
    for p in sorted(glob.glob(os.path.join(bt, "*.json"))):
        try:
            if os.path.getsize(p) > 20_000_000:
                continue
            with open(p, "rb") as f:
                raw = f.read()
            if b'"model_cards"' not in raw:
                continue
            for c in (json.loads(raw).get("model_cards") or []):
                if isinstance(c, dict) and c.get("name"):
                    c.setdefault("src", os.path.basename(p))
                    M.append(c)
        except Exception:
            continue
    return M


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=os.path.dirname(HERE))
    ap.add_argument("--out", default=None, help="저장 폴더(기본 backtest/)")
    a = ap.parse_args()
    repo = os.path.abspath(a.repo)
    bt = os.path.join(repo, "backtest")
    core, sub = cards(bt)
    note = "각 연구 결과 파일에서 그대로 복사(새 계산 없음) · 연구 자료, 원장 아님 · 운영 판정과 무관"
    gen = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    mkt = market(bt, repo)
    LG = load_log(bt)
    stored_prev(bt, core + sub, LG)
    mkt["movers"] = movers(core, sub)
    mkt["updates"] = updates(bt, repo, mkt)
    H = heat(bt, core, sub)
    LG = rank_log(H, LG)
    d = {"note": "옵션·경제 탭 첫 화면용 요약 — " + note, "generated_utc": gen, "market": mkt, "heat": H, "core": core, "sub": sub}
    m = {"note": "분석 모델별 예측력·활용도 비교표 — " + note, "generated_utc": gen, "models": models(bt)}
    out = a.out or bt
    os.makedirs(out, exist_ok=True)
    for fn, obj in (("econ_dash.json", d), ("econ_models.json", m), ("econ_rank_log.json", LG)):
        fp = os.path.join(out, fn)
        try:   # 내용이 같으면 시각만 바뀐 파일을 다시 쓰지 않는다(자동 커밋 잡음 방지)
            old = json.load(open(fp, encoding="utf-8"))
            if {k: v for k, v in old.items() if k != "generated_utc"} == {k: v for k, v in obj.items() if k != "generated_utc"}:
                continue
        except (OSError, ValueError):
            pass
        with open(fp, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    print(f"econ_dash.json 핵심 {len(core)} · 보조 {len(sub)} · {os.path.getsize(os.path.join(out, 'econ_dash.json')) // 1024}KB / "
          f"econ_models.json 모델 {len(m['models'])} · {os.path.getsize(os.path.join(out, 'econ_models.json')) // 1024}KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
