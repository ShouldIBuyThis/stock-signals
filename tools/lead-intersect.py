#!/usr/bin/env python3
"""교집합 기반 선행 테마 연구 v2 (2026-12-16 · 원호스트 허락 요청)

사전 등록: docs/2026-12-16-lead-intersect.md — 결과를 보기 전에 고정했다. 이 파일의 PREREG와 같다.
엔진: tools/lead-research.py(v1)의 가격·특징·라벨(build_market)과 tools/liquidity-research.py의 유동성 특징(add_liquidity)을
그대로 불러 쓴다(재구현하지 않는다). 새로 더한 것은
  ① 실물경제 하위 점수 4개(수출·생산 / 채용 / 설비투자 / 수요·판매 — econ-daily와 같은 묶음 가중식에 지표 종류만 거름)
  ② 조건(상위 1/3 등)과 교집합 ③ 워크포워드 선택 · 숨겨 둔 과거 구간(2005~2011) 시험 · 전진 기록.
v1 시험 구간(2021~)은 이미 본 구간이라 참고로만 적고 채택 판단에 쓰지 않는다.
원장 아님 · 사이트 판정(evaluate)·등급·테마 점수와 무관 · 현재 구성 종목을 과거로 소급(생존 편향).
"""
import argparse, importlib.util, json, math, os, sys, time, warnings
import numpy as np, pandas as pd

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def _nv(x):
    """사유 문장에 파이썬 None이 그대로 찍히지 않게(표시 전용)."""
    return "—" if x is None else x

def _load(name, fn):
    sp = importlib.util.spec_from_file_location(name, os.path.join(HERE, fn))
    m = importlib.util.module_from_spec(sp)
    sp.loader.exec_module(m)
    return m

LQR = _load("liquidity_research", "liquidity-research.py")
LR, LQ = LQR.LR, LQR.LQ                 # 같은 v1 엔진 인스턴스(유동성 특징 함수가 쓰는 것)를 쓴다
ED, OX, ES = LR.ED, LR.OX, LR.ES
log, rnd = LR.log, LR.rnd

PREREG_VER = "2026-12-16 교집합 v2"
PREREG_DOC = "docs/2026-12-16-lead-intersect.md"
START_PX = "2001-01-01"                      # 특징 준비(200일선·52주·3년 z)용
INDEX_SINCE = pd.Timestamp("2003-01-01")     # 테마 지수: 이날까지 상장한 ETF만 ETF로, 아니면 구성 종목 동일가중
HOLD0, HOLD1 = pd.Timestamp("2005-01-01"), pd.Timestamp("2012-01-01")
DEV0, DEV1 = pd.Timestamp("2012-01-01"), pd.Timestamp("2021-01-01")
REF0 = pd.Timestamp("2021-01-01")
WF_YEARS = [2016, 2017, 2018, 2019, 2020]
HORIZONS = [1, 3, 5, 10, 20, 60]
KS = [1, 3, 5, 10]
ABST = ["none", "W", "P"]
QAB, QWIN, QMIN = 0.7, 104, 26
TOP3 = 2 / 3 - 0.5                           # pct_rank_rows 눈금(−0.5~0.5)에서 상위 1/3
HOT = 0.9 - 0.5                              # 과열: 상위 10%
N_ELIG, HIT_ELIG = 50, 60.0
REF_CFG = (20, 3, "none")                    # 제거 전후·유동성 비교·3중 후보 고르기의 공통 기준 설정(h, k, 관망)
TRIPLE_END = pd.Timestamp("2016-01-01")      # 3중 후보는 모든 워크포워드 평가 연도 이전(2012~2015) 자료로만 고른다
COST = LR.COST

PREREG = [
    "목적: 표본 외 절대 적중률 60% 이상 + 거래비용 차감 초과수익 > 0. 운영 산식(evaluate·판정·고점판독기·앞설 테마)과 무관한 독립 연구.",
    "엔진: v1(tools/lead-research.py) 특징·라벨과 유동성 연구(tools/liquidity-research.py) 특징을 그대로 쓴다. 새 것은 실물경제 하위 점수 4개"
    "(수출·생산 / 채용 / 설비투자 / 수요·판매 — 같은 묶음 가중식에 지표 종류만 거름, 발표 지연은 v1과 같다)와 조건·교집합·선택 절차뿐이다.",
    "표본: 주간(그 주 마지막 거래일 종가까지의 정보). 진입·청산: 신호 다음 거래일 종가 → h거래일 뒤 종가(v1과 같음). 비용 왕복 미장 0.15%·국장 0.35%.",
    "테마 지수: 2003-01-01까지 상장한 ETF가 있으면 ETF, 없으면 현재 구성 종목 동일가중(생존 편향 — 과거로 갈수록 커진다). 가격은 2001~(특징 준비).",
    "기간: 숨겨 둔 과거 구간 2005-01~2011-12(청산 2011-12-31 이전) = 새 독립 시험(v1·유동성 연구 모두 본 적 없음) · "
    "개발 2012-01~2020-12(청산 2020-12-31 이전 — 2021~ 가격을 쓰는 픽은 개발에서 뺀다) · "
    "참고 2021-01~(v1 시험 구간, 이미 봤다 — 표시만, 채택 판단에 쓰지 않음) · 전진 기록 2026-12-16~.",
    "워크포워드: 평가 연도 Y = 2016~2020. 그해 설정은 2012-01~(Y−1)-12 학습 자료(청산이 Y년 1월 1일 전인 픽만)로만 고른다.",
    "조건(주마다 테마 간 백분위): T 기술(v1 TECH_F) 상위 1/3 · O 옵션 흐름(v1 OPT_F, 변동성 지수 기반) 상위 1/3 · ES 실물경제 상위 1/3 · "
    "EA 성장 가속(13주 변화 > 0이고 상위 1/3) · EI 실물경제 개선(13주 변화 > 0) · XP 수출·생산 / HI 채용 / CX 설비투자 / DM 수요·판매 각 상위 1/3 · "
    "NP 아직 덜 오름(60일 상대강도 백분위 중간 이하) · G 지정학(G_gprx) 상위 1/3 · L 유동성 확대 국면(시장 전체, ⑦과 같은 규칙) · "
    "LT 유동성 민감(LIQ_F) 상위 1/3 · 과열 = 20일 상대강도나 200일선 위 거리가 상위 10%.",
    "교집합(단계적으로 넓힌다): 1단계 단일 조건(비교 기준) · 2단계 짝 — X1 ES∩EA, X2 EI∩T, X3 XP∩HI, X4 DM∩CX, X5 ES∩NP, X6 T∩O, X7 T∩L, "
    "X7b T∩LT, X8 G∩ES, X9 조기 발굴(ES∩실물경제−주가 괴리>0∩20일 상대강도>0∩과열 아님) · 3단계 겹침 수 — N2·N3(T·O·ES·EA·G 중 2·3개 이상 — "
    "유동성은 2009~ 자료라 겹침 수에 넣지 않고 따로 본다), N2∩L·N3∩L, N2−·N3−(해로운 조건을 뺀 것, 아래 — 해로운 조건이 없으면 N2·N3와 같다) · "
    "4단계 3중 — 2012~2015 자료로 기준 설정(TOP3·20일·관망 없음) 절대 적중률 상위 2개 짝(픽 30 이상)에 남은 단일 조건이나 L을 하나씩 더한 것. "
    "한국은 실물경제가 없어 T·O·G·LT·L만(단일 T·O·G·LT · X6·X7·X7b·지정학∩기술 · N2·N3(T·O·G 중) · N2∩L·N3∩L · N2−·N3− · 3중).",
    "순위·픽: 교집합을 만족하는 테마를 관련 점수(조건별 백분위) 평균으로 줄 세워 상위 k = 1·3·5·10개(모자라면 있는 만큼). "
    "N2·N3는 만족 개수 먼저. 지평 h = 1·3·5·10·20·60거래일.",
    "관망(따로 등록): 없음 · 주간(W) — 그 주 1위 점수가 지난 104주(만족 테마가 있던 주, 26주 이상) 1위 점수의 70% 분위 미만이면 그 주 0개, "
    "넘으면 상위 k개 모두 · 종목별(P) — 같은 문턱 아래인 픽만 뺀다.",
    "선택(학습 자료 안에서만): 학습 픽 50 이상 · 절대 적중 60% 이상 · 초과수익 > 0 인 설정 중 초과수익 최대. 없으면 그해 관망. "
    "교집합별 워크포워드(그 교집합의 72개 설정 안에서)와 전체 워크포워드(모든 교집합·설정)를 모두 적는다. 최종 설정은 2012~2020 전체로 같은 규칙.",
    "해로운 조건(N2−·N3−): 학습 자료의 기준 설정에서 조건 하나를 뺐을 때 절대 적중률이 2%p 이상 오르고 초과수익도 늘면 해롭다고 보고 뺀다. "
    "워크포워드는 해마다 그해 학습 자료로 다시 정하고, 최종 설정은 2012~2020 전체로 정한다.",
    "챔피언(시장별 1개, 2~4단계 교집합만): 교집합별 워크포워드 성적이 픽 50 이상 · 절대 적중 60% 이상 · 초과수익 > 0 · 2016~2018과 2019~2020 모두 55% 이상 · "
    "고원(최종 설정의 이웃 k 2개와 이웃 h 2개 중 2개 이상이 개발에서 55% 이상)인 것 중 워크포워드 초과수익 최대.",
    "독립 시험(숨겨 둔 2005~2011, 챔피언 최종 설정을 한 번만): 채택 = 픽 50 이상 · 절대 적중 60% 이상 · 초과 적중 50% 이상 · 초과수익 > 0 · "
    "전반(2005~2008)·후반(2009~2011) 모두 55% 이상 · 단측 뉴이-웨스트 p < 0.025(시장 2개 본페로니). "
    "조건 자료 채움률이 50% 미만이면 '검증 불가'. 유동성(L·LT)은 2009~ 자료라 이 구간 검증 불가 → 전진 기록으로만.",
    "모든 교집합의 최종 설정도 숨긴 구간 성적을 보이되(BH q 함께) 챔피언이 아닌 것은 채택하지 않는다. 통과해도 운영 판정·가중치에 넣지 않는다"
    "(원호스트 별도 승인) — 전진 기록 50픽 이상에서 다시 본다.",
    "지표: 픽 수 · 신호 빈도(픽 있는 주 비율·주당 만족 테마 수) · 절대/초과 적중률(윌슨 95%) · 평균 수익 · 초과수익(비용 차감) · 손익비 PF(비용 차감 수익 기준) · "
    "MDD(⌈h/5⌉주마다 하나씩 겹치지 않게 이은 동일가중 자산 곡선) · 뉴이-웨스트 t · 상승/하락/횡보 국면(v1 정의) · 전반/후반.",
    "제거 전후: 짝 A∩B는 A만·B만과, N2·N3는 조건 하나씩 뺀 것과 같은 기준 설정으로 비교. 유동성 개선: T 대 T∩L·T∩LT, N2·N3 대 N2∩L·N3∩L.",
    "조기 발굴: X9과 모든 교집합 픽의 '픽 전 60일 상대강도 ≤ 0'(아직 안 오름) 비율과 그중 이후 60일 초과수익 > 0 비율.",
    "다중 검정: 표의 최종 설정마다 초과수익 t의 BH(FDR) q를 함께 적고, 시험한 설정 수를 적는다.",
    "결과를 본 뒤 조건·문턱·기간·선택 규칙을 바꾸지 않는다(코드 오류 수정만, 문서 '변경 기록'에 남긴다).",
]

