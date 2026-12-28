#!/usr/bin/env python3
"""스윙 모의투자 로봇 연구 ③ 체결·비용·계좌·판정(읽기 전용).

기준: docs/2026-12-27-swing-robot-prereg.md (결과를 보기 전에 커밋). rb-build.py가 만든 매매표(trades.pkl)만 읽는다.
사용: python tools/rb-sim.py --data /tmp/lab-data                  ①~④ 판정 + 계좌 모의
      python tools/rb-sim.py --data ... --final '{"ch":[],"ent":[],"J":[]}'   F1·F2 — ①~④를 넘은 것만, 한 번만
시험: tools/rb-selftest.py
"""
import argparse
import base64
import gzip
import hashlib
import json
import math
import os
import pickle
import sys
import time
from multiprocessing import Pool

import numpy as np
import pandas as pd

N7, KMAX, SUB = 7, 14, .001                         # 최대 보유 7일 · 표의 길이 · 지정가는 0.1% 넘게 지나야 체결
BASE = ["H3", "H5", "H7"]
ROBOT = ["G", "D", "O", "P5", "Pv", "S5", "Sv", "B2", "Bc", "M1", "M2"]
NAME = {"H3": "3일 보유", "H5": "5일 보유", "H7": "7일 보유", "G": "등급 꺼지면 청산", "D": "위험 신호 청산", "O": "과열이면 절반 매도", "P5": "+5% 절반 익절", "Pv": "변동폭 절반 익절",
        "S5": "−5% 손절", "Sv": "변동폭 손절", "B2": "분할매수(−3%)", "Bc": "분할매수(오르면)", "M1": "분할+익절+위험청산", "M2": "+5% 익절·−5% 손절", "L": "신호 변화 청산"}
NEAR = {"P5": [("P5", .04), ("P5", .06)], "S5": [("S5", .04), ("S5", .06)], "Pv": [("Pv", .75), ("Pv", 1.25)], "Sv": [("Sv", 1.25), ("Sv", 1.75)], "B2": [("B2", .02), ("B2", .04)]}
ENT = {"E0": "강한매수 전부", "E1": "적중률 높은 종목", "E2": "교차 2개 이상", "E3": "둘 다"}
WHY = {1: "보유 기간 끝", 2: "신호 변화", 3: "손절", 4: "매도 지연"}


# ── 통계 ────────────────────────────────────────────────────────────────
def tp(t, df):
    """t분포 양쪽 p값(불완전 베타 함수의 연분수)."""
    if not np.isfinite(t) or df < 1: return 1.
    x = df / (df + t * t); a, b = df / 2, .5
    if x >= 1: return 1.
    def cf(a, b, x):
        c, d = 1., 1 / max(1e-300, 1 - (a + b) * x / (a + 1)); h = d
        for m in range(1, 400):
            q = m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)); d = 1 / (1 + q * d); c = 1 + q / c; h *= d * c
            q = -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1)); d = 1 / (1 + q * d); c = 1 + q / c; z = d * c; h *= z
            if abs(z - 1) < 1e-12: break
        return h
    lb = math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b) + a * math.log(x) + b * math.log(1 - x)
    return math.exp(lb) * cf(a, b, x) / a if x < (a + 1) / (a + b + 2) else 1 - math.exp(lb) * cf(b, a, 1 - x) / b


def clus(x, mo):
    """달 단위로 묶은 평균의 t검정 → (건수, 평균, p)."""
    ok = np.isfinite(x); x, mo = x[ok], mo[ok]; n = len(x)
    if n < 2: return n, float(x.mean()) if n else np.nan, 1.
    m = x.mean(); _, c = np.unique(mo, return_inverse=True); s = np.bincount(c, x - m); M = len(s)
    if M < 3: return n, m, 1.
    se = math.sqrt((s ** 2).sum()) / n * math.sqrt(M / (M - 1)); return n, m, tp(m / se, M - 1) if se > 0 else 1.


def two(x, g, mo):
    """두 무리의 평균 차이(달 단위 묶음) → (건수, 차이, p)."""
    ok = np.isfinite(x); x, g, mo = x[ok], g[ok], mo[ok]; n1, n0 = int(g.sum()), int((~g).sum())
    if n1 < 2 or n0 < 2: return n1, np.nan, 1.
    a, b = x[g].mean(), x[~g].mean(); u = np.where(g, (x - a) / n1, -(x - b) / n0); _, c = np.unique(mo, return_inverse=True); s = np.bincount(c, u); M = len(s)
    if M < 3: return n1, a - b, 1.
    se = math.sqrt((s ** 2).sum() * M / (M - 1)); return n1, a - b, tp((a - b) / se, M - 1)


def pf(x):
    x = x[np.isfinite(x)]; l = -x[x < 0].sum(); return float(x[x > 0].sum() / l) if l > 0 else np.nan


# ── 자료 ────────────────────────────────────────────────────────────────
def ticks(p, kosdaq, day):
    new = day >= 20230125; b = np.array([2e3, 5e3, 2e4, 5e4, 2e5, 5e5]); v = np.array([1, 5, 10, 50, 100, 500, 1000.])
    ob = np.array([1e3, 5e3, 1e4, 5e4, 1e5, 5e5]); t_new = v[np.searchsorted(b, p, side="right")]; t_old = v[np.searchsorted(ob, p, side="right")]
    return np.where(new, t_new, np.where(kosdaq, np.minimum(t_old, 100), t_old))


