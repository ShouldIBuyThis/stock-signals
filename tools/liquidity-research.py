#!/usr/bin/env python3
"""미국 유동성 국면·선행 시차·복합 모형 연구 v2 (2026-12-16 원호스트 허락 요청)

사전 등록: docs/2026-12-16-liquidity-research.md — 결과를 보기 전에 고정했다. 이 파일의 PREREG2와 같다.
엔진: tools/lead-research.py(v1)를 그대로 불러 쓰고, 아래만 바꾼다(재구현하지 않는다).
  · 지평 5·10·20·60 · 관망은 '주 단위'(1위 점수가 문턱 아래면 그 주 0개, 넘으면 상위 3개 모두 — v1 구현 차이 바로잡음)
  · 유동성 가족(L) 특징 추가 · 모형 목록은 사전 등록 표 그대로
자료: tools/liquidity.py(재무부 DTS·연준 H.4.1·H.6·뉴욕 연은)의 시점 기준 패널과 국면 함수(regime_frame)를 같이 쓴다.
원장 아님 · 사이트 판정(evaluate)·등급·테마 점수와 무관 · 현재 구성 종목을 과거로 소급(생존 편향).
"""
import argparse, importlib.util, json, math, os, sys, time, warnings
import numpy as np, pandas as pd
from scipy import stats as sst

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

def _load(name, fn):
    sp = importlib.util.spec_from_file_location(name, os.path.join(HERE, fn))
    m = importlib.util.module_from_spec(sp)
    sp.loader.exec_module(m)
    return m

LR = _load("lead_research", "lead-research.py")
LQ = _load("liquidity_tracker", "liquidity.py")
AF = _load("ai_freeze", "ai_freeze.py")
ED, OX, ES = LR.ED, LR.OX, LR.ES
log, rnd = LR.log, LR.rnd

PREREG_VER = "2026-12-16 v2"
PREREG_DOC = "docs/2026-12-16-liquidity-research.md"
HORIZONS = [5, 10, 20, 60]
RA_H = [5, 20, 60]                     # 연구 A·B 지평
LAGS_W = [0, 1, 2, 4, 8, 13]           # 선행 시차 격자(주)
REF_FAMS = ("tech_ref", "composite_v1_ref")
LFEATS = ["L_nlx", "L_nl60x", "L_resx", "L_m2x", "L_fundx", "L_regm"]
LMKT = ["M_nlz", "M_reg"]
FEAT_KO_L = {"L_nlx": "순유동성 20일 변화×민감도", "L_nl60x": "순유동성 60일 변화×민감도", "L_resx": "지급준비금 변화×민감도",
             "L_m2x": "M2 증가율 변화×민감도", "L_fundx": "단기자금 스프레드×민감도", "L_regm": "같은 유동성 국면의 과거 초과수익",
             "M_nlz": "순유동성 20일 변화(z)", "M_reg": "유동성 국면(축소−1·중립0·확대+1)"}
MODEL_FAMILY2 = {"LIQ_F": "liquidity", "LOGIT_L": "liquidity",
                 "COMP2_F": "composite2", "LOGIT_ALL2": "composite2", "GBM_ALL2": "composite2", "ENS2": "composite2",
                 "MOM": "tech_ref", "TECH_F": "tech_ref", "COMP_F": "composite_v1_ref", "LOGIT_ALL": "composite_v1_ref"}
MODEL_KO2 = {"LIQ_F": "유동성 고정가중(순유동성×민감도·같은 국면 과거 초과·지준)", "LOGIT_L": "유동성 로지스틱",
             "COMP2_F": "종합 고정가중 v2(기술·옵션·실물경제·유동성 평균)", "LOGIT_ALL2": "종합 로지스틱 v2(유동성 포함)",
             "GBM_ALL2": "트리 v2(유동성 포함)", "ENS2": "앙상블 v2(로지스틱·트리 평균)"}
FAM_KO2 = {"liquidity": "유동성", "composite2": "종합 v2(실물경제·옵션·유동성·기술)", "tech_ref": "기술(참고·오염)",
           "composite_v1_ref": "종합 v1(참고·오염)"}
PREREG2 = [
    "자료 시점: TGA·입출금(DTS)은 다음 연방 영업일 16:00 ET 발표 → 그다음 거래일부터, ON RRP는 당일, H.4.1(수요일)은 목요일 발표 → 다음 거래일, "
    "SOFR는 다음 영업일, H.8은 +13일, M2는 월말 +35일. 국장은 미국 값을 하루 늦춰 붙인다.",
    "국면: 순유동성(총자산−TGA−ON RRP) 20거래일 변화의 3년 z ≥ +0.5이고 60거래일 변화 > 0이면 확대, ≤ −0.5이고 < 0이면 축소, 나머지 중립.",
    "유동성 특징: 테마 민감도 β(지난 156주, 최소 104주, 주간 초과수익 ~ 순유동성·지준 변화율·스프레드 변화) × 시장 신호 z, "
    "그리고 '지금과 같은 국면이던 주의 과거 초과수익 − 전체 평균'(같은 국면 26주 이상).",
    "연구 A(국면별 수익률): h = 5·20·60, 개발 2012~2020 · 시험 2021~, 확대−축소 평균 차의 뉴이-웨스트 t, 개발 BH q < 0.10이고 "
    "시험에서 같은 부호·t ≥ 1.65면 '확인됨'.",
    "연구 B(선행 시차): 순유동성 z를 0·1·2·4·8·13주 앞당겨 벤치마크 수익·테마 간 IC와 비교, 개발 |t| 최대 시차를 시험에서 부호 확인(설명용).",
    "연구 C(모형): 지평 5·10·20·60 · 상위 3 · 26주마다 재학습 · 관망은 주 단위(1위 점수가 지난 104주 1위 점수의 q분위 미만이면 그 주 0개).",
    "선택(검증 2016~2020): 픽 50 이상 · 절대 적중 60% 이상 · 초과수익 > 0 중 초과수익 최대. "
    "채택(시험 2021~): 픽 50 · 절대 60% · 초과 50% · 초과수익 > 0 · BH q < 0.10 · 전후반 55% 이상.",
    "기술·종합 v1 참고 모형은 2021~ 시험을 v1에서 이미 봤다(오염) — 통과해도 참고로만 적는다. 깨끗한 검증은 2026-12-16 이후 전진 기록이다.",
    "결과를 본 뒤 특징·문턱·지평·모형을 바꾸지 않는다(코드 오류 수정만, 문서 '변경 기록'에 남긴다).",
]

