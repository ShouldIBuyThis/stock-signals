#!/usr/bin/env python3
"""실물경제·옵션 기반 선행 테마 발굴 — 표본 외(OOS) 검증 연구 (2026-12-16 원호스트 허락 요청)

목적: 테마가 오르기 전에 실물경제·옵션시장·지정학·기술 지표로 미리 잡을 수 있는지, 비용을 뺀 뒤에도
      표본 외 적중률 60%·양(+)의 초과수익이 나오는지 정직하게 잰다. 못 미치면 못 미친다고 적는다.

사전등록(결과를 보기 전에 고정 — PREREG에 그대로 남겨 결과 JSON에 싣는다):
  · 표본: 주간(그 주 마지막 거래일 종가에 신호) · 미국 43개 테마(econ-daily THEMES) · 국장 업종(사이트 분류, 2종목 이상)
  · 진입: 신호 다음 거래일 종가 · 청산: 그로부터 h거래일 뒤 종가(h = 1·3·5·10·20·60) — 신호일 종가 진입보다 보수적
  · 비용: 왕복 미장 0.15% · 국장 0.35%(세금·수수료·슬리피지)
  · 기간: 학습 시작 2012 · 검증(모형 선택) 2016-01 ~ 2020-12 · 시험(한 번만 평가) 2021-01 ~
  · 워크포워드: 26주마다 다시 학습, 학습 행은 청산일이 재학습일보다 앞선 것만(라벨 겹침 제거)
  · 선택: 검증에서 픽 50개 이상 · 절대 적중률 60% 이상 · 비용 차감 초과수익 > 0 인 설정 중 초과수익 최대
  · 채택(운영 순위): 시험에서 픽 50개 이상 · 절대 적중률 60% 이상 · 초과 적중률 50% 이상 · 비용 차감 초과수익 > 0
                    · BH-FDR q < 0.10(H0: 초과수익 ≤ 0, 뉴이-웨스트) · 시험 전반·후반 모두 절대 적중률 55% 이상
  · 시험 결과를 본 뒤 다시 조정하지 않는다(코드 오류 수정만 허용, 그때도 선택 규칙은 그대로).
원장 아님 · 사이트 판정(evaluate)·등급과 무관 · 현재 구성 종목을 과거로 소급(생존 편향).
"""
import argparse, importlib.util, math, os, sys, time, warnings
import datetime as dt
import numpy as np, pandas as pd
from scipy import stats as sst

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
_spec = importlib.util.spec_from_file_location("econ_daily", os.path.join(HERE, "econ-daily.py"))
ED = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ED)
OX, ES = ED.OX, ED.ES
log, rnd = ED.log, ED.rnd

PREREG_VER = "2026-12-16 v1"
START_PX = "2010-01-01"
SAMPLE_START = pd.Timestamp("2012-01-01")
VAL_START = pd.Timestamp("2016-01-01")
TEST_START = pd.Timestamp("2021-01-01")
HORIZONS = [1, 3, 5, 10, 20, 60]
K = 3
COST = {"us": 0.0015, "kr": 0.0035}
BENCH = {"us": "SPY", "kr": "069500.KS"}
RETRAIN_W = 26
QS = [None, 0.5, 0.7, 0.85]
FREEZE = {}                            # {(시장, 가족): {"h", "by_h"}} — 채워지면 그 가족은 자동 선택 대신 고정된 모델·문턱·지평만 쓴다(tools/ai_freeze.py)
VOLIDX = ["^VIX", "^VIX3M", "^VVIX", "^SKEW", "^VXN", "^RVX", "^GVZ", "^OVX"]
IV_MAP = {"gold": "^GVZ", "silver": "^GVZ", "oil": "^OVX", "smallcap": "^RVX"}
VXN_KEYS = {"ai_semi", "semi_equip", "hbm", "ai_infra", "datacenter", "optical", "network", "bigtech", "software",
            "quantum", "cyber", "robotics", "autonomous", "humanoid"}

PREREG = [
    "표본: 주간 — 그 주 마지막 거래일 종가까지의 정보로 신호를 만든다.",
    "진입·청산: 신호 다음 거래일 종가에 사서 h거래일 뒤 종가에 판다(h = 1·3·5·10·20·60). 신호일 종가 진입보다 보수적이다.",
    "비용: 왕복 미장 0.15%, 국장 0.35%를 매 픽에서 뺀다.",
    "기간: 학습 2012~ · 검증(모형·문턱 선택) 2016-01~2020-12 · 시험 2021-01~ (한 번만 평가).",
    "워크포워드: 26주마다 다시 학습하고, 학습 행은 청산일이 재학습일보다 앞선 것만 쓴다(라벨 겹침 제거).",
    f"픽: 점수 상위 {K}개 테마. 관망 문턱(q = 없음·0.5·0.7·0.85)은 지난 104주(2년) 주간 1위 점수의 q분위 — 그보다 낮으면 그 주는 쉰다(관망).",
    "구현 주(2026-12-16 첫 결과 뒤 확인 · 계산은 바꾸지 않음): 관망 문턱은 상위 3개 픽마다 걸린다 — 문턱 아래 2·3위도 뺀다. "
    "순위 점수 모형(모멘텀)은 1위만 늘 문턱을 넘어 q가 있으면 매주 1위 1개가 된다. 문서와 어긋난 이 차이에서 나온 통과는 확정 채택으로 보지 않는다.",
    "선택(검증): 픽 50개 이상 · 절대 적중률 60% 이상 · 비용 차감 초과수익 > 0 인 설정 중 초과수익 최대.",
    "채택(시험): 픽 50개 이상 · 절대 적중률 60% 이상 · 초과 적중률 50% 이상 · 비용 차감 초과수익 > 0 · "
    "BH-FDR q < 0.10(H0 초과수익 ≤ 0, 뉴이-웨스트) · 시험 전반·후반 절대 적중률 모두 55% 이상.",
    "적중률 60% 이상이어도 비용 차감 기대값(초과수익)이 음수면 채택하지 않는다.",
    "시험 결과를 본 뒤 모형·문턱·지표를 다시 고르지 않는다(코드 오류 수정만 허용).",
    "실물경제 지표는 발표 지연을 보수적으로(통상 지연과 현재 관측된 지연 중 큰 값, 최대 120일) 적용한다. 과거 값은 개정치다.",
    "한국 표본에는 같은 날짜 미국 값을 쓰지 않는다 — 미국 변동성·지정학 값은 한국 날짜보다 앞선 미국 거래일 것만 쓴다.",
]

FEAT_KO = {
    "T_rs20": "20일 상대강도", "T_rs60": "60일 상대강도", "T_rs120": "120일 상대강도", "T_rsacc": "상대강도 가속",
    "T_ma200": "200일선 위 거리", "T_dd": "52주 고점 대비 위치", "T_rev5": "5일 단기 되돌림", "T_hv": "20일 변동성",
    "T_breadth": "구성 종목 50일선 위 비율", "T_volr": "거래량 증가(5일/60일)",
    "O_ivhv": "내재−실현 변동성(자기 역사 대비)", "O_ivchg": "변동성 충격 민감도", "O_vrp_x": "변동성 프리미엄×베타",
    "O_term_x": "VIX 기간구조×베타", "O_skew_x": "SKEW×베타", "O_vvix_x": "VVIX×베타",
    "E_z": "실물경제 점수", "E_acc": "실물경제 가속(13주)", "E_div": "실물경제−주가 괴리",
    "G_gprx": "지정학 위험×민감도",
    "M_vix": "시장 변동성(VIX) 수준", "M_term": "VIX 기간구조(단기/3개월)", "M_vrp": "변동성 프리미엄(VIX−실현)",
    "M_skew": "SKEW 지수", "M_vvix": "VVIX(변동성의 변동성)",
}
FAMS = {"T": ["T_rs20", "T_rs60", "T_rs120", "T_rsacc", "T_ma200", "T_dd", "T_rev5", "T_hv", "T_breadth", "T_volr"],
        "O": ["O_ivhv", "O_ivchg", "O_vrp_x", "O_term_x", "O_skew_x", "O_vvix_x"],
        "E": ["E_z", "E_acc", "E_div"], "G": ["G_gprx"],
        "M": ["M_vix", "M_term", "M_vrp", "M_skew", "M_vvix"]}
FAM_KO = {"T": "기술", "O": "옵션시장(변동성 지수)", "E": "실물경제", "G": "지정학", "M": "시장 변동성 국면"}
MODEL_FAMILY = {"MOM": "tech", "TECH_F": "tech", "LOGIT_T": "tech",
                "OPT_F": "options", "LOGIT_O": "options",
                "ECON_F": "econ", "LOGIT_E": "econ", "GEO_F": "geo",
                "COMP_F": "composite", "DYN": "composite", "LOGIT_ALL": "composite", "LOGIT_SEL": "composite",
                "LOGIT_REG": "composite", "NB_ALL": "composite", "GBM_ALL": "composite", "ENS": "composite"}
