#!/usr/bin/env python3
"""황금신호 정밀도 연구 (참고) 최근 약 60거래일 황금 후보에 신호 날의 5분봉 지표를 붙여 본다(읽기 전용).

5분봉이 60일치뿐이라 건수와 성적을 적기만 한다. 고르거나 통과시키는 데 쓰지 않는다(docs/2026-12-30-gold-precision-prereg.md §3).
사용: python tools/gp-intra.py --ev a/ev.pkl [b/ev.pkl] --i5 /tmp/i5.json
"""
import argparse
import importlib.util
import json
import os
import pickle
import sys
from datetime import datetime, timezone

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_s = importlib.util.spec_from_file_location("gpe", os.path.join(ROOT, "tools/gp-events.py")); V = importlib.util.module_from_spec(_s); sys.modules["gpe"] = V; _s.loader.exec_module(V)


def day_feats(B):
    """하루치 5분봉 [초, 시, 고, 저, 종, 거래량, 시차] → 신호 날 장중 지표. 모두 그날 장이 끝나면 알 수 있다."""
    b = np.array([x[:6] for x in B], float); n = len(b); c, v = b[:, 4], b[:, 5]
    if n < 30 or v.sum() <= 0: return None
    vw = np.cumsum((b[:, 2] + b[:, 3] + c) / 3 * v) / np.maximum(np.cumsum(v), 1); k = max(1, round(n / 6.5)); lo = int(b[:, 3].argmin()); rng = b[:, 2].max() - b[:, 3].min()
    return {"VWAP 위에서 마감": c[-1] > vw[-1], "VWAP 아래에서 마감": c[-1] < vw[-1], "마지막 1시간 상승": c[-1] > c[-1 - k], "마지막 1시간 하락": c[-1] < c[-1 - k], "저점이 오전에 나옴": lo < n / 2, "그날 고점 가까이 마감": rng > 0 and (c[-1] - b[:, 3].min()) / rng >= .7, "후반 거래량이 더 많음": v[n // 2:].sum() > v[:n // 2].sum()}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--ev", nargs="+", required=True); ap.add_argument("--i5", required=True); a = ap.parse_args(); D = json.load(open(a.i5)); F = {}
    for t, o in D.items():
        g = {}
        for b in o["bars"]: g.setdefault(int(datetime.fromtimestamp(b[0] + b[6], timezone.utc).strftime("%Y%m%d")), []).append(b)
        for d, B in g.items():
            f = day_feats(B)
            if f: F[t, d] = f
    ds = sorted({d for _, d in F}); print(f"5분봉 {len(D)}종목 · {ds[0]}~{ds[-1]} · {len(ds)}일"); E = V.merge([pickle.load(open(f, "rb")) for f in a.ev]); e = E["ev"]; k = [i for i, (t, d) in enumerate(zip(e["t"], e["day"])) if (t, d) in F]; print("5분봉이 있는 황금 후보", len(k))
    for m in ("US", "KR"):
        i = np.array([x for x in k if e["m"][x] == m], int)
        if not len(i): print(m, "0건"); continue
        dd = e["day"].to_numpy()[i]; print(f"\n{'미국' if m == 'US' else '한국'} — 신호 {len(i)}건 · 신호일 {len(np.unique(dd))}일 (모두 표본 부족 — 참고만)")
        for q, h in ((1, "5일 보유"), (2, "10일 보유"), (6, "5일 안 익절"), (7, "10일 안 익절")):
            r = E["net"][i, q]; ok = np.isfinite(r); out = [f"전체 {ok.sum()}건 {np.mean(r[ok] > 0) * 100:.0f}% {np.mean(r[ok]) * 100:+.1f}%"] if ok.any() else ["결과 없음"]
            for c in next(iter(F.values())):
                z = ok & np.array([F[e["t"][x], e["day"][x]][c] for x in i]); out.append(f"{c} {z.sum()}건/{len(np.unique(dd[z]))}일 " + (f"{np.mean(r[z] > 0) * 100:.0f}% {np.mean(r[z]) * 100:+.1f}%" if z.any() else "—"))
            print(f"  [{h}] " + " | ".join(out))


if __name__ == "__main__": main()