# ───────────────────────────── 엔진 패치 ─────────────────────────────
def picks_v2(Sh, Lh, sd, q):
    """주 단위 관망(사전 등록 §6): 1위 점수가 지난 104주(최소 26주) 주간 1위 점수의 q분위보다 낮으면 그 주는 0개,
       넘으면 상위 K개를 모두 고른다(2·3위에 문턱을 따로 걸지 않는다)."""
    out, hist = [], []
    for w in range(len(sd)):
        if sd[w] < LR.VAL_START:
            continue
        s = Sh[w]
        ok = np.isfinite(s)
        if ok.sum() < LR.K + 2:
            continue
        idx = np.where(ok)[0]
        o = idx[np.argsort(-s[idx], kind="stable")][:LR.K]
        top1 = s[o[0]]
        thr = -np.inf
        if q is not None:
            thr = np.quantile(hist[-104:], q) if len(hist) >= 26 else np.inf
        hist.append(top1)
        chosen = [int(j) for j in o] if top1 >= thr else []
        out.append((w, chosen, int(ok.sum())))
    return out

def base_feats(us):
    F = LR.FAMS
    return F["T"] + F["O"] + (F["E"] if us else []) + F["G"] + F["M"]

def run_models_v2(M, X):
    """사전 등록 표의 모형만 만든다: {model: {h: S (W×J)}} · 마지막 블록 로지스틱(근거 설명용)."""
    sd, keys = M["dates"], M["keys"]
    W, J = len(sd), len(keys)
    us = M["mkt"] == "us"
    b1 = base_feats(us)
    allf = b1 + LR.FAMS["L"]
    aux = {}
    for nm in ("MOM", "TECH_F", "OPT_F", "ECON_F", "LIQ_F"):
        if nm == "ECON_F" and not us:
            continue
        aux[nm] = LR.fixed_score(X, nm)

    def comp(names, minc=2):
        cs = np.stack([aux[n] for n in names if n in aux], 0)
        cc = np.nanmean(cs, 0)
        cc[np.isfinite(cs).sum(0) < minc] = np.nan
        return cc
    S = {}
    for nm in ("MOM", "TECH_F", "LIQ_F"):
        S[nm] = {h: aux[nm] for h in HORIZONS}
    c1, c2 = comp(["TECH_F", "OPT_F", "ECON_F"]), comp(["TECH_F", "OPT_F", "ECON_F", "LIQ_F"])
    S["COMP_F"] = {h: c1 for h in HORIZONS}
    S["COMP2_F"] = {h: c2 for h in HORIZONS}
    specs = {"LOGIT_L": ("logit", LR.FAMS["L"]), "LOGIT_ALL": ("logit", b1), "LOGIT_ALL2": ("logit", allf), "GBM_ALL2": ("gbm", allf)}
    for nm in list(specs) + ["ENS2"]:
        S[nm] = {}
    blocks, R = [], LR.VAL_START
    while R <= sd[-1]:
        blocks.append(R)
        R = R + pd.Timedelta(weeks=LR.RETRAIN_W)
    rows_w, rows_j = np.meshgrid(np.arange(W), np.arange(J), indexing="ij")
    rows_w, rows_j = rows_w.ravel(), rows_j.ravel()
    sel_info, last_models = {}, {}
    for h in HORIZONS:
        Lh = M["L"][h]
        y_all = (Lh["exc"] > 0).astype(float)
        y_all[~np.isfinite(Lh["exc"])] = np.nan
        exit_all = Lh["exit"]
        # 지표 근거표용 선별(2012~2015만, v1과 같은 규칙) — 어떤 모형에도 쓰지 않는다(정보용)
        early = (sd < LR.VAL_START) & (exit_all < np.datetime64(LR.VAL_START))
        tstat = {}
        for f in allf:
            ics = LR.ic_series(X[f], Lh["exc"], early)
            t, _ = LR.hac_t(ics, math.ceil(h / 5) + 1) if len(ics) >= 30 else (None, None)
            tstat[f] = t
        cand = sorted([f for f in allf if tstat[f] is not None and abs(tstat[f]) >= 1.0], key=lambda f: -abs(tstat[f]))
        er = early[rows_w]
        kept = []
        for f in cand:
            a = X[f][rows_w[er], rows_j[er]]
            red = False
            for g in kept:
                b = X[g][rows_w[er], rows_j[er]]
                ok = np.isfinite(a) & np.isfinite(b)
                if ok.sum() > 200 and abs(np.corrcoef(a[ok], b[ok])[0, 1]) > 0.8:
                    red = True
                    break
            if not red:
                kept.append(f)
        sel_info[h] = {"kept": kept, "tstat": {f: rnd(v, 2) for f, v in tstat.items()}, "fallback": not kept}
        for nm in specs:
            S[nm][h] = np.full((W, J), np.nan)
        for bi, R in enumerate(blocks):
            R64 = np.datetime64(R)
            nxt = np.datetime64(blocks[bi + 1]) if bi + 1 < len(blocks) else np.datetime64("2100-01-01")
            tr_w = (sd.values < R64) & (exit_all < R64)
            te_w = (sd.values >= R64) & (sd.values < nxt)
            if not te_w.any():
                continue
            trr = tr_w[rows_w] & np.isfinite(y_all[rows_w, rows_j])
            ter = te_w[rows_w]
            ytr = y_all[rows_w[trr], rows_j[trr]]
            for nm, (kind, feats) in specs.items():
                Xtr = LR.design(X, feats, rows_w[trr], rows_j[trr])
                Xte = LR.design(X, feats, rows_w[ter], rows_j[ter])
                avail_te = np.isfinite(Xte).any(axis=1)
                p, mdl = LR.fit_predict(kind, Xtr, ytr, Xte)
                p = np.where(avail_te, p, np.nan)
                S[nm][h][rows_w[ter], rows_j[ter]] = p
                if bi == len(blocks) - 1 and kind == "logit" and mdl is not None:
                    last_models[(nm, h)] = (mdl, feats)
        S["ENS2"][h] = np.nanmean(np.stack([S["LOGIT_ALL2"][h], S["GBM_ALL2"][h]], 0), 0)
        log(f"  [{M['mkt']}] h={h} 학습 완료")
    return S, sel_info, last_models