COND_KO = {"T": "기술 모멘텀", "O": "옵션 흐름", "ES": "실물경제 강세", "EA": "성장 가속", "EI": "실물경제 개선", "XP": "수출·생산",
           "HI": "채용", "CX": "설비투자", "DM": "수요·판매", "NP": "아직 덜 오름", "G": "지정학", "L": "유동성 확대 국면",
           "LT": "유동성 민감", "DIV": "실물경제가 주가보다 앞섬", "UP": "20일 상대강도 플러스", "COOL": "과열 아님"}
KIND_KO = {"single": "1단계 단일(비교 기준)", "pair": "2단계 짝", "early": "2단계 조기 발굴", "count": "3단계 겹침 수", "triple": "4단계 3중"}
EKINDS = {"XP": {"export", "prod"}, "HI": {"hire"}, "CX": {"capex"}, "DM": {"sales", "demand"}}

def spec(mkt):
    """시장별 교집합 목록(사전 등록 순서)."""
    us = mkt == "us"
    S = {}
    singles = (["T", "O", "ES", "EA", "EI", "XP", "HI", "CX", "DM", "G", "LT"] if us else ["T", "O", "G", "LT"])
    for c in singles:
        S[c] = {"kind": "single", "conds": [c], "ko": COND_KO[c]}
    pairs = ({"X1": ("ES", "EA"), "X2": ("EI", "T"), "X3": ("XP", "HI"), "X4": ("DM", "CX"), "X5": ("ES", "NP"), "X6": ("T", "O"),
              "X7": ("T", "L"), "X7b": ("T", "LT"), "X8": ("G", "ES")} if us else
             {"X6": ("T", "O"), "X7": ("T", "L"), "X7b": ("T", "LT"), "XG": ("G", "T")})
    for k, cs in pairs.items():
        S[k] = {"kind": "pair", "conds": list(cs), "ko": " ∩ ".join(COND_KO[c] for c in cs)}
    if us:
        S["X9"] = {"kind": "early", "conds": ["ES", "DIV", "UP", "COOL"], "ko": "조기 발굴(실물경제 강세 ∩ 경제가 주가보다 앞섬 ∩ 막 오르기 시작 ∩ 과열 아님)"}
    cset = ["T", "O", "ES", "EA", "G"] if us else ["T", "O", "G"]      # 유동성(2009~)은 넣지 않는다 — 숨긴 구간을 시험할 수 있게. 유동성은 N2L·N3L·X7·X7b로 본다
    for n in (2, 3):
        S[f"N{n}"] = {"kind": "count", "conds": [], "cset": cset, "need": n, "ko": f"{n}개 이상 겹침({'·'.join(COND_KO[c] for c in cset)})"}
        S[f"N{n}L"] = {"kind": "count", "conds": ["L"], "cset": cset, "need": n, "ko": f"{n}개 이상 겹침 ∩ 유동성 확대 국면"}
        S[f"N{n}m"] = {"kind": "count", "conds": [], "cset": cset, "need": n, "minus": True, "ko": f"{n}개 이상 겹침(해로운 조건 뺌)"}
    return S, singles, pairs, cset

# ───────────────────────────── 실물경제 하위 점수 ─────────────────────────────
def econ_subscores(Z, lag_of, M):
    """v1 EconPIT과 같은 식으로, 지표 종류만 거른 하위 점수(주간 × 테마)."""
    kind_of = {r["id"]: r["kind"] for r in ED.REG}
    sd, keys = M["dates"], M["keys"]
    out, cover = {}, {}
    for c, kinds in EKINDS.items():
        pit = LR.EconPIT({i: z for i, z in Z.items() if kind_of.get(i) in kinds}, lag_of)
        A = np.full((len(sd), len(keys)), np.nan)
        for wi, d in enumerate(sd):
            a = pit.at(d, keys)
            for j, k in enumerate(keys):
                if k in a and a[k][1] >= 0.5:
                    A[wi, j] = a[k][0]
        out[c] = A
        cover[c] = int(len(pit.ind))
    return out, cover