MODEL_KO = {"MOM": "모멘텀(120일 상대강도) — 비교 기준", "TECH_F": "기술 고정가중", "LOGIT_T": "기술 로지스틱",
            "OPT_F": "옵션시장 고정가중", "LOGIT_O": "옵션시장 로지스틱", "ECON_F": "실물경제 고정가중",
            "LOGIT_E": "실물경제 로지스틱", "GEO_F": "지정학 단일", "COMP_F": "종합 고정가중(기술·옵션·실물경제 평균)",
            "DYN": "동적 가중(과거 IC 비례)", "LOGIT_ALL": "종합 로지스틱", "LOGIT_SEL": "종합 로지스틱(약한·중복 지표 제거)",
            "LOGIT_REG": "국면별 로지스틱(상승·하락·횡보 상호작용)", "NB_ALL": "조건부 확률(나이브 베이즈)",
            "GBM_ALL": "트리(그래디언트 부스팅)", "ENS": "앙상블(로지스틱·조건부확률·트리 평균)"}
FIXED = {"MOM": [("T_rs120", 1)], "TECH_F": [("T_rs60", 1), ("T_rs120", 1), ("T_rsacc", 1), ("T_ma200", 1), ("T_breadth", 1)],
         "OPT_F": [("O_ivhv", 1), ("O_vrp_x", 1), ("O_term_x", 1)], "ECON_F": [("E_z", 1), ("E_acc", 1)], "GEO_F": [("G_gprx", 1)]}
FIXED_MIN = {"MOM": 1, "TECH_F": 3, "OPT_F": 2, "ECON_F": 1, "GEO_F": 1}

def iv_for(key):
    return IV_MAP.get(key) or ("^VXN" if key in VXN_KEYS else "^VIX")

# ───────────────────────────── 공통 도구 ─────────────────────────────
def pct_rank_rows(A):
    """행(날짜)마다 백분위 순위 − 0.5 (NaN 유지)."""
    out = np.full(A.shape, np.nan)
    for i in range(A.shape[0]):
        v = A[i]
        ok = np.isfinite(v)
        n = ok.sum()
        if n >= 2:
            out[i, ok] = (sst.rankdata(v[ok]) - 0.5) / n - 0.5
        elif n == 1:
            out[i, ok] = 0.0
    return out

def prev_ranks(s):
    """한 주 전 표본 주의 같은 점수 순위 {테마 열: 순위} — 화면의 '순위 변화' 표시용(판정·선택·채택과 무관)."""
    s = np.asarray(s, float)
    idx = np.where(np.isfinite(s))[0]
    return {int(j): r for r, j in enumerate(idx[np.argsort(-s[idx], kind="stable")], 1)}

def tsz(s, win, minp):
    m = s.rolling(win, min_periods=minp).mean()
    sd = s.rolling(win, min_periods=minp).std()
    return (s - m) / sd.replace(0, np.nan)

def expanding_z(x, minp=52):
    s = pd.Series(x)
    m = s.expanding(minp).mean().shift(1)
    sd = s.expanding(minp).std().shift(1)
    return ((s - m) / sd.replace(0, np.nan)).values

def rolling_beta(R, rb, win=252, minp=126):
    mx = R.rolling(win, min_periods=minp).mean()
    my = rb.rolling(win, min_periods=minp).mean()
    mxy = R.mul(rb, axis=0).rolling(win, min_periods=minp).mean()
    myy = (rb * rb).rolling(win, min_periods=minp).mean()
    return (mxy - mx.mul(my, axis=0)).div(myy - my * my, axis=0)

def hac_t(x, L):
    x = np.asarray([v for v in x if np.isfinite(v)], float)
    n = len(x)
    if n < 10:
        return None, None
    m = x.mean()
    e = x - m
    s = (e @ e) / n
    for l in range(1, min(L, n - 1) + 1):
        s += 2 * (1 - l / (L + 1)) * (e[l:] @ e[:-l]) / n
    se = math.sqrt(max(s, 1e-18) / n)
    t = m / se
    return float(t), float(1 - sst.t.cdf(t, df=n - 1))

def wilson(k, n, z=1.96):
    if not n:
        return None, None
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return c - h, c + h

def sigmoid(x):
    return 1 / (1 + np.exp(-x))

# ───────────────────────────── 가격 ─────────────────────────────
def drop_partial(df_close, calname, tzname, minutes=20):
    """오늘 장이 아직 안 끝났으면(조기 폐장 포함) 오늘 봉을 뺀다 — 장중 값이 학습·라벨에 섞이지 않게."""
    try:
        import exchange_calendars as xc
        from zoneinfo import ZoneInfo
        cal = xc.get_calendar(calname, start="2024-01-01", end="2031-12-31")
        now = dt.datetime.now(ZoneInfo(tzname))
        today = pd.Timestamp(now.date())
        if cal.is_session(today) and now < cal.session_close(today).tz_convert(tzname) + pd.Timedelta(minutes=minutes):
            return df_close[df_close.index < today]
    except Exception as e:
        log("  달력 확인 실패(그대로 둠):", e)
    return df_close

def frames_to(px, field):
    return pd.DataFrame({t: d[field] for t, d in px.items() if field in d}).sort_index()

# ───────────────────────────── 실물경제(PIT) ─────────────────────────────
class EconPIT:
    """econ-daily theme_scores_at()과 같은 식(묶음 가중 평균)을 벡터로 — 날짜마다 그때 발표됐을 값만 쓴다."""
    def __init__(self, Z, lag_of):
        self.ind = []
        for r in ED.REG:
            i = r["id"]
            if i not in Z or Z[i] is None:
                continue
            zs = Z[i].dropna()
            if not len(zs):
                continue
            av = (zs.index + pd.offsets.MonthEnd(0) + pd.to_timedelta(lag_of.get(i, r["lag"]), unit="D")).values
            o = np.argsort(av, kind="stable")
            self.ind.append((r, av[o], zs.index.values[o], zs.values[o].astype(float)))

    def at(self, d, keys):
        d64 = np.datetime64(pd.Timestamp(d))
        vals = {}
        for r, av, months, z in self.ind:
            p = np.searchsorted(av, d64, side="right") - 1
            if p < 0:
                continue
            if (d64 - months[p]) / np.timedelta64(1, "D") > 550:
                continue
            vals[r["id"]] = (months[p], z[p])
        res = {}
        for key in keys:
            cl, latest = {}, None
            for r, _, _, _ in self.ind:
                w = r["th"].get(key)
                if not w or r["id"] not in vals:
                    continue
                m, z = vals[r["id"]]
                cl.setdefault(r["cl"], []).append((w, z))
                latest = m if latest is None or m > latest else latest
            if not cl:
                continue
            num = den = 0.0
            for arr in cl.values():
                W = max(abs(w) for w, _ in arr)
                sw = sum(abs(w) for w, _ in arr)
                num += W * sum(w * z for w, z in arr) / sw
                den += W
            res[key] = (num / den, den, pd.Timestamp(latest))
        return res

def econ_inputs(repo, out_dir, today, synth):
    """econ-daily의 수집·지표 계산을 그대로 부른다(관세청·채용 게시판은 이 연구에 쓰지 않아 부르지 않는다)."""
    raw, st, extra = ED.collect_econ(repo, out_dir, today, synth)
    IND, Z, M = ED.build_indicators(raw, repo, out_dir, today, extra, synth)
    tday = pd.Timestamp(today)
    lag_of, lag_rows = {}, []
    for r in ED.REG:
        i = r["id"]
        if i not in Z or Z[i] is None or not len(Z[i].dropna()):
            continue
        last = Z[i].dropna().index[-1] + pd.offsets.MonthEnd(0)
        seen = int((tday - last).days)
        used = max(int(r["lag"]), min(seen, 120))
        lag_of[i] = used
        lag_rows.append({"id": i, "name": r["name"], "reg_lag": int(r["lag"]), "seen": seen, "used": used,
                         "last_obs": str(Z[i].dropna().index[-1].date())[:7]})
    # 같은 식인지 확인 — 원래 지연값으로 econ-daily theme_scores_at()과 비교
    chk = {"dates": 0, "pairs": 0, "max_abs_diff": 0.0}
    try:
        pit0 = EconPIT(Z, {r["id"]: r["lag"] for r in ED.REG})
        keys = [t["key"] for t in ED.THEMES]
        for d in pd.to_datetime(["2018-06-29", "2021-03-31", "2024-09-30"]):
            a = ED.theme_scores_at(d, Z, keys)
            b = pit0.at(d, keys)
            chk["dates"] += 1
            for k in keys:
                va = (a.get(k) or {}).get("z")
                vb = b.get(k, (None,))[0]
                if va is None and vb is None:
                    continue
                chk["pairs"] += 1
                if va is None or vb is None:
                    chk["max_abs_diff"] = max(chk["max_abs_diff"], 9.0)
                else:
                    chk["max_abs_diff"] = max(chk["max_abs_diff"], abs(va - vb))
    except Exception as e:
        chk["error"] = str(e)[:200]
    log("  실물경제 PIT 대조:", chk)
    return Z, lag_of, lag_rows, chk