def ablation_v2(M, X):
    """검증 구간만: 종합 로지스틱 v2에서 가족 하나씩 빼기(초과수익·적중·AUC). L을 빼면 v1 종합과 같은 특징."""
    sd, keys = M["dates"], M["keys"]
    W, J = len(sd), len(keys)
    us = M["mkt"] == "us"
    fam_of = {}
    for fam in ("T", "O", "E", "G", "M", "L"):
        if fam == "E" and not us:
            continue
        for f in LR.FAMS[fam]:
            fam_of[f] = fam
    base = base_feats(us) + LR.FAMS["L"]
    rows_w, rows_j = np.meshgrid(np.arange(W), np.arange(J), indexing="ij")
    rows_w, rows_j = rows_w.ravel(), rows_j.ravel()
    out = {}
    for h in (5, 20, 60):
        Lh = M["L"][h]
        y = (Lh["exc"] > 0).astype(float)
        y[~np.isfinite(Lh["exc"])] = np.nan
        vm, _ = LR.split_masks(M, h)
        res = {}
        for drop in [None, "T", "O", "E", "G", "M", "L"]:
            if drop == "E" and not us:
                continue
            feats = [f for f in base if fam_of.get(f) != drop]
            Sx = np.full((W, J), np.nan)
            R = LR.VAL_START
            while R < LR.TEST_START:
                nxt = R + pd.Timedelta(weeks=LR.RETRAIN_W)
                tr_w = (sd.values < np.datetime64(R)) & (Lh["exit"] < np.datetime64(R))
                te_w = (sd.values >= np.datetime64(R)) & (sd.values < np.datetime64(nxt))
                trr = tr_w[rows_w] & np.isfinite(y[rows_w, rows_j])
                ter = te_w[rows_w]
                if trr.sum() > 500 and ter.any():
                    p, _ = LR.fit_predict("logit", LR.design(X, feats, rows_w[trr], rows_j[trr]), y[rows_w[trr], rows_j[trr]],
                                          LR.design(X, feats, rows_w[ter], rows_j[ter]))
                    Sx[rows_w[ter], rows_j[ter]] = p
                R = nxt
            pk = picks_v2(Sx, Lh, sd, None)
            m = LR.metrics(pk, Lh, sd, M, vm, h)
            s, yy = Sx[vm].ravel(), y[vm].ravel()
            ok = np.isfinite(s) & np.isfinite(yy)
            auc = None
            if ok.sum() > 200 and len(np.unique(yy[ok])) == 2:
                from sklearn.metrics import roc_auc_score
                auc = rnd(roc_auc_score(yy[ok], s[ok]), 3)
            res["full" if drop is None else drop] = {"exc": m.get("exc"), "hit_abs": m.get("hit_abs"), "auc": auc}
        out[str(h)] = res
    return out

_FP0 = None

def fit_predict_v2(kind, Xtr, ytr, Xte, extra=None):
    """트리(gbm)는 학습 구간에서 서로 다른 값이 2개 미만인 열(전부 비었거나 상수 — 예: SOFR 시작 전 L_fundx)을 빼고 학습한다.
       2026-12-16 코드 호환 수정: 파이썬 3.11용 scikit-learn 1.9.1은 그런 열에서 분할 경계를 만들다 멈춘다(1.10은 경계 없이 넘어감).
       그런 열은 어느 판본에서도 분할에 쓰이지 않으므로 결과는 같다. 로지스틱 등 다른 모형은 그대로."""
    if kind == "gbm":
        Xtr, Xte = np.asarray(Xtr, float), np.asarray(Xte, float)
        keep = np.array([np.unique(c[np.isfinite(c)]).size >= 2 for c in Xtr.T], dtype=bool)
        if not keep.any():
            return np.full(len(Xte), float(np.mean(ytr)) if len(ytr) else 0.5), None
        if not keep.all():
            Xtr, Xte = Xtr[:, keep], Xte[:, keep]
    return _FP0(kind, Xtr, ytr, Xte) if extra is None else _FP0(kind, Xtr, ytr, Xte, extra)

def patch_lr():
    global _FP0
    if _FP0 is None:
        _FP0 = LR.fit_predict
    LR.fit_predict = fit_predict_v2
    LR.HORIZONS = HORIZONS
    LR.FAMS["L"] = LFEATS + LMKT
    LR.FEATS_ALL = LR.FAMS["T"] + LR.FAMS["O"] + LR.FAMS["E"] + LR.FAMS["G"] + LR.FAMS["M"] + LR.FAMS["L"]
    LR.FEAT_KO.update(FEAT_KO_L)
    LR.FAM_KO["L"] = "유동성"
    LR.MODEL_FAMILY = dict(MODEL_FAMILY2)
    LR.MODEL_KO.update(MODEL_KO2)
    LR.FIXED["LIQ_F"] = [("L_nlx", 1), ("L_regm", 1), ("L_resx", 1)]
    LR.FIXED_MIN["LIQ_F"] = 2
    LR.picks_for = picks_v2
    LR.run_models = run_models_v2
    LR.ablation = ablation_v2

# ───────────────────────────── 유동성 신호 ─────────────────────────────
def zroll(s):
    return (s - s.rolling(756, min_periods=252).mean()) / s.rolling(756, min_periods=252).std().replace(0, np.nan)

def liquidity_panel(repo):
    """추적기와 같은 수집·시점 규칙으로 일별(미국 거래일) 패널을 만든다. DTS 입출금은 쓰지 않는다."""
    raw, status = {}, {}
    for key, fn in (("tga", lambda: LQ.dts_tga(LQ.START)), ("h41", LQ.h41), ("h6", LQ.h6),
                    ("onrrp", LQ.nyf_onrrp), ("sofr", LQ.nyf_sofr)):
        t0 = time.time()
        try:
            raw[key] = fn()
            status[key] = {"ok": True, "sec": round(time.time() - t0, 1)}
        except Exception as e:
            status[key] = {"ok": False, "error": str(e)[:200]}
            log(f"  유동성 {key} 실패: {e}")
    if any(k not in raw for k in ("tga", "h41", "onrrp")):
        return None, status, None
    now = pd.Timestamp.now(tz="America/New_York")
    sess = LQ.sessions(LQ.START)
    today = pd.Timestamp(now.date())
    cut = today if now.hour >= 16 else today - pd.Timedelta(days=1)
    sess = sess[sess <= cut]
    P, O = LQ.build_panel(raw, sess)
    R = LQ.regime_frame(P["nl"])
    sig = pd.DataFrame(index=P.index)
    sig["nl"] = P["nl"]
    sig["nl_z20"] = R["z20"]
    sig["nl_z60"] = zroll(P["nl"].diff(60))
    sig["reg"] = R["reg"]
    sig["d20"] = R["d20"]
    sig["res"] = P["res_w"] if "res_w" in P else np.nan
    sig["res_z"] = zroll(sig["res"].diff(20))
    sig["m2_z"] = zroll(P["m2_yoy"].diff(63)) if "m2_yoy" in P else np.nan
    sig["spread"] = P["sofr_rrp_bp"] if "sofr_rrp_bp" in P else np.nan
    sig["fund_z"] = zroll(sig["spread"])
    obs = {k: (str(v.iloc[-1].date()) if len(v) and pd.notna(v.iloc[-1]) else None) for k, v in O.items()}
    return sig, status, obs

def to_cal(sig, cal, shift_days=0):
    s = sig.copy()
    if shift_days:
        s.index = s.index + pd.Timedelta(days=shift_days)
    return s.reindex(s.index.union(cal)).ffill().reindex(cal)