class Data:
    def __init__(s, T, keep=None):
        s.raw = T; E, A = T["E"], T["A"]
        if keep is not None: E, A = E[keep].reset_index(drop=True), A[keep]
        ix = {k: i for i, k in enumerate(T["cols"])}; s.E, s.A, s.n = E, A, len(E); g = lambda k: A[:, :, ix[k]]; s.g = g
        s.day, s.O, s.H, s.L, s.C, s.V = (g(k) for k in ("day", "O", "H", "L", "C", "V")); s.kr = (E["m"] == "KR").to_numpy(); s.mo = E["d"].str[:7].str.replace("-", "").astype(int).to_numpy(); s.yr = E["d"].str[:4].astype(int).to_numpy()
        kd = E["kind"].to_numpy(); etf = kd != "주식"; pc = np.c_[np.full(s.n, np.nan), s.C[:, :-1]]
        lim = np.where(s.kr[:, None], np.where(s.day >= 20150615, .295, .145) * np.where(kd == "레버리지", 2, 1)[:, None], 99.)
        with np.errstate(invalid="ignore"):
            tr = (s.V > 0) & (s.O > 0); s.buy = tr & ~(s.O >= pc * (1 + lim)); s.so = tr & ~(s.O <= pc * (1 - lim)); s.sc = tr & ~(s.C <= pc * (1 - lim))
        s.last = np.where(np.isfinite(s.C), np.arange(KMAX), 0).max(1); s.ok = s.buy[:, 1] & (s.last >= N7); s.miss = ~s.buy[:, 1] & (s.last >= N7); s.open = s.last < N7
        # 비용(§4)
        sz = E["size"].to_numpy(); px = s.O[:, 1] * E["mult"].to_numpy(float); small = (~etf) & ~np.isin(sz, ["대형", "중형"])
        kq = E["t"].str.endswith(".KQ").to_numpy(); p0 = np.where(np.isfinite(px) & (px > 0), px, 1000); tk = np.where(etf & s.kr, 5., ticks(p0, kq, np.nan_to_num(s.day[:, 1]))) / p0
        us = np.select([kd == "레버리지", etf, sz == "대형", sz == "중형", sz == "소형"], [.0004, .0002, .0003, .0005, .0015], .0010)
        s.slip = np.where(s.kr, np.maximum(tk, .0005) + np.where(small, .001, 0), us); s.com = np.where(s.kr, .000186, .001)
        d = s.day; t = np.select([d >= 20260101, d >= 20250101, d >= 20240101, d >= 20230101, d >= 20210101, d >= 20190603], [.002, .0015, .0018, .002, .0023, .0025], .003)
        s.tax = np.where(s.kr[:, None], np.where(etf[:, None], 0, t), .0000206); s.px = px
        # 상태와 진입 조건
        x = (g("tier")[:, 0] == 3).astype(int) + (g("up")[:, 0] > 0) + (g("cdl")[:, 0] > 0) + E["two"].to_numpy(bool); s.x = x
        e1 = (E["nh"].to_numpy() >= 10) & (np.nan_to_num(E["hr"].to_numpy(float)) >= .6); e2 = (x >= 2) & (g("red")[:, 0] == 0) & (g("org")[:, 0] == 0)
        s.ent = {"E0": np.ones(s.n, bool), "E1": e1, "E2": e2, "E3": e1 & e2}; s.score = np.where(E["path"] == "반등", g("rs")[:, 0], g("ps")[:, 0])
        seen = E["seen"].to_numpy(bool); a, b = (s.yr >= 2016) & (s.yr <= 2021), s.yr >= 2022
        if T.get("fresh"): s.part = {"F1": b & ~E["cand"].to_numpy(bool), "F2": s.yr <= 2015}
        else: s.part = {"①": seen & a, "②": ~seen & a, "③": seen & b, "④": ~seen & b}
        s.mk = {"합": np.ones(s.n, bool), "KR": s.kr, "US": ~s.kr}; s.cond = conds(s)