# ───────────────────────────── 조건·점수 ─────────────────────────────
def conditions(M, X, E4):
    F = M["F"]
    W, J = F["T_rs20"].shape
    pr = LR.pct_rank_rows
    fin = np.isfinite

    def top(A):
        return fin(A) & (np.where(fin(A), A, -9) >= TOP3)
    sT, sO = pr(LR.fixed_score(X, "TECH_F")), pr(LR.fixed_score(X, "OPT_F"))
    sL = pr(LR.fixed_score(X, "LIQ_F")) if "L_nlx" in X else np.full((W, J), np.nan)
    sub = {c: pr(E4[c]) if c in E4 else np.full((W, J), np.nan) for c in EKINDS}
    eacc = F["E_acc"]
    reg = M.get("Lraw", {}).get("reg")
    Lw = (np.asarray(reg, float) == 1) if reg is not None else np.zeros(W, bool)
    SC = {"T": sT, "O": sO, "ES": X["E_z"], "EA": X["E_acc"], "EI": X["E_acc"], "NP": -X["T_rs60"], "G": X["G_gprx"], "LT": sL,
          "DIV": X["E_div"], "UP": X["T_rs20"], **sub}
    C = {"T": top(sT), "O": top(sO), "ES": top(X["E_z"]), "EA": top(X["E_acc"]) & fin(eacc) & (np.nan_to_num(eacc, nan=-1) > 0),
         "EI": fin(eacc) & (np.nan_to_num(eacc, nan=-1) > 0), "NP": fin(X["T_rs60"]) & (np.nan_to_num(X["T_rs60"], nan=9) <= 0),
         "G": top(X["G_gprx"]), "LT": top(sL),
         "DIV": fin(F["E_div"]) & (np.nan_to_num(F["E_div"], nan=-1) > 0), "UP": fin(F["T_rs20"]) & (np.nan_to_num(F["T_rs20"], nan=-1) > 0),
         "COOL": fin(X["T_rs20"]) & fin(X["T_ma200"]) & (np.nan_to_num(X["T_rs20"], nan=9) < HOT) & (np.nan_to_num(X["T_ma200"], nan=9) < HOT),
         "L": np.repeat(Lw[:, None], J, axis=1)}
    for c in EKINDS:
        C[c] = top(sub[c])
    # 조건 자료가 있는지(채움률 계산용): 값이 있는 칸
    AV = {"T": fin(sT), "O": fin(sO), "ES": fin(X["E_z"]), "EA": fin(X["E_acc"]), "EI": fin(eacc), "NP": fin(X["T_rs60"]),
          "G": fin(X["G_gprx"]), "LT": fin(sL), "DIV": fin(F["E_div"]), "UP": fin(F["T_rs20"]), "COOL": fin(X["T_rs20"]),
          "L": np.repeat(fin(np.asarray(reg, float))[:, None] if reg is not None else np.zeros((W, 1), bool), J, axis=1)}
    for c in EKINDS:
        AV[c] = fin(sub[c])
    return C, SC, AV

def qual_score(S1, C, SC, minus=()):
    """교집합 만족 여부(W×J)와 순위 점수."""
    W, J = C["T"].shape
    if S1["kind"] == "count":
        cs = [c for c in S1["cset"] if c not in minus]
        cnt = np.sum([C[c] for c in cs], axis=0)
        q = cnt >= S1["need"]
        for c in S1["conds"]:
            q = q & C[c]
        sc = cnt * 10.0 + np.nanmean(np.stack([SC[c] for c in cs]), axis=0)
        return q, np.where(q, sc, np.nan)
    q = np.ones((W, J), bool)
    for c in S1["conds"]:
        q = q & C[c]
    comps = [SC[c] for c in S1["conds"] if c in SC and c not in ("UP",)]
    sc = np.nanmean(np.stack(comps), axis=0) if comps else np.zeros((W, J))
    return q, np.where(q, sc, np.nan)

# ───────────────────────────── 픽·지표 ─────────────────────────────
class Book:
    """한 시장의 라벨·날짜·마스크를 들고, 설정(교집합·k·관망·h)별 픽과 성적을 계산한다."""
    def __init__(self, M):
        self.M = M
        self.d = pd.DatetimeIndex(M["dates"])
        self.W = len(self.d)
        self.reg = np.asarray(M["regime"])
        self.L = M["L"]
        self.ex = {h: pd.DatetimeIndex(self.L[h]["exit"]) for h in HORIZONS}

    def order(self, q, sc):
        S = np.where(q & np.isfinite(sc), sc, -np.inf)
        idx = np.argsort(-S, axis=1, kind="stable")
        cnt = (S > -np.inf).sum(axis=1)
        s1 = np.where(cnt > 0, S[np.arange(self.W), idx[:, 0]], np.nan)
        tau = np.full(self.W, np.nan)
        for w in range(self.W):
            past = s1[max(0, w - QWIN):w]
            past = past[np.isfinite(past)]
            if len(past) >= QMIN:
                tau[w] = np.quantile(past, QAB)
        return {"idx": idx, "cnt": cnt, "S": S, "s1": s1, "tau": tau}

    def picks(self, o, k, ab):
        P = np.full((self.W, k), -1, int)
        for r in range(k):
            t = o["cnt"] > r
            P[t, r] = o["idx"][t, r]
        thr = np.isfinite(o["tau"])
        if ab == "W":
            P[thr & (o["s1"] < o["tau"])] = -1
        elif ab == "P":
            for r in range(k):
                j = P[:, r]
                v = np.where(j >= 0, o["S"][np.arange(self.W), np.maximum(j, 0)], np.inf)
                P[thr & (v < o["tau"]), r] = -1
        return P

    def gather(self, P, h):
        W, k = P.shape
        wi = np.repeat(np.arange(W), k)
        ji = P.ravel()
        ok = ji >= 0
        wi, ji = wi[ok], ji[ok]
        r = self.L[h]["ret"][wi, ji]
        e = self.L[h]["exc"][wi, ji]
        f = np.isfinite(r) & np.isfinite(e)
        return wi[f], ji[f], r[f], e[f]

    def wmask(self, a, b, h, exit_before=None):
        """표본 주: a ≤ 날짜 < b, 청산 < exit_before(기본 b)."""
        eb = exit_before or b
        ex = self.ex[h]
        return (self.d >= a) & (self.d < b) & (ex < eb) & ~pd.isna(ex)

    def stats(self, g, wm, h, split=None, full=False):
        wi, ji, r, e = g
        m = wm[wi]
        wi, ji, r, e = wi[m], ji[m], r[m], e[m]
        n = int(len(r))
        nweeks = int(wm.sum())
        out = {"n": n, "weeks": nweeks}
        if not n:
            return out
        aw = np.unique(wi)
        out["freq"] = rnd(len(aw) / max(nweeks, 1) * 100, 1)
        win = int((r > 0).sum())
        out["hit_abs"] = rnd(win / n * 100, 1)
        out["hit_exc"] = rnd(float((e > 0).mean() * 100), 1)
        out["mean"] = rnd(float(r.mean() * 100), 2)
        out["exc"] = rnd(float(e.mean() * 100), 2)
        if not full:
            return out
        lo, hi = LR.wilson(win, n)
        out["ci"] = [rnd(lo * 100, 1), rnd(hi * 100, 1)]
        pos, neg = r[r > 0].sum(), -r[r < 0].sum()
        out["pf"] = rnd(float(pos / neg), 2) if neg > 0 else None
        wk = pd.Series(e).groupby(wi).mean()
        t, p = LR.hac_t(wk.values, max(1, math.ceil(h / 5)))
        out["t"], out["p"] = rnd(t, 2), (rnd(p, 4) if p is not None else None)
        # MDD: ⌈h/5⌉주마다 하나씩(겹치지 않게) 이은 동일가중 자산 곡선, 픽 없는 주는 현금
        step = max(1, math.ceil(h / 5))
        wl = np.where(wm)[0][::step]
        rw = pd.Series(r).groupby(wi).mean()
        eq = np.cumprod(1 + np.array([rw.get(w, 0.0) for w in wl]))
        out["mdd"] = rnd(float((eq / np.maximum.accumulate(eq) - 1).min() * 100), 1) if len(eq) else None
        reg = {}
        for rg in ("bull", "bear", "side"):
            mm = self.reg[wi] == rg
            if mm.sum():
                reg[rg] = {"n": int(mm.sum()), "hit_abs": rnd(float((r[mm] > 0).mean() * 100), 1), "exc": rnd(float(e[mm].mean() * 100), 2)}
        out["regime"] = reg
        if split is not None:
            d = self.d[wi]
            a, b = d < split, d >= split
            out["halves"] = [rnd(float((r[a] > 0).mean() * 100), 1) if a.sum() else None,
                             rnd(float((r[b] > 0).mean() * 100), 1) if b.sum() else None]
            out["halves_n"] = [int(a.sum()), int(b.sum())]
        # 조기 발굴: 픽 전 60일 상대강도 ≤ 0(아직 안 오름) 비율, 그중 이후 60일 초과수익 > 0 비율
        rs60 = self.M["F"]["T_rs60"][wi, ji]
        e60 = self.L[60]["exc"][wi, ji]
        early = np.isfinite(rs60) & (rs60 <= 0)
        out["early"] = rnd(float(early.mean() * 100), 1)
        ee = early & np.isfinite(e60)
        out["early_win60"] = rnd(float((e60[ee] > 0).mean() * 100), 1) if ee.sum() else None
        return out

