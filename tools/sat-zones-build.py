#!/usr/bin/env python3
"""전문가 화면 '위성 관측 › 산업권 대기 변화' 자료 만들기 (표시 전용 · 원장 아님 · 테마 점수·순위·신호 산식에 쓰지 않는다)

  python tools/sat-zones-build.py --update    # 새로 확정된 날의 지역 상자 통계를 받아 일별 기록에 덧붙이고 화면 파일을 다시 만든다(CI · rasterio 필요)
  python tools/sat-zones-build.py             # 받지 않고, 저장된 일별 기록으로 화면 파일만 다시 만든다
  python tools/sat-zones-build.py --selftest  # 규칙 시험(자료를 받지 않는다)

자료: Sentinel-5P TROPOMI 대류권 NO2(유럽우주국·코페르니쿠스 공식 L2 OFFL) — AWS 공개 저장소의 격자 자료에서
      지역 상자 통계만 뽑는다(tools/sat-zones.py · 키 없음 · 영상 원본은 저장하지 않는다).
파일: backtest/sat/no2-daily-YYYY.jsonl 날짜당 한 줄 · 추가 전용(이미 적은 날은 다시 쓰지 않는다 → 중복·덮어쓰기 없음) · 해마다 한 파일(올해 파일만 자란다)
      (2026-12-15까지의 줄은 중국·그 밖 두 번에 나눠 뽑아 합쳤다 — orb가 두 번의 합이다. orb는 0인지 아닌지만 쓴다. z·r·v는 한 번에 뽑은 값과 같다: CI 대조 12-06~12-12 7일 일치)
      backtest/sat/eastasia-map.json 지도 윤곽(Natural Earth · 공개 자료)
      backtest/sat/xcheck-2026-12.json 2026-12-24에 한 번 돌린 교차검증 결과(연구 기록 · 다시 계산하지 않는다)
      backtest/sat_zones.json        화면이 읽는 파일(이 도구만 쓴다) · meta.run = 새 자료를 받으러 간 마지막 날 · meta.chk = 과거 이탈 빈도(drift)

판정 규칙(2026-12-24 · 결과를 보기 전에 정했다 — 느슨하게 바꾸지 말 것):
  · 유효일 = 지역 상자에서 품질값 75 이상 화소가 상자의 30% 이상·5개 이상이고, 권역 창도 50화소 이상인 날
  · 주변 대비 농도 R = (기간 안 유효일의 지역 평균 합) ÷ (같은 날 권역 평균 합) — 계절·기상·처리 판 같은 공통 요인을 덜어 낸다
  · 최근 90일 R을 지난 해들의 같은 90일 R(최대 4개 해 · 해마다 유효일 15일 이상 · 3개 해 이상) 평균과 비교
  · 색칠 문턱 T = exp(2 × 풀링 표준편차 × sqrt(1+1/k)) − 1 — 넘어야 '평년보다 높음/낮음'
수치는 관측값의 상자 통계다. 공장 가동률·생산량이 아니다.
"""
import csv
import importlib.util
import io
import json
import math
import os
import sys
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DAILY_DIR = os.path.join(ROOT, "backtest", "sat")
MAPF = os.path.join(ROOT, "backtest", "sat", "eastasia-map.json")
XCF = os.path.join(ROOT, "backtest", "sat", "xcheck-2026-12.json")
OUT = os.path.join(ROOT, "backtest", "sat_zones.json")

LAG_DAYS = 12        # 공개까지 약 9일 — 여유를 두고 12일 지난 날만 확정으로 본다(덜 올라온 날을 적지 않으려고)
MAX_DAYS = 45        # 한 번에 받는 날 수(밀렸으면 여러 번에 나눠 따라잡는다)
WARN_HOLD = 30       # 궤도 읽기 경고가 있거나 궤도가 하나도 안 올라온 날은 이 날수가 지날 때까지 적지 않고 다음 실행에서 다시 받는다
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
# 이 사이트의 기존 테마 이름과의 연결(표시용 링크일 뿐 · 테마 점수·순위에는 쓰지 않는다)
LINK = {"semi": ["반도체", "반도체·메모리", "반도체·파운드리", "반도체 장비"], "batt": ["2차전지·배터리"], "auto": ["자동차·로봇"], "ship": ["조선·방산"],
        "steel": ["철강·금속"], "chem": ["정유", "원자재·유가"], "port": ["조선·방산"], "elec": ["전자부품"], "oil": ["원자재·유가"]}
