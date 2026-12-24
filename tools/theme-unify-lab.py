#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""테마 분류 통일 연구(읽기 전용 실험) — 사전 등록: docs/2026-12-24-theme-unify-prereg.md

무엇을 하나
  · 옵션·경제 연구 도구 두 개(tools/liquidity-research.py = 화면의 'AI 종합 분석(v2)'·유동성 수혜,
    tools/lead-intersect.py = 교집합 X5·X9·N3)를 **고치지 않고 그대로 불러서** 돌린다.
  · 바꾸는 것은 테마 정의(테마 → 종목 구성) 하나뿐이다. 기존 분류(old)와 메인 테마 흐름 분류(new·new2)를
    같은 코드 경로·같은 가격·같은 실물경제·유동성 자료로 돌려 비교한다.
  · 저장소 파일은 하나도 쓰지 않는다. 결과는 stdout 요약 + 'B64 <키> <번호> <자료>' 줄(zlib+base64 JSON)뿐이다.
  · 전진 기록(forward)은 건드리지 않는다(이 실험에서는 기록 함수를 부르지 않는다).

쓰는 법
  python tools/theme-unify-lab.py --all                       # CI: 여섯 실행을 차례로(서로 다른 프로세스)
  python tools/theme-unify-lab.py --job liq --cls new --lookahead
  python tools/theme-unify-lab.py --show                      # 신규 구성·연결표만 출력(가격 불필요)
  python tools/theme-unify-lab.py --job liq --cls new --synthetic   # 합성 가격으로 배관 점검(결과 의미 없음)