def conds(s):
    """§6 매수 뒤 신호 변화 26가지 — 보유 k일째 종가까지의 값만(k=0은 신호일)."""
    g = s.g; P = np.where((s.E["path"] == "반등").to_numpy()[:, None], g("rs"), g("ps")); gr = g("grade"); C, O = s.C, s.O; pv = lambda a: np.c_[np.full(s.n, np.nan), a[:, :-1]]
    up = (g("up") + g("cdl")) > 0; dn, ri = C < pv(C), C > pv(C); vr, rsi, bb = g("vol_ratio"), g("rsi"), g("bb_pos"); sh = g("shape"); z = lambda a: a[:, :1]
    with np.errstate(invalid="ignore"):
        q = {"등급|강한매수 유지": gr == 5, "등급|매수관심으로 낮아짐": gr == 4, "등급|중립으로 꺼짐": gr <= 3, "등급|점수 1 이상 하락": P <= z(P) - 1, "등급|점수 1 이상 상승": P >= z(P) + 1,
             "교차|상승 신호 새로 뜸": up & ~np.c_[np.zeros(s.n, bool), up[:, :-1]], "교차|진입일 상승 신호 사라짐": z(up) & ~up, "교차|위험 신호 뜸": g("red") > 0, "교차|과열 신호 뜸": g("org") > 0,
             "캔들|하락형": sh == 3, "캔들|상승형": sh == 1, "캔들|주의형": sh == 2, "거래량|1.5배 이상 하락": (vr >= 1.5) & dn, "거래량|1.5배 이상 상승": (vr >= 1.5) & ri, "거래량|0.7배 미만": vr < .7,
             "RSI|하루 3 이상 하락": rsi - pv(rsi) <= -3, "RSI|하루 3 이상 상승": rsi - pv(rsi) >= 3, "RSI|70 이상": rsi >= 70, "RSI|50 회복": (rsi >= 50) & (pv(rsi) < 50),
             "볼밴|하단 아래": bb < 0, "볼밴|하단 밖에서 복귀": (bb >= 0) & (pv(bb) < 0), "볼밴|상단 밖": bb > 100, "볼밴|낮아지고 50 아래": (bb < pv(bb)) & (bb < 50),
             "가격|5일선 아래": C < g("ma5"), "가격|신호일 저가 이탈": C < z(s.L), "가격|신호일 고가 돌파": C > z(s.H)}
    return {k: np.asarray(v, bool) & np.isfinite(C) for k, v in q.items()}


# ── 체결 ────────────────────────────────────────────────────────────────
def spec(s, r, v=None):
    c = s.cond; sd = s.E["sd60"].to_numpy(float) * math.sqrt(5); n = s.n; D = c["교차|위험 신호 뜸"] | (c["캔들|하락형"] & c["거래량|1.5배 이상 하락"]); o = {"hold": N7}
    if r in BASE: o["hold"] = int(r[1])
    if r == "G": o["out"] = c["등급|중립으로 꺼짐"]
    if r in ("D", "M1"): o["out"] = D
    if r == "O": o["half"] = c["RSI|70 이상"] | c["볼밴|상단 밖"] | c["교차|과열 신호 뜸"]
    if r in ("P5", "M1", "M2"): o["tp"] = np.full(n, v or .05)
    if r == "Pv": o["tp"] = (v or 1.) * sd
    if r in ("S5", "M2"): o["sl"] = np.full(n, v or .05)
    if r == "Sv": o["sl"] = (v or 1.5) * sd
    if r in ("B2", "M1"): o["dip"] = (v if r == "B2" and v else .03)
    if r == "Bc": o["add"] = True
    if r == "L": o["out"], o["half"] = s.L_out, s.L_half
    return o


def make_L(s, keys):
    """§6에서 ①~④를 넘은 변화만으로 만드는 로봇. 이익 중 칸 = 절반 매도, 전체·손실 중 칸 = 청산."""
    s.L_out, s.L_half = np.zeros((s.n, KMAX), bool), np.zeros((s.n, KMAX), bool)
    for name, k, sn, mk in keys:
        with np.errstate(invalid="ignore"): st = np.ones(s.n, bool) if sn == "전체" else s.C[:, k] > s.O[:, 1] if sn == "이익 중" else s.C[:, k] < s.O[:, 1]
        (s.L_half if sn == "이익 중" else s.L_out)[:, k] |= s.cond[name][:, k] & st & s.mk[mk]