def add_liquidity(M, B, sigc):
    """M['F']에 유동성 특징을 더한다(그 주 마지막 거래일까지의 자료만). 원값은 M['Lraw']에 둔다(실시간 표 설명용)."""
    cal, keys, P, sd = M["cal"], M["keys"], M["P"], M["dates"]
    J = len(keys)
    wk = cal.to_series().groupby(cal.to_period("W-FRI")).max()
    wd = pd.DatetimeIndex(wk.values)
    Pw = np.log(P.reindex(wd))
    Bw = np.log(B.reindex(cal).ffill().reindex(wd))
    ex = Pw.diff().sub(Bw.diff(), axis=0)                    # 주간 초과 로그수익(테마 − 벤치)
    sw = sigc.reindex(wd)
    dnl = np.log(sw["nl"]).diff()
    dres = np.log(sw["res"]).diff()
    dsp = sw["spread"].diff()
    b_nl = LR.rolling_beta(ex, dnl, 156, 104)
    b_res = LR.rolling_beta(ex, dres, 156, 104)
    b_sp = LR.rolling_beta(ex, dsp, 156, 104)
    # 같은 국면 과거 초과수익: 주 u의 국면 = 그 주가 시작될 때(직전 주말) 국면, 이미 끝난 주만, 확장 창
    reg_end = sw["reg"]
    reg_start = reg_end.shift(1)
    E = ex.values
    fin = np.isfinite(E)
    E0 = np.where(fin, E, 0.0)
    cs_all, cn_all = np.cumsum(E0, 0), np.cumsum(fin, 0)
    regm = np.full(E.shape, np.nan)
    cs_r, cn_r = {}, {}
    for r in (-1, 0, 1):
        m = (reg_start.values == r)[:, None] & fin
        cs_r[r] = np.cumsum(np.where(m, E, 0.0), 0)
        cn_r[r] = np.cumsum(m, 0)
    for i in range(len(wd)):
        c = reg_end.values[i]
        if not np.isfinite(c):
            continue
        c = int(c)
        n_c, n_a = cn_r[c][i], cn_all[i]
        ok = (n_c >= 26) & (n_a > 0)
        regm[i, ok] = cs_r[c][i, ok] / n_c[ok] - cs_all[i, ok] / n_a[ok]
    regm = pd.DataFrame(regm, index=wd, columns=ex.columns)

    def at_sd(df):                                         # 표본일은 모두 주간 격자(wd) 위에 있다 — 빈 값을 앞에서 끌어오지 않는다
        return df.reindex(sd).reindex(columns=keys).values
    bnl, bres, bsp, rgm = at_sd(b_nl), at_sd(b_res), at_sd(b_sp), at_sd(regm)
    s_sd = sigc.reindex(sd)
    col = lambda c: s_sd[c].values.astype(float)[:, None]
    F = M["F"]
    F["L_nlx"] = bnl * col("nl_z20")
    F["L_nl60x"] = bnl * col("nl_z60")
    F["L_resx"] = bres * col("res_z")
    F["L_m2x"] = bnl * col("m2_z")
    F["L_fundx"] = bsp * col("fund_z")
    F["L_regm"] = rgm
    F["M_nlz"] = np.repeat(col("nl_z20"), J, axis=1)
    F["M_reg"] = np.repeat(col("reg"), J, axis=1)
    M["Lraw"] = {"beta_nl": bnl, "regm": rgm, "reg": s_sd["reg"].values.astype(float), "z20": s_sd["nl_z20"].values.astype(float),
                 "d20": s_sd["d20"].values.astype(float)}
    cover = {f: rnd(float(np.isfinite(F[f][sd >= LR.SAMPLE_START]).mean() * 100), 1) for f in LFEATS + LMKT}
    log(f"  [{M['mkt']}] 유동성 특징 채움률(%): {cover}")
    return cover

# ───────────────────────────── 연구 A·B ─────────────────────────────
def hac_ols(y, X, L):
    n = len(y)
    XtX_inv = np.linalg.pinv(X.T @ X)
    b = XtX_inv @ X.T @ y
    u = y - X @ b
    Z = X * u[:, None]
    S = Z.T @ Z
    for l in range(1, min(L, n - 1) + 1):
        G = Z[l:].T @ Z[:-l]
        S += (1 - l / (L + 1)) * (G + G.T)
    return b, XtX_inv @ S @ XtX_inv

def bench_fwd(M, B, h):
    cal, sd = M["cal"], M["dates"]
    Bv = B.reindex(cal).ffill().values
    pos = cal.get_indexer(sd)
    e0, e1 = pos + 1, pos + 1 + h
    out = np.full(len(sd), np.nan)
    ok = e1 < len(cal)
    out[ok] = Bv[e1[ok]] / Bv[e0[ok]] - 1
    return out

def masks(M, h):
    sd = M["dates"].values
    ex = M["L"][h]["exit"]
    dev = (sd < np.datetime64(LR.TEST_START)) & (ex < np.datetime64(LR.TEST_START)) & (sd >= np.datetime64(LR.SAMPLE_START))
    test = (sd >= np.datetime64(LR.TEST_START)) & ~np.isnat(ex)
    return dev, test

def spread_test(y, reg, L):
    """y(주 단위) ~ 1 + 확대 + 축소(중립 기준) — 확대−축소 차와 뉴이-웨스트 t. 각 국면 10주 미만이면 None."""
    ok = np.isfinite(y) & np.isfinite(reg)
    y, reg = y[ok], reg[ok]
    e, c = (reg == 1), (reg == -1)
    if e.sum() < 10 or c.sum() < 10 or len(y) < 30:
        return None
    X = np.column_stack([np.ones(len(y)), e.astype(float), c.astype(float)])
    b, V = hac_ols(y, X, L)
    d = b[1] - b[2]
    var = V[1, 1] + V[2, 2] - 2 * V[1, 2]
    if not np.isfinite(var) or var <= 0:
        return None
    t = d / math.sqrt(var)
    p = 2 * (1 - sst.t.cdf(abs(t), df=max(len(y) - 3, 1)))
    by = {}
    for nm, m in (("exp", e), ("neu", (reg == 0)), ("con", c)):
        if m.sum():
            by[nm] = {"n": int(m.sum()), "mean": rnd(float(y[m].mean()) * 100, 2), "hit": rnd(float((y[m] > 0).mean()) * 100, 1)}
    return {"spread": rnd(d * 100, 2), "t": rnd(t, 2), "p": float(p), "by": by}