XC_PICK = [("중국 5권역 NO2", "중국 산업생산(세계은행)"), ("중국 5권역 NO2", "중국 수출(세계은행)"), ("중국 5권역 NO2", "구리 선물 전년비"),
           ("철강 4지역 ÷ 권역", "열연강판 선물 전년비"), ("철강 4지역 ÷ 권역", "철광석 선물 전년비"),
           ("철강 4지역 ÷ 권역", "철강·금속 3개월 뒤 수익률"), ("중국 5권역 NO2", "반도체 3개월 뒤 수익률"), ("중국 5권역 NO2", "2차전지·배터리 3개월 뒤 수익률")]
FIRMS = ("noaa-20-viirs-c2", "J1_VIIRS_C2")
FIRE_HALF = (0.06, 0.07)   # 열원 상자 반폭 ≈ 13×13km
FIRE_MIN = 3               # 7일 동안 이만큼 이상 잡힌 지역만 적는다


def _sz():
    sp = importlib.util.spec_from_file_location("sat_zones", os.path.join(HERE, "sat-zones.py"))
    m = importlib.util.module_from_spec(sp)
    sp.loader.exec_module(m)
    return m


def daily_path(year):
    return os.path.join(DAILY_DIR, f"no2-daily-{year}.jsonl")


def read_daily():
    D = {}
    for fn in sorted(os.listdir(DAILY_DIR)):
        if not (fn.startswith("no2-daily-") and fn.endswith(".jsonl")):
            continue
        for ln in open(os.path.join(DAILY_DIR, fn), encoding="utf-8"):
            ln = ln.strip()
            if not ln:
                continue
            o = json.loads(ln)
            if o["d"] in D:
                raise SystemExit(f"일별 기록에 같은 날이 두 번 있습니다: {o['d']} ({fn})")
            if o["d"][:4] != fn[10:14]:
                raise SystemExit(f"일별 기록의 해가 파일 이름과 다릅니다: {o['d']} ({fn})")
            D[o["d"]] = o
    return D


def plan(last, today, lag=LAG_DAYS, cap=MAX_DAYS):
    """받을 날 목록 — 마지막으로 적은 날 다음 날부터, 확정으로 보는 날(오늘 − lag)까지."""
    a, b = date.fromisoformat(last) + timedelta(days=1), today - timedelta(days=lag)
    return [a + timedelta(days=i) for i in range(min(cap, (b - a).days + 1))] if b >= a else []


def accept(days, results, today, hold=WARN_HOLD):
    """앞에서부터 차례로 받아들인다. 목록을 못 받은 날, 경고가 있거나 궤도가 하나도 없는데 아직 hold일이 안 지난 날에서 멈춘다(날짜에 구멍을 내지 않는다)."""
    out = []
    for d, r in zip(days, results):
        if not r or r.get("err") or ((r.get("warn") or not r.get("orb")) and (today - d).days < hold):
            break
        o = {"d": d.isoformat(), "v": r.get("v") or "", "orb": r.get("orb") or 0, "z": r.get("z") or {}, "r": r.get("r") or {}}
        if r.get("warn"):
            o["warn"] = r["warn"]
        out.append(o)
    return out