def simulate(s, o):
    """모든 매매를 한꺼번에 하루씩 진행. 하루 순서 = 시가(신호 매도·추가 매수) → 장중(손절 → 지정가 매수 → 지정가 익절) → 종가(기간 끝)."""
    n = s.n; hold = o["hold"]; no = np.zeros((n, KMAX), bool); out, half = o.get("out", no), o.get("half", no); tp_, sl = o.get("tp"), o.get("sl"); dip, add = o.get("dip"), o.get("add")
    p1 = s.O[:, 1]; live = s.ok.copy(); fr = np.where(live, .5 if (dip or add) else 1., 0.); f = {"f1": fr, "k2": np.zeros(n, int), "p2": np.full(n, np.nan), "ks": np.zeros(n, int), "ps": np.full(n, np.nan), "kx": np.zeros(n, int), "px": np.full(n, np.nan), "why": np.zeros(n, int), "stop": np.zeros(n, bool)}
    pend, ph, late = np.zeros(n, bool), np.zeros(n, bool), np.zeros(n, bool); hi, lo = p1.copy(), p1.copy()
    def close(m, k, px, why):
        f["kx"][m] = k; f["px"][m] = px[m]; f["why"][m] = why if np.isscalar(why) else why[m]; live[m] = False
    with np.errstate(invalid="ignore"):
        for k in range(1, KMAX):
            Ok, Hk, Lk, Ck = s.O[:, k], s.H[:, k], s.L[:, k], s.C[:, k]
            if k > 1:                               # 시가
                w = live & (Ok > 0); hi[w] = np.maximum(hi, Ok)[w]; lo[w] = np.minimum(lo, Ok)[w]
                m = live & pend & s.so[:, k]; close(m, k, Ok, np.where(late, 4, 2))
                m = live & ph & s.so[:, k] & (f["ks"] == 0); f["ks"][m] = k; f["ps"][m] = Ok[m]; ph[m] = False
                if add and k == 2: m = live & ~pend & s.buy[:, 2] & (s.C[:, 1] > p1); f["k2"][m] = 2; f["p2"][m] = Ok[m]
            tr = live & ~pend & (s.V[:, k] > 0); used = np.zeros(n, bool)
            if sl is not None:                      # 손절 먼저
                st = p1 * (1 - sl); m = tr & (Lk <= st); g = m & s.so[:, k] if k > 1 else m
                px = np.minimum(Ok, st); lo[g] = np.minimum(lo, px)[g]; f["stop"][g] = True; close(g, k, px, 3); pend[m & ~g] = True; late[m & ~g] = True; tr &= ~m
            if dip and k <= 3:
                q = p1 * (1 - dip); m = tr & (f["k2"] == 0) & (f["ks"] == 0) & (Lk < q * (1 - SUB)); f["k2"][m] = k; f["p2"][m] = np.minimum(Ok, q)[m]; used = m
            if tp_ is not None:
                q = p1 * (1 + tp_); m = tr & ~used & (f["ks"] == 0) & (Hk > q * (1 + SUB)); f["ks"][m] = k; f["ps"][m] = (np.maximum(Ok, q) if k > 1 else q)[m]
            w = live & np.isfinite(Hk); hi[w] = np.maximum(hi, Hk)[w]; lo[w] = np.minimum(lo, Lk)[w]
            if k == hold: m = live & s.sc[:, k] & ~pend; close(m, k, Ck, 1); late |= live & ~pend; pend |= live
            elif k < hold: pend |= live & out[:, k]; ph |= live & half[:, k] & (f["ks"] == 0)
            m = live & (s.last == k); close(m, k, Ck, 4)       # 자료 끝까지 못 판 경우 마지막 종가
    f["k2"][~s.ok] = 0; f["mfe"] = np.where(s.ok, hi / p1 - 1, np.nan); f["mae"] = np.where(s.ok, lo / p1 - 1, np.nan); return f


def ret(s, f, mul=1.):
    """배정한 돈 전체 기준 수익률. mul = 슬리피지 배수, 0이면 모든 비용 0. 손절은 슬리피지를 한 번 더 뺀다."""
    z = 0. if mul == 0 else 1.; cb = (s.com + s.slip * mul) * z; r = np.arange(s.n); cs = lambda k: (s.com + s.slip * mul + s.tax[r, k]) * z
    a = f["f1"]; b = np.where(f["k2"] > 0, .5, 0.); u = a / (s.O[:, 1] * (1 + cb)) + np.where(b > 0, b / (np.where(b > 0, f["p2"], 1) * (1 + cb)), 0); h = f["ks"] > 0
    v = np.where(h, .5 * np.where(h, f["ps"], 0) * (1 - cs(f["ks"])) + .5 * f["px"] * (1 - cs(f["kx"])), f["px"] * (1 - cs(f["kx"]))); v = v - np.where(f["stop"], np.where(h, .5, 1.) * f["px"] * s.slip * mul * z, 0)
    return np.where(s.ok, u * v - a - b, np.nan)


# ── 계좌 ────────────────────────────────────────────────────────────────
def h01(x): return int(hashlib.sha1(x.encode()).hexdigest()[:12], 16) / 16 ** 12


