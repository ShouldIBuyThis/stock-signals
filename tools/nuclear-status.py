#!/usr/bin/env python3
"""미국 원전 가동 상태 — EIA 공식 대량 파일(NUC_STATUS.zip)을 하루 한 번 받아 화면용 요약을 만든다.

  python tools/nuclear-status.py --out backtest/nuclear_status.json     # 받아서 요약 저장(바뀐 게 없으면 쓰지 않음)
  python tools/nuclear-status.py --zip 파일.zip --print                  # 이미 받은 파일로 요약만 출력
  python tools/nuclear-status.py --compare backtest/economic_history/us_nuc_util.json   # 저장된 NRC 평균 출력과 비교(출력만)
  python tools/nuclear-status.py --selftest                             # 가짜 자료로 계산 검사(외부 요청 없음)

- 출처: U.S. Energy Information Administration (EIA) "Status of U.S. Nuclear Outages" 대량 파일.
  원자료는 원자력규제위원회(NRC) 일일 원자로 출력 보고(Power Reactor Status Report). 연방 공공 자료이며 출처를 표기한다.
- 요청은 실행당 1회. 거절되면 다시 부르지 않고 이전 파일을 그대로 둔다(접근 제한 우회 없음).
- 연구·표시 자료다(원장 아님). 테마 점수·순위·신호 산식에는 쓰지 않는다 — 기존 `us_nuc_util`(NRC 호기 단순 평균)과
  정의가 달라(설비 용량 가중) 바꿔 끼우지 않는다.
- 새 점수·추정값을 만들지 않는다. 파일의 값(설비 MW, 정지 MW, 정지 비율)과 그 평균·최저·최고만 옮긴다.
"""
import argparse
import datetime as dt
import io
import json
import os
import re
import sys
import urllib.request
import zipfile

URL = "https://www.eia.gov/opendata/bulk/NUC_STATUS.zip"
UA = {"Accept": "*/*"}      # 식별자는 urllib 기본값(Python-urllib/3.x)을 그대로 보낸다
BASE_YEARS = 5            # 평년 = 직전 5개 연도의 같은 주 평균
D90 = 90
NAME_RE = re.compile(r"^Nuclear generating capacity percent outage for generator (\S+) at (.+?),? daily$")
UNIT_RE = re.compile(r"^NUC_STATUS\.OUT_PCT\.(\d+-\w+)\.D$")
SEASONS = (("winter", (12, 1, 2)), ("spring", (3, 4, 5)), ("summer", (6, 7, 8)), ("fall", (9, 10, 11)))


def fetch(url=URL, timeout=180):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.read()


def read_series(blob):
    """zip 안의 줄 단위 JSON에서 계열을 꺼낸다 → {series_id: 원 객체}"""
    z = zipfile.ZipFile(io.BytesIO(blob))
    ser = {}
    for line in z.read(z.namelist()[0]).decode("utf-8", "replace").splitlines():
        if line.startswith("{") and '"series_id"' in line:
            try:
                o = json.loads(line)
            except ValueError:
                continue
            ser[o["series_id"]] = o
    return ser


def num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def daymap(o):
    return {str(a): float(b) for a, b in (o or {}).get("data", []) if num(b)}


def iso(d8):
    return f"{d8[:4]}-{d8[4:6]}-{d8[6:8]}"


def date(d8):
    return dt.date(int(d8[:4]), int(d8[4:6]), int(d8[6:8]))