def regime_study(M, B, names):
    reg = M["Lraw"]["reg"]
    keys = M["keys"]
    out = {}
    for h in RA_H:
        dev, test = masks(M, h)
        L = math.ceil(h / 5) + 1
        exc = M["L"][h]["exc"]
        rows = []
        for j, k in enumerate(keys):
            a = spread_test(np.where(dev, exc[:, j], np.nan), np.where(dev, reg, np.nan), L)
            b = spread_test(np.where(test, exc[:, j], np.nan), np.where(test, reg, np.nan), L)
            if a is None:
                continue
            rows.append({"key": k, "name": names.get(k, k), "dev": a, "test": b})
        qs = OX.bh([r["dev"]["p"] for r in rows]) if rows else []
        n_conf = 0
        for r, qv in zip(rows, qs):
            r["dev"]["q"] = rnd(qv, 4)
            st = "차이 없음"
            if qv < 0.10:
                st = "후보(개발만)"
                tb = r["test"]
                if tb and tb["t"] is not None and np.sign(tb["spread"] or 0) == np.sign(r["dev"]["spread"] or 0) and abs(tb["t"]) >= 1.65:
                    st = "확인됨"
                    n_conf += 1
            r["status"] = st
            r["dev"]["p"] = rnd(r["dev"]["p"], 4)
            if r["test"]:
                r["test"]["p"] = rnd(r["test"]["p"], 4)
        rows.sort(key=lambda r: -(r["dev"]["spread"] or -99))
        bf = bench_fwd(M, B, h)
        bench = {"dev": spread_test(np.where(dev, bf, np.nan), np.where(dev, reg, np.nan), L),
                 "test": spread_test(np.where(test, bf, np.nan), np.where(test, reg, np.nan), L)}
        for v in bench.values():
            if v:
                v["p"] = rnd(v["p"], 4)
        out[str(h)] = {"themes": rows, "bench": bench, "n_confirmed": n_conf, "n_candidates": sum(1 for r in rows if r["status"] != "차이 없음"),
                       "n_themes": len(rows)}
    return out

def lead_study(M, B):
    sd = M["dates"]
    z = M["Lraw"]["z20"]
    X = M["F"]["L_nlx"]
    out = {"market": {}, "xs": {}, "best": {}}
    for h in RA_H:
        dev, test = masks(M, h)
        Lh = math.ceil(h / 5) + 1
        bf = bench_fwd(M, B, h)
        exc = M["L"][h]["exc"]
        mk, xs = [], []
        for lag in LAGS_W:
            xl = np.full(len(sd), np.nan)
            xl[lag:] = z[:len(sd) - lag] if lag else z
            r_ = {"lag": lag}
            for lab, msk in (("dev", dev), ("test", test)):
                ok = msk & np.isfinite(xl) & np.isfinite(bf)
                if ok.sum() >= 30:
                    y, x = bf[ok], xl[ok]
                    b, V = hac_ols(y, np.column_stack([np.ones(ok.sum()), x]), Lh)
                    t = b[1] / math.sqrt(V[1, 1]) if V[1, 1] > 0 else None
                    r_[lab] = {"r": rnd(float(np.corrcoef(x, y)[0, 1]), 3), "t": rnd(t, 2), "n": int(ok.sum())}
            mk.append(r_)
            Xl = np.full(X.shape, np.nan)
            Xl[lag:] = X[:len(sd) - lag] if lag else X
            r2 = {"lag": lag}
            for lab, msk in (("dev", dev), ("test", test)):
                ics = LR.ic_series(Xl, exc, msk)
                t, _ = LR.hac_t(ics, Lh) if len(ics) >= 20 else (None, None)
                r2[lab] = {"ic": rnd(ics.mean(), 3) if len(ics) else None, "t": rnd(t, 2), "n": int(len(ics))}
            xs.append(r2)
        out["market"][str(h)] = mk
        out["xs"][str(h)] = xs
        best = {}
        for nm, rows in (("market", mk), ("xs", xs)):
            c = [(abs(r["dev"]["t"]), r) for r in rows if r.get("dev") and r["dev"].get("t") is not None]
            if c:
                _, r = max(c, key=lambda x: x[0])
                td = r["dev"]["t"]
                tt = (r.get("test") or {}).get("t")
                best[nm] = {"lag": r["lag"], "dev_t": td, "test_t": tt,
                            "same_sign": bool(tt is not None and np.sign(tt) == np.sign(td)), "dev_sig": bool(abs(td) >= 1.96)}
        out["best"][str(h)] = best
    return out

# ───────────────────────────── 실시간 TOP10 ─────────────────────────────
def live_lists_v2(M, R_, S, cal_objs, last_models, X, reps, names, live_date, store):
    sd, keys = M["dates"], M["keys"]
    if live_date is None or live_date not in set(sd):
        return {"status": "최신일 특징 없음"}
    w = int(np.where(sd == live_date)[0][0])
    fam_logit = {"liquidity": "LOGIT_L", "composite2": "LOGIT_ALL2"}
    lists = {}
    for fam in ("liquidity", "composite2"):
        d = R_["display"].get(fam)
        if not d:
            lists[fam] = {"status": "모형 없음"}
            continue
        h, nm, q = d["h"], d["model"], d["q"]
        s = S[nm][h][w]
        ok = np.isfinite(s)
        if ok.sum() < 3:
            lists[fam] = {"status": "최신일 점수 부족(자료 공백)", "h": h, "model": nm}
            continue
        idx = np.where(ok)[0]
        order = idx[np.argsort(-s[idx], kind="stable")]
        prev = LR.prev_ranks(S[nm][h][w - 1]) if w > 0 else {}
        rk = sst.rankdata(s[idx])
        pct = {j: (rk[i] - 0.5) / len(idx) * 100 for i, j in enumerate(idx)}
        sel = R_["selected"][fam][str(h)]
        t = sel.get("test", {})
        adopted = bool(d["adopted"])
        cal = cal_objs.get(fam)
        crep = (R_.get("calibration") or {}).get(fam) or {}
        cal_ok = cal is not None and crep.get("brier") is not None and crep.get("brier_base") is not None and crep["brier"] < crep["brier_base"]
        lm = last_models.get((fam_logit[fam], h))
        pth = {x["key"]: x for x in (R_.get("per_theme") or {}).get(fam, [])}
        pk = store.get((nm, h, q))
        live_pick = None
        if pk:
            for (ww, ch, _) in pk[0]:
                if ww == w:
                    live_pick = [keys[j] for j in ch]
        rows = []
        for rank, j in enumerate(order[:10], 1):
            k = keys[j]
            why, risk = [], []
            if lm is not None:
                (mdl, scl), feats = lm
                x = np.nan_to_num(np.array([X[f][w, j] for f in feats]))
                zz = (x - scl.mean_) / np.where(scl.scale_ > 0, scl.scale_, 1)
                ctr = mdl.coef_[0] * zz
                o = np.argsort(-ctr)
                why = [LR.FEAT_KO[feats[i]] for i in o[:3] if ctr[i] > 0.02][:2]
                risk = [LR.FEAT_KO[feats[i]] for i in o[::-1][:3] if ctr[i] < -0.02][:2]
            dd = M["F"]["T_dd"][w, j]
            if np.isfinite(dd) and dd < -0.25:
                risk.append(f"52주 고점 대비 {dd * 100:.0f}%")
            pa = pe = None
            if adopted and cal_ok:
                pa = rnd(float(cal[0].predict([s[j]])[0]) * 100, 1)
                pe = rnd(float(cal[1].predict([s[j]])[0]) * 100, 1)
            n_t = t.get("n") or 0
            grade = ("A" if n_t >= 200 else "B") if adopted else ("C" if d["eligible"] else "D")
            bnl = M["Lraw"]["beta_nl"][w, j]
            rgm = M["Lraw"]["regm"][w, j]
            rows.append({"rank": rank, "prev": prev.get(int(j)), "key": k, "name": names.get(k, k), "reps": (reps.get(k) or [])[:3], "score": rnd(pct[j], 0),
                         "p_up": pa, "p_exc": pe, "hit": t.get("hit_abs"), "hit_exc": t.get("hit_exc"), "n": n_t, "lead": h,
                         "exc": t.get("exc"), "why": why, "risk": risk[:3], "grade": grade,
                         "beta_nl": rnd(bnl, 2) if np.isfinite(bnl) else None,
                         "regm": rnd(rgm * 100, 2) if np.isfinite(rgm) else None,
                         "picked": bool(live_pick and k in live_pick),
                         "th": {kk: (pth.get(k) or {}).get(kk) for kk in ("n", "hit_abs", "hit_exc", "mean", "exc", "payoff", "mdd", "ci")}})
        lists[fam] = {"h": h, "model": nm, "model_ko": LR.MODEL_KO[nm], "q": q, "adopted": adopted, "eligible": d["eligible"],
                      "calibrated": bool(adopted and cal_ok), "why": sel.get("why", []), "rows": rows,
                      "live_pick": live_pick, "abstain": (live_pick == [])}
    return lists