def account(s, f, sel, idx, y0, y1, order=None, log=False):
    """실제 돈으로 한 계좌를 굴린다(§9). sel = 한 시장 안의 진입 조건. idx = 지수 {날짜: (시가, 종가)}."""
    kr = bool(s.kr[sel][0]) if sel.any() else True; cash0 = 1e7 if kr else 1e4; cash, pend, eq = cash0, 0., cash0; cal = [d for d in sorted(idx) if f"{y0}" <= d[:4] <= f"{y1}"]; ci = [int(d.replace("-", "")) for d in cal]
    I = np.where(sel & s.ok & (s.yr >= y0) & (s.yr <= y1))[0]; d1 = s.day[I, 1].astype(int); T = s.E["t"].to_numpy(); by = {}
    if order is None: pr = np.lexsort((np.array([h01(T[i] + s.E["d"].iat[i]) for i in I]), -s.score[I], -s.x[I]))      # 교차 개수 → 점수 → 정해 둔 해시
    else: pr = np.argsort(order[I], kind="stable")
    for j in pr: by.setdefault(d1[j], []).append(I[j])
    cb, mult = s.com + s.slip, s.E["mult"].to_numpy(float); pos, E_, X_, L_ = {}, [], [], []; miss = {"자리": 0, "보유 중": 0, "한 주 미만": 0}; ry, net_y = [], {}
    def step(p, t, D):                               # 들고 있는 종목의 하루(k일째) 처리
        nonlocal cash, pend
        i, k = p[0], p[6]; p[6] += 1
        if f["k2"][i] == k: q = math.floor(p[3] / (f["p2"][i] * mult[i] * (1 + cb[i])) + 1e-9) * mult[i]; c = q * f["p2"][i] * (1 + cb[i]); p[1] += q; p[2] += c; cash += p[3] - c; p[3] = 0.
        if f["ks"][i] == k and f["kx"][i] >= k: q = math.floor(p[1] / 2 / mult[i] + 1e-9) * mult[i]; g = q * f["ps"][i] * (1 - s.com[i] - s.slip[i] - s.tax[i, k]); p[1] -= q; p[4] += g; pend += g
        if p[3] and (k >= 3 or f["ks"][i] == k): cash += p[3]; p[3] = 0.      # 안 쓴 추가 매수 돈은 풀어 준다
        p[5] = s.C[i, k]
        if f["kx"][i] == k:
            g = p[1] * f["px"][i] * (1 - s.com[i] - s.slip[i] * (2 if f["stop"][i] else 1) - s.tax[i, k]); pend += g + p[3]; p[4] += g; r = p[4] - p[2]; y = D // 10000; net_y[y] = net_y.get(y, 0) + r; ry.append((r / p[7], r)); del pos[t]
            if log: L_.append([t, s.E["nm"].iat[i], int(s.day[i, 0]), int(s.day[i, 1]), round(s.O[i, 1] * mult[i], 4), D, round(f["px"][i] * mult[i], 4), int(f["ks"][i] and s.day[i, f["ks"][i]]), round(float(np.nan_to_num(f["ps"][i])) * mult[i], 4), round(p[2]), round(r, 2), round(f["mfe"][i] * 100, 2), round(f["mae"][i] * 100, 2), WHY[int(f["why"][i])], int(k), s.E["path"].iat[i], int(s.x[i])])
    off = sum(1 for d in by if d not in set(ci)); miss["달력 밖"] = off
    for D in ci:
        cash += pend; pend = 0.; busy = len(pos)
        for i in by.get(D, ()):                      # 시가 매수
            if T[i] in pos: miss["보유 중"] += 1; continue
            if busy >= 5: miss["자리"] += 1; continue
            al = min(eq / 5, cash); a1, a2 = al * f["f1"][i], al * (1 - f["f1"][i]); lot = mult[i]; sh = math.floor(a1 / (s.O[i, 1] * lot * (1 + cb[i])) + 1e-9) * lot
            if sh <= 0: miss["한 주 미만"] += 1; continue
            c = sh * s.O[i, 1] * (1 + cb[i]); cash -= c + a2; busy += 1; pos[T[i]] = [i, sh, c, a2, 0., s.C[i, 1], 1, al]
        for t in list(pos):
            while t in pos and pos[t][6] <= s.last[pos[t][0]] and s.day[pos[t][0], pos[t][6]] <= D: step(pos[t], t, D)
        held = sum(p[1] * p[5] for p in pos.values()); eq = cash + pend + held + sum(p[3] for p in pos.values()); E_.append(eq); X_.append(held / eq)
        if cash < -1e-6: raise AssertionError("현금이 음수")
    e = np.array(E_); x = np.array(X_); ic = np.array([idx[d][1] for d in cal]); ir = np.r_[0, ic[1:] / ic[:-1] - 1]; same = np.cumprod(1 + ir * np.r_[0, x[:-1]]); yrs = len(cal) / 252
    dd = lambda v: float((v / np.maximum.accumulate(np.r_[v[0], v])[1:] - 1).min()); cg = lambda v: float(v ** (1 / yrs) - 1) if v > 0 else -1.
    y = np.array([d[:4] for d in cal]); yv = {k: float(e[y == k][-1] / (e[y < k][-1] if (y < k).any() else cash0) - 1) for k in np.unique(y)}; R = np.array([a for a, _ in ry]) if ry else np.zeros(0)
    tx = 0. if kr else sum(max(0, v - 1800) * .22 for v in net_y.values())       # 미국 양도세(250만원 ≈ 1,800달러로 고정 환산)
    o = {"cagr": cg(e[-1] / cash0), "end": float(e[-1] / cash0), "mdd": dd(e), "n": len(R), "miss": miss, "win": float((R > 0).mean()) if len(R) else np.nan, "pf": pf(R), "avg": float(R.mean()) if len(R) else np.nan, "exp": float(x.mean()), "same": cg(same[-1]), "same_mdd": dd(same), "index": cg(ic[-1] / ic[0]), "index_mdd": dd(ic), "tax_end": float((e[-1] - tx) / cash0), "years": yv,
         "check": float(cash0 + sum(b for _, b in ry) - (cash + pend)) if not pos else None}
    if log: k = np.r_[np.arange(0, len(cal), 5), len(cal) - 1]; o["curve"] = [[ci[j], round(float(e[j] / cash0), 4), round(float(ic[j] / ic[0]), 4)] for j in np.unique(k)]; o["log"] = L_
    return o


# ── 판정 ────────────────────────────────────────────────────────────────
def summ(s, R, f, m):
    x = R[m & s.ok]; q = m & s.ok; return {"n": int(q.sum()), "net": float(np.nanmean(x)) if len(x) else np.nan, "med": float(np.nanmedian(x)) if len(x) else np.nan, "win": float((x > 0).mean()) if len(x) else np.nan, "pf": pf(x), "mfe": float(np.nanmean(f["mfe"][q])) if len(x) else np.nan, "mae": float(np.nanmean(f["mae"][q])) if len(x) else np.nan, "days": float(f["kx"][q].mean()) if len(x) else np.nan}