def week(d8):
    """1월 1일부터 7일씩 끊은 주(1~52, 마지막 주는 남은 하루이틀을 품는다).
    ISO 주차를 쓰면 53주차가 일부 해에만 있어 평년값이 사흘치로 계산되는 주가 생긴다."""
    return min((date(d8).timetuple().tm_yday - 1) // 7 + 1, 52)


def summarize(ser, today=None):
    """화면용 요약. 검증에 실패하면 ValueError."""
    usp = ser.get("NUC_STATUS.OUT_PCT.US.D")
    if not usp:
        raise ValueError("미국 전체 정지 비율 계열(NUC_STATUS.OUT_PCT.US.D)이 없음")
    pct, cap, out = daymap(usp), daymap(ser.get("NUC_STATUS.CAP.US.D")), daymap(ser.get("NUC_STATUS.OUT.US.D"))
    days = sorted(pct)
    if len(days) < 400:
        raise ValueError(f"일별 관측이 너무 적음({len(days)}일)")
    last = days[-1]
    if not all(0 <= pct[d] <= 100 for d in days[-400:]):
        raise ValueError("정지 비율이 0~100 범위를 벗어남")
    if today is not None and (today - date(last)).days > 10:
        raise ValueError(f"마지막 관측일({iso(last)})이 열흘 넘게 묵음")
    if last not in cap or last not in out:
        raise ValueError("마지막 관측일의 설비·정지 MW가 없음")

    y1 = date(last).year - 1
    y0 = y1 - BASE_YEARS + 1
    base = [d for d in days if y0 <= int(d[:4]) <= y1]
    if len({d[:4] for d in base}) < BASE_YEARS:
        raise ValueError(f"평년 계산에 쓸 {y0}~{y1}년 자료가 모자람")
    wk = {}
    for d in base:
        wk.setdefault(week(d), []).append(pct[d])
    band = [[w, round(sum(v) / len(v), 2), round(min(v), 2), round(max(v), 2)] for w, v in sorted(wk.items())]
    w_now = week(last)
    norm = next((b[1] for b in band if b[0] == w_now), None)
    if norm is None:
        raise ValueError(f"{w_now}주차 평년값이 없음")
    season = []
    for key, ms in SEASONS:
        v = [pct[d] for d in base if int(d[4:6]) in ms]
        season.append([key, round(sum(v) / len(v), 2)])
    now_season = next(k for k, ms in SEASONS if date(last).month in ms)

    units = []
    for sid, o in ser.items():
        m = UNIT_RE.match(sid)
        if not m:
            continue
        up = daymap(o)
        uc = daymap(ser.get(f"NUC_STATUS.CAP.{m.group(1)}.D")).get(last)
        if last not in up or not uc or uc <= 0:
            continue                                   # 그날 보고가 없거나 설비가 0인 호기(영구 정지 등)는 세지 않는다
        nm = NAME_RE.sub(r"\2 \1", o.get("name", "")) or m.group(1)
        units.append([nm.strip(), round(uc), round(up[last], 1)])
    if not 60 <= len(units) <= 120:
        raise ValueError(f"호기 수가 이상함({len(units)}기)")
    capsum = sum(u[1] for u in units)
    if abs(capsum - cap[last]) > 0.02 * cap[last]:
        raise ValueError(f"호기 설비 합({capsum:,.0f}MW)이 전체 설비({cap[last]:,.0f}MW)와 2% 넘게 다름")
    units.sort(key=lambda u: (-u[2], u[0]))            # 정지 → 출력 낮춤 → 정상, 같은 상태는 이름순
    off = sum(1 for u in units if u[2] >= 99.9)
    red = sum(1 for u in units if 0 < u[2] < 99.9)

    run, nrun = 100 - pct[last], 100 - norm
    d90 = days[-D90:]
    return {
        "meta": {"asof": iso(last), "source_updated": usp.get("last_updated"),
                 "source": "U.S. Energy Information Administration (EIA), Status of U.S. Nuclear Outages",
                 "raw": "U.S. Nuclear Regulatory Commission (NRC), Power Reactor Status Report",
                 "url": URL, "base_years": [y0, y1], "week": w_now,
                 "note": "표시 전용 자료 — 테마 점수·순위·신호에는 쓰지 않는다. 가동률 = 100 − 정지 비율(설비 용량 가중)."},
        "us": {"cap_mw": round(cap[last]), "out_mw": round(out[last]), "out_pct": round(pct[last], 2), "run_pct": round(run, 2),
               "norm_out_pct": norm, "norm_run_pct": round(nrun, 2), "vs_norm": round(run / nrun * 100, 1) if nrun > 0 else None},
        "units": {"n": len(units), "on": len(units) - off - red, "reduced": red, "off": off, "list": units},
        "season": {"now": now_season, "rows": season},
        "week_band": band,
        "d90": {"start": iso(d90[0]), "days": [iso(d)[5:] for d in d90], "v": [round(pct[d], 2) for d in d90]},
    }


def compare(ser, hist_path):
    """저장된 NRC 호기 단순 평균 출력(us_nuc_util)과 EIA 설비 가중 가동률을 같은 날짜끼리 비교한다(출력만, 저장 없음)."""
    with open(hist_path, encoding="utf-8") as f:
        obs = json.load(f).get("obs") or {}
    pct = daymap(ser["NUC_STATUS.OUT_PCT.US.D"])
    P = [(d, float(v[0]), 100 - pct[d.replace("-", "")]) for d, v in sorted(obs.items()) if d.replace("-", "") in pct and num(v[0])]
    if len(P) < 30:
        print(f"비교할 날짜가 모자람({len(P)}일)")
        return
    n = len(P)
    a, b = [p[1] for p in P], [p[2] for p in P]
    diff = [y - x for x, y in zip(a, b)]
    ma, mb = sum(a) / n, sum(b) / n
    cov = sum((x - ma) * (y - mb) for x, y in zip(a, b))
    va, vb = sum((x - ma) ** 2 for x in a), sum((y - mb) ** 2 for y in b)
    print(f"비교 {n}일 ({P[0][0]} ~ {P[-1][0]}) · 저장된 NRC 단순 평균 출력 vs EIA 설비 가중 가동률")
    print(f"  평균: NRC {ma:.2f}% · EIA {mb:.2f}% · 차이(EIA−NRC) 평균 {sum(diff) / n:+.2f}%p · 절대 평균 {sum(abs(x) for x in diff) / n:.2f}%p · 최대 {max(diff, key=abs):+.2f}%p")
    print(f"  상관계수 {cov / (va * vb) ** 0.5:.4f} · 1%p 넘게 다른 날 {sum(1 for x in diff if abs(x) > 1)}일 · 3%p 넘게 다른 날 {sum(1 for x in diff if abs(x) > 3)}일")
    by = {x[0]: x for x in P}
    for lag, nm in ((364, "작년 같은 날 대비 변화율"),):
        rows = []
        for d, x, y in P:
            p = by.get((dt.date.fromisoformat(d) - dt.timedelta(days=lag)).isoformat())
            if p:
                rows.append(((x / p[1] - 1) * 100, (y / p[2] - 1) * 100))
        if rows:
            dd = [q - p for p, q in rows]
            print(f"  {nm}: 겹치는 {len(rows)}일 · 차이 평균 {sum(dd) / len(dd):+.2f}%p · 부호가 다른 날 {sum(1 for p, q in rows if p * q < 0)}일")
        else:
            print(f"  {nm}: 저장 기간이 1년 남짓이라 겹치는 날이 없음")
    print("  최근 10일(NRC / EIA): " + " ".join(f"{d[5:]}:{x:.1f}/{y:.1f}" for d, x, y in P[-10:]))


def write_if_changed(path, new):
    try:
        with open(path, encoding="utf-8") as f:
            old = json.load(f)
    except (OSError, ValueError):
        old = None
    if old and (old.get("meta") or {}).get("asof", "") > new["meta"]["asof"]:
        print(f"저장된 자료({old['meta']['asof']})가 더 새로움 — 쓰지 않음")
        return False
    if old == new:
        print("변경 없음")
        return False
    with open(path, "w", encoding="utf-8") as f:
        json.dump(new, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    return True


def fake_series(last=dt.date(2026, 12, 23), units=6):
    """검사용 가짜 계열 — 매년 같은 모양(주차 × 0.2%), 마지막 날만 따로 정한다."""
    days = [last - dt.timedelta(days=i) for i in range(6 * 366)]
    f = lambda d: d.strftime("%Y%m%d")
    pct = {f(d): round(week(f(d)) * 0.2, 2) for d in days}
    ser = {}
    caps = [1000] * units
    outs = [100.0, 50.0] + [0.0] * (units - 2)          # 1기 정지, 1기 절반 출력
    tot = sum(caps)
    pct[f(last)] = round(sum(c * o / 100 for c, o in zip(caps, outs)) / tot * 100, 2)
    ser["NUC_STATUS.OUT_PCT.US.D"] = {"series_id": "NUC_STATUS.OUT_PCT.US.D", "last_updated": "t", "data": [[k, v] for k, v in sorted(pct.items(), reverse=True)]}
    ser["NUC_STATUS.CAP.US.D"] = {"data": [[k, tot] for k in pct]}
    ser["NUC_STATUS.OUT.US.D"] = {"data": [[k, round(tot * v / 100)] for k, v in pct.items()]}
    for i, (c, o) in enumerate(zip(caps, outs)):
        sid = f"{100 + i}-1"
        ser[f"NUC_STATUS.OUT_PCT.{sid}.D"] = {"name": f"Nuclear generating capacity percent outage for generator 1 at Plant {chr(65 + i)}, daily", "data": [[f(last), o]]}
        ser[f"NUC_STATUS.CAP.{sid}.D"] = {"data": [[f(last), c]]}
    ser["NUC_STATUS.OUT_PCT.999-1.D"] = {"name": "x", "data": [[f(last), 100.0]]}      # 설비 0 → 세지 않아야 한다
    ser["NUC_STATUS.CAP.999-1.D"] = {"data": [[f(last), 0]]}
    return ser


def selftest():
    last = dt.date(2026, 12, 23)
    ser = fake_series(last, 80)
    s = summarize(ser, today=last + dt.timedelta(days=1))
    w = week(last.strftime("%Y%m%d"))
    ok = [
        ("관측일", s["meta"]["asof"] == "2026-12-23"),
        ("평년 기준 연도", s["meta"]["base_years"] == [2021, 2025]),
        ("호기 수(설비 0 제외)", s["units"]["n"] == 80 and s["units"]["off"] == 1 and s["units"]["reduced"] == 1 and s["units"]["on"] == 78),
        ("정지 비율", s["us"]["out_pct"] == 1.88 and s["us"]["run_pct"] == 98.12),
        ("평년(같은 주 5년 평균)", abs(s["us"]["norm_out_pct"] - w * 0.2) < 1e-9 and s["us"]["norm_run_pct"] == round(100 - w * 0.2, 2)),
        ("평년 대비", s["us"]["vs_norm"] == round(98.12 / (100 - w * 0.2) * 100, 1)),
        ("주차 띠(52주, 모든 주에 5개 연도)", [b[0] for b in s["week_band"]] == list(range(1, 53)) and all(b[2] <= b[1] <= b[3] for b in s["week_band"])),
        ("계절", [r[0] for r in s["season"]["rows"]] == ["winter", "spring", "summer", "fall"] and s["season"]["now"] == "winter"),
        ("90일", len(s["d90"]["v"]) == 90 and s["d90"]["days"][-1] == "12-23"),
        ("정렬(정지가 먼저)", s["units"]["list"][0][2] == 100.0 and s["units"]["list"][1][2] == 50.0),
    ]
    bad = dict(ser)
    bad["NUC_STATUS.CAP.US.D"] = {"data": [[k, 50000] for k, _ in ser["NUC_STATUS.OUT_PCT.US.D"]["data"]]}
    for nm, fn in (("설비 합 불일치 거부", lambda: summarize(bad, today=last)), ("묵은 자료 거부", lambda: summarize(ser, today=last + dt.timedelta(days=30))),
                   ("호기 수 이상 거부", lambda: summarize(fake_series(last, 6), today=last))):
        try:
            fn()
            ok.append((nm, False))
        except ValueError:
            ok.append((nm, True))
    for nm, v in ok:
        print(("  ✓ " if v else "  ✗ ") + nm)
    return all(v for _, v in ok)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--out")
    a.add_argument("--zip")
    a.add_argument("--compare")
    a.add_argument("--print", action="store_true")
    a.add_argument("--selftest", action="store_true")
    a = a.parse_args()
    if a.selftest:
        sys.exit(0 if selftest() else 1)
    try:
        blob = open(a.zip, "rb").read() if a.zip else fetch()
    except Exception as e:
        print(f"::warning::원전 가동 자료를 받지 못함 — 이전 파일 유지: {type(e).__name__} {str(e)[:160]}")
        sys.exit(0)
    ser = read_series(blob)
    try:
        s = summarize(ser, today=dt.datetime.now(dt.timezone.utc).date())
    except ValueError as e:
        print(f"::warning::원전 가동 자료 검증 실패 — 이전 파일 유지: {e}")
        sys.exit(0)
    u, m = s["us"], s["meta"]
    print(f"관측일 {m['asof']} · 원 파일 {len(blob):,}바이트 · 계열 {len(ser)}개")
    print(f"가동률 {u['run_pct']}% (정지 {u['out_mw']:,} / 설비 {u['cap_mw']:,}MW) · 평년({m['base_years'][0]}~{m['base_years'][1]}년 같은 주) {u['norm_run_pct']}% · 평년 대비 {u['vs_norm']}%")
    print(f"호기 {s['units']['n']}기: 정상 {s['units']['on']} · 출력 낮춤 {s['units']['reduced']} · 정지 {s['units']['off']}")
    if a.compare:
        compare(ser, a.compare)
    if a.print:
        print("JSON " + json.dumps(s, ensure_ascii=False, separators=(",", ":")))
    if a.out and write_if_changed(a.out, s):
        print(f"저장 {a.out} · {os.path.getsize(a.out):,}바이트")


if __name__ == "__main__":
    main()