def eligible(s):
    return s.get("n", 0) >= N_ELIG and (s.get("hit_abs") or 0) >= HIT_ELIG and (s.get("exc") or -1) > 0

def best_cfg(cands):
    """[(cfg, stats)] 중 적격(픽 50·적중 60%·초과>0) 가운데 초과수익 최대."""
    el = [(c, s) for c, s in cands if eligible(s)]
    if not el:
        return None
    return max(el, key=lambda x: (x[1]["exc"], x[1]["hit_abs"], x[1]["n"]))[0]

def bh(ps):
    ps = [(i, p) for i, p in enumerate(ps) if p is not None]
    if not ps:
        return {}
    ps.sort(key=lambda x: x[1])
    m = len(ps)
    q, prev = {}, 1.0
    for rank in range(m, 0, -1):
        i, p = ps[rank - 1]
        prev = min(prev, p * m / rank)
        q[i] = prev
    return q

# ───────────────────────────── 한 시장 ─────────────────────────────
def research_market(M, X, E4, names, reps, tracked=None):
    mkt = M["mkt"]
    S, singles, pairs, cset = spec(mkt)
    C, SC, AV = conditions(M, X, E4)
    bk = Book(M)
    d = bk.d
    prices = np.isfinite(M["L"][1]["ret"]) | np.isfinite(M["F"]["T_rs20"])
    cfgs = [(h, k, ab) for h in HORIZONS for k in KS for ab in ABST]

    def cover(c, a, b):
        wm = (d >= a) & (d < b)
        den = prices[wm].sum()
        return rnd(float((AV[c] & prices)[wm].sum() / den * 100), 1) if den else None   # 가격이 있는 테마-주 중 조건 자료가 있는 비율
    covers = {c: {"hold": cover(c, HOLD0, HOLD1), "dev": cover(c, DEV0, DEV1), "ref": cover(c, REF0, d.max() + pd.Timedelta(days=1))}
              for c in AV}
    nthemes = {p: int(np.isfinite(M["F"]["T_rs20"][(d >= a) & (d < b)]).any(axis=0).sum())
               for p, (a, b) in {"hold": (HOLD0, HOLD1), "dev": (DEV0, DEV1), "ref": (REF0, d.max() + pd.Timedelta(days=1))}.items()}
    log(f"  [{mkt}] 조건 채움률(숨긴/개발/참고 %): " + ", ".join(f"{c} {v['hold']}/{v['dev']}/{v['ref']}" for c, v in covers.items()))

    # 해로운 조건(N2−·N3−): 학습 구간에서 기준 설정으로 하나씩 빼 본다
    def harmful(need, a, b):
        h, k, ab = REF_CFG
        base = {"kind": "count", "conds": [], "cset": cset, "need": need}
        q, sc = qual_score(base, C, SC)
        g0 = bk.gather(bk.picks(bk.order(q, sc), k, ab), h)
        s0 = bk.stats(g0, bk.wmask(a, b, h), h)
        bad = []
        for c in cset:
            q2, sc2 = qual_score(base, C, SC, minus=(c,))
            s2 = bk.stats(bk.gather(bk.picks(bk.order(q2, sc2), k, ab), h), bk.wmask(a, b, h), h)
            if s0.get("n") and s2.get("n", 0) >= 30 and (s2["hit_abs"] - s0["hit_abs"]) >= 2 and s2["exc"] > s0["exc"]:
                bad.append(c)
        return bad

    # 4단계 3중 후보: 2012~2015 자료로만
    pre = []
    for pid, cs in pairs.items():
        h, k, ab = REF_CFG
        q, sc = qual_score(S[pid], C, SC)
        s = bk.stats(bk.gather(bk.picks(bk.order(q, sc), k, ab), h), bk.wmask(DEV0, TRIPLE_END, h), h)
        if s.get("n", 0) >= 30:
            pre.append((s["hit_abs"], s["exc"], pid))
    pre.sort(reverse=True)
    trip_from = [p for _, _, p in pre[:2]]
    seen_sets = {frozenset(v["conds"]) for v in S.values() if v["kind"] != "count"}
    for pid in trip_from:
        for c in singles + ["L"]:
            if c in S[pid]["conds"] or frozenset(S[pid]["conds"] + [c]) in seen_sets:   # 같은 조건 묶음은 한 번만
                continue
            seen_sets.add(frozenset(S[pid]["conds"] + [c]))
            tid = f"{pid}+{c}"
            S[tid] = {"kind": "triple", "conds": S[pid]["conds"] + [c], "ko": f"{S[pid]['ko']} ∩ {COND_KO[c]}", "from": pid}

    # 교집합마다: 설정 72개의 픽(전 구간)과 성적
    res, books = {}, {}
    harm_full = {n: harmful(n, DEV0, DEV1) for n in (2, 3)}
    harm_fold = {(n, Y): harmful(n, DEV0, pd.Timestamp(f"{Y}-01-01")) for n in (2, 3) for Y in WF_YEARS}
    fold_G = {}
    n_cfg_total = 0

    def build(xid, minus=()):
        q, sc = qual_score(S[xid], C, SC, minus=minus)
        o = bk.order(q, sc)
        g = {}
        for (h, k, ab) in cfgs:
            g[(h, k, ab)] = bk.gather(bk.picks(o, k, ab), h)
        return q, sc, o, g

    for xid, sp in S.items():
        minus_full = tuple(harm_full[sp["need"]]) if sp.get("minus") else ()
        q, sc, o, G = build(xid, minus_full)
        n_cfg_total += len(cfgs)
        dev = {c: bk.stats(G[c], bk.wmask(DEV0, DEV1, c[0]), c[0]) for c in cfgs}
        fin_cfg = best_cfg(list(dev.items()))
        # 교집합별 워크포워드
        wf_sel, wf_g = {}, []
        for Y in WF_YEARS:
            y0, y1 = pd.Timestamp(f"{Y}-01-01"), pd.Timestamp(f"{Y + 1}-01-01")
            if sp.get("minus"):
                Gy = build(xid, tuple(harm_fold[(sp["need"], Y)]))[3]
                fold_G[(xid, Y)] = Gy                   # 전체 워크포워드도 그해 학습 자료로 정한 조건 빼기를 쓴다
            else:
                Gy = G
            tr = [(c, bk.stats(Gy[c], bk.wmask(DEV0, y0, c[0]), c[0])) for c in cfgs]
            c = best_cfg(tr)
            wf_sel[Y] = list(c) if c else None
            if c:
                g = Gy[c]
                m = bk.wmask(y0, y1, c[0], exit_before=DEV1)[g[0]]
                wf_g.append((g[0][m], g[1][m], g[2][m], g[3][m], c[0]))
        if wf_g:
            g = tuple(np.concatenate([x[i] for x in wf_g]) for i in range(4))
            hmax = max(x[4] for x in wf_g)
            wm = (d >= pd.Timestamp("2016-01-01")) & (d < DEV1)
            wf = bk.stats(g, wm, hmax, split=pd.Timestamp("2019-01-01"), full=True)
        else:
            wf = {"n": 0}
        # 개발 TOP k × 지평 격자(관망 없음)
        grid = {str(k): {str(h): [dev[(h, k, "none")].get("n"), dev[(h, k, "none")].get("hit_abs"), dev[(h, k, "none")].get("exc")]
                         for h in HORIZONS} for k in KS}
        row = {"id": xid, "kind": sp["kind"], "ko": sp["ko"], "conds": sp["conds"] + (sp.get("cset") and [f"{sp['need']}+"] or []),
               "minus": list(minus_full) if sp.get("minus") else None, "grid": grid, "wf_sel": wf_sel, "wf": wf,
               "qual_week": rnd(float(np.mean(q[(d >= DEV0) & (d < DEV1)].sum(axis=1))), 2),
               "qual_any": rnd(float(np.mean(q[(d >= DEV0) & (d < DEV1)].any(axis=1)) * 100), 1)}
        need_c = [c for c in (sp["conds"] + (sp.get("cset") or [])) if c in covers]
        row["cover_hold"] = min(covers[c]["hold"] or 0 for c in need_c) if need_c else None
        if fin_cfg:
            h, k, ab = fin_cfg
            row["final"] = {"h": h, "k": k, "ab": ab}
            row["dev"] = bk.stats(G[fin_cfg], bk.wmask(DEV0, DEV1, h), h, split=pd.Timestamp("2017-01-01"), full=True)
            row["hold"] = bk.stats(G[fin_cfg], bk.wmask(HOLD0, HOLD1, h), h, split=pd.Timestamp("2009-01-01"), full=True)
            row["ref"] = bk.stats(G[fin_cfg], bk.wmask(REF0, d.max() + pd.Timedelta(days=400), h), h, full=True)
            # 고원: 이웃 k 2개 · 이웃 h 2개(개발, 같은 관망)
            ki, hi = KS.index(k), HORIZONS.index(h)
            nb = [(h, KS[i], ab) for i in (ki - 1, ki + 1) if 0 <= i < len(KS)] + [(HORIZONS[i], k, ab) for i in (hi - 1, hi + 1) if 0 <= i < len(HORIZONS)]
            row["plateau"] = [{"h": c[0], "k": c[1], "hit_abs": dev[c].get("hit_abs"), "n": dev[c].get("n")} for c in nb]
            row["plateau_ok"] = sum(1 for c in nb if (dev[c].get("hit_abs") or 0) >= 55) >= 2
        else:
            row["final"] = None
            row["dev_best"] = max(({"h": c[0], "k": c[1], "ab": c[2], **s} for c, s in dev.items() if s.get("n", 0) >= 30),
                                  key=lambda x: (x["hit_abs"], x["exc"]), default=None)
        # 기준 설정 성적(제거 전후·유동성 비교용)
        h, k, ab = REF_CFG
        row["refcfg"] = {"dev": bk.stats(G[REF_CFG], bk.wmask(DEV0, DEV1, h), h), "hold": bk.stats(G[REF_CFG], bk.wmask(HOLD0, HOLD1, h), h)}
        res[xid] = row
        books[xid] = (q, sc, o, G)
        log(f"  [{mkt}] {xid:7s} 최종 {fin_cfg} · WF n={wf.get('n')} 적중 {wf.get('hit_abs')} 초과 {wf.get('exc')} · "
            f"숨긴 {row.get('hold', {}).get('hit_abs') if row.get('hold') else '—'}")

    # BH(최종 설정의 개발·숨긴 구간 초과수익 p)
    ids = list(res)
    for per in ("dev", "hold"):
        qs = bh([(res[i].get(per) or {}).get("p") for i in ids])
        for n_, i in enumerate(ids):
            if res[i].get(per) and n_ in qs:
                res[i][per]["q"] = rnd(qs[n_], 4)

    # 전체 워크포워드(모든 교집합·설정에서 해마다 하나)
    allwf, sel_all = [], {}
    for Y in WF_YEARS:
        y0, y1 = pd.Timestamp(f"{Y}-01-01"), pd.Timestamp(f"{Y + 1}-01-01")
        cands = []
        for xid, (q, sc, o, G) in books.items():
            if S[xid]["kind"] == "single":
                continue
            Gx = fold_G.get((xid, Y), G)
            for c in cfgs:
                cands.append(((xid,) + c, bk.stats(Gx[c], bk.wmask(DEV0, y0, c[0]), c[0])))
        b = best_cfg(cands)
        sel_all[Y] = list(b) if b else None
        if b:
            G = fold_G.get((b[0], Y), books[b[0]][3])[b[1:]]
            m = bk.wmask(y0, y1, b[1], exit_before=DEV1)[G[0]]
            allwf.append((G[0][m], G[1][m], G[2][m], G[3][m], b[1]))
    if allwf:
        g = tuple(np.concatenate([x[i] for x in allwf]) for i in range(4))
        wf_all = bk.stats(g, (d >= pd.Timestamp("2016-01-01")) & (d < DEV1), max(x[4] for x in allwf), split=pd.Timestamp("2019-01-01"), full=True)
    else:
        wf_all = {"n": 0}

    # 챔피언(2~4단계만) → 숨긴 구간 채택 시험
    why = {}
    champ = None
    for xid, r in res.items():
        if S[xid]["kind"] == "single":
            continue
        w = r["wf"]
        reasons = []
        if w.get("n", 0) < N_ELIG:
            reasons.append(f"워크포워드 픽 {w.get('n', 0)} < 50")
        if (w.get("hit_abs") or 0) < HIT_ELIG:
            reasons.append(f"워크포워드 절대 적중 {_nv(w.get('hit_abs'))}% < 60%")
        if (w.get("exc") or -1) <= 0:
            reasons.append(f"워크포워드 초과수익 {w.get('exc')}% ≤ 0")
        hv = w.get("halves") or [None, None]
        if not all(x is not None and x >= 55 for x in hv):
            reasons.append(f"2016~2018/2019~2020 {_nv(hv[0])}/{_nv(hv[1])}% (55% 미만 구간)")
        if not r.get("final"):
            reasons.append("개발 전체에서 적격 설정 없음")
        elif not r.get("plateau_ok"):
            reasons.append("고원 아님(이웃 설정 4개 중 55% 이상 2개 미만)")
        why[xid] = reasons
        if not reasons and (champ is None or w["exc"] > res[champ]["wf"]["exc"]):
            champ = xid
    adopt, adopt_why = False, []
    if champ:
        r = res[champ]
        hd = r.get("hold") or {}
        uses_l = any(c in ("L", "LT") for c in S[champ]["conds"] + (S[champ].get("cset") or []))
        if uses_l or (r.get("cover_hold") or 0) < 50:
            adopt_why.append(f"숨긴 구간 검증 불가(조건 자료 채움률 {r.get('cover_hold')}% 또는 유동성 조건)")
        else:
            if hd.get("n", 0) < N_ELIG:
                adopt_why.append(f"숨긴 구간 픽 {hd.get('n', 0)} < 50")
            if (hd.get("hit_abs") or 0) < HIT_ELIG:
                adopt_why.append(f"숨긴 구간 절대 적중 {_nv(hd.get('hit_abs'))}% < 60%")
            if (hd.get("hit_exc") or 0) < 50:
                adopt_why.append(f"숨긴 구간 초과 적중 {hd.get('hit_exc')}% < 50%")
            if (hd.get("exc") or -1) <= 0:
                adopt_why.append(f"숨긴 구간 초과수익 {hd.get('exc')}% ≤ 0")
            hv = hd.get("halves") or [None, None]
            if not all(x is not None and x >= 55 for x in hv):
                adopt_why.append(f"숨긴 구간 전반/후반 {_nv(hv[0])}/{_nv(hv[1])}% (55% 미만 구간)")
            if hd.get("p") is None or hd["p"] >= 0.025:
                adopt_why.append(f"단측 p {hd.get('p')} ≥ 0.025")
            adopt = not adopt_why
    # 유동성 개선·제거 전후(기준 설정)
    def rc(x, per="dev"):
        r = res.get(x)
        return (r or {}).get("refcfg", {}).get(per) if r else None
    liq = {}
    for a, b in (("T", "X7"), ("T", "X7b"), ("N2", "N2L"), ("N3", "N3L")):
        if a in res and b in res:
            liq[f"{a}→{b}"] = {"base": rc(a), "with": rc(b), "wf_base": res[a]["wf"], "wf_with": res[b]["wf"]}
    abl = {}
    for pid, cs in pairs.items():
        if pid in res:
            abl[pid] = {"both": rc(pid), **{f"only_{c}": rc(c) for c in cs if c in res}}
    for n in (2, 3):
        base = {"kind": "count", "conds": [], "cset": cset, "need": n}
        h, k, ab = REF_CFG
        loo = {}
        for c in cset:
            q2, sc2 = qual_score(base, C, SC, minus=(c,))
            loo[c] = bk.stats(bk.gather(bk.picks(bk.order(q2, sc2), k, ab), h), bk.wmask(DEV0, DEV1, h), h)
        abl[f"N{n}"] = {"base": rc(f"N{n}"), "without": loo, "harmful_full": harm_full[n],
                        "harmful_by_year": {str(Y): harm_fold[(n, Y)] for Y in WF_YEARS}}
    base_all = {}
    for per, (a, b) in {"hold": (HOLD0, HOLD1), "dev": (DEV0, DEV1), "ref": (REF0, d.max() + pd.Timedelta(days=400))}.items():
        base_all[per] = {}
        for h in HORIZONS:
            wm = bk.wmask(a, b, h)
            R = M["L"][h]["ret"][wm]
            E = M["L"][h]["exc"][wm]
            f = np.isfinite(R)
            base_all[per][str(h)] = {"n": int(f.sum()), "hit_abs": rnd(float((R[f] > 0).mean() * 100), 1) if f.sum() else None,
                                     "hit_exc": rnd(float((E[f] > 0).mean() * 100), 1) if f.sum() else None,
                                     "exc": rnd(float(E[f].mean() * 100), 2) if f.sum() else None}
    live = live_lists(M, bk, S, res, books, C, SC, champ, names, reps, tracked)
    return {"show": show_ids(S, res, champ), "conds": {c: COND_KO[c] for c in C}, "covers": covers, "n_themes": nthemes, "inter": res, "wf_all": {"sel": sel_all, "stats": wf_all},
            "champion": champ, "adopted": adopt, "adopt_why": adopt_why, "why": why, "liq_gain": liq, "ablation": abl,
            "triple_from": trip_from, "baseline_all": base_all, "n_configs": n_cfg_total, "live": live,
            "live_date": str(bk.d[-1].date()), "first_date": str(bk.d[0].date()), "n_weeks": int(bk.W)}