# ───────────────────────────── 시장별 특징·라벨 ─────────────────────────────
def build_market(mkt, C, V, groups, ivs_daily, gpr, pit, live_date):
    """groups: {key: {"name", "etf", "stocks"}} → 주간 특징 텐서·라벨."""
    bench = BENCH[mkt]
    B = C[bench].dropna()
    cal = B.index
    P, how, members = {}, {}, {}
    for k, g in groups.items():
        s, h = ED._index(C, g["etf"], g["stocks"], since=str(SAMPLE_START.date()))
        if s is None or len(s.dropna()) < 260:
            continue
        P[k] = s.reindex(cal).ffill(limit=3)
        how[k] = h
        members[k] = [m for m in g["stocks"] if m in C]
    P = pd.DataFrame(P)
    keys = list(P.columns)
    log(f"  [{mkt}] 테마 {len(keys)}개 · 거래일 {len(cal)} · 벤치 {bench}")
    lp, lb = np.log(P), np.log(B)
    r, rb = lp.diff(), lb.diff()
    D = {}
    for n in (20, 60, 120):
        D[f"T_rs{n}"] = (lp - lp.shift(n)).sub(lb - lb.shift(n), axis=0)
    D["T_rsacc"] = D["T_rs20"] - D["T_rs20"].shift(20)
    D["T_ma200"] = P / P.rolling(200, min_periods=200).mean() - 1
    D["T_dd"] = P / P.rolling(252, min_periods=126).max() - 1
    D["T_rev5"] = -(lp - lp.shift(5))
    hv = r.rolling(20, min_periods=15).std() * math.sqrt(252) * 100
    D["T_hv"] = hv
    br, vr = {}, {}
    for k in keys:
        mm = members[k]
        if len(mm) >= 2:
            Mx = C[mm].reindex(cal)
            ma = Mx.rolling(50, min_periods=50).mean()
            valid = ma.notna() & Mx.notna()
            nval = valid.sum(axis=1)
            br[k] = (((Mx > ma) & valid).sum(axis=1) / nval.replace(0, np.nan)).where(nval >= 2)
            vm = [m for m in mm if m in V]
            if len(vm) >= 2:
                Vm = V[vm].reindex(cal).replace(0, np.nan)
                vv = np.log(Vm.rolling(5, min_periods=4).mean() / Vm.rolling(60, min_periods=40).mean())
                vv = vv.replace([np.inf, -np.inf], np.nan)
                vr[k] = vv.mean(axis=1, skipna=True).where(vv.notna().sum(axis=1) >= 2)
    D["T_breadth"] = pd.DataFrame(br, index=cal).reindex(columns=keys)
    D["T_volr"] = pd.DataFrame(vr, index=cal).reindex(columns=keys)
    beta = rolling_beta(r, rb)
    bm1 = beta - 1
    # 옵션시장(변동성 지수) — 국장은 앞선 미국 거래일 값(ivs_daily가 이미 그렇게 맞춰져 있다)
    iv = {n: s.reindex(cal) for n, s in ivs_daily.items() if s is not None}
    ivhv, ivchg = {}, {}
    for k in keys:
        nm = iv_for(k) if mkt == "us" else "^VIX"
        s = iv.get(nm)
        if s is None or s.notna().sum() < 300:
            s = iv.get("^VIX")
        if s is None:
            continue
        x = s - hv[k]
        ivhv[k] = tsz(x, 252, 126)
        dl = np.log(s).diff()
        b_iv = rolling_beta(r[[k]], dl)[k]
        ivchg[k] = (np.log(s) - np.log(s).shift(5)) * b_iv
    D["O_ivhv"] = pd.DataFrame(ivhv, index=cal).reindex(columns=keys)
    D["O_ivchg"] = pd.DataFrame(ivchg, index=cal).reindex(columns=keys)
    vix = iv.get("^VIX")
    Mk = {}
    if vix is not None:
        v3 = iv.get("^VIX3M")
        Mk["M_vix"] = vix
        Mk["M_term"] = (vix / v3 - 1) if v3 is not None else None
        if mkt == "us":
            rv = rb.rolling(20, min_periods=15).std() * math.sqrt(252) * 100
            vrp = vix - rv
        else:
            vrp = iv.get("_US_VRP")
        Mk["M_vrp"] = tsz(vrp, 252, 126) if vrp is not None else None
        Mk["M_skew"] = tsz(iv["^SKEW"], 252, 126) if iv.get("^SKEW") is not None else None
        Mk["M_vvix"] = tsz(iv["^VVIX"], 252, 126) if iv.get("^VVIX") is not None else None
    for nm, src in (("O_vrp_x", "M_vrp"), ("O_term_x", "M_term"), ("O_skew_x", "M_skew"), ("O_vvix_x", "M_vvix")):
        D[nm] = bm1.mul(Mk[src], axis=0) if Mk.get(src) is not None else pd.DataFrame(np.nan, index=cal, columns=keys)
    # 지정학: GPR(7일 평균, 7일 발표 지연) 3년 z × 테마의 주간 GPR 민감도(지난 156주)
    if gpr is not None and len(gpr):
        g7 = gpr.rolling(7, min_periods=5).mean()
        g7l = g7.copy()
        g7l.index = g7l.index + pd.Timedelta(days=7)
        g7c = g7l.reindex(g7l.index.union(cal)).ffill().reindex(cal)
        gz = tsz(g7c.rolling(30, min_periods=20).mean(), 756, 252)
        wk = cal.to_series().groupby(cal.to_period("W-FRI")).max()
        Pw = np.log(P.reindex(wk.values))
        Bw = np.log(B.reindex(wk.values))
        ex = Pw.diff().sub(Bw.diff(), axis=0)
        dg = np.log(g7c.reindex(wk.values)).diff()
        bg = rolling_beta(ex, dg, 156, 104)
        bg.index = wk.values
        bgd = bg.reindex(cal).ffill()
        D["G_gprx"] = bgd.mul(gz, axis=0)
    else:
        D["G_gprx"] = pd.DataFrame(np.nan, index=cal, columns=keys)
    # 주간 표본일 + 최신일
    wk = cal.to_series().groupby(cal.to_period("W-FRI")).max()
    sd = pd.DatetimeIndex(wk.values)
    sd = sd[sd >= SAMPLE_START]
    if live_date is not None and live_date in cal and live_date not in sd:
        sd = sd.append(pd.DatetimeIndex([live_date]))
    pos = cal.get_indexer(sd)
    W, J = len(sd), len(keys)
    F = {}
    for f in FAMS["T"] + FAMS["O"] + ["G_gprx"]:
        F[f] = D[f].reindex(columns=keys).values[pos] if f in D else np.full((W, J), np.nan)
    for f in FAMS["M"]:
        s = Mk.get(f)
        F[f] = np.repeat((s.values[pos] if s is not None else np.full(W, np.nan))[:, None], J, axis=1)
    # 실물경제(미장만)
    eco_latest = np.full((W, J), None, dtype=object)
    if pit is not None and mkt == "us":
        ez = np.full((W, J), np.nan)
        ez91 = np.full((W, J), np.nan)
        for wi, d in enumerate(sd):
            a = pit.at(d, keys)
            b = pit.at(d - pd.Timedelta(days=91), keys)
            for j, k in enumerate(keys):
                if k in a and a[k][1] >= 0.5:
                    ez[wi, j] = a[k][0]
                    eco_latest[wi, j] = a[k][2]
                if k in b and b[k][1] >= 0.5:
                    ez91[wi, j] = b[k][0]
        F["E_z"] = ez
        F["E_acc"] = ez - ez91
        F["E_div"] = pct_rank_rows(ez) - pct_rank_rows(F["T_rs60"])
    else:
        for f in FAMS["E"]:
            F[f] = np.full((W, J), np.nan)
    # 라벨: 다음 거래일 종가 진입 → h거래일 뒤 종가
    Pv, Bv = P.values, B.values
    n = len(cal)
    L = {}
    for h in HORIZONS:
        e0, e1 = pos + 1, pos + 1 + h
        ok = e1 < n
        ret = np.full((W, J), np.nan)
        exc = np.full((W, J), np.nan)
        ext = np.full(W, np.datetime64("NaT"), dtype="datetime64[ns]")
        idx = np.where(ok)[0]
        if len(idx):
            a0, a1 = Pv[e0[idx]], Pv[e1[idx]]
            rr = a1 / a0 - 1
            rbm = (Bv[e1[idx]] / Bv[e0[idx]] - 1)[:, None]
            ret[idx] = rr - COST[mkt]
            exc[idx] = rr - rbm - COST[mkt]
            ext[idx] = cal.values[e1[idx]]
        L[h] = {"ret": ret, "exc": exc, "exit": ext}
    # 국면(벤치마크): 상승 = 200일선 위 & 200일선 20일 기울기 > 0 · 하락 = 아래 & 기울기 < 0 · 나머지 횡보 · 고변동 = 20일 실현변동성 25%↑
    ma = B.rolling(200, min_periods=200).mean()
    sl = ma - ma.shift(20)
    rvb = rb.rolling(20, min_periods=15).std() * math.sqrt(252) * 100
    reg = np.where((B > ma) & (sl > 0), "bull", np.where((B < ma) & (sl < 0), "bear", "side"))
    regime = reg[pos]
    hivol = (rvb.values[pos] >= 25)
    return {"mkt": mkt, "keys": keys, "how": how, "dates": sd, "F": F, "L": L, "regime": regime, "hivol": hivol,
            "eco_latest": eco_latest, "cal": cal, "bench": bench, "P": P, "members": members}