def judge(s, base, x, m, first="①", rest=("②", "③", "④"), nmin=100, p1=.05):
    """짝 비교: x − base. ① 통과 → ②③④ 방향 + 합쳐 p<0.01."""
    d = x - base; o = {}
    for p in (first,) + rest: q = m & s.part[p] & s.ok; o[p] = clus(d[q], s.mo[q]); o[p] += (pf(x[q]), pf(base[q]))
    q = m & s.ok & np.logical_or.reduce([s.part[p] for p in rest]); o["합"] = clus(d[q], s.mo[q]); a = o[first]
    o["s1"] = bool(a[0] >= nmin and a[1] > 0 and a[2] < p1 and a[3] > a[4]); o["s2"] = bool(o["s1"] and all(o[p][1] > 0 for p in rest) and o["합"][1] > 0 and o["합"][2] < .01); return o


def residual(s):
    """§6 남은 수익: k일째 변화를 보고 다음 날 시가에 팔지 않았을 때 7일째 종가까지. 그 시가에 팔 수 없는 날은 뺀다."""
    with np.errstate(invalid="ignore", divide="ignore"): return {k: np.where(s.ok & s.so[:, k + 1], s.C[:, N7] / s.O[:, k + 1] - 1, np.nan) for k in (1, 2, 3)}


def changes(s, R=None):
    R = R or residual(s); rows = []
    for name, c in s.cond.items():
        for k in (1, 2, 3):
            with np.errstate(invalid="ignore"): st = {"전체": np.ones(s.n, bool), "이익 중": s.C[:, k] > s.O[:, 1], "손실 중": s.C[:, k] < s.O[:, 1]}
            for sn, sm in st.items():
                for mk, mm in s.mk.items():
                    w = c[:, k] & sm & mm; rest_ = ~c[:, k] & sm & mm; o = {}
                    for p, pm in s.part.items(): q = w & pm; o[p] = clus(R[k][q], s.mo[q]) + (float(np.nanmean(R[k][rest_ & pm])) if (rest_ & pm & np.isfinite(R[k])).any() else np.nan,)
                    q = w & np.logical_or.reduce([s.part[p] for p in list(s.part)[1:]]); o["합"] = clus(R[k][q], s.mo[q]); a = o[list(s.part)[0]]
                    s1 = a[0] >= 50 and a[1] < 0 and a[2] < .01; s2 = s1 and all(o[p][1] < 0 for p in list(s.part)[1:]) and o["합"][2] < .01; rows.append({"key": [name, k, sn, mk], "r": o, "s1": bool(s1), "s2": bool(s2)})
    return rows


def entries(s, H5):
    """진입 조건: 같은 날 같은 시장 평균을 뺀 5일 수익(비용 전)이 나머지 강한매수보다 높은가."""
    x = H5 - s.E["ma5"].to_numpy(float) if "ma5" in s.E else None; out = []
    for e in ("E1", "E2", "E3"):
        for mk, mm in s.mk.items():
            o = {}; P = list(s.part)
            for p in P: q = mm & s.part[p] & s.ok; o[p] = two(x[q], s.ent[e][q], s.mo[q])
            q = mm & s.ok & np.logical_or.reduce([s.part[p] for p in P[1:]]); o["합"] = two(x[q], s.ent[e][q], s.mo[q]); a = o[P[0]]; s1 = a[0] >= 100 and a[1] > 0 and a[2] < .05
            out.append({"key": [e, mk], "r": o, "s1": bool(s1), "s2": bool(s1 and all(o[p][1] > 0 for p in P[1:]) and o["합"][2] < .01)})
    return out


def blob(tag, o):
    """로그에서 그대로 꺼낼 수 있게 압축해 찍는다."""
    f = lambda v: None if isinstance(v, float) and not np.isfinite(v) else round(v, 6) if isinstance(v, float) else v
    w = lambda z: {k: w(v) for k, v in z.items()} if isinstance(z, dict) else [w(v) for v in z] if isinstance(z, (list, tuple)) else f(z.item() if isinstance(z, np.generic) else z)
    b = base64.b64encode(gzip.compress(json.dumps(w(o), ensure_ascii=False, separators=(",", ":")).encode(), 9)).decode(); [print(f"@@{tag}@@{b[i:i + 4000]}") for i in range(0, len(b), 4000)]


def ixf(I):
    """비교 지수 — 야후가 하루를 빈칸으로 준 날(KODEX200 2024-10-30)은 전날 종가로 잇는다. 매매 계산에는 쓰이지 않는다."""
    r = {}
    for m, k in (("KR", "069500.KS"), ("US", "QQQ")):
        x, last = {}, None
        for d, (o, c) in I[k].items(): last = c if c == c and c > 0 else last; x[d] = (o, last)
        r[m] = x
    return r


_G = {}
def _acc(a):
    s, F, idx = _G["s"], _G["F"], _G["idx"]; e, mk, r, y0, y1, seed, lg = a; sel = s.ent[e] & s.mk[mk]
    if "sub" in _G: sel = sel & _G["sub"]
    return a, account(s, F[r], sel, idx[mk], y0, y1, None if seed is None else np.random.default_rng(seed).random(s.n), lg)