# ───────────────────────────── 실시간 TOP10 ─────────────────────────────
def show_ids(S, res, champ):
    """화면·전진 기록 묶음: 챔피언(있으면) + 교집합별 워크포워드 초과수익 상위(픽 30 이상) — 모두 합쳐 4개."""
    cands = [x for x in res if S[x]["kind"] != "single" and res[x]["wf"].get("n", 0) >= 30]
    cands.sort(key=lambda x: ((res[x]["wf"].get("exc") or -99), (res[x]["wf"].get("hit_abs") or 0)), reverse=True)
    return ([champ] if champ else []) + [x for x in cands if x != champ][:3]

def live_lists(M, bk, S, res, books, C, SC, champ, names, reps, tracked=None):
    """챔피언·상위 교집합(+ 전진 기록이 추적하는 묶음)의 최신 주 만족 테마 순위 10개와 '겹침 수 순위' TOP10 — 이유·위험 문장."""
    F = M["F"]
    w = bk.W - 1
    show = show_ids(S, res, champ)
    show += [x for x in (tracked or []) if x in books and x not in show]
    out = {}
    pct = lambda v: None if v is None or not np.isfinite(v) else int(round((v + 0.5) * 100))
    cset = S["N2"]["cset"]
    cnt_spec = {"kind": "count", "conds": [], "cset": cset, "need": 0}
    qn, scn = qual_score(cnt_spec, C, SC)
    on = bk.order(qn, scn)
    books = dict(books)
    books["_count"] = (qn, scn, on, None)
    for xid in show + ["_count"]:
        q, sc, o, G = books[xid]
        fc = res[xid].get("final") if xid in res else None
        rows = []
        order = [j for j in o["idx"][w] if np.isfinite(o["S"][w, j])][:10]
        if xid == "_count":
            order = [j for j in order if o["S"][w, j] >= 5]               # 조건이 하나도 안 맞는 테마는 뺀다(점수 = 맞은 개수×10 + 평균 백분위)
        prev = [j for j in o["idx"][w - 1] if np.isfinite(o["S"][w - 1, j])] if w > 0 else []
        for rank, j in enumerate(order, 1):
            k = M["keys"][j]
            why = []
            conds = (S[xid]["conds"] + [c for c in (S[xid].get("cset") or []) if C[c][w, j]]) if xid != "_count" else [c for c in cset if C[c][w, j]]
            for c in conds:
                v = SC.get(c)
                vv = pct(v[w, j]) if v is not None else None
                if c == "NP":
                    why.append(f"{COND_KO[c]} — 최근 60거래일 벤치마크 대비 {math.expm1(F['T_rs60'][w, j]) * 100:+.1f}%")
                elif c == "L":
                    why.append("유동성 확대 국면(시장 전체)")
                elif c in ("EA", "EI"):
                    why.append(f"{COND_KO[c]} — 실물경제 점수 13주 변화 {F['E_acc'][w, j]:+.2f}")
                elif c == "UP":
                    why.append(f"최근 20거래일 벤치마크 대비 {math.expm1(F['T_rs20'][w, j]) * 100:+.1f}%")
                elif c == "COOL":
                    why.append("과열 아님(20일 상대강도·200일선 거리 상위 10% 밖)")
                elif c == "DIV":
                    why.append("실물경제 순위가 주가 순위보다 높음")
                else:
                    why.append(f"{COND_KO[c]} 상위 {100 - vv}%" if vv is not None else COND_KO[c])
            risk = []
            if (np.isfinite(F["T_rs20"][w, j]) and LR.pct_rank_rows(F["T_rs20"][w:w + 1])[0, j] >= HOT):
                risk.append("최근 20일 급등(과열 주의)")
            if np.isfinite(F["T_dd"][w, j]) and F["T_dd"][w, j] <= -0.3:
                risk.append(f"52주 고점 대비 {F['T_dd'][w, j] * 100:.0f}%")
            hv = F["T_hv"][w]
            if np.isfinite(hv[j]) and np.nanquantile(hv, 0.9) <= hv[j]:
                risk.append("테마 변동성 상위 10%")
            el = M.get("eco_latest")
            if el is not None and el[w, j] is not None and any(c in ("ES", "EA", "EI", "XP", "HI", "CX", "DM", "DIV") for c in conds):
                age = (bk.d[w] - pd.Timestamp(el[w, j])).days
                if age > 120:
                    risk.append(f"실물경제 자료 {age}일 묵음")
            pk = None
            if fc:
                P = bk.picks(o, fc["k"], fc["ab"])
                pk = bool(j in P[w])
            row = {"rank": rank, "key": k, "name": names.get(k, k), "reps": (reps.get(k) or [])[:3],
                   "score": rnd(float(o["S"][w, j]), 3), "prev": (prev.index(j) + 1) if j in prev else None,
                   "why": why, "risk": risk, "pick": pk}
            if xid == "_count":
                row["n_cond"] = len(conds)
                row["conds"] = conds
            rows.append(row)
        if xid == "_count":
            out[xid] = {"ko": f"겹침 수 순위({'·'.join(COND_KO[c] for c in cset)} 중 몇 개가 맞나)", "kind": "count_rank", "final": None,
                        "adopted": False, "champion": False, "rows": rows, "n_qual": int((o["S"][w] >= 5).sum()), "cset": cset}
        else:
            out[xid] = {"ko": S[xid]["ko"], "kind": S[xid]["kind"], "final": fc, "adopted": bool(xid == champ and res[xid].get("adopted")),
                        "champion": xid == champ, "rows": rows, "n_qual": int(o["cnt"][w]), "tracked": xid in (tracked or [])}
    return out

