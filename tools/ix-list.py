#!/usr/bin/env python3
"""교집합 매매 로봇 연구 ⑤ 매매 목록 — 네 조건 엄격형이 실제로 맞았던 관심종목 매매를 한 건씩 적는다(시안 설명용 · 읽기 전용).

지금 관심종목을 과거에 적용한 것이라 성적은 부풀려진다 → 판정에는 쓰지 않고, 어떤 신호를 보고 사게 되는지 보여 주는 데만 쓴다.
사용: python tools/ix-list.py --tab /tmp/lab-data/tab.pkl [--since 20251224]
"""
import argparse
import base64
import gzip
import importlib.util
import json
import os
import pickle
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_sp = importlib.util.spec_from_file_location("ixl", os.path.join(ROOT, "tools/ix-lib.py")); X = importlib.util.module_from_spec(_sp); sys.modules["ixl"] = X; _sp.loader.exec_module(X)
J, HOLD = X.J, X.HOLD


def cell(z, k, pick):
    """그날 화면에 뜨는 가장 높은 칸의 표본 수와 이긴·진 수 — hits()와 같은 셈을 하루만 다시 한다."""
    q, h = divmod(int(pick), 10); s, c = z["sig"], z["C"].astype(float); cb = np.cumsum(z["bad"]); b = X.HIT.index(h); eh = s[:, J["eh"]].astype(int)
    i = np.where((s[:, 0] == 5) & (s[:, J["blk"]] == 0) & (s[:, J["tier"]] >= q) & ((eh >> b) & 1 == 0))[0]; i = i[i + h <= k]; i = i[(cb[i + h] - cb[i]) == 0]; r = c[i + h] / c[i] - 1
    return q, h, len(i), int((r > .01).sum()), int((r < -.01).sum())


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--tab", required=True); ap.add_argument("--since", type=int, default=20251224); a = ap.parse_args()
    D = X.Tab(pickle.load(open(a.tab, "rb")), keep=lambda z: bool(z["watch"]) or z["kind"] != "주식"); c = D.c; q = HOLD.index(5); m = (c["age"] <= 2) & (c["D"] > 0) & (c["hb10"] >= 70) & D.watch; ev = D.pick(m); out = []; ok = np.isfinite(D.y["net"][ev, q]); print("관심종목 엄격형 전체", len(ev), "· 5거래일 결과가 나온 것", int(ok.sum()))
    for k in ev:
        if c["day"][k] < a.since: continue
        t = D.names[c["tid"][k]]; z = D.S[t]; i = int(c["i"][k]); g, w, x = D.pre[t]; r = D.y["net"][k, q]; cd, up, sh = D.code[k]; pk = X.hits(z)[3][10][i]; h = cell(z, i, pk); assert round(100. * h[3] / max(h[3] + h[4], 1)) == int(c["hb10"][k]) or abs(100. * h[3] / max(h[3] + h[4], 1) - c["hb10"][k]) <= .51, (t, i, h, c["hb10"][k])
        st = [int(z["day"][j]) for j in range(max(0, i - 2), i + 1) if z["sig"][j, 0] == 5 and z["sig"][j, J["blk"]] == 0]; assert st, (t, i)
        o = {"t": t, "n": z["nm"], "m": z["m"], "k": z["kind"], "s": int(z["day"][i]), "st": st, "tier": int(c["tier3"][k]), "au": int(c["gold3"][k]), "c": cd, "u": [v for v in up.split("|") if v and v != cd], "sh": sh, "hr": int(c["hb10"][k]), "hc": h[:3], "lv": int(c["lvl"][k])}
        if i + 1 < len(z["day"]): o |= {"d": int(z["day"][i + 1]), "p": round(float(z["O"][i + 1] * z["mult"][i + 1]), 4), "p0": round(float(z["O"][i + 1]), 4)}
        if r == r: e = int(x[i, q]); o |= {"x": int(z["day"][e]), "xp": round(float(z["C"][e] * z["mult"][i + 1]), 4), "r": round(float(r), 5), "ix": round(float(r - D.y["ix"][k, q]), 5), "ix2": round(float(r - D.y["ix2"][k, q]), 5)}
        out.append(o)
    print("적은 매매", len(out), "· 결과 있음", sum("r" in o for o in out)); assert all(len(o["u"]) for o in out); print("@@LS" + base64.b64encode(gzip.compress(json.dumps(out, ensure_ascii=False).encode(), 9)).decode() + "@@")


if __name__ == "__main__": main()