# ───────────────────────────── 전진 기록 ─────────────────────────────
def week_last_session(live_date, cal_name):
    """그 날이 그 주의 마지막 거래일인가(다음 거래일이 다음 주)."""
    try:
        import exchange_calendars as xc
        c = xc.get_calendar(cal_name, start=str((live_date - pd.Timedelta(days=30)).date()),
                            end=str((live_date + pd.Timedelta(days=30)).date()))
        s = pd.DatetimeIndex(c.sessions)
        s = s.tz_localize(None) if s.tz is not None else s
        nxt = s[s > live_date]
        if not len(nxt):
            return False
        return nxt[0].to_period("W-FRI") != live_date.to_period("W-FRI")
    except Exception:
        return live_date.weekday() == 4

def forward_update(path_in, results, ctx):
    """사전 등록 §8: 주 마지막 거래일 신호만 덧붙인다(이미 있는 줄은 고치지 않는다). 만기가 지난 줄에는 결과를 한 번 채운다."""
    try:
        F = json.load(open(path_in))
    except Exception:
        F = {"note": "유동성·종합 v2 표시 설정의 주간 픽 전진 기록(2026-12-16~). 줄은 덧붙이기만 하고, 청산일이 지나면 결과만 한 번 채운다. 원장 아님.",
             "entries": []}
    ents = F.setdefault("entries", [])
    have = {(e["mkt"], e["fam"], e["signal"]) for e in ents}
    now = ED.now_et().strftime("%Y-%m-%d %H:%M ET")
    added = 0
    for m, c in ctx.items():
        live = c["live_date"]
        R_ = results["markets"][m]
        if not c["week_end"]:
            R_["forward_note"] = f"{live.date()}은 그 주 마지막 거래일이 아니라 전진 기록에 넣지 않았어요."
            continue
        for fam in ("liquidity", "composite2"):
            lv = (R_.get("live") or {}).get(fam) or {}
            if "rows" not in lv or lv.get("live_pick") is None:
                continue
            key = (m, fam, str(live.date()))
            if key in have:
                continue
            ents.append({"mkt": m, "fam": fam, "signal": str(live.date()), "model": lv["model"], "h": lv["h"], "q": lv["q"],
                         "picks": lv["live_pick"], "logged_et": now})
            added += 1
    # 채점: 신호 다음 거래일 종가 진입 → h거래일 뒤 종가, 비용 차감(연구 C와 같은 라벨)
    scored = 0
    for e in ents:
        if e.get("result") or e["mkt"] not in ctx:
            continue
        c = ctx[e["mkt"]]
        cal, P, B = c["cal"], c["P"], c["B"]
        sig = pd.Timestamp(e["signal"])
        after = cal[cal > sig]
        if len(after) < e["h"] + 1:
            continue
        d0, d1 = after[0], after[e["h"]]
        cost = LR.COST[e["mkt"]]
        rb = float(B.reindex(cal).ffill()[d1] / B.reindex(cal).ffill()[d0] - 1)
        rr = []
        for k in e["picks"]:
            if k in P and np.isfinite(P[k].get(d0, np.nan)) and np.isfinite(P[k].get(d1, np.nan)):
                r = float(P[k][d1] / P[k][d0] - 1)
                rr.append({"key": k, "ret": rnd((r - cost) * 100, 2), "exc": rnd((r - rb - cost) * 100, 2)})
        e["result"] = {"entry": str(d0.date()), "exit": str(d1.date()), "bench": rnd(rb * 100, 2), "picks": rr, "scored_et": now}
        scored += 1
    summ = {}
    for e in ents:
        if not e.get("result"):
            continue
        s = summ.setdefault(f"{e['mkt']}:{e['fam']}", {"n": 0, "win": 0, "win_exc": 0, "exc_sum": 0.0, "weeks": 0})
        s["weeks"] += 1
        for p in e["result"]["picks"]:
            s["n"] += 1
            s["win"] += int((p["ret"] or 0) > 0)
            s["win_exc"] += int((p["exc"] or 0) > 0)
            s["exc_sum"] += p["exc"] or 0.0
    for s in summ.values():
        n = s["n"]
        s["hit_abs"] = rnd(s["win"] / n * 100, 1) if n else None
        s["hit_exc"] = rnd(s["win_exc"] / n * 100, 1) if n else None
        s["exc"] = rnd(s["exc_sum"] / n, 2) if n else None
        s["grade"] = "신뢰 불가(픽 50개 전)" if n < 50 else ("방향만" if n < 100 else "사용 가능")
        del s["exc_sum"], s["win"], s["win_exc"]
    F["summary"] = summ
    F["updated_et"] = now
    log(f"전진 기록: 추가 {added} · 채점 {scored} · 전체 {len(ents)}")
    return F

