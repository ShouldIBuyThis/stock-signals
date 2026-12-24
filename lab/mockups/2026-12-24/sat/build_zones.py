#!/usr/bin/env python3
"""지역 상자 NO2 일별 통계(JSON 여러 개) → 화면용 sat_zones.json (지역별 '주변 대비 농도'의 평년 대비 · 월별 계열).
규칙(화면에 그대로 적는다):
  · 유효일 = 그 상자에서 qa>=75 화소가 상자의 30% 이상·5개 이상이고, 권역 창도 50화소 이상인 날
  · 주변 대비 농도 R = (기간 안 유효일의 지역 평균 합) ÷ (같은 날 권역 평균 합)  — 계절·기상·처리기 판 같은 공통 요인을 덜어 낸다
  · 최근 90일 R 과 지난 해들의 같은 90일 R(최대 4개 해, 해마다 유효일 15일 이상)의 평균을 비교
  · 색칠 문턱 T = 2 × (지난 해들 값이 해마다 흔들린 크기의 풀링 표준편차) × sqrt(1+1/k) — 넘어야 '평년보다 높음/낮음'
"""
import json, sys, math
from datetime import date, timedelta

MIN_SHARE, MIN_PX, REG_PX, WIN, NEED, NEED_M = 0.30, 5, 50, 90, 15, 4
THEMES = [("semi", "반도체", ["zj", "sip", "hfa", "pt", "hs", "ic", "hc", "tnn"], "low"),
          ("batt", "배터리", ["nd", "ps"], "low"),
          ("auto", "자동차", ["lg", "ps", "us"], "low"),
          ("ship", "조선", ["us", "gj"], "mid"),
          ("steel", "철강", ["bs", "cfd", "fn", "qa", "ph", "ysg"], "high"),
          ("chem", "석유화학", ["ysg", "us", "nb"], "high"),
          ("port", "해운·항만", ["ys", "bsn", "nb", "rt"], "mid"),
          ("elec", "전자 조립", ["lh", "ssl", "ca", "ks"], "low"),
          ("oil", "원유 생산", ["pm"], "mid")]
LINK = {"semi": ["반도체", "반도체·메모리", "반도체·파운드리", "반도체 장비"], "batt": ["2차전지·배터리"], "auto": ["자동차·로봇"], "ship": ["조선·방산"],
        "steel": ["철강·금속"], "chem": ["정유", "원자재·유가"], "port": ["조선·방산"], "elec": ["전자부품"], "oil": ["원자재·유가"]}


