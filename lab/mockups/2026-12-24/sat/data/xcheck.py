import json, base64, zlib, re, sys, math, collections
SP = sys.argv[1]
B = collections.defaultdict(dict)
for ln in open(SP + "/al/r_xdumpc.txt", encoding="utf-8", errors="replace"):
    m = re.match(r"B64 (\S+) (\d+) (\S+)", ln)
    if m: B[m.group(1)][int(m.group(2))] = m.group(3)
dec = lambda k: json.loads(zlib.decompress(base64.b64decode("".join(B[k][i] for i in sorted(B[k])))))
wb, px = dec("wb"), dec("px")
st = json.load(open(SP + "/an/no2-5y-stats.json"))
ym = lambda k: k[:4] + "-" + k[5:7]                     # 2026M07 → 2026-07
def yoy(m, need=None):
    o = {}
    for k in m:
        p = f"{int(k[:4]) - 1}{k[4:]}"
        if p in m and m[p] and m[k] is not None: o[k] = (m[k] / m[p] - 1) * 100
    return o
W = {c: {ym(k): v for k, v in d["v"].items()} for c, d in wb.items()}
ip, ex, im = yoy(W["IPTOTNSKD"]), yoy(W["DXGSRMRCHNSCD"]), yoy(W["DMGSRMRCHNSCD"])
# NO2: 월평균(유효일 5일 이상인 달만)
mon = lambda m: {k: v[0] for k, v in m.items() if v[1] >= 5}
regs = {r: yoy(mon(v["monthly"])) for r, v in st["regions"].items()}
allm = sorted(set().union(*[set(v) for v in regs.values()]))
cn5 = {k: sum(v[k] for v in regs.values() if k in v) / sum(1 for v in regs.values() if k in v) for k in allm if sum(1 for v in regs.values() if k in v) >= 4}
Z = {z["key"]: z for z in st["zones"]}
steel = ["bs", "cfd", "fn", "qa"]
def avg_series(keys, field):
    ss = [yoy(mon(Z[k][field])) for k in keys]
    ks = sorted(set().union(*[set(s) for s in ss]))
    return {k: sum(s[k] for s in ss if k in s) / sum(1 for s in ss if k in s) for k in ks if sum(1 for s in ss if k in s) >= max(2, len(keys) - 1)}
steel_raw, steel_rat = avg_series(steel, "monthly"), avg_series(steel, "rmonthly")
def shift(k, n):
    y, m = int(k[:4]), int(k[5:7]) + n
    y += (m - 1) // 12; m = (m - 1) % 12 + 1
    return f"{y}-{m:02d}"
def corr(a, b, lead):            # a가 b보다 lead개월 앞선다고 볼 때 corr(a[t], b[t+lead])
    xs = [(a[k], b[shift(k, lead)]) for k in a if shift(k, lead) in b]
    n = len(xs)
    if n < 12: return None, n
    mx = sum(x for x, _ in xs) / n; my = sum(y for _, y in xs) / n
    sx = math.sqrt(sum((x - mx) ** 2 for x, _ in xs)); sy = math.sqrt(sum((y - my) ** 2 for _, y in xs))
    return (sum((x - mx) * (y - my) for x, y in xs) / (sx * sy) if sx and sy else None), n
P = px["m"]
pyoy = {t: yoy(v) for t, v in P.items()}
def fwd(t, h):                   # h개월 뒤까지의 수익률(%)
    v = P[t]; return {k: (v[shift(k, h)] / v[k] - 1) * 100 for k in v if shift(k, h) in v}
def basket(tks, f):
    ss = [f(t) for t in tks if t in P]
    ks = sorted(set().union(*[set(s) for s in ss]))
    return {k: sum(s[k] for s in ss if k in s) / sum(1 for s in ss if k in s) for k in ks if sum(1 for s in ss if k in s) >= max(1, len(ss) // 2)}
G = px["groups"]
out = {"n_months": {"cn5": len(cn5), "steel_raw": len(steel_raw), "steel_rat": len(steel_rat)}, "rows": []}
def row(an, a, bn, b, leads=(-3, -2, -1, 0, 1, 2, 3)):
    r = {L: corr(a, b, L) for L in leads}
    best = max((L for L in leads if r[L][0] is not None), key=lambda L: abs(r[L][0]), default=None)
    out["rows"].append(dict(a=an, b=bn, r={str(L): (None if r[L][0] is None else round(r[L][0], 2)) for L in leads}, n=r[0][1], best=best))
    f = lambda v: " — " if v is None else f"{v:+.2f}"
    print(f"{an:<22} × {bn:<26} n={r[0][1]:<3} " + " ".join(f"{L:+d}:{f(r[L][0])}" for L in leads) + f"  | 최대 |r| 시차 {best:+d}" if best is not None else f"{an} × {bn} 표본 부족")
print("시차 +k = 위성이 k개월 먼저 / −k = 위성이 k개월 나중. 전부 '전년 같은 달 대비 변화율'끼리의 상관(월 단위).")
for an, a in (("중국 5권역 NO2", cn5), ("철강 4지역 NO2", steel_raw), ("철강 4지역 ÷ 권역", steel_rat)):
    row(an, a, "중국 산업생산(세계은행)", ip); row(an, a, "중국 수출(세계은행)", ex); row(an, a, "중국 수입(세계은행)", im)
    for t, nm in (("HG=F", "구리 선물"), ("TIO=F", "철광석 선물"), ("HRC=F", "열연강판 선물"), ("000001.SS", "상하이종합"), ("600019.SS", "바오산강철")):
        row(an, a, nm + " 전년비", pyoy[t])
print("--- 위성 전년비(t) × 그 뒤 3개월 주가 수익률(t→t+3) · 기존 테마 종목 묶음(동일 가중)")
for an, a in (("중국 5권역 NO2", cn5), ("철강 4지역 ÷ 권역", steel_rat)):
    for g in ("반도체", "2차전지·배터리", "철강·금속", "자동차·로봇", "중국 대표 기업(참고)"):
        b = basket(G[g], lambda t: fwd(t, 3))
        r, n = corr(a, b, 0)
        out["rows"].append(dict(a=an, b=g + " 3개월 뒤 수익률", r={"0": None if r is None else round(r, 2)}, n=n, best=0))
        print(f"{an:<22} × {g:<22} n={n} r={'—' if r is None else f'{r:+.2f}'}")
# 권역끼리 전년비가 같이 움직이는가(공통 요인)
ks = list(regs)
print("--- 권역 간 전년비 상관(공통 요인 확인)")
for i in range(len(ks)):
    for j in range(i + 1, len(ks)):
        r, n = corr(regs[ks[i]], regs[ks[j]], 0); print(f"{ks[i]}×{ks[j]} r={r:+.2f} n={n}", end=" · ")
print()
sd = lambda v: (sum((x - sum(v) / len(v)) ** 2 for x in v) / (len(v) - 1)) ** .5
print("전년비 표준편차(%p): 5권역 평균", round(sd(list(cn5.values())), 1), "· 산업생산", round(sd([ip[k] for k in cn5 if k in ip]), 1), "· 수출", round(sd([ex[k] for k in cn5 if k in ex]), 1))
out["wb_last"] = max(W["IPTOTNSKD"]); out["ip_yoy_tail"] = {k: round(ip[k], 1) for k in sorted(ip)[-6:]}; out["cn5_tail"] = {k: round(cn5[k], 1) for k in sorted(cn5)[-8:]}
json.dump(out, open(SP + "/an/xcheck.json", "w"), ensure_ascii=False)