# ───────────────────────────── 실행 ─────────────────────────────
def research_v2(M, names):
    R_, S, cal_objs, last_models, X, store = LR.research_market(M, names)
    for nm in ("LIQ_F", "COMP2_F"):                       # v1 엔진의 '선행 기간' 표에 없는 두 고정 점수
        if nm not in S:
            continue
        R_["lead"][nm] = {}
        sd = M["dates"]
        for h in HORIZONS:
            ex = M["L"][h]["exit"]
            dev = (sd.values < np.datetime64(LR.TEST_START)) & (ex < np.datetime64(LR.TEST_START))
            tst = (sd.values >= np.datetime64(LR.TEST_START)) & ~np.isnat(ex)
            r = {}
            for lab, msk in (("dev", dev), ("test", tst)):
                ics = LR.ic_series(S[nm][h], M["L"][h]["exc"], msk)
                t, p = LR.hac_t(ics, math.ceil(h / 5) + 1) if len(ics) >= 20 else (None, None)
                r[lab] = {"ic": rnd(ics.mean(), 3) if len(ics) else None, "t": rnd(t, 2), "n": len(ics)}
            R_["lead"][nm][str(h)] = r
    for h, rows in R_.get("features", {}).items():         # 시장 수준 유동성 특징은 'L' 가족으로 표시
        for r in rows:
            if r["f"] in LMKT:
                r["fam"] = "L"
    # 참고 모형(오염) — 통과해도 운영 순위로 쓰지 않는다
    for fam in REF_FAMS:
        for h, rec in (R_["selected"].get(fam) or {}).items():
            if "test" not in rec:
                continue
            rec["ref_pass"] = bool(rec.get("adopted"))
            rec["adopted"] = False
            rec.setdefault("why", []).append("참고 모형 — 2021~ 시험 구간을 v1에서 이미 봤다(오염)")
        if fam in R_["display"]:
            R_["display"][fam]["ref_pass"] = bool(R_["display"][fam].get("adopted"))
            R_["display"][fam]["adopted"] = False
            R_["display"][fam]["contaminated"] = True
    gain = {}
    for h in HORIZONS:
        a = ((R_["models"].get("LOGIT_ALL2") or {}).get(str(h)) or {}).get("val", {})
        b = ((R_["models"].get("LOGIT_ALL") or {}).get(str(h)) or {}).get("val", {})
        if a.get("exc") is not None and b.get("exc") is not None:
            gain[str(h)] = {"exc_v2": a["exc"], "exc_v1": b["exc"], "diff": rnd(a["exc"] - b["exc"], 2),
                            "hit_v2": a.get("hit_abs"), "hit_v1": b.get("hit_abs")}
    R_["liq_gain"] = gain
    return R_, S, cal_objs, last_models, X, store