# ───────────────────────────── 모형 ─────────────────────────────
FEATS_ALL = FAMS["T"] + FAMS["O"] + FAMS["E"] + FAMS["G"] + FAMS["M"]

def transformed(M):
    """테마별 특징 → 날짜마다 백분위(−0.5~0.5), 시장 특징(M_) → 과거만 쓴 확장 z."""
    X = {}
    for f in FEATS_ALL:
        A = M["F"][f]
        if f.startswith("M_"):
            X[f] = np.repeat(expanding_z(A[:, 0])[:, None], A.shape[1], axis=1)
        else:
            X[f] = pct_rank_rows(A)
    return X

def fixed_score(X, name):
    comps = FIXED[name]
    S = np.stack([X[f] * s for f, s in comps], axis=0)
    cnt = np.isfinite(S).sum(axis=0)
    out = np.nanmean(S, axis=0)
    out[cnt < FIXED_MIN[name]] = np.nan
    return out

def design(X, feats, rows_w, rows_j):
    return np.column_stack([X[f][rows_w, rows_j] for f in feats])

def fit_predict(kind, Xtr, ytr, Xte, extra=None):
    from sklearn.linear_model import LogisticRegression
    from sklearn.preprocessing import StandardScaler
    from sklearn.ensemble import HistGradientBoostingClassifier
    if len(np.unique(ytr)) < 2:
        return np.full(len(Xte), ytr.mean() if len(ytr) else 0.5), None
    if kind == "logit":
        A, Bt = np.nan_to_num(Xtr), np.nan_to_num(Xte)
        sc = StandardScaler().fit(A)
        m = LogisticRegression(C=0.05, max_iter=400).fit(sc.transform(A), ytr)
        return m.predict_proba(sc.transform(Bt))[:, 1], (m, sc)
    if kind == "gbm":
        m = HistGradientBoostingClassifier(max_depth=3, learning_rate=0.05, max_iter=150, min_samples_leaf=200,
                                           l2_regularization=1.0, random_state=0).fit(Xtr, ytr)
        return m.predict_proba(Xte)[:, 1], m
    if kind == "nb":
        prior = ytr.mean()
        lo = math.log(prior / (1 - prior))
        tot = np.full(len(Xte), lo)
        for c in range(Xtr.shape[1]):
            a = Xtr[:, c]
            ok = np.isfinite(a)
            if ok.sum() < 100:
                continue
            e1, e2 = np.nanquantile(a[ok], [1 / 3, 2 / 3])
            bt = np.digitize(a[ok], [e1, e2])
            yb = ytr[ok]
            lb = []
            for b in range(3):
                nb_, kb = (bt == b).sum(), yb[bt == b].sum()
                p = (kb + 1) / (nb_ + 2)
                lb.append(math.log(p / (1 - p)) - lo)
            x = Xte[:, c]
            okx = np.isfinite(x)
            tot[okx] += np.array(lb)[np.digitize(x[okx], [e1, e2])]
        return sigmoid(tot), None
    raise ValueError(kind)

def ic_series(S, Y, wmask):
    out = []
    for w in np.where(wmask)[0]:
        s, y = S[w], Y[w]
        ok = np.isfinite(s) & np.isfinite(y)
        if ok.sum() >= 5:
            c = sst.spearmanr(s[ok], y[ok])[0]
            if np.isfinite(c):
                out.append(c)
    return np.array(out)

def run_models(M, X):
    """워크포워드 점수: {model: {h: S (W×J)}} · 마지막 블록 모형(실시간·설명용)."""
    sd, keys = M["dates"], M["keys"]
    W, J = len(sd), len(keys)
    us = M["mkt"] == "us"
    fam_feats = {"T": FAMS["T"], "O": FAMS["O"] + FAMS["M"], "E": FAMS["E"] if us else [],
                 "ALL": FAMS["T"] + FAMS["O"] + (FAMS["E"] if us else []) + FAMS["G"] + FAMS["M"]}
    S = {}
    for nm in FIXED:
        if nm == "ECON_F" and not us:
            continue
        sc = fixed_score(X, nm)
        S[nm] = {h: sc for h in HORIZONS}
    comp = [S[n][1] for n in ("TECH_F", "OPT_F", "ECON_F") if n in S]
    cs = np.stack(comp, 0)
    cc = np.nanmean(cs, 0)
    cc[np.isfinite(cs).sum(0) < 2] = np.nan
    S["COMP_F"] = {h: cc for h in HORIZONS}
    blocks = []
    R = VAL_START
    while R <= sd[-1]:
        blocks.append(R)
        R = R + pd.Timedelta(weeks=RETRAIN_W)
    rows_w, rows_j = np.meshgrid(np.arange(W), np.arange(J), indexing="ij")
    rows_w, rows_j = rows_w.ravel(), rows_j.ravel()
    sel_info, last_models, regime = {}, {}, M["regime"]
    trained = ["LOGIT_T", "LOGIT_O", "LOGIT_ALL", "LOGIT_SEL", "LOGIT_REG", "NB_ALL", "GBM_ALL"] + (["LOGIT_E"] if us else [])
    for nm in trained + ["ENS", "DYN"]:
        S[nm] = {}
    for h in HORIZONS:
        Lh = M["L"][h]
        yexc_all = (Lh["exc"] > 0).astype(float)
        yexc_all[~np.isfinite(Lh["exc"])] = np.nan
        exit_all = Lh["exit"]
        # 지표 선택(2012~2015만): 주간 IC의 뉴이-웨스트 t ≥ 1.0, |상관| > 0.8 이면 t가 작은 쪽을 뺀다
        early = (sd < VAL_START) & (exit_all < np.datetime64(VAL_START))
        tstat = {}
        for f in fam_feats["ALL"]:
            ics = ic_series(X[f], Lh["exc"], early)
            t, _ = hac_t(ics, math.ceil(h / 5) + 1) if len(ics) >= 30 else (None, None)
            tstat[f] = t
        cand = sorted([f for f in fam_feats["ALL"] if tstat[f] is not None and abs(tstat[f]) >= 1.0], key=lambda f: -abs(tstat[f]))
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
        sel = kept or fam_feats["ALL"]
        sel_info[h] = {"kept": sel, "tstat": {f: rnd(v, 2) for f, v in tstat.items()}, "fallback": not kept}
        specs = {"LOGIT_T": ("logit", fam_feats["T"]), "LOGIT_O": ("logit", fam_feats["O"]), "LOGIT_ALL": ("logit", fam_feats["ALL"]),
                 "LOGIT_SEL": ("logit", sel), "LOGIT_REG": ("logit_reg", fam_feats["ALL"]), "NB_ALL": ("nb", fam_feats["ALL"]),
                 "GBM_ALL": ("gbm", fam_feats["ALL"])}
        if us:
            specs["LOGIT_E"] = ("logit", fam_feats["E"])
        for nm in specs:
            S[nm][h] = np.full((W, J), np.nan)
        S["DYN"][h] = np.full((W, J), np.nan)
        fam_fixed = [n for n in ("TECH_F", "OPT_F", "ECON_F", "GEO_F") if n in S]
        for bi, R in enumerate(blocks):
            R64 = np.datetime64(R)
            nxt = np.datetime64(blocks[bi + 1]) if bi + 1 < len(blocks) else np.datetime64("2100-01-01")
            tr_w = (sd.values < R64) & (exit_all < R64)
            te_w = (sd.values >= R64) & (sd.values < nxt)
            if not te_w.any():
                continue
            trr = tr_w[rows_w] & np.isfinite(yexc_all[rows_w, rows_j])
            ter = te_w[rows_w]
            ytr = yexc_all[rows_w[trr], rows_j[trr]]
            for nm, (kind, feats) in specs.items():
                if not feats:
                    continue
                Xtr = design(X, feats, rows_w[trr], rows_j[trr])
                Xte = design(X, feats, rows_w[ter], rows_j[ter])
                avail_te = np.isfinite(Xte).any(axis=1)
                if kind == "logit_reg":
                    def reg_x(A, ww):
                        rg = regime[ww]
                        bu = (rg == "bull").astype(float)[:, None]
                        be = (rg == "bear").astype(float)[:, None]
                        A0 = np.nan_to_num(A)
                        return np.hstack([A0, A0 * bu, A0 * be, bu, be])
                    p, mdl = fit_predict("logit", reg_x(Xtr, rows_w[trr]), ytr, reg_x(Xte, rows_w[ter]))
                else:
                    p, mdl = fit_predict(kind, Xtr, ytr, Xte)
                p = np.where(avail_te, p, np.nan)
                S[nm][h][rows_w[ter], rows_j[ter]] = p
                if bi == len(blocks) - 1 and kind == "logit":
                    last_models[(nm, h)] = (mdl, feats)
            # 동적 가중: 학습 구간 마지막 156주의 가족별 IC(양수만) 비례
            wts = {}
            recent = tr_w & (sd.values >= np.datetime64(R - pd.Timedelta(weeks=156)))
            for n in fam_fixed:
                ics = ic_series(S[n][h], Lh["exc"], recent)
                wts[n] = max(0.0, float(ics.mean())) if len(ics) >= 20 else 0.0
            if sum(wts.values()) <= 0:
                wts = {n: 1.0 for n in fam_fixed}
            num = np.zeros((W, J))
            den = np.zeros((W, J))
            for n, w_ in wts.items():
                if w_ <= 0:
                    continue
                a = S[n][h]
                ok = np.isfinite(a)
                num[ok] += w_ * a[ok]
                den[ok] += w_
            dyn = np.where(den > 0, num / np.where(den > 0, den, 1), np.nan)
            S["DYN"][h][te_w] = dyn[te_w]
        S["ENS"][h] = np.nanmean(np.stack([S["LOGIT_ALL"][h], S["NB_ALL"][h], S["GBM_ALL"][h]], 0), 0)
        log(f"  [{M['mkt']}] h={h} 학습 완료 · 선택 지표 {len(sel)}개")
    return S, sel_info, last_models