# ───────────────────────────── 전진 기록 ─────────────────────────────
def forward_update(path_in, result, ctx):
    """주 마지막 거래일 신호만 덧붙인다(이미 있는 줄은 고치지 않는다). 청산일이 지나면 결과를 한 번 채운다."""
    try:
        Fw = json.load(open(path_in))
    except Exception:
        Fw = {"note": "교집합 v2 주간 픽 전진 기록(2026-12-16~). 줄은 덧붙이기만 하고, 청산일이 지나면 결과만 한 번 채운다. 원장 아님.",
              "entries": []}
    ents = Fw.setdefault("entries", [])
    trk = Fw.setdefault("tracked", {})
    for m in ctx:                                          # 추적 묶음은 첫 실제 실행에서 한 번 정하고 바꾸지 않는다
        if m not in trk and (result["markets"].get(m) or {}).get("show") is not None:
            trk[m] = result["markets"][m]["show"]
    have = {(e["mkt"], e["id"], e["signal"]) for e in ents}
    now = ED.now_et().strftime("%Y-%m-%d %H:%M ET")
    added = 0
    for m, c in ctx.items():
        R = result["markets"].get(m) or {}
        if not c["week_end"]:
            R["forward_note"] = f"{c['live_date'].date()}은 그 주 마지막 거래일이 아니라 전진 기록에 넣지 않았어요."
            continue
        for xid, L in (R.get("live") or {}).items():
            fc = L.get("final")
            if not fc or xid not in trk.get(m, []):
                continue
            key = (m, xid, str(c["live_date"].date()))
            if key in have:
                continue
            picks = [r["key"] for r in L["rows"] if r.get("pick")]
            ents.append({"mkt": m, "id": xid, "signal": str(c["live_date"].date()), "h": fc["h"], "k": fc["k"], "ab": fc["ab"],
                         "picks": picks, "champion": L.get("champion"), "logged_et": now})
            added += 1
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
        cost = COST[e["mkt"]]
        Bc = B.reindex(cal).ffill()
        rb = float(Bc[d1] / Bc[d0] - 1)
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
        s = summ.setdefault(f"{e['mkt']}:{e['id']}", {"n": 0, "win": 0, "win_exc": 0, "exc_sum": 0.0, "weeks": 0})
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
    Fw["summary"] = summ
    Fw["updated_et"] = now
    log(f"전진 기록: 추가 {added} · 채점 {scored} · 전체 {len(ents)}")
    return Fw