"""
import argparse, base64, copy, hashlib, importlib.util, json, math, os, pickle, subprocess, sys, time, zlib
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
PREREG_DOC = "docs/2026-12-24-theme-unify-prereg.md"
# 사전 등록한 신규 구성의 지문(sha256 앞 16자) — signals.json의 category가 바뀌면 달라진다. 다르면 멈춘다.
COMP_SHA = {"new": "01da203a1a3e0ba6", "new2": "023199a3682c0492"}
STORED_LIVE = pd.Timestamp("2026-12-18")      # 저장된 연구 결과(backtest/*.json)의 기준일 — 재현 확인 창
CARD_IDS = ["X5", "X9", "N3"]                 # 핵심 예측 순위 카드가 쓰는 교집합
LOOK_YEARS = 2                                 # 미래 정보 시험: 기준일 2년 전 이후 자료를 전부 바꾼다


def log(*a):
    print(*a, flush=True)


def load(name, fn):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, fn))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def dump(key, obj):
    """큰 결과는 압축해서 로그에 한 줄씩 — 저장소에는 아무것도 쓰지 않는다."""
    raw = base64.b64encode(zlib.compress(json.dumps(obj, ensure_ascii=False, default=str).encode("utf-8"), 9)).decode()
    for i in range(0, len(raw), 6000):
        print(f"B64 {key} {i // 6000} {raw[i:i + 6000]}", flush=True)
    print(f"B64END {key} {math.ceil(len(raw) / 6000)}", flush=True)


def fnum(x, nd=4):
    try:
        x = float(x)
    except Exception:
        return None
    return None if not np.isfinite(x) else round(x, nd)


# ───────────────────────────── 신규 분류(메인 테마 흐름) ─────────────────────────────
def main_themes(repo, ED, OX, bench, min_members):
    """signals.json의 category 그대로. 종목을 더하거나 빼지 않는다 — 평가에 못 쓰는 것만 사전 등록 규칙으로 가린다.
       ① 화면에 안 보이는 테마 전용 티커(THEME_ONLY_TICKERS) ② 레버리지(기존 연구·메인 예측 규칙과 같다)
       ③ 남은 종목이 벤치마크 하나뿐인 테마(초과수익이 항상 0) ④ 남은 종목 수 < min_members."""
    only = ED.site_const_set(repo, "THEME_ONLY_TICKERS")
    raw = ED.jload(os.path.join(repo, "signals.json"), {}) or {}
    cats = {}
    for st in raw.get("stocks", []):
        t, c = st.get("ticker") or "", st.get("category")
        if not t or not c or ED.is_kr(t):
            continue
        cats.setdefault(c, []).append((t, bool(st.get("leveraged")) or t in OX.LEVERAGED, t in only))
    out, drop = [], []
    for c, ms in cats.items():
        shown = [m for m in ms if not m[2]]
        lev = [t for t, l, _ in shown if l]
        el = [t for t, l, _ in shown if not l]
        if not shown:
            drop.append({"name": c, "why": "화면에 없는 분류(테마 전용 티커)", "tickers": [m[0] for m in ms]})
        elif not el:
            drop.append({"name": c, "why": "레버리지 종목뿐", "tickers": lev})
        elif el == [bench]:
            drop.append({"name": c, "why": "벤치마크 자신(초과수익이 항상 0)", "tickers": el})
        elif len(el) < min_members:
            drop.append({"name": c, "why": f"종목 {len(el)}개 < {min_members}", "tickers": el})
        else:
            out.append({"key": "mt:" + c, "name": c, "etf": el if len(el) == 1 else [], "stocks": el if len(el) >= 2 else [],
                        "members": el, "lev": lev, "note": None})
    return out, drop


def comp_sha(themes):
    canon = json.dumps([[t["name"], t["members"]] for t in themes], ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(canon.encode("utf-8")).hexdigest()[:16]


def inherit(old, new, REG, LR):
    """실물경제·옵션 입력의 승계(사전 등록 §4) — 종목 단위. 새 숫자를 만들지 않는다.
       종목 s의 기존 테마 = s가 종목으로 들어 있거나 s가 그 테마의 ETF인 기존 테마들.
       · 실물경제: 지표 i의 신규 테마 가중 = 구성 종목 평균{ 그 종목의 기존 테마들 가중의 평균 } (기존 테마가 없는 종목은 0).
         엔진의 기존 문턱(묶음 가중 합 0.5 이상)을 못 넘으면 그 테마는 실물경제 점수가 없다(연결 없음).
       · 변동성 지수: 구성 종목이 한 표씩(기존 테마가 여럿이면 나눠서, 없으면 엔진 기본값 ^VIX) — 최다 득표, 동률이면 ^VIX."""
    st_of, etf_of = {}, {}
    for t in old:
        for s in t["stocks"]:
            st_of.setdefault(s, []).append(t["key"])
        for e in t["etf"]:
            etf_of.setdefault(e, []).append(t["key"])
    old_iv = {t["key"]: LR.iv_for(t["key"]) for t in old}
    par = {n["key"]: {m: sorted(set(st_of.get(m, []) + etf_of.get(m, []))) for m in n["members"]} for n in new}
    links = {n["key"]: [] for n in new}
    for r in REG:
        tho, thn = r["th"], {}
        for n in new:
            tot = 0.0
            for m in n["members"]:
                ps = par[n["key"]][m]
                if ps:
                    tot += sum(float(tho.get(p, 0.0)) for p in ps) / len(ps)
            w = tot / len(n["members"])
            if abs(w) > 1e-12:
                thn[n["key"]] = w
                links[n["key"]].append((r["id"], r["cl"], w))
        r["th"] = thn                                   # 기존 키는 더 쓰지 않는다(신규 테마만 남긴다)
    iv = {}
    for n in new:
        v = {}
        for m in n["members"]:
            ps = par[n["key"]][m]
            if not ps:
                v["^VIX"] = v.get("^VIX", 0.0) + 1.0
            for p in ps:
                v[old_iv[p]] = v.get(old_iv[p], 0.0) + 1.0 / len(ps)
        top = max(v.values())
        best = sorted(k for k, x in v.items() if abs(x - top) < 1e-9)
        iv[n["key"]] = best[0] if len(best) == 1 else "^VIX"
        if iv[n["key"]] == "^VXN":
            LR.VXN_KEYS.add(n["key"])
        elif iv[n["key"]] != "^VIX":
            LR.IV_MAP[n["key"]] = iv[n["key"]]
    info = {}
    for n in new:
        cl = {}
        for i, c, w in links[n["key"]]:
            cl[c] = max(cl.get(c, 0.0), abs(w))
        den = sum(cl.values())
        cov = sum(1 for m in n["members"] if par[n["key"]][m]) / len(n["members"])
        info[n["key"]] = {"name": n["name"], "members": n["members"], "lev_excluded": n["lev"],
                          "parents": par[n["key"]], "old_cover": round(cov, 3), "iv": iv[n["key"]],
                          "econ_n": len(links[n["key"]]), "econ_den": round(den, 3), "econ_linked": den >= 0.5,
                          "econ": [[i, c, round(w, 3)] for i, c, w in sorted(links[n["key"]], key=lambda x: -abs(x[2]))[:12]]}
    return info


def apply_classification(cls, repo, ED, OX, LR, allow_drift=False):
    old = [dict(t) for t in ED.THEMES]
    if cls == "old":
        return {"cls": cls, "n": len(old)}
    new, drop = main_themes(repo, ED, OX, LR.BENCH["us"], 1 if cls == "new" else 2)
    sha = comp_sha(new)
    if sha != COMP_SHA[cls]:
        msg = f"신규 구성 지문 {sha} ≠ 사전 등록 {COMP_SHA[cls]} — signals.json의 category가 사전 등록 뒤 바뀌었다"
        if not allow_drift:
            raise SystemExit(msg)
        log("경고:", msg)
    info = inherit(old, new, ED.REG, LR)
    ED.THEMES = new
    ED.TH = {t["key"]: t for t in new}
    OX.THEMES = new
    reps0 = ED.theme_reps

    def theme_reps(repo_):
        reps, site = reps0(repo_)
        for t in new:
            if not reps.get(t["key"]):
                reps[t["key"]] = t["members"][:3]
        return reps, site
    ED.theme_reps = theme_reps
    return {"cls": cls, "n": len(new), "sha": sha, "dropped": drop, "themes": info}


# ───────────────────────────── 같은 자료를 여섯 실행이 나눠 쓴다 ─────────────────────────────
ASOF = None   # --asof: 저장본과 같은 날까지만 쓰는 재현 진단(판정에는 쓰지 않는다)
NO_EIA = False   # --no-eia: 미국 에너지정보청 5개 지표를 못 받던 때(2026-12-24 수집 수정 전)를 그대로 흉내 내는 재현 진단


def install_cache(LQR, LR, OX, synth):
    """가격·실물경제·유동성 원자료를 한 번만 받고 나머지 실행은 같은 값을 다시 쓴다(같은 조건 비교 + 출처 부담 줄이기).
       계산은 바꾸지 않는다 — 받은 값을 그대로 돌려줄 뿐이다."""
    if NO_EIA:   # 수집 함수가 실패하면 기존 코드가 그 지표를 빼고 계산한다(수정 전과 같은 길)
        def _off(key):
            raise RuntimeError("진단: 이 지표를 받지 않음")
        LR.ED.ES.eia_series = _off
        log("  [진단] 미국 에너지정보청 지표 5개를 받지 않는다(수집 수정 전 상태 흉내)")
    if synth:
        if ASOF is not None:
            fps = OX.fetch_prices
            OX.fetch_prices = lambda tickers, start, synthetic=False, sess=None: {
                t: v[v.index <= ASOF] for t, v in fps(tickers, start, synthetic=synthetic, sess=sess).items()}
        return
    d = os.path.join(os.environ.get("RUNNER_TEMP", "/tmp"), "theme-unify-cache")
    os.makedirs(d, exist_ok=True)

    def cached(name, fn):
        p = os.path.join(d, name + ".pkl")
        if os.path.exists(p):
            with open(p, "rb") as f:
                return pickle.load(f)
        v = fn()
        with open(p, "wb") as f:
            pickle.dump(v, f)
        return v
    fp0 = OX.fetch_prices

    def fetch_prices(tickers, start, synthetic=False, sess=None):
        p = os.path.join(d, f"px_{start}.pkl")
        have = {}
        if os.path.exists(p):
            with open(p, "rb") as f:
                have = pickle.load(f)
        need = [t for t in sorted(set(tickers)) if t not in have]
        if need:
            got = fp0(need, start, synthetic=synthetic, sess=sess)
            have.update(got)
            with open(p, "wb") as f:
                pickle.dump(have, f)
        log(f"  가격 캐시: 요청 {len(set(tickers))} · 새로 받음 {len(need)} · 보유 {len(have)}")
        out = {t: have[t] for t in tickers if t in have}
        if ASOF:   # 재현 진단 전용: 그날까지의 봉만 남긴다(받은 값 자체는 그대로 · 뒤 날짜만 버림)
            out = {t: v[v.index <= ASOF] for t, v in out.items()}
            log(f"  [진단] 기준일 고정 {ASOF} — 그 뒤 봉은 버렸다")
        return out
    OX.fetch_prices = fetch_prices
    lp0 = LQR.liquidity_panel
    LQR.liquidity_panel = lambda repo: cached("liq", lambda: lp0(repo))
    ei0 = LR.econ_inputs

    def econ_inputs(repo, out_dir, today, synth_):
        Z, lag_of, lag_rows, chk = cached("econ_" + today + ("_noeia" if NO_EIA else ""), lambda: ei0(repo, out_dir, today, synth_))
        return Z, lag_of, lag_rows, dict(chk or {}, shared=True)
    LR.econ_inputs = econ_inputs


# ───────────────────────────── 공통 보조 ─────────────────────────────
def week_hit_all(Lh, w):
    r = Lh["ret"][w]
    ok = np.isfinite(r)
    return float((r[ok] > 0).mean()) if ok.any() else None


def lift_test(LR, rows, Lh, h):
    """기준선 대비 개선폭의 유의성(보조): 주마다 (픽 적중률 − 그 주 전체 테마 적중률) → 뉴이-웨스트 단측 t(엔진의 hac_t 그대로)."""
    by = {}
    for w, j, a, b in rows:
        by.setdefault(int(w), []).append(a > 0)
    dw = []
    for w, v in sorted(by.items()):
        base = week_hit_all(Lh, w)
        if base is not None:
            dw.append(float(np.mean(v)) - base)
    if len(dw) < 20:
        return None, None, len(dw)
    t, p = LR.hac_t(np.array(dw), math.ceil(h / 5) + 1)
    return fnum(t, 2), fnum(p, 4), len(dw)


def adopt_v1(t, eligible):
    """v1·유동성 연구의 채택 기준 그대로(lead-research.py research_market) — 창만 바꿔 다시 적용한다."""
    why = []
    if not eligible:
        why.append("검증 기준 미달(픽 50·적중 60%·초과수익>0)")
    if (t.get("n") or 0) < 50:
        why.append(f"픽 {t.get('n') or 0}개 < 50")
    if t.get("hit_abs") is not None:
        if t["hit_abs"] < 60:
            why.append(f"절대 적중 {t['hit_abs']}% < 60%")
        if (t.get("hit_exc") or 0) < 50:
            why.append(f"초과 적중 {t.get('hit_exc')}% < 50%")
        if (t.get("exc") if t.get("exc") is not None else -99) <= 0:
            why.append(f"비용 차감 초과수익 {t.get('exc')}% ≤ 0")
    if t.get("q_bh") is None:
        why.append("BH 검정 대상 아님(검증 미달·표본 부족)")
    elif t["q_bh"] >= 0.10:
        why.append(f"BH q {t['q_bh']} ≥ 0.10")
    if t.get("h1_abs") is None or t.get("h2_abs") is None:
        why.append("전후반 비교 불가(신호 주 10개 미만)")
    elif min(t["h1_abs"], t["h2_abs"]) < 55:
        why.append(f"전후반 {t['h1_abs']}/{t['h2_abs']}% (55% 미만 구간 있음)")
    return (not why), why


def grade(n):
    n = n or 0
    return "사용 가능" if n >= 50 else "방향만" if n >= 30 else "참고" if n >= 15 else "신뢰 불가"


def theme_table(M, LR, names, test_mask):
    out = []
    P = M["P"]
    ez = M["F"].get("E_z")
    for j, k in enumerate(M["keys"]):
        fv = P[k].first_valid_index()
        lab = np.isfinite(M["L"][60]["ret"][test_mask, j]) if 60 in M["L"] else np.array([])
        out.append({"key": k, "name": names.get(k, k), "how": M["how"].get(k), "first": str(fv.date()) if fv is not None else None,
                    "test_weeks": int(lab.sum()) if len(lab) else 0,
                    "econ_cover": fnum(np.isfinite(ez[test_mask, j]).mean() * 100, 1) if ez is not None and test_mask.any() else None,
                    "iv": LR.iv_for(k)})
    return out


# ───────────────────────────── 실행 1: 유동성 연구(= AI 종합 분석 v2 · 유동성 수혜) ─────────────────────────────
def job_liq(a, tmp):
    LQR = load("liquidity_research", "liquidity-research.py")
    LR = LQR.LR
    ED, OX = LR.ED, LR.OX
    meta = apply_classification(a.cls, a.repo, ED, OX, LR, a.allow_drift)
    install_cache(LQR, LR, OX, a.synthetic)
    cap = {}
    bm0, al0, rv0 = LR.build_market, LQR.add_liquidity, LQR.research_v2

    def build_market(mkt, C, V, groups, ivd, gp, pit, live):
        M = bm0(mkt, C, V, groups, ivd, gp, pit, live)
        if mkt == "us":
            cap["bm"] = (mkt, C, V, groups, ivd, gp, pit, live)
        return M

    def add_liquidity(M, B, sigc):
        if M["mkt"] == "us":
            cap["sigc"] = sigc
        return al0(M, B, sigc)

    def research_v2(M, names):
        res = rv0(M, names)
        if M["mkt"] == "us":
            cap.update(M=M, names=names, R=res[0], S=res[1], store=res[5])
        return res
    LR.build_market, LQR.add_liquidity, LQR.research_v2 = build_market, add_liquidity, research_v2
    LQR.forward_update = lambda *x, **k: {}                      # 전진 기록은 이 실험에서 만들지 않는다
    sys.argv = ["liquidity-research.py", "--repo", a.repo, "--out", os.path.join(tmp, f"liq-{a.cls}.json"),
                "--forward-out", os.path.join(tmp, f"liq-{a.cls}-fwd.json"), "--markets", "us"] + (["--synthetic"] if a.synthetic else [])
    LQR.main()
    if "R" not in cap:
        raise SystemExit("미장 연구가 끝나지 않았다(위 로그 확인)")
    M, R_, S, store, names = cap["M"], cap["R"], cap["S"], cap["store"], cap["names"]
    live = cap["bm"][7]
    sd = M["dates"]
    sdv = sd.values
    keys = M["keys"]

    def masks(h):
        ex = M["L"][h]["exit"]
        val, test = LR.split_masks(M, h)
        out = {"val": val, "test": test, "stored": test & (ex <= np.datetime64(STORED_LIVE))}
        for y in (5, 3):
            out[f"y{y}"] = test & (sdv >= np.datetime64(pd.Timestamp(live) - pd.DateOffset(years=y)))
        return out
    WN = ["val", "test", "y5", "y3", "stored"]
    memo = {}

    def met(nm, h, q, w):
        if (nm, h, q, w) not in memo:
            mk = masks(h)[w]
            memo[(nm, h, q, w)] = (LR.metrics(store[(nm, h, q)][0], M["L"][h], sd, M, mk, h), LR.baselines(M, h, mk))
        return memo[(nm, h, q, w)]
    cand = [(fam, int(h), rec["model"], rec["q"]) for fam, hs in R_["selected"].items() for h, rec in hs.items()
            if rec.get("eligible") and "test" in rec]
    qbh = {}
    for w in WN[1:]:
        ps = [(fam, h, met(nm, h, q, w)[0].get("p")) for fam, h, nm, q in cand]
        ps = [x for x in ps if x[2] is not None]
        for (fam, h, _), v in zip(ps, OX.bh([p for _, _, p in ps]) if ps else []):
            qbh[(fam, h, w)] = fnum(v, 4)
    def winrec(nm, h, q, w):
        m, b = met(nm, h, q, w)
        r = LR.strip(m)
        rows = m.get("_rows") or []
        r.update(base=b.get("all_hit_abs"), base_hit_exc=b.get("all_hit_exc"), base_exc=b.get("all_exc"),
                 bench_hit=b.get("bench_hit_abs"), base_n=b.get("n_theme_weeks"))
        if r.get("hit_abs") is not None and b.get("all_hit_abs") is not None:
            r["lift"] = round(r["hit_abs"] - b["all_hit_abs"], 1)
        r["lift_t"], r["lift_p"], r["lift_weeks"] = lift_test(LR, rows, M["L"][h], h)
        r["grade"] = grade(r.get("n"))
        per = {}
        for ww, j, x, y in rows:
            per.setdefault(int(j), []).append((x, y))
        r["per_theme"] = [[keys[j], len(v), fnum(np.mean([x > 0 for x, _ in v]) * 100, 1), fnum(np.mean([y for _, y in v]) * 100, 2)]
                          for j, v in sorted(per.items(), key=lambda kv: -len(kv[1]))]
        return r

    def full_rank(nm, h):
        wl = int(np.where(sdv == np.datetime64(live))[0][-1])
        sc = S[nm][h][wl]
        fin = np.where(np.isfinite(sc))[0]
        return [[keys[j], names.get(keys[j], keys[j]), fnum(sc[j], 4)] for j in fin[np.argsort(-sc[fin], kind="stable")]]

    def bh_with(fam, h, nm, q, w):
        """기존 설정 고정 행의 BH q: 같은 검정 묶음에서 그 가족·지평 자리만 고정 설정의 p로 바꿔 계산한다."""
        items = [(f_, h_, met(n_, h_, q_, w)[0].get("p")) for f_, h_, n_, q_ in cand if not (f_ == fam and h_ == h)]
        items.append((fam, h, met(nm, h, q, w)[0].get("p")))
        items = [x for x in items if x[2] is not None]
        for (f_, h_, _), v in zip(items, OX.bh([p for _, _, p in items]) if items else []):
            if f_ == fam and h_ == h:
                return fnum(v, 4)
        return None
    fams, checks = {}, []
    for fam, d in R_["display"].items():
        h, nm, q = d["h"], d["model"], d["q"]
        sel = R_["selected"][fam][str(h)]
        rec = {"h": h, "model": nm, "q": q, "eligible": bool(d["eligible"]), "engine_adopted": bool(d.get("adopted")),
               "engine_ref_pass": d.get("ref_pass"), "engine_why": sel.get("why"), "win": {}}
        for w in WN:
            r = winrec(nm, h, q, w)
            if w != "val":
                r["q_bh"] = qbh.get((fam, h, w))
                r["pass"], r["why"] = adopt_v1(r, bool(d["eligible"]))
            rec["win"][w] = r
        et = sel.get("test") or {}
        ok = (et.get("n") == rec["win"]["test"].get("n") and et.get("hit_abs") == rec["win"]["test"].get("hit_abs"))
        eng_pass = bool(sel.get("adopted")) or bool(sel.get("ref_pass"))
        checks.append({"fam": fam, "same_numbers": bool(ok), "same_verdict": eng_pass == bool(rec["win"]["test"].get("pass"))})
        rec["full_rank"] = full_rank(nm, h)
        rec["engine_live"] = (R_.get("live") or {}).get(fam)
        fams[fam] = rec
    # 보조: 저장된 기존 설정(모형·지평·문턱)을 그대로 고정해 분류만 바꾼 성적
    sdisp = ((((ED.jload(os.path.join(a.repo, "backtest", "liquidity-research.json"), {}) or {}).get("markets") or {}).get("us") or {}).get("display")) or {}
    fixed = {}
    for fam in ("composite2", "liquidity"):
        d0 = sdisp.get(fam) or {}
        h, nm, q = d0.get("h"), d0.get("model"), d0.get("q")
        if (nm, h, q) not in store:
            continue
        vm = met(nm, h, q, "val")[0]
        elig = (vm.get("n", 0) >= 50 and (vm.get("hit_abs") or 0) >= 60 and (vm.get("exc") if vm.get("exc") is not None else -99) > 0)
        rec = {"h": h, "model": nm, "q": q, "eligible": bool(elig), "win": {}}
        for w in WN:
            r = winrec(nm, h, q, w)
            if w != "val":
                r["q_bh"] = bh_with(fam, h, nm, q, w) if elig else None
                r["pass"], r["why"] = adopt_v1(r, bool(elig))
            rec["win"][w] = r
        rec["full_rank"] = full_rank(nm, h)
        fixed[fam] = rec
    test60 = masks(60)["test"]
    out = {"job": "liq", "meta": meta, "live": str(pd.Timestamp(live).date()), "n_weeks": int(len(sd)),
           "themes": theme_table(M, LR, names, test60), "fam": fams, "fixed": fixed, "selfcheck": checks,
           "baselines": {str(h): {w: LR.baselines(M, h, masks(h)[w]) for w in WN} for h in LQR.HORIZONS},
           "per_theme_engine": {f: (R_.get("per_theme") or {}).get(f) for f in ("composite2", "liquidity")}}
    if a.lookahead:
        out["lookahead"] = lookahead_liq(LR, cap, bm0, al0, rv0)
    # 요약
    log(f"\n=== 요약 [liq · {a.cls}] 기준일 {out['live']} · 테마 {len(keys)}개 · 자체 대조 {checks}")
    for lab, src in (("같은 절차로 다시 고름", fams), ("기존 설정 고정", fixed)):
        for fam in ("composite2", "liquidity"):
            f = src.get(fam)
            if not f:
                continue
            log(f"  [{fam} · {lab}] 모형 {f['model']} · h={f['h']} · q={f['q']} · 검증 통과(선택 가능) {f['eligible']} · 엔진 채택 {f.get('engine_adopted')}")
            for w in WN:
                r = f["win"][w]
                log(f"    {w:7s} 픽 {r.get('n')} · 적중 {r.get('hit_abs')}% · 기준선 {r.get('base')}% · 개선 {r.get('lift')}%p(p {r.get('lift_p')}) · "
                    f"초과수익 {r.get('exc')}% · 초과적중 {r.get('hit_exc')}% · 전/후반 {r.get('h1_abs')}/{r.get('h2_abs')} · p {r.get('p')} · q {r.get('q_bh')} · "
                    f"통과 {r.get('pass')} {r.get('why') or ''}")
    if "lookahead" in out:
        log("  미래 정보 시험:", json.dumps(out["lookahead"], ensure_ascii=False))
    dump(f"liq_{a.cls}" + ("_asof" if a.asof else "") + ("_noeia" if a.no_eia else ""), out)


def lookahead_liq(LR, cap, bm0, al0, rv0):
    """기준일 2년 전(T) 이후의 가격·거래량·변동성 지수·지정학·실물경제·유동성 값을 전부 무작위로 바꾼 뒤 다시 계산한다.
       T 이전 주의 특징·모형 점수가 하나라도 달라지면 그 값은 미래 자료를 본 것이다."""
    mkt, C, V, groups, ivd, gp, pit, live = cap["bm"]
    M, S, names, sigc = cap["M"], cap["S"], cap["names"], cap["sigc"]
    sd = M["dates"]
    T = sd[sd <= pd.Timestamp(live) - pd.DateOffset(years=LOOK_YEARS)][-1]
    rng = np.random.default_rng(11)

    def pert(x, walk=True):
        y = x.copy()
        m = y.index > T
        if not m.any():
            return y
        shp = (int(m.sum()),) + tuple(y.shape[1:])
        z = rng.normal(0, 0.03, shp)
        f = np.exp(np.cumsum(z, axis=0)) if walk else np.exp(z * 10)
        y.loc[m] = np.asarray(y.loc[m], float) * f
        return y
    C2, V2 = pert(C), pert(V, False)
    ivd2 = {k: (pert(s, False) if s is not None else None) for k, s in ivd.items()}
    gp2 = pert(gp, False) if gp is not None else None
    sig2 = sigc.copy()
    for c in sig2.columns:
        m = sig2.index > T
        if c == "reg":
            sig2.loc[m, c] = rng.integers(-1, 2, int(m.sum())).astype(float)
        elif pd.api.types.is_numeric_dtype(sig2[c]):
            sig2.loc[m, c] = np.asarray(sig2.loc[m, c], float) * np.exp(rng.normal(0, 0.3, int(m.sum())))
    pit2 = None
    if pit is not None:
        pit2 = copy.copy(pit)
        T64 = np.datetime64(T)
        pit2.ind = [(r, av, mo, np.where(av > T64, z + rng.normal(0, 2, len(z)), z)) for r, av, mo, z in pit.ind]
    M2 = bm0(mkt, C2, V2, groups, ivd2, gp2, pit2, live)
    al0(M2, C2[LR.BENCH[mkt]].dropna(), sig2)
    S2 = rv0(M2, names)[1]
    before = sd.values <= np.datetime64(T)
    after = ~before

    def diff(A, B, mk):
        A, B = np.asarray(A, float)[mk], np.asarray(B, float)[mk]
        bad = ~np.isclose(A, B, rtol=1e-7, atol=1e-9, equal_nan=True)
        return int(bad.sum()), int(bad.size)
    res = {"T": str(pd.Timestamp(T).date()), "weeks_before": int(before.sum()), "weeks_after": int(after.sum()),
           "same_themes": list(M["keys"]) == list(M2["keys"]), "feat_bad": {}, "score_bad": {}, "feat_cells": 0, "score_cells": 0,
           "changed_after_feat": 0, "changed_after_score": 0}
    if not res["same_themes"]:
        return res
    for f in M["F"]:
        if f not in M2["F"]:
            res["feat_bad"][f] = "없음"
            continue
        b, n = diff(M["F"][f], M2["F"][f], before)
        res["feat_cells"] += n
        if b:
            res["feat_bad"][f] = b
        res["changed_after_feat"] += diff(M["F"][f], M2["F"][f], after)[0]
    for nm in S:
        for h in S[nm]:
            b, n = diff(S[nm][h], S2[nm][h], before)
            res["score_cells"] += n
            if b:
                res["score_bad"][f"{nm}:{h}"] = b
            res["changed_after_score"] += diff(S[nm][h], S2[nm][h], after)[0]
    res["pass"] = (not res["feat_bad"]) and (not res["score_bad"]) and res["changed_after_feat"] > 0 and res["changed_after_score"] > 0
    return res


# ───────────────────────────── 실행 2: 교집합 연구(X5·X9·N3) ─────────────────────────────
def job_lx(a, tmp):
    LI = load("lead_intersect", "lead-intersect.py")
    LQR, LR = LI.LQR, LI.LR
    ED, OX = LR.ED, LR.OX
    meta = apply_classification(a.cls, a.repo, ED, OX, LR, a.allow_drift)
    install_cache(LQR, LR, OX, a.synthetic)
    cap = {}
    rm0 = LI.research_market

    def research_market(M, X, E4, names, reps, tracked=None):
        R = rm0(M, X, E4, names, reps, tracked)
        if M["mkt"] == "us":
            cap.update(M=M, X=X, E4=E4, R=R, names=names)
        return R
    LI.research_market = research_market
    LI.forward_update = lambda *x, **k: {}                       # 전진 기록은 이 실험에서 만들지 않는다
    sys.argv = ["lead-intersect.py", "--repo", a.repo, "--out", os.path.join(tmp, f"lx-{a.cls}.json"),
                "--forward-out", os.path.join(tmp, f"lx-{a.cls}-fwd.json"), "--markets", "us"] + (["--synthetic"] if a.synthetic else [])
    LI.main()
    if "R" not in cap:
        raise SystemExit("미장 연구가 끝나지 않았다(위 로그 확인)")
    M, X, E4, R, names = cap["M"], cap["X"], cap["E4"], cap["R"], cap["names"]
    S_, _, _, _ = LI.spec("us")
    C, SC, _ = LI.conditions(M, X, E4)
    bk = LI.Book(M)
    live = pd.Timestamp(R.get("live_date") or bk.d.max())
    end = bk.d.max() + pd.Timedelta(days=400)
    wins = {"hold": (LI.HOLD0, LI.HOLD1), "dev": (LI.DEV0, LI.DEV1), "ref": (LI.REF0, end),
            "y5": (max(LI.REF0, live - pd.DateOffset(years=5)), end), "y3": (max(LI.REF0, live - pd.DateOffset(years=3)), end)}
    ids = list(dict.fromkeys(CARD_IDS + ([R["champion"]] if R.get("champion") else [])))
    sI = ((((ED.jload(os.path.join(a.repo, "backtest", "lead-intersect.json"), {}) or {}).get("markets") or {}).get("us") or {}).get("inter")) or {}

    def lx_wins(xid, f):
        h, k, ab = f["h"], f["k"], f["ab"]
        q, sc = LI.qual_score(S_[xid], C, SC)
        g = bk.gather(bk.picks(bk.order(q, sc), k, ab), h)
        res = {}
        for w, (x0, x1) in wins.items():
            wm = bk.wmask(x0, x1, h)
            st = bk.stats(g, wm, h, full=True)
            Rr = M["L"][h]["ret"][wm]
            fin = np.isfinite(Rr)
            st["base"] = fnum((Rr[fin] > 0).mean() * 100, 1) if fin.any() else None
            st["base_n"] = int(fin.sum())
            if st.get("hit_abs") is not None and st["base"] is not None:
                st["lift"] = round(st["hit_abs"] - st["base"], 1)
            mm = wm[g[0]]
            wi, r_ = g[0][mm], g[2][mm]
            rows = [(int(w_), 0, float(x), 0.0) for w_, x in zip(wi, r_)]
            st["lift_t"], st["lift_p"], st["lift_weeks"] = lift_test(LR, rows, M["L"][h], h)
            uw = np.unique(wi)
            if len(uw) >= 10:
                cut = uw[len(uw) // 2]
                st["h1_abs"], st["h2_abs"] = fnum((r_[wi < cut] > 0).mean() * 100, 1), fnum((r_[wi >= cut] > 0).mean() * 100, 1)
            st["grade"] = grade(st.get("n"))
            res[w] = st
        return res
    inter, checks = {}, []
    for xid in ids:
        I = (R.get("inter") or {}).get(xid) or {}
        f = I.get("final")
        rec = {"ko": I.get("ko"), "final": f, "engine": {k: I.get(k) for k in ("wf", "hold", "ref", "dev")}, "why": (R.get("why") or {}).get(xid),
               "plateau_ok": I.get("plateau_ok"), "win": {}}
        if f and xid in S_:
            rec["win"] = lx_wins(xid, f)
            er = I.get("ref") or {}
            checks.append({"id": xid, "same_numbers": er.get("n") == rec["win"]["ref"].get("n") and er.get("hit_abs") == rec["win"]["ref"].get("hit_abs")})
        f0 = (sI.get(xid) or {}).get("final")            # 보조: 저장된 기존 최종 설정을 그대로 고정
        if f0 and xid in S_:
            rec["fixed"] = {"final": f0, "win": lx_wins(xid, f0)}
        rec["live"] = (R.get("live") or {}).get(xid)
        inter[xid] = rec
    out = {"job": "lx", "meta": meta, "live": str(live.date()), "n_weeks": int(len(bk.d)), "champion": R.get("champion"),
           "adopted": R.get("adopted"), "adopt_why": R.get("adopt_why"), "show": R.get("show"), "n_themes": R.get("n_themes"),
           "covers": R.get("covers"), "inter": inter, "selfcheck": checks,
           "themes": theme_table(M, LR, names, np.asarray(bk.wmask(LI.REF0, end, 60))),
           "baseline_all_60": {p: ((R.get("baseline_all") or {}).get(p) or {}).get("60") for p in ("hold", "dev", "ref")}}
    log(f"\n=== 요약 [lx · {a.cls}] 기준일 {out['live']} · 테마 {len(M['keys'])}개 · 챔피언 {out['champion']} · 채택 {out['adopted']} {out['adopt_why']} · 자체 대조 {checks}")
    for xid, rec in inter.items():
        for lab, f, W_ in (("같은 절차로 다시 고름", rec["final"], rec["win"]), ("기존 설정 고정", (rec.get("fixed") or {}).get("final"), (rec.get("fixed") or {}).get("win") or {})):
            log(f"  [{xid} · {lab}] {rec['ko']} · 설정 {f}")
            for w in ("hold", "dev", "ref", "y5", "y3"):
                r = W_.get(w) or {}
                log(f"    {w:5s} 픽 {r.get('n')} · 적중 {r.get('hit_abs')}% · 기준선 {r.get('base')}% · 개선 {r.get('lift')}%p(p {r.get('lift_p')}) · "
                    f"초과수익 {r.get('exc')}% · 초과적중 {r.get('hit_exc')}% · 전/후반 {r.get('h1_abs')}/{r.get('h2_abs')} · p {r.get('p')}")
    dump(f"lx_{a.cls}" + ("_asof" if a.asof else "") + ("_noeia" if a.no_eia else ""), out)


# ───────────────────────────── 구성·연결표만 보기 ─────────────────────────────
def job_show(a):
    LR = load("lead_research", "lead-research.py")
    ED, OX = LR.ED, LR.OX
    res = {}
    for cls in ("new", "new2"):
        LRx = load("lead_research_" + cls, "lead-research.py")
        res[cls] = apply_classification(cls, a.repo, LRx.ED, LRx.OX, LRx, True)
        log(f"[{cls}] 테마 {res[cls]['n']}개 · 지문 {res[cls]['sha']} (사전 등록 {COMP_SHA[cls]})")
    for d in res["new"]["dropped"]:
        log("  평가 제외:", d["name"], "—", d["why"], d["tickers"])
    for k, v in res["new"]["themes"].items():
        log(f"  {v['name']} [{len(v['members'])}] {' '.join(v['members'])}" + (f" (레버리지 제외 {' '.join(v['lev_excluded'])})" if v["lev_excluded"] else "")
            + f" · 기존 분류 겹침 {v['old_cover'] * 100:.0f}% · 변동성 {v['iv']} · 실물경제 {'연결 ' + str(v['econ_n']) + '개' if v['econ_linked'] else '연결 없음'}(묶음 가중 합 {v['econ_den']})")
    res["kr"] = {c: v for c, v in ED.kr_universe(a.repo).items()}
    dump("show", res)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=".")
    ap.add_argument("--job", choices=["liq", "lx"])
    ap.add_argument("--cls", choices=["old", "new", "new2"], default="old")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--show", action="store_true")
    ap.add_argument("--lookahead", action="store_true")
    ap.add_argument("--synthetic", action="store_true")
    ap.add_argument("--allow-drift", action="store_true", help="구성 지문이 달라도 계속(사전 등록 구성과 다름을 로그에 남긴다)")
    ap.add_argument("--no-eia", action="store_true", help="재현 진단 전용: 에너지정보청 지표 5개를 받지 않는다. 판정에는 쓰지 않는다")
    ap.add_argument("--asof", help="재현 진단 전용: 이 날짜(YYYY-MM-DD)까지의 가격만 쓴다. 판정에는 쓰지 않는다")
    a = ap.parse_args()
    a.repo = os.path.abspath(a.repo)
    global ASOF, NO_EIA
    NO_EIA = bool(a.no_eia)
    if a.asof:
        ASOF = pd.Timestamp(a.asof)
    tmp = os.path.join(os.environ.get("RUNNER_TEMP", "/tmp"), "theme-unify-out")
    os.makedirs(tmp, exist_ok=True)
    if a.show:
        return job_show(a)
    if a.all:
        t0, fails = time.time(), []
        for job, cls, extra in (("liq", "old", []), ("liq", "new", ["--lookahead"]), ("liq", "new2", []),
                                ("lx", "old", []), ("lx", "new", []), ("lx", "new2", [])):
            cmd = [sys.executable, os.path.abspath(__file__), "--repo", a.repo, "--job", job, "--cls", cls] + extra \
                + (["--synthetic"] if a.synthetic else []) + (["--allow-drift"] if a.allow_drift else [])
            log(f"\n########## {job} · {cls} 시작 ({time.time() - t0:.0f}s) ##########")
            rc = subprocess.call(cmd)
            if rc:
                fails.append(f"{job}:{cls}={rc}")
        log(f"\n전체 끝 · {time.time() - t0:.0f}s · 실패 {fails or '없음'}")
        sys.exit(1 if fails else 0)
    if not a.job:
        ap.error("--job 또는 --all 또는 --show")
    (job_liq if a.job == "liq" else job_lx)(a, tmp)


if __name__ == "__main__":
    main()