# ───────────────────────────── 평가 ─────────────────────────────
def picks_for(Sh, Lh, sd, q):
    """표본 외 구간(2016~) 주마다 상위 K — q가 있으면 지난 104주(2년) 1위 점수의 q분위보다 낮을 때 관망.
    (확장 창을 쓰면 26주마다 다시 학습한 모형의 확률 수준이 옮겨 갈 때 문턱이 따라가지 못해 시험 구간 신호가 0이 될 수 있다 —
     합성 자료 배관 점검에서 확인, 실제 결과를 보기 전에 정함.)"""
    out = []
    hist = []
    for w in range(len(sd)):
        if sd[w] < VAL_START:
            continue
        s = Sh[w]
        ok = np.isfinite(s)
        if ok.sum() < K + 2:
            continue
        idx = np.where(ok)[0]
        o = idx[np.argsort(-s[idx], kind="stable")][:K]
        top1 = s[o[0]]
        thr = -np.inf
        if q is not None:
            thr = np.quantile(hist[-104:], q) if len(hist) >= 26 else np.inf
        hist.append(top1)
        chosen = [j for j in o if s[j] >= thr]
        out.append((w, chosen, int(ok.sum())))
    return out

def metrics(pk, Lh, sd, M, wmask, h):
    regime, hivol = M["regime"], M["hivol"]
    weeks = [(w, ch, nv) for (w, ch, nv) in pk if wmask[w]]
    if not weeks:
        return {"n": 0}
    rows, wk = [], []
    for w, ch, nv in weeks:
        rr = [(Lh["ret"][w, j], Lh["exc"][w, j], j) for j in ch if np.isfinite(Lh["ret"][w, j])]
        wk.append((w, rr))
        for a, b, j in rr:
            rows.append((w, j, a, b))
    nweek = len(weeks)
    sig_w = [x for x in wk if x[1]]
    n = len(rows)
    res = {"n": n, "weeks": nweek, "sig_weeks": len(sig_w), "freq": rnd(len(sig_w) / nweek * 100, 1) if nweek else None}
    if n == 0:
        return res
    R = np.array([r[2] for r in rows])
    E = np.array([r[3] for r in rows])
    win, loss = R[R > 0], R[R <= 0]
    res.update(hit_abs=rnd((R > 0).mean() * 100, 1), hit_exc=rnd((E > 0).mean() * 100, 1),
               mean=rnd(R.mean() * 100, 2), exc=rnd(E.mean() * 100, 2),
               payoff=rnd(win.mean() / abs(loss.mean()), 2) if len(win) and len(loss) and loss.mean() != 0 else None)
    lo, hi = wilson(int((R > 0).sum()), n)
    res["ci_abs_naive"] = [rnd(lo * 100, 1), rnd(hi * 100, 1)]
    L = math.ceil(h / 5) + 1
    wx = np.array([np.mean([b for _, b, _ in rr]) for _, rr in sig_w])
    t, p = hac_t(wx, L)
    res["t"], res["p"] = rnd(t, 2), (rnd(p, 4) if p is not None else None)
    # 원형 블록 부트스트랩(주 단위) — 겹치는 보유 기간을 고려한 구간.
    # 원형(끝→처음 이어 붙임)이어야 모든 주가 같은 확률로 뽑힌다. 이동 블록은 블록이 길면(60거래일=24주)
    # 양 끝 주가 거의 안 뽑혀 구간이 가운데 주 쪽으로 쏠린다(합성 자료 시험에서 점추정이 구간 하단에 붙는 것으로 발견).
    # 블록은 겹침 길이의 2배, 단 블록이 3개 이상 나오게 nb//3로 자른다.
    nb = len(sig_w)
    if nb >= 20:
        blk = max(2, min(2 * math.ceil(h / 5), nb // 3))
        kk = np.array([sum(1 for a, _, _ in rr if a > 0) for _, rr in sig_w], float)
        nn = np.array([len(rr) for _, rr in sig_w], float)
        se = np.array([sum(b for _, b, _ in rr) for _, rr in sig_w], float)
        rng = np.random.default_rng(7)
        hs, es = [], []
        nblk = math.ceil(nb / blk)
        for _ in range(1000):
            st = rng.integers(0, nb, nblk)
            ii = np.concatenate([(s0 + np.arange(blk)) % nb for s0 in st])[:nb]
            hs.append(kk[ii].sum() / nn[ii].sum())
            es.append(se[ii].sum() / nn[ii].sum())
        res["ci_abs"] = [rnd(np.percentile(hs, 2.5) * 100, 1), rnd(np.percentile(hs, 97.5) * 100, 1)]
        res["ci_exc"] = [rnd(np.percentile(es, 2.5) * 100, 2), rnd(np.percentile(es, 97.5) * 100, 2)]
    # 최대낙폭: 겹치지 않게 ceil(h/5)주마다 한 번씩(신호 없으면 현금) — 픽 평균 순수익 복리
    m = max(1, math.ceil(h / 5))
    eq, peak, mdd = 1.0, 1.0, 0.0
    for i, (w, rr) in enumerate(wk):
        if i % m:
            continue
        g = np.mean([a for a, _, _ in rr]) if rr else 0.0
        eq *= (1 + g)
        peak = max(peak, eq)
        mdd = min(mdd, eq / peak - 1)
    res["mdd"] = rnd(mdd * 100, 1)
    half = sorted(set(w for w, _, _, _ in rows))
    if len(half) >= 10:
        cut = half[len(half) // 2]
        h1 = R[[w < cut for w, _, _, _ in rows]]
        h2 = R[[w >= cut for w, _, _, _ in rows]]
        res["h1_abs"] = rnd((h1 > 0).mean() * 100, 1) if len(h1) else None
        res["h2_abs"] = rnd((h2 > 0).mean() * 100, 1) if len(h2) else None
    rg = {}
    for nm, msk in (("bull", lambda w: regime[w] == "bull"), ("bear", lambda w: regime[w] == "bear"),
                    ("side", lambda w: regime[w] == "side"), ("hivol", lambda w: bool(hivol[w]))):
        sub = [(a, b) for w, _, a, b in rows if msk(w)]
        if sub:
            a = np.array([x[0] for x in sub])
            b = np.array([x[1] for x in sub])
            rg[nm] = {"n": len(sub), "hit_abs": rnd((a > 0).mean() * 100, 1), "hit_exc": rnd((b > 0).mean() * 100, 1), "exc": rnd(b.mean() * 100, 2)}
    res["regime"] = rg
    res["_rows"] = rows
    return res

def strip(m):
    return {k: v for k, v in m.items() if not k.startswith("_")}

def split_masks(M, h):
    sd = M["dates"].values
    ex = M["L"][h]["exit"]
    val = (sd >= np.datetime64(VAL_START)) & (sd < np.datetime64(TEST_START)) & (ex < np.datetime64(TEST_START))
    test = (sd >= np.datetime64(TEST_START)) & ~np.isnat(ex)
    return val, test

def baselines(M, h, wmask):
    Lh = M["L"][h]
    R, E = Lh["ret"][wmask], Lh["exc"][wmask]
    ok = np.isfinite(R)
    allr, alle = R[ok], E[ok]
    # 벤치마크 자체(같은 비용)
    exr = []
    for w in np.where(wmask)[0]:
        rr, ee = Lh["ret"][w], Lh["exc"][w]
        o = np.isfinite(rr) & np.isfinite(ee)
        if o.any():
            exr.append(float(np.median(rr[o] - ee[o])))   # = 벤치 수익 − 비용 (테마와 무관하게 같은 값)
    exr = np.array(exr)
    return {"all_hit_abs": rnd((allr > 0).mean() * 100, 1) if len(allr) else None,
            "all_hit_exc": rnd((alle > 0).mean() * 100, 1) if len(alle) else None,
            "all_exc": rnd(alle.mean() * 100, 2) if len(alle) else None,
            "bench_hit_abs": rnd((exr > 0).mean() * 100, 1) if len(exr) else None,
            "bench_mean": rnd(exr.mean() * 100, 2) if len(exr) else None, "n_theme_weeks": int(len(allr))}

def pre_rise(pk, Lh, wmask, k=K):
    R = Lh["ret"]
    vals = R[wmask][np.isfinite(R[wmask])]
    if len(vals) < 200:
        return None
    thr = np.quantile(vals, 0.9)
    picked = set()
    nvalid = []
    for w, ch, nv in pk:
        if wmask[w]:
            picked |= {(w, j) for j in ch}
            nvalid.append(nv)
    big = [(w, j) for w in np.where(wmask)[0] for j in np.where(np.isfinite(R[w]) & (R[w] >= thr))[0]]
    if not big:
        return None
    hit = sum(1 for x in big if x in picked)
    prec = [R[w, j] >= thr for (w, j) in picked if np.isfinite(R[w, j])]
    return {"recall": rnd(hit / len(big) * 100, 1), "random": rnd(k / np.mean(nvalid) * 100, 1) if nvalid else None,
            "precision": rnd(np.mean(prec) * 100, 1) if prec else None, "base": 10.0, "n_big": len(big)}

# ───────────────────────────── 보정 ─────────────────────────────
def calibrators(Sh, Lh, vmask):
    from sklearn.isotonic import IsotonicRegression
    s = Sh[vmask].ravel()
    ya = Lh["ret"][vmask].ravel()
    ye = Lh["exc"][vmask].ravel()
    ok = np.isfinite(s) & np.isfinite(ya) & np.isfinite(ye)
    if ok.sum() < 300:
        return None
    ia = IsotonicRegression(out_of_bounds="clip", y_min=0, y_max=1).fit(s[ok], (ya[ok] > 0).astype(float))
    ie = IsotonicRegression(out_of_bounds="clip", y_min=0, y_max=1).fit(s[ok], (ye[ok] > 0).astype(float))
    return ia, ie

def calib_report(cal, Sh, Lh, tmask):
    if cal is None:
        return None
    ia, ie = cal
    s = Sh[tmask].ravel()
    ya = Lh["ret"][tmask].ravel()
    ok = np.isfinite(s) & np.isfinite(ya)
    if ok.sum() < 200:
        return None
    p = ia.predict(s[ok])
    y = (ya[ok] > 0).astype(float)
    bins = []
    for lo in np.arange(0, 1, 0.1):
        b = (p >= lo) & (p < lo + 0.1 + (1e-9 if lo >= 0.9 else 0))
        if b.sum() >= 30:
            bins.append([rnd(p[b].mean() * 100, 1), rnd(y[b].mean() * 100, 1), int(b.sum())])
    return {"brier": rnd(float(np.mean((p - y) ** 2)), 4), "brier_base": rnd(float(np.mean((y.mean() - y) ** 2)), 4), "bins": bins}

# ───────────────────────────── 연구 한 시장 ─────────────────────────────
def research_market(M, extra_names):
    X = transformed(M)
    S, sel_info, last_models = run_models(M, X)
    out = {"themes": [{"key": k, "name": extra_names.get(k, k), "how": M["how"][k]} for k in M["keys"]],
           "models": {}, "selected": {}, "display": {}, "baselines": {}, "lead": {}, "features": {}, "ablation": {},
           "calibration": {}, "per_theme": {}, "pre_rise": {}}
    sd = M["dates"]
    store = {}
    for nm in S:
        out["models"][nm] = {}
        for h in HORIZONS:
            vm, tm = split_masks(M, h)
            for q in QS:
                pk = picks_for(S[nm][h], M["L"][h], sd, q)
                mv = metrics(pk, M["L"][h], sd, M, vm, h)
                mt = metrics(pk, M["L"][h], sd, M, tm, h)
                store[(nm, h, q)] = (pk, mv, mt)
                if q is None:
                    out["models"][nm][str(h)] = {"val": strip(mv), "test": strip(mt)}
    for h in HORIZONS:
        vm, tm = split_masks(M, h)
        out["baselines"][str(h)] = {"val": baselines(M, h, vm), "test": baselines(M, h, tm)}
    # 가족별 선택(검증만 보고) → 시험 한 번 평가
    fams = {}
    for nm in S:
        fams.setdefault(MODEL_FAMILY[nm], []).append(nm)
    cand_p = []
    for fam, nms in fams.items():
        out["selected"][fam] = {}
        lk = FREEZE.get((M["mkt"], fam))
        for h in HORIZONS:
            best, best_any = None, None
            for nm, q in ([lk["by_h"][h]] if lk else [(a, b) for a in nms for b in QS]):   # 고정된 가족은 후보가 하나뿐 — 합격 규칙은 같다
                _, mv, mt = store[(nm, h, q)]
                if mv.get("n", 0) < 50:
                    continue
                key = (mv.get("exc") or -99, mv.get("hit_abs") or 0)
                if best_any is None or key > best_any[0]:
                    best_any = (key, nm, q)
                if (mv.get("hit_abs") or 0) >= 60 and (mv.get("exc") or -99) > 0:
                    if best is None or key > best[0]:
                        best = (key, nm, q)
            pickd = best or best_any
            if pickd is None:
                out["selected"][fam][str(h)] = {"status": "표본 부족"}
                continue
            _, nm, q = pickd
            _, mv, mt = store[(nm, h, q)]
            rec = {"model": nm, "q": q, "eligible": best is not None, "val": strip(mv), "test": strip(mt)}
            out["selected"][fam][str(h)] = rec
            if best is not None and mt.get("p") is not None:
                cand_p.append((fam, str(h), mt["p"]))
    q_bh = OX.bh([p for _, _, p in cand_p]) if cand_p else []
    for (fam, h, _), qq in zip(cand_p, q_bh):
        out["selected"][fam][h]["test"]["q_bh"] = rnd(qq, 4)
    for fam in out["selected"]:
        for h, rec in out["selected"][fam].items():
            if "test" not in rec:
                continue
            t = rec["test"]
            why = []
            if not rec["eligible"]:
                why.append("검증 기준 미달(픽 50·적중 60%·초과수익>0)")
            if (t.get("n") or 0) < 50: why.append(f"시험 픽 {t.get('n') or 0}개 < 50")
            if t.get("hit_abs") is not None:   # 픽이 0개면 아래 수치는 없음 — 위 '픽 수' 사유로 충분
                if t["hit_abs"] < 60: why.append(f"시험 절대 적중 {t['hit_abs']}% < 60%")
                if (t.get("hit_exc") or 0) < 50: why.append(f"시험 초과 적중 {t.get('hit_exc')}% < 50%")
                if (t.get("exc") if t.get("exc") is not None else -99) <= 0: why.append(f"비용 차감 초과수익 {t.get('exc')}% ≤ 0")
            if t.get("q_bh") is None: why.append("BH 검정 대상 아님(검증 미달·표본 부족)")
            elif t["q_bh"] >= 0.10: why.append(f"BH q {t['q_bh']} ≥ 0.10")
            if t.get("h1_abs") is None or t.get("h2_abs") is None:
                why.append("전후반 비교 불가(신호 주 10개 미만)")
            elif min(t["h1_abs"], t["h2_abs"]) < 55:
                why.append(f"전후반 {t['h1_abs']}/{t['h2_abs']}% (55% 미만 구간 있음)")
            rec["adopted"] = not why
            rec["why"] = why
    # 표시 지평: 가족마다 검증 초과수익이 가장 큰 '선택 가능' 지평(없으면 검증 초과수익 최대)
    for fam, hs in out["selected"].items():
        el = [(r["val"].get("exc") or -99, h) for h, r in hs.items() if r.get("eligible")]
        al = [(r["val"].get("exc") or -99, h) for h, r in hs.items() if "val" in r]
        ch = max(el)[1] if el else (max(al)[1] if al else None)
        lk = FREEZE.get((M["mkt"], fam))
        if lk:
            ch = str(lk["h"]) if "model" in hs[str(lk["h"])] else None
        if ch is None:
            continue
        r = hs[ch]
        out["display"][fam] = {"h": int(ch), "model": r["model"], "q": r["q"], "adopted": bool(r.get("adopted")),
                               "eligible": bool(r.get("eligible"))}
    # 보정·테마별·선행 포착 — 표시 설정 기준
    cal_objs = {}
    for fam, d in out["display"].items():
        h, nm, q = d["h"], d["model"], d["q"]
        vm, tm = split_masks(M, h)
        cal = calibrators(S[nm][h], M["L"][h], vm)
        cal_objs[fam] = cal
        out["calibration"][fam] = calib_report(cal, S[nm][h], M["L"][h], tm)
        pk, _, mt = store[(nm, h, q)]
        out["pre_rise"][fam] = pre_rise(store[(nm, h, None)][0], M["L"][h], tm)
        rows = mt.get("_rows") or []
        per = []
        for j, k in enumerate(M["keys"]):
            rr = [(a, b, w) for w, jj, a, b in rows if jj == j]
            if not rr:
                continue
            a = np.array([x[0] for x in rr])
            b = np.array([x[1] for x in rr])
            m_ = max(1, math.ceil(h / 5))
            eq, pk_, mdd, last_w = 1.0, 1.0, 0.0, -10 ** 9
            for x in rr:
                if x[2] - last_w < m_:
                    continue
                last_w = x[2]
                eq *= 1 + x[0]
                pk_ = max(pk_, eq)
                mdd = min(mdd, eq / pk_ - 1)
            lo, hi = wilson(int((a > 0).sum()), len(a))
            win, loss = a[a > 0], a[a <= 0]
            per.append({"key": k, "n": len(a), "hit_abs": rnd((a > 0).mean() * 100, 1), "hit_exc": rnd((b > 0).mean() * 100, 1),
                        "mean": rnd(a.mean() * 100, 2), "exc": rnd(b.mean() * 100, 2),
                        "payoff": rnd(win.mean() / abs(loss.mean()), 2) if len(win) and len(loss) and loss.mean() != 0 else None,
                        "mdd": rnd(mdd * 100, 1), "ci": [rnd(lo * 100, 1), rnd(hi * 100, 1)]})
        out["per_theme"][fam] = sorted(per, key=lambda x: -x["n"])
    # 선행 기간: 가족 고정 점수의 지평별 IC(개발 2012~2020 vs 시험)
    for nm in [n for n in ("MOM", "TECH_F", "OPT_F", "ECON_F", "GEO_F", "COMP_F") if n in S]:
        out["lead"][nm] = {}
        for h in HORIZONS:
            ex = M["L"][h]["exit"]
            dev = (sd.values < np.datetime64(TEST_START)) & (ex < np.datetime64(TEST_START))
            tst = (sd.values >= np.datetime64(TEST_START)) & ~np.isnat(ex)
            r = {}
            for lab, msk in (("dev", dev), ("test", tst)):
                ics = ic_series(S[nm][h], M["L"][h]["exc"], msk)
                t, p = hac_t(ics, math.ceil(h / 5) + 1) if len(ics) >= 20 else (None, None)
                r[lab] = {"ic": rnd(ics.mean(), 3) if len(ics) else None, "t": rnd(t, 2), "n": len(ics)}
            out["lead"][nm][str(h)] = r
    # 지표별 근거(개발 구간) · 선택 결과(2012~2015)
    for h in (5, 20):
        ex = M["L"][h]["exit"]
        dev = (sd.values < np.datetime64(TEST_START)) & (ex < np.datetime64(TEST_START))
        rows = []
        for f in FEATS_ALL:
            if f.startswith("E_") and M["mkt"] != "us":
                continue
            ics = ic_series(X[f], M["L"][h]["exc"], dev)
            t, _ = hac_t(ics, math.ceil(h / 5) + 1) if len(ics) >= 20 else (None, None)
            rows.append({"f": f, "ko": FEAT_KO[f], "fam": f[0], "ic": rnd(ics.mean(), 3) if len(ics) else None, "t": rnd(t, 2),
                         "n": len(ics), "kept": f in sel_info[h]["kept"]})
        out["features"][str(h)] = rows
    out["sel_info"] = {str(h): v for h, v in sel_info.items()}
    # 제거 실험(검증): 종합 로지스틱에서 가족 하나씩 빼기 — 검증 초과수익 변화
    out["ablation"] = ablation(M, X)
    return out, S, cal_objs, last_models, X, store

def ablation(M, X):
    sd, keys = M["dates"], M["keys"]
    W, J = len(sd), len(keys)
    us = M["mkt"] == "us"
    base = FAMS["T"] + FAMS["O"] + (FAMS["E"] if us else []) + FAMS["G"] + FAMS["M"]
    rows_w, rows_j = np.meshgrid(np.arange(W), np.arange(J), indexing="ij")
    rows_w, rows_j = rows_w.ravel(), rows_j.ravel()
    out = {}
    for h in (5, 20, 60):
        Lh = M["L"][h]
        y = (Lh["exc"] > 0).astype(float)
        y[~np.isfinite(Lh["exc"])] = np.nan
        vm, _ = split_masks(M, h)
        res = {}
        for drop in [None, "T", "O", "E", "G", "M"]:
            if drop == "E" and not us:
                continue
            feats = [f for f in base if not (drop and f.startswith(drop + "_"))]
            Sx = np.full((W, J), np.nan)
            R = VAL_START
            while R < TEST_START:
                nxt = R + pd.Timedelta(weeks=RETRAIN_W)
                tr_w = (sd.values < np.datetime64(R)) & (Lh["exit"] < np.datetime64(R))
                te_w = (sd.values >= np.datetime64(R)) & (sd.values < np.datetime64(nxt))
                trr = tr_w[rows_w] & np.isfinite(y[rows_w, rows_j])
                ter = te_w[rows_w]
                if trr.sum() > 500 and ter.any():
                    p, _ = fit_predict("logit", design(X, feats, rows_w[trr], rows_j[trr]), y[rows_w[trr], rows_j[trr]],
                                       design(X, feats, rows_w[ter], rows_j[ter]))
                    Sx[rows_w[ter], rows_j[ter]] = p
                R = nxt
            pk = picks_for(Sx, Lh, sd, None)
            m = metrics(pk, Lh, sd, M, vm, h)
            s, yy = Sx[vm].ravel(), y[vm].ravel()
            ok = np.isfinite(s) & np.isfinite(yy)
            auc = None
            if ok.sum() > 200 and len(np.unique(yy[ok])) == 2:
                from sklearn.metrics import roc_auc_score
                auc = rnd(roc_auc_score(yy[ok], s[ok]), 3)
            res["full" if drop is None else drop] = {"exc": m.get("exc"), "hit_abs": m.get("hit_abs"), "auc": auc}
        out[str(h)] = res
    return out

# ───────────────────────────── 실시간 순위 ─────────────────────────────
def live_lists(M, R_, S, cal_objs, last_models, X, reps, names, live_date):
    sd, keys = M["dates"], M["keys"]
    if live_date is None or live_date not in set(sd):
        return {"status": "최신일 특징 없음"}
    w = int(np.where(sd == live_date)[0][0])
    us = M["mkt"] == "us"
    lists = {}
    fam_logit = {"econ": "LOGIT_E", "options": "LOGIT_O", "composite": "LOGIT_ALL", "tech": "LOGIT_T"}
    for fam in (["econ"] if us else []) + ["options", "composite"]:
        d = R_["display"].get(fam)
        if not d:
            lists[fam] = {"status": "모형 없음"}
            continue
        h, nm = d["h"], d["model"]
        s = S[nm][h][w]
        ok = np.isfinite(s)
        if ok.sum() < 3:
            lists[fam] = {"status": "최신일 점수 부족(자료 공백)", "h": h, "model": nm}
            continue
        idx = np.where(ok)[0]
        order = idx[np.argsort(-s[idx], kind="stable")]
        prev = prev_ranks(S[nm][h][w - 1]) if w > 0 else {}
        pct = {j: (sst.rankdata(s[idx])[list(idx).index(j)] - 0.5) / len(idx) * 100 for j in idx}
        sel = R_["selected"][fam][str(h)]
        t = sel.get("test", {})
        adopted = bool(d["adopted"])
        cal = cal_objs.get(fam)
        lm = last_models.get((fam_logit[fam], h)) or last_models.get(("LOGIT_ALL", h))
        pth = {x["key"]: x for x in (R_.get("per_theme") or {}).get(fam, [])}   # 그 테마가 실제로 뽑혔던 시험 구간 성적
        rows = []
        for rank, j in enumerate(order[:10], 1):
            k = keys[j]
            why, risk = [], []
            if lm is not None:
                (mdl, scl), feats = lm
                x = np.nan_to_num(np.array([X[f][w, j] for f in feats]))
                z = (x - scl.mean_) / np.where(scl.scale_ > 0, scl.scale_, 1)
                ctr = mdl.coef_[0] * z
                o = np.argsort(-ctr)
                why = [FEAT_KO[feats[i]] for i in o[:3] if ctr[i] > 0.02][:2]
                risk = [FEAT_KO[feats[i]] for i in o[::-1][:3] if ctr[i] < -0.02][:2]
            dd = M["F"]["T_dd"][w, j]
            if np.isfinite(dd) and dd < -0.25:
                risk.append(f"52주 고점 대비 {dd * 100:.0f}%")
            hvr = X["T_hv"][w, j]
            if np.isfinite(hvr) and hvr > 0.3:
                risk.append("테마 변동성 상위 20%")
            pa = pe = None
            if adopted and cal is not None:
                pa = rnd(float(cal[0].predict([s[j]])[0]) * 100, 1)
                pe = rnd(float(cal[1].predict([s[j]])[0]) * 100, 1)
            fresh = {"px": str(live_date.date())}
            stale = False
            el = M["eco_latest"][w, j]
            if us and el is not None and fam in ("econ", "composite"):
                age = int((live_date - pd.Timestamp(el)).days)
                fresh["econ"] = str(pd.Timestamp(el).date())[:7]
                fresh["econ_age"] = age
                stale = age > 120
            n_t = t.get("n") or 0
            if adopted:
                grade = "A" if n_t >= 200 else "B"
            else:
                grade = "C" if d["eligible"] else "D"
            if stale and grade in ("A", "B", "C"):
                grade = chr(ord(grade) + 1)
            rows.append({"rank": rank, "prev": prev.get(int(j)), "key": k, "name": names.get(k, k), "reps": (reps.get(k) or [])[:3],
                         "score": rnd(pct[j], 0), "p_up": pa, "p_exc": pe, "hit": t.get("hit_abs"), "hit_exc": t.get("hit_exc"),
                         "n": n_t, "lead": h, "exc": t.get("exc"), "why": why, "risk": risk[:3], "fresh": fresh, "grade": grade,
                         "th": {kk: (pth.get(k) or {}).get(kk) for kk in ("n", "hit_abs", "hit_exc", "mean", "exc", "payoff", "mdd", "ci")}})
        lists[fam] = {"h": h, "model": nm, "model_ko": MODEL_KO[nm], "q": d["q"], "adopted": adopted, "eligible": d["eligible"],
                      "why": sel.get("why", []), "rows": rows}
    return lists

# ───────────────────────────── 실행 ─────────────────────────────
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=".")
    ap.add_argument("--out", default=None)
    ap.add_argument("--synthetic", action="store_true", help="합성 자료로 배관만 점검(결과는 의미 없음)")
    ap.add_argument("--markets", default="us,kr")
    a = ap.parse_args()
    repo = os.path.abspath(a.repo)
    out_path = a.out or os.path.join(repo, "backtest", "lead-research.json")
    synth = a.synthetic
    t0 = time.time()
    today = str(ED.now_et().date())
    tmp = os.path.join(os.environ.get("RUNNER_TEMP", "/tmp"), "lead-research")
    os.makedirs(tmp, exist_ok=True)
    reps, _ = ED.theme_reps(repo)
    kr_groups = ED.kr_universe(repo)
    us_groups = {t["key"]: {"name": t["name"], "etf": t["etf"], "stocks": t["stocks"]} for t in ED.THEMES}
    kr_use = {f"kr:{c}": {"name": c, "etf": [], "stocks": v} for c, v in kr_groups.items() if len(v) >= 2}
    names = {k: g["name"] for k, g in {**us_groups, **kr_use}.items()}
    kreps = {k: g["stocks"][:3] for k, g in kr_use.items()}
    mk = [m.strip() for m in a.markets.split(",") if m.strip()]
    us_t = sorted({x for g in us_groups.values() for x in g["etf"] + g["stocks"]} | set(VOLIDX) | {"SPY", "QQQ"})
    kr_t = sorted({x for g in kr_use.values() for x in g["stocks"]} | {"069500.KS"})
    sess = pd.bdate_range(START_PX, today)
    log(f"가격 받기: 미장 {len(us_t)} · 국장 {len(kr_t)}종목 (2010~)")
    px_us = OX.fetch_prices(us_t, START_PX, synthetic=synth, sess=sess)
    px_kr = OX.fetch_prices(kr_t, START_PX, synthetic=synth, sess=sess) if "kr" in mk else {}
    Cus, Vus = frames_to(px_us, "Close"), frames_to(px_us, "Volume")
    Ckr, Vkr = (frames_to(px_kr, "Close"), frames_to(px_kr, "Volume")) if px_kr else (None, None)
    if not synth:
        Cus = drop_partial(Cus, "XNYS", "America/New_York")
        Vus = Vus.reindex(Cus.index)
        if Ckr is not None:
            Ckr = drop_partial(Ckr, "XKRX", "Asia/Seoul")
            Vkr = Vkr.reindex(Ckr.index)
    miss = [t for t in us_t + kr_t if t not in Cus and (Ckr is None or t not in Ckr)]
    log(f"  가격 없음 {len(miss)}개: {miss[:20]}")
    ivs = {n: Cus[n].dropna() for n in VOLIDX if n in Cus and Cus[n].notna().sum() > 300}
    # 지정학
    gpr = None
    if not synth:
        try:
            gpr = ES.gpr_daily().get("GPRD")
            log(f"  GPR 일간 {len(gpr)}일 · 마지막 {gpr.index[-1].date()}")
        except Exception as e:
            log("  GPR 실패:", e)
    # 실물경제
    pit, lag_rows, chk = None, [], {}
    try:
        Z, lag_of, lag_rows, chk = econ_inputs(repo, tmp, today, synth)
        pit = EconPIT(Z, lag_of)
    except Exception as e:
        log("  실물경제 실패:", e)
        chk = {"error": str(e)[:200]}
    result = {"meta": {"generated_et": ED.now_et().strftime("%Y-%m-%d %H:%M ET"), "prereg_version": PREREG_VER, "synthetic": synth,
                       "start": str(SAMPLE_START.date()), "val": [str(VAL_START.date()), "2020-12-31"], "test_start": str(TEST_START.date()),
                       "horizons": HORIZONS, "k": K, "cost_pct": {m: COST[m] * 100 for m in COST}, "retrain_weeks": RETRAIN_W, "qs": QS,
                       "missing_prices": miss[:60]},
              "prereg": PREREG, "names": {"model": MODEL_KO, "feature": FEAT_KO, "family": FAM_KO, "model_family": MODEL_FAMILY},
              "data": {"econ_lags": lag_rows, "econ_check": chk,
                       "options_note": "개별 테마 옵션 체인 이력은 2거래일뿐(누적 중)이라 검증할 수 없다. 이 연구의 '옵션' 축은 공개 변동성 지수 이력"
                                       "(VIX·VIX3M·VVIX·SKEW·VXN·RVX·GVZ·OVX)과 테마 실현변동성·베타의 상호작용이다.",
                       "kr_econ_note": "국장 실물경제(관세청 품목 수출)는 이 연구(v1)에 넣지 않았다 — 무료 키(DATA_GO_KR_KEY)가 아직 없고, 생겨도 과거 이력이 쌓여야 검증할 수 있다. 국장 실물경제 순위는 내지 않는다."},
              "markets": {}}
    for m in mk:
        try:
            if m == "us":
                C, V, groups = Cus, Vus, us_groups
                ivd = ivs
                live = Cus[BENCH["us"]].dropna().index[-1]
            else:
                if Ckr is None or BENCH["kr"] not in Ckr:
                    result["markets"]["kr"] = {"status": "국장 가격 없음"}
                    continue
                C, V, groups = Ckr, Vkr, kr_use
                kcal = Ckr[BENCH["kr"]].dropna().index
                ivd = {}
                for n_, s_ in ivs.items():     # 한국 날짜보다 '앞선' 미국 거래일 값
                    sh = s_.copy()
                    sh.index = sh.index + pd.Timedelta(days=1)
                    ivd[n_] = sh.reindex(sh.index.union(kcal)).ffill().reindex(kcal)
                if "SPY" in Cus and "^VIX" in ivs:
                    rv = np.log(Cus["SPY"].dropna()).diff().rolling(20, min_periods=15).std() * math.sqrt(252) * 100
                    vrp = (ivs["^VIX"] - rv.reindex(ivs["^VIX"].index)).dropna()
                    vrp.index = vrp.index + pd.Timedelta(days=1)
                    ivd["_US_VRP"] = vrp.reindex(vrp.index.union(kcal)).ffill().reindex(kcal)
                live = kcal[-1]
            gp = None
            if gpr is not None:
                gp = gpr.copy()
                if m == "kr":
                    gp.index = gp.index + pd.Timedelta(days=1)
            M = build_market(m, C, V, groups, ivd, gp, pit if m == "us" else None, live)
            R_, S, cal_objs, last_models, X, store = research_market(M, names)
            R_["live"] = live_lists(M, R_, S, cal_objs, last_models, X, reps if m == "us" else kreps, names, live)
            R_["live_date"] = str(live.date())
            R_["n_weeks"] = int(len(M["dates"]))
            result["markets"][m] = R_
            log(f"[{m}] 완료 · {time.time() - t0:.0f}s")
        except Exception as e:
            import traceback
            traceback.print_exc()
            result["markets"][m] = {"status": f"실패: {str(e)[:200]}"}
    result["summary"] = summarize(result)
    ED.jsave(out_path, ED.clean(result))
    log(f"저장 {out_path} · {os.path.getsize(out_path) / 1024:.0f}KB · {time.time() - t0:.0f}s")

def summarize(res):
    out = {}
    for m, R_ in res["markets"].items():
        if "display" not in R_:
            out[m] = {"status": R_.get("status")}
            continue
        fam = {}
        for f, d in R_["display"].items():
            sel = R_["selected"][f][str(d["h"])]
            t = sel.get("test", {})
            fam[f] = {"h": d["h"], "model": d["model"], "adopted": d["adopted"], "eligible": d["eligible"],
                      "test_hit_abs": t.get("hit_abs"), "test_hit_exc": t.get("hit_exc"), "test_exc": t.get("exc"),
                      "test_n": t.get("n"), "freq": t.get("freq"), "why": sel.get("why", [])}
        out[m] = {"families": fam, "any_adopted": any(v["adopted"] for v in fam.values())}
    return out

if __name__ == "__main__":
    main()