def update(today):
    SZ = _sz()
    D = read_daily()
    if not D:
        raise SystemExit("일별 기록이 없습니다 — " + DAILY_DIR)
    last = max(D)
    days = plan(last, today)
    if not days:
        print(f"새로 확정된 날 없음 (마지막 {last} · 확정 기준 {today - timedelta(days=LAG_DAYS)})")
        return 0
    with ThreadPoolExecutor(max_workers=4) as ex:
        res = list(ex.map(SZ.no2_day, days))
    add = [o for o in accept(days, res, today) if o["d"] not in D]
    for o in add:
        with open(daily_path(o["d"][:4]), "a", encoding="utf-8") as f:
            f.write(json.dumps(o, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"받은 날 {len(days)} ({days[0]}~{days[-1]}) · 덧붙인 날 {len(add)} · 값 있는 날 {sum(1 for o in add if o['z'])}"
          + ("" if len(add) == len(days) else f" · {days[len(add)]}에서 멈춤(다음 실행에서 다시)"))
    return len(add)


def compute(D, zones, regname):
    """일별 기록 → 화면 자료(지역별 평년 대비 · 월별 계열). zones: [{key,name,region,lat,lon,grade,industry}]"""
    days = sorted(D)
    end = days[-1]                      # 마지막으로 적은 날(값이 없는 날이어도 그날까지의 90일을 본다)
    vers = {}
    for t in days:
        if D[t].get("v"):
            vers.setdefault(D[t]["v"], [t, t])[1] = t

    def pair(zk, rk):
        o = {}
        for t in days:
            z, r = (D[t].get("z") or {}).get(zk), (D[t].get("r") or {}).get(rk)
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
        mr = [[k, (round(sum(x[0] for x in mon[k]) / sum(x[1] for x in mon[k]), 3) if len(mon[k]) >= NEED_M else None),
               (round(sum(x[0] for x in mon[k]) / len(mon[k]), 1) if len(mon[k]) >= NEED_M else None), len(mon[k])] for k in ms]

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
        k = len(r["pri"]); st, pct, T, norm, rawn = "na", None, None, None, None
        if r["R"] is not None and r["n"] >= NEED and k >= 3 and sig:
            norm = sum(x[1] for x in r["pri"]) / k
            pct = (r["R"] / norm - 1) * 100
            T = (math.exp(2 * sig * math.sqrt(1 + 1 / k)) - 1) * 100
            st = "up" if pct > T else "dn" if pct < -T / (1 + T / 100) else "in"
            rawn = sum(x[2] for x in r["pri"]) / k
        Z[r["key"]] = dict(name=r["name"], lat=r["lat"], lon=r["lon"], reg=regname[r["region"]], ind=r["industry"], grade=r["grade"], valid=r["valid"], n=r["n"],
                           R=None if r["R"] is None else round(r["R"], 3), raw=None if r["raw"] is None else round(r["raw"], 1), st=st,
                           pct=None if pct is None else round(pct, 1), T=None if T is None else round(T, 1),
                           norm=None if st == "na" else round(norm, 3), rawpct=None if st == "na" else round((r["raw"] / rawn - 1) * 100, 1),
                           pri=[[y, round(a, 3), round(b, 1), n_] for y, a, b, n_ in r["pri"]], mon=r["mon"], w7=r["w7"], w30=r["w30"])
    themes = [dict(key=k, name=nm, zones=[z for z in zs if z in Z], fit=fit, link=LINK[k]) for k, nm, zs, fit in THEMES]
    themes = [t for t in themes if t["zones"]]
    ctrl = [k for k, v in Z.items() if v["grade"] == "대조"]
    return dict(meta=dict(asof=end, first=days[0], n_days=len(days),
                          source="Sentinel-5P TROPOMI 대류권 NO2(유럽우주국·코페르니쿠스 공식 L2 OFFL) · AWS 공개 저장소의 격자 자료에서 지역 상자 통계만 추출",
                          unit="µmol/m²", box="약 22×21km", win=WIN, need=NEED, sigma_pct=None if not sig else round((math.exp(sig) - 1) * 100, 1), versions=vers,
                          rule="주변 대비 농도 = 지역 상자 평균 ÷ 같은 날 권역 평균. 최근 90일 값을 지난 해들의 같은 90일 평균과 비교하고, 해마다 흔들린 크기의 2배를 넘어야 높음·낮음으로 색칠한다.",
                          credit="Contains modified Copernicus Sentinel data"),
                themes=themes, zones=Z, control=ctrl)


WATCH = ("steel", "chem", "port", "oil")   # 조기경보판이 보는 4개 산업 — econ.js의 SWV와 같아야 한다
CHK_FROM = date(2025, 1, 7)                 # 과거 이탈 빈도를 세기 시작하는 날(지난 해 3개가 모인 뒤 첫 화요일)


def drift(D, zones, regname, keys=None, start=CHK_FROM):
    """과거 이탈 빈도 — start부터 주마다 '그날까지의 자료만으로' 다시 판정해, 판정한 건수와 범위 밖(up·dn) 건수를 센다.
    화면의 '과거에 얼마나 자주 벗어났나' 한 줄에만 쓴다(판정 규칙·문턱은 건드리지 않는다)."""
    end, d, judged, out, weeks = max(D), start, 0, 0, 0
    while d.isoformat() <= end:
        doc = compute({t: v for t, v in D.items() if t <= d.isoformat()}, zones, regname)
        U = keys or sorted({z for t in doc["themes"] if t["key"] in WATCH for z in t["zones"]})
        st = [doc["zones"][k]["st"] for k in U if k in doc["zones"]]
        judged += sum(1 for x in st if x != "na")
        out += sum(1 for x in st if x in ("up", "dn"))
        weeks += 1
        d += timedelta(days=7)
    return {"from": start.isoformat(), "judged": judged, "out": out, "weeks": weeks} if judged else None


def xcheck():
    """2026-12-24에 한 번 돌린 교차검증(월별 전년비 상관) 요약 — 연구 기록을 그대로 옮긴다."""
    x = json.load(open(XCF, encoding="utf-8"))
    rows = []
    for a, b in XC_PICK:
        r = next(q for q in x["rows"] if q["a"] == a and q["b"] == b)
        rows.append(dict(a=a.replace("NO2", "NO₂"), b=b, n=r["n"], r0=r["r"].get("0"), lead=r["r"].get("1"), lag=r["r"].get("-1"), best=r["best"], rb=r["r"].get(str(r["best"]))))
    return dict(rows=rows, wb_last=x["wb_last"], run="2026-12-24", note="월별 전년 같은 달 대비 변화율끼리의 상관계수(−1~+1). 0.3 안팎은 약한 관계예요.")


def fire(zones):
    """NASA FIRMS 공개 7일 CSV(NOAA-20 VIIRS · 키 없음)에서 지역 상자 안 열 감지 건수. 받지 못하면 None(이전 값을 그대로 둔다)."""
    u = f"https://firms.modaps.eosdis.nasa.gov/data/active_fire/{FIRMS[0]}/csv/{FIRMS[1]}_Russia_Asia_7d.csv"
    try:
        b = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=180).read()
        rows = list(csv.DictReader(io.StringIO(b.decode("utf-8", "replace"))))
        if not rows or "latitude" not in rows[0] or "acq_date" not in rows[0]:
            print("열원 자료 형식이 다릅니다 — 이전 값을 둡니다")
            return None
    except Exception as e:
        print(f"열원 자료 받기 실패: {type(e).__name__} — 이전 값을 둡니다")
        return None
    ds = sorted({r["acq_date"] for r in rows})
    out = []
    for z in zones:
        hit = [r for r in rows if abs(float(r["latitude"]) - z["lat"]) <= FIRE_HALF[0] and abs(float(r["longitude"]) - z["lon"]) <= FIRE_HALF[1]]
        if len(hit) >= FIRE_MIN:
            out.append([z["name"], len(hit), round(sum(float(r.get("frp") or 0) for r in hit), 1), len({r["acq_date"] for r in hit})])
    out.sort(key=lambda r: -r[1])
    return dict(span=f"{ds[0]}~{ds[-1][5:]}", rows=out[:6], zero=f"나머지 지역은 {FIRE_MIN - 1}건 이하예요.", sat="NOAA-20")