# ───────────────────────────── 실행 ─────────────────────────────
def synth_liquidity(index):
    """--synthetic 배관 점검용(결과 의미 없음, 커밋 금지)."""
    rng = np.random.default_rng(7)
    nl = pd.Series(5000 + np.cumsum(rng.normal(0, 8, len(index))), index=index)
    sig = pd.DataFrame(index=index)
    sig["nl"] = nl
    d20 = nl.diff(20)
    sig["nl_z20"] = LQR.zroll(d20)
    sig["nl_z60"] = LQR.zroll(nl.diff(60))
    sig["reg"] = np.where((sig["nl_z20"] >= 0.5) & (nl.diff(60) > 0), 1, np.where((sig["nl_z20"] <= -0.5) & (nl.diff(60) < 0), -1, 0)).astype(float)
    sig.loc[sig["nl_z20"].isna(), "reg"] = np.nan
    sig["d20"] = d20
    sig["res"] = 3000 + np.cumsum(rng.normal(0, 5, len(index)))
    sig["res_z"] = LQR.zroll(sig["res"].diff(20))
    sig["m2_z"] = LQR.zroll(pd.Series(rng.normal(0, 1, len(index)), index=index).rolling(63).mean())
    sig["spread"] = rng.normal(2, 1, len(index))
    sig["fund_z"] = LQR.zroll(sig["spread"])
    return sig