def summarize2(res):
    out = {}
    for m, R_ in res["markets"].items():
        if "display" not in R_:
            out[m] = {"status": R_.get("status")}
            continue
        fam = {}
        for f, d in R_["display"].items():
            sel = R_["selected"][f][str(d["h"])]
            t = sel.get("test", {})
            fam[f] = {"h": d["h"], "model": d["model"], "q": d["q"], "adopted": d["adopted"], "eligible": d["eligible"],
                      "contaminated": f in REF_FAMS, "ref_pass": d.get("ref_pass"),
                      "test_hit_abs": t.get("hit_abs"), "test_hit_exc": t.get("hit_exc"), "test_exc": t.get("exc"),
                      "test_n": t.get("n"), "freq": t.get("freq"), "why": sel.get("why", [])}
        ra = {h: {"confirmed": v["n_confirmed"], "candidates": v["n_candidates"], "themes": v["n_themes"]}
              for h, v in (R_.get("regimeA") or {}).items()}
        out[m] = {"families": fam, "any_adopted": any(v["adopted"] for f, v in fam.items() if f not in REF_FAMS),
                  "regimeA": ra, "lead_best": (R_.get("leadB") or {}).get("best")}
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=".")
    ap.add_argument("--out", default=None)
    ap.add_argument("--forward-out", default=None)
    ap.add_argument("--versions-out", default=None)
    ap.add_argument("--synthetic", action="store_true", help="가격만 합성(배관 점검) — 결과는 의미 없음, 커밋 금지")
    ap.add_argument("--markets", default="us,kr")
    a = ap.parse_args()
    repo = os.path.abspath(a.repo)
    out_path = a.out or os.path.join(repo, "backtest", "liquidity-research.json")
    fwd_in = os.path.join(repo, "backtest", "liquidity-forward.json")
    fwd_out = a.forward_out or fwd_in
    synth = a.synthetic
    t0 = time.time()
    patch_lr()
    # AI 종합 분석 v2(미장)는 고정 — 정의나 학습 도구 판본이 달라졌으면 계산하지 않고 이전 결과를 그대로 둔다(2026-12-27 승인)
    import sklearn
    spec, bad = AF.load(repo), AF.check(repo)
    if bad or (sklearn.__version__ != spec["sklearn"] and not synth):
        log(f"::error::AI 종합 분석 v2 고정 정의와 다름 {bad} · scikit-learn {sklearn.__version__}(고정 {spec['sklearn']}) — 멈춤, 이전 결과 유지")
        sys.exit(3)
    LR.FREEZE = AF.lock(repo)
    log(f"AI 종합 분석 v2 고정 버전 {spec['version']}: {spec['by_h']}")
    sig, lstatus, lobs = liquidity_panel(repo)
    if sig is None:
        log("유동성 핵심 자료 실패 — 결과를 쓰지 않는다:", lstatus)
        sys.exit(2)
    log(f"유동성 패널 {sig.index[0].date()}~{sig.index[-1].date()} · 국면 {sig['reg'].iloc[-1]} · z20 {sig['nl_z20'].iloc[-1]:.2f}")
    today = str(ED.now_et().date())
    tmp = os.path.join(os.environ.get("RUNNER_TEMP", "/tmp"), "liquidity-research")
    os.makedirs(tmp, exist_ok=True)
    reps, _ = ED.theme_reps(repo)
    kr_groups = ED.kr_universe(repo)
    us_groups = {t["key"]: {"name": t["name"], "etf": t["etf"], "stocks": t["stocks"]} for t in ED.THEMES}
    kr_use = {f"kr:{c}": {"name": c, "etf": [], "stocks": v} for c, v in kr_groups.items() if len(v) >= 2}
    names = {k: g["name"] for k, g in {**us_groups, **kr_use}.items()}
    kreps = {k: g["stocks"][:3] for k, g in kr_use.items()}
    mk = [m.strip() for m in a.markets.split(",") if m.strip()]
    us_t = sorted({x for g in us_groups.values() for x in g["etf"] + g["stocks"]} | set(LR.VOLIDX) | {"SPY", "QQQ"})
    kr_t = sorted({x for g in kr_use.values() for x in g["stocks"]} | {"069500.KS"})
    sess = pd.bdate_range(LR.START_PX, today)
    log(f"가격 받기: 미장 {len(us_t)} · 국장 {len(kr_t)}종목 (2010~)")
    px_us = OX.fetch_prices(us_t, LR.START_PX, synthetic=synth, sess=sess)
    px_kr = OX.fetch_prices(kr_t, LR.START_PX, synthetic=synth, sess=sess) if "kr" in mk else {}
    Cus, Vus = LR.frames_to(px_us, "Close"), LR.frames_to(px_us, "Volume")
    Ckr, Vkr = (LR.frames_to(px_kr, "Close"), LR.frames_to(px_kr, "Volume")) if px_kr else (None, None)
    if not synth:
        Cus = LR.drop_partial(Cus, "XNYS", "America/New_York")
        Vus = Vus.reindex(Cus.index)
        if Ckr is not None:
            Ckr = LR.drop_partial(Ckr, "XKRX", "Asia/Seoul")
            Vkr = Vkr.reindex(Ckr.index)
    miss = [t for t in us_t + kr_t if t not in Cus and (Ckr is None or t not in Ckr)]
    log(f"  가격 없음 {len(miss)}개: {miss[:20]}")
    ivs = {n: Cus[n].dropna() for n in LR.VOLIDX if n in Cus and Cus[n].notna().sum() > 300}
    gpr = None
    if not synth:
        try:
            gpr = ES.gpr_daily().get("GPRD")
        except Exception as e:
            log("  GPR 실패:", e)
    pit, lag_rows, chk = None, [], {}
    try:
        Z, lag_of, lag_rows, chk = LR.econ_inputs(repo, tmp, today, synth)
        pit = LR.EconPIT(Z, lag_of)
    except Exception as e:
        log("  실물경제 실패:", e)
        chk = {"error": str(e)[:200]}
    last_sig = sig.dropna(subset=["nl"]).iloc[-1]
    result = {"meta": {"generated_et": ED.now_et().strftime("%Y-%m-%d %H:%M ET"), "prereg_version": PREREG_VER, "prereg_doc": PREREG_DOC,
                       "synthetic": synth, "start": str(LR.SAMPLE_START.date()), "val": [str(LR.VAL_START.date()), "2020-12-31"],
                       "test_start": str(LR.TEST_START.date()), "horizons": HORIZONS, "ra_h": RA_H, "lags_w": LAGS_W, "k": LR.K,
                       "cost_pct": {m: LR.COST[m] * 100 for m in LR.COST}, "retrain_weeks": LR.RETRAIN_W, "qs": LR.QS,
                       "missing_prices": miss[:60], "liq_asof": str(sig.index[-1].date()), "liq_obs": lobs, "liq_status": lstatus,
                       "ai_version": {k: spec[k] for k in ("version", "frozen", "display")}},
              "prereg": PREREG2,
              "names": {"model": {k: LR.MODEL_KO[k] for k in MODEL_FAMILY2}, "feature": dict(LR.FEAT_KO), "family": FAM_KO2,
                        "feat_family": dict(LR.FAM_KO), "model_family": MODEL_FAMILY2},
              "regime_now": {"reg": None if pd.isna(last_sig["reg"]) else int(last_sig["reg"]), "z20": rnd(last_sig["nl_z20"], 2),
                             "d20": rnd(last_sig["d20"], 1), "date": str(sig.dropna(subset=['nl']).index[-1].date())},
              "data": {"econ_lags": lag_rows, "econ_check": chk},
              "markets": {}}
    ctx = {}
    for m in mk:
        try:
            if m == "us":
                C, V, groups, ivd = Cus, Vus, us_groups, ivs
                live = Cus[LR.BENCH["us"]].dropna().index[-1]
                sigc = to_cal(sig, Cus[LR.BENCH["us"]].dropna().index)
            else:
                if Ckr is None or LR.BENCH["kr"] not in Ckr:
                    result["markets"]["kr"] = {"status": "국장 가격 없음"}
                    continue
                C, V, groups = Ckr, Vkr, kr_use
                kcal = Ckr[LR.BENCH["kr"]].dropna().index
                ivd = {}
                for n_, s_ in ivs.items():
                    sh = s_.copy()
                    sh.index = sh.index + pd.Timedelta(days=1)
                    ivd[n_] = sh.reindex(sh.index.union(kcal)).ffill().reindex(kcal)
                if "SPY" in Cus and "^VIX" in ivs:
                    rv = np.log(Cus["SPY"].dropna()).diff().rolling(20, min_periods=15).std() * math.sqrt(252) * 100
                    vrp = (ivs["^VIX"] - rv.reindex(ivs["^VIX"].index)).dropna()
                    vrp.index = vrp.index + pd.Timedelta(days=1)
                    ivd["_US_VRP"] = vrp.reindex(vrp.index.union(kcal)).ffill().reindex(kcal)
                live = kcal[-1]
                sigc = to_cal(sig, kcal, shift_days=1)          # 한국 날짜에는 그보다 앞선 미국 거래일 값
            gp = None
            if gpr is not None:
                gp = gpr.copy()
                if m == "kr":
                    gp.index = gp.index + pd.Timedelta(days=1)
            M = LR.build_market(m, C, V, groups, ivd, gp, pit if m == "us" else None, live)
            B = C[LR.BENCH[m]].dropna()
            cover = add_liquidity(M, B, sigc)
            R_, S, cal_objs, last_models, X, store = research_v2(M, names)
            R_["liq_cover"] = cover
            R_["regimeA"] = regime_study(M, B, names)
            R_["leadB"] = lead_study(M, B)
            R_["live"] = live_lists_v2(M, R_, S, cal_objs, last_models, X, reps if m == "us" else kreps, names, live, store)
            R_["live_date"] = str(live.date())
            R_["n_weeks"] = int(len(M["dates"]))
            wl = M["dates"] == live
            R_["live_regime"] = {"reg": None if not wl.any() or not np.isfinite(M["Lraw"]["reg"][wl][0]) else int(M["Lraw"]["reg"][wl][0]),
                                 "z20": rnd(M["Lraw"]["z20"][wl][0], 2) if wl.any() else None}
            result["markets"][m] = R_
            ctx[m] = {"live_date": live, "cal": M["cal"], "P": M["P"], "B": B,
                      "week_end": week_last_session(live, "XNYS" if m == "us" else "XKRX")}
            log(f"[{m}] 완료 · {time.time() - t0:.0f}s")
        except Exception as e:
            import traceback
            traceback.print_exc()
            result["markets"][m] = {"status": f"실패: {str(e)[:200]}"}
    result["summary"] = summarize2(result)
    if not synth:
        F = forward_update(fwd_in, result, ctx)
        result["forward"] = {"summary": F.get("summary"), "n": len(F.get("entries", [])), "updated_et": F.get("updated_et")}
        ED.jsave(fwd_out, ED.clean(F))
        if "us" in mk and "display" in (result["markets"].get("us") or {}):
            ED.jsave(a.versions_out or os.path.join(repo, AF.VERS), ED.clean(AF.record(repo, result, F, today)))
    ED.jsave(out_path, ED.clean(result))
    log(f"저장 {out_path} · {os.path.getsize(out_path) / 1024:.0f}KB · {time.time() - t0:.0f}s")
    log(json.dumps(ED.clean(result["summary"]), ensure_ascii=False)[:3000])

if __name__ == "__main__":
    main()