def build(with_fire):
    SZ = _sz()
    zones = [dict(zip(("key", "name", "region", "lat", "lon", "grade", "industry", "theme"), z)) for z in SZ.ZONES]
    regname = {k: v[0] for k, v in SZ.REGIONS.items()}
    D = read_daily()
    doc = compute(D, zones, regname)
    doc["map"] = json.load(open(MAPF, encoding="utf-8"))
    doc["xc"] = xcheck()
    old = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
    f = fire(zones) if with_fire else None
    if f or old.get("fire"):
        doc["fire"] = f or old["fire"]   # 못 받았으면 이전 표를 그대로(기간이 함께 적혀 있다)
    c = drift(D, zones, regname)
    if c:
        doc["meta"]["chk"] = c
    # 갱신일 = 새 자료를 받으러 간 마지막 날(--update). 받지 않고 다시 만들기만 하면 이전 값을 그대로 둔다 — 화면이 이 날짜로 '자동 갱신이 멈췄는지'를 알린다.
    run = datetime.now(timezone.utc).date().isoformat() if with_fire else (old.get("meta") or {}).get("run")
    if run:
        doc["meta"]["run"] = run
    if not (doc["zones"] and doc["themes"] and doc["meta"]["asof"]):
        raise SystemExit("화면 자료가 비었습니다 — 저장하지 않습니다")
    json.dump(doc, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    c = defaultdict(int)
    for v in doc["zones"].values():
        c[v["st"]] += 1
    print(f"기준일 {doc['meta']['asof']} · 지역 {len(doc['zones'])} · 테마 {len(doc['themes'])} · 판정 {dict(c)} · 풀링 표준편차 {doc['meta']['sigma_pct']}% · {os.path.getsize(OUT):,}바이트")


def selftest():
    t = date(2026, 12, 24)
    assert plan("2026-12-15", t) == [], "확정 전인 날은 받지 않는다"
    assert [d.isoformat() for d in plan("2026-12-08", t)] == ["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]
    assert len(plan("2026-01-01", t)) == MAX_DAYS, "한 번에 받는 날 수 제한"
    ds = [date(2026, 12, 9) + timedelta(days=i) for i in range(4)]
    ok = {"v": "030000", "orb": 2, "z": {"bs": [10, 100.0, 12]}, "r": {"sh": [900, 80.0]}}
    assert len(accept(ds, [ok, ok, ok, ok], t)) == 4
    assert len(accept(ds, [ok, {"err": "URLError"}, ok, ok], t)) == 1, "목록 실패한 날에서 멈춘다(구멍 없음)"
    assert len(accept(ds, [ok, dict(ok, warn=["0500 X"]), ok, ok], t)) == 1, "경고가 있는 최근 날은 다음에 다시 받는다"
    assert len(accept(ds, [ok, dict(ok, warn=["0500 X"]), ok, ok], t + timedelta(days=40))) == 4, "오래 지나면 경고가 있어도 적는다"
    assert accept(ds, [dict(ok, z={})], t)[0]["z"] == {}, "구름으로 값이 없는 날도 한 줄로 적는다(다시 받지 않으려고)"
    assert accept(ds, [ok, {"v": "", "z": {}, "r": {}, "orb": 0}, ok], t) == accept(ds, [ok], t), "궤도가 하나도 없는 최근 날은 아직 안 올라온 것으로 본다"
    assert len(accept(ds, [ok, {"v": "", "z": {}, "r": {}, "orb": 0}, ok], t + timedelta(days=40))) == 3, "오래 지나도 없으면 빈 날로 적는다"
    # 규칙: 지역이 해마다 같은 비율이면 '범위 안', 올해만 크게 높으면 '높음'
    D, zs = {}, [dict(key=k, name=k, region="rg", lat=0, lon=0, grade="정확", industry="") for k in ("a", "b", "c")]
    import random
    rnd = random.Random(7)
    for y in range(2022, 2027):
        for i in range(120):
            d = date(y, 9, 1) + timedelta(days=i)
            if d > date(2026, 12, 1):
                break
            base = 100 * (1 + 0.3 * rnd.random())
            D[d.isoformat()] = {"d": d.isoformat(), "v": "1", "z": {"a": [9, base * 1.2 * (1 + 0.04 * rnd.gauss(0, 1)), 10], "b": [9, base * 1.5 * (1 + 0.04 * rnd.gauss(0, 1)), 10],
                                                                    "c": [9, base * (2.4 if y == 2026 else 1.2) * (1 + 0.04 * rnd.gauss(0, 1)), 10]}, "r": {"rg": [500, base]}}
    doc = compute(D, zs, {"rg": "시험 권역"})
    assert doc["zones"]["a"]["st"] == "in" and doc["zones"]["b"]["st"] == "in", doc["zones"]["a"]
    assert doc["zones"]["c"]["st"] == "up" and doc["zones"]["c"]["pct"] > 80, doc["zones"]["c"]["pct"]
    D2 = {t: v for t, v in D.items() if t >= "2025-01-01"}
    assert compute(D2, zs, {"rg": "x"})["zones"]["c"]["st"] == "na", "비교할 지난 해가 3개 미만이면 판정 불가"
    c = drift(D, zs, {"rg": "시험 권역"}, keys=["a", "b", "c"], start=date(2026, 11, 3))
    assert c and c["weeks"] == 5 and c["judged"] == 15 and 1 <= c["out"] <= 5, c      # 주마다 그날까지의 자료로 다시 판정 — 올해만 높은 c만 범위 밖
    assert drift(D2, zs, {"rg": "x"}, keys=["a", "b", "c"], start=date(2026, 11, 3)) is None, "판정한 건이 없으면 적지 않는다"
    print("selftest 통과")


if __name__ == "__main__":
    a = sys.argv[1:]
    if "--selftest" in a:
        selftest()
    else:
        up = "--update" in a
        if up:
            update(datetime.now(timezone.utc).date())
        build(with_fire=up)