def main(out, *files):
    docs = [json.load(open(f, encoding="utf-8")) for f in files]
    zones, regname, D = [], {}, {}
    for d in docs:
        zones += d["zones"]; regname.update(d["regions"])
        for t, v in d["days"].items():
            x = D.setdefault(t, {"z": {}, "r": {}, "v": ""})
            x["z"].update(v.get("z") or {}); x["r"].update(v.get("r") or {}); x["v"] = x["v"] or v.get("v") or ""
    days = sorted(D); end = days[-1]
    vers = {}
    for t in days:
        if D[t]["v"]:
            vers.setdefault(D[t]["v"], [t, t])[1] = t
    def pair(zk, rk):
        o = {}
        for t in days:
            z, r = D[t]["z"].get(zk), D[t]["r"].get(rk)
            if z and r and z[0] >= MIN_PX and z[0] >= MIN_SHARE * z[2] and r[0] >= REG_PX:
                o[t] = (z[1], r[1])
        return o
    def win(p, e, n=WIN):
        a = (date.fromisoformat(e) - timedelta(days=n - 1)).isoformat()
        v = [x for t, x in p.items() if a <= t <= e]
        if not v:
            return None, None, 0
        return sum(x[0] for x in v) / sum(x[1] for x in v), sum(x[0] for x in v) / len(v), len(v)
    def back(e, y):
        d = date.fromisoformat(e)
        try:
            return d.replace(year=d.year - y).isoformat()
        except ValueError:
            return d.replace(year=d.year - y, day=28).isoformat()
    rows, devs = [], []
    for z in zones:
        p = pair(z["key"], z["region"])
        R, raw, n = win(p, end)
        pri = []
        for y in (1, 2, 3, 4):
            r_, raw_, n_ = win(p, back(end, y))
            if r_ is not None and n_ >= NEED:
                pri.append((int(end[:4]) - y, r_, raw_, n_))
        mon = {}
        for t, x in p.items():
            mon.setdefault(t[:7], []).append(x)
        ms = sorted(mon)[-61:]
        mr = [[k, (round(sum(x[0] for x in mon[k]) / sum(x[1] for x in mon[k]), 3) if len(mon[k]) >= NEED_M else None), (round(sum(x[0] for x in mon[k]) / len(mon[k]), 1) if len(mon[k]) >= NEED_M else None), len(mon[k])] for k in ms]
        def blk(nw, need):
            a = win(p, end, nw); b = win(p, (date.fromisoformat(end) - timedelta(days=nw)).isoformat(), nw); c = win(p, back(end, 1), nw)
            f = lambda u, v: None if u[2] < need or v[2] < need else round((u[1] / v[1] - 1) * 100, 1)
            return dict(n=a[2], prev=f(a, b), n_prev=b[2], yoy=f(a, c), n_yoy=c[2])
        if len(pri) >= 2:
            m = sum(x[1] for x in pri) / len(pri)
            devs += [(math.log(x[1] / m), len(pri)) for x in pri]
        rows.append(dict(z, valid=len(p), n=n, R=R, raw=raw, pri=pri, mon=mr, w7=blk(7, 3), w30=blk(30, 8)))
    # 풀링 표준편차: 해마다의 로그 편차 제곱합 ÷ (자유도 합)
    ss = sum(d * d for d, _ in devs); dof = sum((k - 1) / k for _, k in devs)
    sig = math.sqrt(ss / dof) if dof > 0 else None
    Z = {}
    for r in rows:
        k = len(r["pri"]); st, pct, T = "na", None, None
        if r["R"] is not None and r["n"] >= NEED and k >= 3 and sig:
            norm = sum(x[1] for x in r["pri"]) / k
            pct = (r["R"] / norm - 1) * 100
            T = (math.exp(2 * sig * math.sqrt(1 + 1 / k)) - 1) * 100
            st = "up" if pct > T else "dn" if pct < -T / (1 + T / 100) else "in"
            rawn = sum(x[2] for x in r["pri"]) / k
        Z[r["key"]] = dict(name=r["name"], lat=r["lat"], lon=r["lon"], reg=regname[r["region"]], ind=r["industry"], grade=r["grade"], valid=r["valid"], n=r["n"],
                           R=None if r["R"] is None else round(r["R"], 3), raw=None if r["raw"] is None else round(r["raw"], 1), st=st, pct=None if pct is None else round(pct, 1), T=None if T is None else round(T, 1),
                           norm=None if st == "na" else round(norm, 3), rawpct=None if st == "na" else round((r["raw"] / rawn - 1) * 100, 1),
                           pri=[[y, round(a, 3), round(b, 1), n_] for y, a, b, n_ in r["pri"]], mon=r["mon"], w7=r["w7"], w30=r["w30"])
    themes = [dict(key=k, name=nm, zones=[z for z in zs if z in Z], fit=fit, link=LINK[k]) for k, nm, zs, fit in THEMES]
    themes = [t for t in themes if t["zones"]]
    ctrl = [k for k, v in Z.items() if v["grade"] == "대조"]
    doc = dict(meta=dict(asof=end, first=days[0], n_days=len(days), source="Sentinel-5P TROPOMI 대류권 NO2(유럽우주국·코페르니쿠스 공식 L2 OFFL) · AWS 공개 저장소의 격자 자료에서 지역 상자 통계만 추출",
                         unit="µmol/m²", box="약 22×21km", win=WIN, need=NEED, sigma_pct=None if not sig else round((math.exp(sig) - 1) * 100, 1), versions=vers,
                         rule="주변 대비 농도 = 지역 상자 평균 ÷ 같은 날 권역 평균. 최근 90일 값을 지난 해들의 같은 90일 평균과 비교하고, 해마다 흔들린 크기의 2배를 넘어야 높음·낮음으로 색칠"),
               themes=themes, zones=Z, control=ctrl)
    json.dump(doc, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    import os
    print(f"기준일 {end} · 지역 {len(Z)} · 풀링 표준편차 {doc['meta']['sigma_pct']}% · 파일 {os.path.getsize(out):,}바이트")
    for t in themes:
        print(f"[{t['name']}] " + " · ".join(f"{Z[k]['name'].split('(')[0]} {('—' if Z[k]['pct'] is None else format(Z[k]['pct'], '+.0f') + '%')}({Z[k]['st']},{Z[k]['n']}일,k{len(Z[k]['pri'])})" for k in t["zones"]))
    print("[대조] " + " · ".join(f"{Z[k]['name'].split('(')[0]} {('—' if Z[k]['pct'] is None else format(Z[k]['pct'], '+.0f') + '%')}({Z[k]['st']})" for k in ctrl))
    c = {}
    for v in Z.values():
        c[v["st"]] = c.get(v["st"], 0) + 1
    print("판정 분포", c, "· 문턱 T 예", sorted({v["T"] for v in Z.values() if v["T"]}))


if __name__ == "__main__":
    main(*sys.argv[1:])