def holm(p):
    o = np.argsort(p); q = np.empty(len(p)); c = 0.
    for j, i in enumerate(o): c = max(c, min(1., p[i] * (len(p) - j))); q[i] = c
    return q


def final(T, K, jobs):
    """§8 F(최종): F1·F2를 한 번만 연다. K = {"ch": [[변화, 일, 상태, 시장]], "ent": [[조건, 시장]], "J": [[진입, 시장, 로봇, 기준]], "L": [...]}"""
    assert T.get("fresh"), "최종 검증은 새 종목 자료로만"; s = Data(T); any_ = s.part["F1"] | s.part["F2"]; rows = []; print("새 종목 매매", s.n, {p: int((m & s.ok).sum()) for p, m in s.part.items()}, "· 연 것", {k: len(v) for k, v in K.items()})
    if K.get("L"): make_L(s, K["L"])
    use = sorted({r for j in K.get("J", []) for r in j[2:4]} | {"H5"}); F = {r: simulate(s, spec(s, r)) for r in use}; R = {r: ret(s, f) for r, f in F.items()}
    for x in changes(s):
        if x["key"] in K.get("ch", []): rows.append({"kind": "변화", "key": x["key"], "r": x["r"]})
    res = residual(s)
    for x in rows:
        n, k, sn, mk = x["key"]
        with np.errstate(invalid="ignore"): st = np.ones(s.n, bool) if sn == "전체" else s.C[:, k] > s.O[:, 1] if sn == "이익 중" else s.C[:, k] < s.O[:, 1]
        w = s.cond[n][:, k] & st & s.mk[mk] & any_; x["all"] = clus(res[k][w], s.mo[w]); x["dir"] = all(x["r"][p][1] < 0 for p in ("F1", "F2")); x["ok"] = x["dir"]
    g5 = ret(s, F["H5"], 0) - s.E["ma5"].to_numpy(float)
    for e, mk in K.get("ent", []):
        o = {p: two(g5[q], s.ent[e][q], s.mo[q]) for p, q in {p: s.mk[mk] & m & s.ok for p, m in {**s.part, "합": any_}.items()}.items()}; rows.append({"kind": "진입", "key": [e, mk], "r": o, "all": o["합"], "dir": o["F1"][1] > 0 and o["F2"][1] > 0}); rows[-1]["ok"] = rows[-1]["dir"]
    for e, mk, r, b in K.get("J", []):
        m = s.ent[e] & s.mk[mk] & s.ok; d = R[r] - R[b]; o = {p: clus(d[m & q], s.mo[m & q]) + (pf(R[r][m & q]), pf(R[b][m & q]), float(np.nanmean(R[r][m & q])), float(np.nanmean(R[b][m & q]))) for p, q in {**s.part, "합": any_}.items()}; w = m & any_
        nb = [float(np.nanmean((ret(s, simulate(s, spec(s, a, v))) - R[b])[w])) for a, v in NEAR.get(r, [])]; t = s.E["t"].to_numpy()[w]; y = s.yr[w]; con = (float(np.unique(t, return_counts=True)[1].max() / w.sum()), float(np.unique(y, return_counts=True)[1].max() / w.sum()))
        x = {"kind": "로봇", "key": [e, mk, r, b], "r": o, "all": o["합"][:3], "near": nb, "con": con, "dir": o["F1"][1] > 0 and o["F2"][1] > 0}; x["ok"] = bool(x["dir"] and o["합"][3] > o["합"][4] and o["합"][5] > 0 and con[0] <= .1 and con[1] <= .4 and all(v > 0 for v in nb)); rows.append(x)
    h = holm([x["all"][2] for x in rows]) if rows else []
    for x, q in zip(rows, h): x["holm"] = float(q); x["ok"] = bool(x["ok"] and q < .05); print("통과" if x["ok"] else "탈락", x["kind"], x["key"], "합", [round(float(v), 5) for v in x["all"]], "보정 p", round(float(q), 4), {p: [round(float(v), 5) for v in x["r"][p]] for p in ("F1", "F2")}, x.get("near"), x.get("con"))
    blob("FIN", rows); J = [x["key"] for x in rows if x["kind"] == "로봇"]
    if J:
        _G.update(s=s, F=F, idx=ixf(T["index"])); jb = sorted({(e, k, r, y0, y1, None, True) for e, mk, r, b in J for k in (("KR", "US") if mk == "합" else (mk,)) for r in (r, b) for y0, y1 in ((2007, 2015), (2022, 2026))}, key=str)
        with Pool(jobs) as pool: out = [[list(k[:5]), o] for k, o in pool.imap(_acc, jb)]
        for k, o in out: print("계좌", k, {x: round(o[x], 4) for x in ("cagr", "mdd", "same", "same_mdd", "index", "exp", "win", "pf")}, o["n"])
        blob("FACC", [[k, {x: y for x, y in o.items() if x != "log"}] for k, o in out])


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--data"); ap.add_argument("--out"); ap.add_argument("--final"); ap.add_argument("--jobs", type=int, default=4); ap.add_argument("--shuffle", type=int, default=200); a = ap.parse_args(); t0 = time.time()
    T = pickle.load(open(os.path.join(a.data, "trades.pkl"), "rb"))
    if a.final: return final(T, json.loads(a.final), a.jobs)
    assert not T.get("fresh"), "새 종목(F)은 --final로만 연다"; s = Data(T); rob = list(ROBOT); print("센 것", T["count"]); print("매매", s.n, "· 시가에 못 삼", int(s.miss.sum()), "· 7일이 안 끝남", int(s.open.sum()), {p: int((m & s.ok).sum()) for p, m in s.part.items()}, "· 진입", {e: int((m & s.ok).sum()) for e, m in s.ent.items()})
    F = {r: simulate(s, spec(s, r)) for r in BASE + ROBOT}; R = {r: ret(s, f) for r, f in F.items()}; G = {r: ret(s, f, 0) for r, f in F.items()}; W = {r: ret(s, f, 2) for r, f in F.items()}; print(f"체결 {time.time() - t0:.0f}초", flush=True)
    ch = changes(s); blob("CH", ch); ps = [x["key"] for x in ch if x["s2"]]
    if ps: make_L(s, ps); rob.append("L"); F["L"] = simulate(s, spec(s, "L")); R["L"], G["L"], W["L"] = (ret(s, F["L"], z) for z in (1, 0, 2))
    ent = entries(s, G["H5"]); blob("ENT", ent); J, best = [], {}
    for e, em in s.ent.items():
        for mk, mm in s.mk.items():
            m = em & mm; q = m & s.part["①"] & s.ok; b = max(BASE, key=lambda r: np.nanmean(R[r][q]) if q.any() else -9); best[f"{e}|{mk}"] = b
            for r in rob: J.append({"key": [e, mk, r, b], "r": judge(s, R[b], R[r], m)})
    blob("J", J); blob("BEST", best); tab = []
    for e, em in s.ent.items():
        for mk, mm in s.mk.items():
            for r in BASE + rob:
                for p, pm in {**s.part, "전체": np.ones(s.n, bool)}.items(): tab.append([e, mk, r, p, summ(s, R[r], F[r], em & mm & pm), float(np.nanmean(G[r][em & mm & pm & s.ok])), float(np.nanmean(W[r][em & mm & pm & s.ok]))] if (em & mm & pm & s.ok).any() else [e, mk, r, p, None, None, None])
    blob("TAB", tab); grp = []
    for mk in ("KR", "US"):
        for col, vals in (("size", ("대형", "중형", "소형")), ("vol", ("고변동", "저변동")), ("kind", ("주식", "일반", "레버리지")), ("path", ("반등", "추세"))):
            for v in vals:
                w = s.mk[mk] & (s.E[col] == v).to_numpy()
                for e in ("E0", "E3"): grp += [[mk, v, e, r, summ(s, R[r], F[r], w & s.ent[e])] for r in BASE + rob if (w & s.ent[e] & s.ok).any()]
    blob("GRP", grp); print("신호 변화 ① 통과", sum(x["s1"] for x in ch), "· ①~④ 통과", [x["key"] for x in ch if x["s2"]]); print("진입 ① 통과", [x["key"] for x in ent if x["s1"]], "· ①~④ 통과", [x["key"] for x in ent if x["s2"]])
    print("로봇 ① 통과", [x["key"] for x in J if x["r"]["s1"]], "· ①~④ 통과", [x["key"] for x in J if x["r"]["s2"]], f"· {time.time() - t0:.0f}초", flush=True)
    _G.update(s=s, F=F, idx=ixf(T["index"])); jobs = [(e, mk, r, 2016, 2026, None, True) for e in ENT for mk in ("KR", "US") for r in BASE + rob]; out = []
    with Pool(a.jobs) as pool:
        for k, o in pool.imap(_acc, jobs): out.append([list(k[:3]), o])
        print(f"계좌 {len(out)}개 · {time.time() - t0:.0f}초", flush=True); sh = {}
        for k, o in pool.imap_unordered(_acc, [(e, mk, r, 2016, 2026, z, False) for e in ENT for mk in ("KR", "US") for r in BASE + rob for z in range(a.shuffle)], chunksize=20): sh.setdefault("|".join(k[:3]), []).append((o["cagr"], o["mdd"]))
    bad = [k for k, o in out if o["check"] is not None and abs(o["check"]) > 1e-3 * max(1, o["end"])]; print("장부 안 맞는 계좌", bad)
    blob("ACC", [[k, {x: y for x, y in o.items() if x not in ("log",)}] for k, o in out]); blob("SHUF", {k: [float(np.percentile([x[0] for x in v], q)) for q in (5, 50, 95)] + [float(np.median([x[1] for x in v]))] for k, v in sh.items()}); print(f"섞은 순서 끝 {time.time() - t0:.0f}초", flush=True)
    if a.out: os.makedirs(a.out, exist_ok=True); pickle.dump({"acc": out, "J": J, "ch": ch, "ent": ent, "best": best}, open(os.path.join(a.out, "result.pkl"), "wb"), protocol=4)
    blob("LOG", [[k, o["log"][-60:]] for k, o in out if k[0] in ("E0", "E3")])


if __name__ == "__main__": main()