def summarize(res):
    out = {}
    for m, R in (res.get("markets") or {}).items():
        if not isinstance(R, dict) or "inter" not in R:
            out[m] = {"status": (R or {}).get("status", "결과 없음")}
            continue
        I = R["inter"]
        ranked = sorted([x for x in I if I[x]["kind"] != "single" and I[x]["wf"].get("n", 0) >= 30],
                        key=lambda x: ((I[x]["wf"].get("hit_abs") or 0), (I[x]["wf"].get("exc") or -99)), reverse=True)
        best = []
        for x in ranked[:5]:
            r = I[x]
            best.append({"id": x, "ko": r["ko"], "final": r.get("final"), "wf": {k: r["wf"].get(k) for k in ("n", "hit_abs", "hit_exc", "exc", "pf", "mdd", "halves", "ci", "freq")},
                         "hold": {k: (r.get("hold") or {}).get(k) for k in ("n", "hit_abs", "exc", "halves")} if r.get("hold") else None,
                         "why": R["why"].get(x, [])})
        out[m] = {"champion": R["champion"], "adopted": R["adopted"], "adopt_why": R["adopt_why"], "best": best,
                  "wf_all": {k: R["wf_all"]["stats"].get(k) for k in ("n", "hit_abs", "hit_exc", "exc", "pf", "mdd", "halves")},
                  "n_configs": R["n_configs"], "n_inter": len(I)}
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=".")
    ap.add_argument("--out", default=None)
    ap.add_argument("--forward-out", default=None)
    ap.add_argument("--synthetic", action="store_true", help="합성 자료로 배관만 점검(결과는 의미 없음, 커밋 금지)")
    ap.add_argument("--markets", default="us,kr")
    a = ap.parse_args()
    repo = os.path.abspath(a.repo)
    out_path = a.out or os.path.join(repo, "backtest", "lead-intersect.json")
    fwd_in = os.path.join(repo, "backtest", "lead-intersect-forward.json")
    fwd_out = a.forward_out or fwd_in
    synth = a.synthetic
    t0 = time.time()
    LR.SAMPLE_START = INDEX_SINCE                  # 테마 지수(ETF 상장 기준)와 주간 표본 시작 — 2003~2004는 준비 기간(평가 제외)
    LR.FIXED["LIQ_F"] = [("L_nlx", 1), ("L_regm", 1), ("L_resx", 1)]
    LR.FIXED_MIN["LIQ_F"] = 2
    today = str(ED.now_et().date())
    tmp = os.path.join(os.environ.get("RUNNER_TEMP", "/tmp"), "lead-intersect")
    os.makedirs(tmp, exist_ok=True)
    if synth:
        sig, lstatus = synth_liquidity(pd.bdate_range("2009-01-01", today)), {"synthetic": True}
    else:
        sig, lstatus, _ = LQR.liquidity_panel(repo)
        if sig is None:
            log("유동성 핵심 자료 실패 — 유동성 조건 없이 계속(L·LT 조건은 비어 있게 된다):", lstatus)
    reps, _ = ED.theme_reps(repo)
    kr_groups = ED.kr_universe(repo)
    us_groups = {t["key"]: {"name": t["name"], "etf": t["etf"], "stocks": t["stocks"]} for t in ED.THEMES}
    kr_use = {f"kr:{c}": {"name": c, "etf": [], "stocks": v} for c, v in kr_groups.items() if len(v) >= 2}
    names = {k: g["name"] for k, g in {**us_groups, **kr_use}.items()}
    kreps = {k: g["stocks"][:3] for k, g in kr_use.items()}
    mk = [m.strip() for m in a.markets.split(",") if m.strip()]
    us_t = sorted({x for g in us_groups.values() for x in g["etf"] + g["stocks"]} | set(LR.VOLIDX) | {"SPY", "QQQ"})
    kr_t = sorted({x for g in kr_use.values() for x in g["stocks"]} | {"069500.KS"})
    sess = pd.bdate_range(START_PX, today)
    log(f"가격 받기: 미장 {len(us_t)} · 국장 {len(kr_t)}종목 ({START_PX[:4]}~)")
    px_us = OX.fetch_prices(us_t, START_PX, synthetic=synth, sess=sess)
    px_kr = OX.fetch_prices(kr_t, START_PX, synthetic=synth, sess=sess) if "kr" in mk else {}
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
    pit, Z, lag_of, lag_rows, chk = None, None, {}, [], {}
    try:
        Z, lag_of, lag_rows, chk = LR.econ_inputs(repo, tmp, today, synth)
        pit = LR.EconPIT(Z, lag_of)
    except Exception as e:
        log("  실물경제 실패:", e)
        chk = {"error": str(e)[:200]}
    result = {"meta": {"generated_et": ED.now_et().strftime("%Y-%m-%d %H:%M ET"), "prereg_version": PREREG_VER, "prereg_doc": PREREG_DOC,
                       "synthetic": synth, "periods": {"hold": ["2005-01-01", "2011-12-31"], "dev": ["2012-01-01", "2020-12-31"],
                                                       "wf_years": WF_YEARS, "ref_start": "2021-01-01", "forward_start": "2026-12-16"},
                       "horizons": HORIZONS, "ks": KS, "abstain": ABST, "q_abstain": QAB, "cost_pct": {m: COST[m] * 100 for m in COST},
                       "ref_cfg": {"h": REF_CFG[0], "k": REF_CFG[1], "ab": REF_CFG[2]}, "start_px": START_PX, "index_since": str(INDEX_SINCE.date()),
                       "missing_prices": miss[:60], "liq_status": lstatus},
              "prereg": PREREG, "names": {"cond": COND_KO, "kind": KIND_KO},
              "data": {"econ_lags": lag_rows, "econ_check": chk}, "markets": {}}
    ctx = {}
    tracked = (ED.jload(fwd_in, {}) or {}).get("tracked", {})
    for m in mk:
        try:
            if m == "us":
                C, V, groups, ivd = Cus, Vus, us_groups, ivs
                live = Cus[LR.BENCH["us"]].dropna().index[-1]
                sigc = LQR.to_cal(sig, Cus[LR.BENCH["us"]].dropna().index) if sig is not None else None
            else:
                if Ckr is None or LR.BENCH["kr"] not in Ckr:
                    result["markets"]["kr"] = {"status": "국장 가격 없음"}
                    continue
                C, V, groups = Ckr, Vkr, kr_use
                kcal = Ckr[LR.BENCH["kr"]].dropna().index
                ivd = {}
                for n_, s_ in ivs.items():                 # 한국 날짜보다 '앞선' 미국 거래일 값
                    sh = s_.copy()
                    sh.index = sh.index + pd.Timedelta(days=1)
                    ivd[n_] = sh.reindex(sh.index.union(kcal)).ffill().reindex(kcal)
                if "SPY" in Cus and "^VIX" in ivs:
                    rv = np.log(Cus["SPY"].dropna()).diff().rolling(20, min_periods=15).std() * math.sqrt(252) * 100
                    vrp = (ivs["^VIX"] - rv.reindex(ivs["^VIX"].index)).dropna()
                    vrp.index = vrp.index + pd.Timedelta(days=1)
                    ivd["_US_VRP"] = vrp.reindex(vrp.index.union(kcal)).ffill().reindex(kcal)
                live = kcal[-1]
                sigc = LQR.to_cal(sig, kcal, shift_days=1) if sig is not None else None
            gp = None
            if gpr is not None:
                gp = gpr.copy()
                if m == "kr":
                    gp.index = gp.index + pd.Timedelta(days=1)
            M = LR.build_market(m, C, V, groups, ivd, gp, pit if m == "us" else None, live)
            B = C[LR.BENCH[m]].dropna()
            if sigc is not None:
                LQR.add_liquidity(M, B, sigc)
            X = LR.transformed(M)
            for f in ("L_nlx", "L_regm", "L_resx"):
                if f in M["F"]:
                    X[f] = LR.pct_rank_rows(M["F"][f])
            E4, ecov = ({}, {})
            if m == "us" and Z is not None:
                E4, ecov = econ_subscores(Z, lag_of, M)
                log(f"  [us] 실물경제 하위 점수 지표 수: {ecov}")
            R_ = research_market(M, X, E4, names, reps if m == "us" else kreps, tracked.get(m))
            R_["econ_sub_n"] = ecov
            result["markets"][m] = R_
            ctx[m] = {"live_date": live, "cal": M["cal"], "P": M["P"], "B": B,
                      "week_end": LQR.week_last_session(live, "XNYS" if m == "us" else "XKRX")}
            log(f"[{m}] 완료 · {time.time() - t0:.0f}s")
        except Exception as e:
            import traceback
            traceback.print_exc()
            result["markets"][m] = {"status": f"실패: {str(e)[:200]}"}
    result["summary"] = summarize(result)
    if not synth:
        Fw = forward_update(fwd_in, result, ctx)
        result["forward"] = {"summary": Fw.get("summary"), "n": len(Fw.get("entries", [])), "updated_et": Fw.get("updated_et")}
        ED.jsave(fwd_out, ED.clean(Fw))
    ED.jsave(out_path, ED.clean(result))
    log(f"저장 {out_path} · {os.path.getsize(out_path) / 1024:.0f}KB · {time.time() - t0:.0f}s")
    log(json.dumps(ED.clean(result["summary"]), ensure_ascii=False)[:4000])

if __name__ == "__main__":
    main()
