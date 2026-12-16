#!/usr/bin/env python3
"""원장 전수 점검 (읽기 전용 — 원장 파일을 고치지 않는다).

signals.json의 hist(최근 60거래일)와 history/{us,kr}/YYYY-MM-DD.json 스냅샷 전체를 훑어
아래를 센다. 결과는 요약만 찍고(--json 경로를 주면 상세를 파일로) 원장은 건드리지 않는다.

  1) 액면분할·역분할 — 이웃한 두 거래일 행에서 '전날 종가 × (1 + 오늘 등락률)'과 '오늘 종가'의 비율.
     야후는 그날 분할을 반영한 이력으로 등락률을 내므로, 원장 종가 비율과 정수배로 어긋나면 분할이다.
  2) 중간 봉 누락 흔적 — 위 비율이 정수배가 아닌데 0.5% 넘게 어긋나는 행(그날 야후 이력에 봉이 빠져
     등락률·이평이 다른 날 기준으로 계산된 것). 2026-11-24 SNDK가 이 경우다.
  3) 원장 구멍 — 그 시장 거래일(거래소 달력 ∩ 그날 스냅샷 존재)에 그 종목 행이 없는 날.
     연속 3거래일 이하는 '구멍', 4거래일 이상은 '긴 공백'(관심종목에서 빠졌다 돌아온 기간 등)으로 따로 센다.
  4) 휴장일 행 — 거래소 달력상 휴장인 날짜의 스냅샷·행.
  5) 중복 — 같은 스냅샷 안 같은 티커, hist 안 같은 날짜, 날짜 역순.
  6) 국장 행의 미국 지표 시점 — market_vxn·market_ret20이 '같은 날짜 미국 값'(국장 마감 15:30 KST 뒤
     다음 날 06:00 KST에 나오는 값 = 미래 참조)인지 '직전 미국 거래일 값'인지.
  7) 결측 — 최근 hist 행의 핵심 필드 None 개수.

사용: python3 tools/ledger-audit.py [--json out.json]
"""
import json, os, sys, bisect, glob
from collections import defaultdict, Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPLIT_NS = list(range(2, 51))


def is_kr(t):
    return t.endswith(".KS") or t.endswith(".KQ")


def load_snapshots(mk):
    out = {}
    for p in sorted(glob.glob(os.path.join(ROOT, "history", mk, "*.json"))):
        d = os.path.basename(p)[:-5]
        try:
            out[d] = json.load(open(p, encoding="utf-8"))
        except Exception as e:
            print(f"  ⚠ 스냅샷 읽기 실패 {mk}/{d}: {e}")
    return out


def calendar_sessions(mk, lo, hi):
    try:
        import exchange_calendars as xc, pandas as pd
        cal = xc.get_calendar("XKRX" if mk == "kr" else "XNYS")
        return [s.strftime("%Y-%m-%d") for s in cal.sessions_in_range(pd.Timestamp(lo), pd.Timestamp(hi))]
    except Exception as e:
        print(f"  ⚠ 거래소 달력 없음({e}) — 휴장일 점검 생략")
        return None


def classify(prev_px, px, chg):
    """이웃 거래일 두 행 → ('ok'|'split'|'rsplit'|'gap', factor, n)."""
    if not all(isinstance(v, (int, float)) for v in (prev_px, px, chg)) or prev_px <= 0 or px <= 0 or chg <= -100:
        return None, None, None
    f = prev_px * (1 + chg / 100.0) / px
    if abs(f - 1) <= 0.005:
        return "ok", f, 1
    for n in SPLIT_NS:
        if abs(f / n - 1) < 0.03:
            return "split", f, n
        if abs(f * n - 1) < 0.03:
            return "rsplit", f, n
    return "gap", f, None


def main():
    out_json = sys.argv[sys.argv.index("--json") + 1] if "--json" in sys.argv else None
    sig = json.load(open(os.path.join(ROOT, "signals.json"), encoding="utf-8"))
    F = sig["hist_fields"]; I = {k: i for i, k in enumerate(F)}
    report = {"splits": [], "gaps": [], "holes": {}, "holiday_rows": [], "dups": [], "kr_lookahead": {}, "missing": {}}
    print("━━ 원장 전수 점검 (읽기 전용) ━━")

    # ── 스냅샷(8/10~) 기반: 분할·누락 흔적·구멍·휴장일·중복 ──
    snaps = {mk: load_snapshots(mk) for mk in ("us", "kr")}
    for mk in ("us", "kr"):
        S = snaps[mk]
        days = sorted(S)
        if not days:
            continue
        sess = calendar_sessions(mk, days[0], days[-1])
        sset = set(sess or [])
        hol = [d for d in days if sess is not None and d not in sset]
        miss_files = [d for d in (sess or []) if d not in S and d <= days[-1]]
        series = defaultdict(dict)
        dup = 0
        for d in days:
            seen = set()
            for r in S[d].get("stocks") or []:
                t = r.get("ticker")
                if not t:
                    continue
                if t in seen:
                    dup += 1; report["dups"].append([mk, d, t])
                seen.add(t)
                if str(r.get("last_date") or d) != d:
                    continue     # 그날 새 봉이 아닌(이월된) 행은 그날 관측이 아니다
                series[t][d] = r
        # 이웃 거래일 쌍만 비교한다(구멍을 건너뛴 쌍은 등락률 기준일이 달라 비교 불가)
        order = sess if sess is not None else days
        pos = {d: i for i, d in enumerate(order)}
        nsplit = ngap = npairs = 0
        holes, long_gaps = Counter(), Counter()     # 짧은 구멍(연속 3거래일 이하) · 긴 공백(관심종목 이탈·재편입 등)
        for t, rows in series.items():
            ds = sorted(rows)
            first, last = ds[0], ds[-1]
            run = 0
            for d in order:
                if first < d < last and d in S and d not in rows:
                    run += 1
                    continue
                if run:
                    (holes if run <= 3 else long_gaps)[t] += run
                run = 0
            for a, b in zip(ds, ds[1:]):
                if a not in pos or b not in pos or pos[b] - pos[a] != 1:
                    continue
                kind, f, n = classify(rows[a].get("price"), rows[b].get("price"), rows[b].get("change_1d"))
                if kind is None:
                    continue
                npairs += 1
                if kind in ("split", "rsplit"):
                    nsplit += 1
                    report["splits"].append({"market": mk, "ticker": t, "date": b, "kind": "분할" if kind == "split" else "역분할",
                                             "ratio": f"{n}:1" if kind == "split" else f"1:{n}", "factor": round(f, 4),
                                             "prev_price": rows[a].get("price"), "price": rows[b].get("price"), "change_1d": rows[b].get("change_1d")})
                elif kind == "gap":
                    ngap += 1
                    report["gaps"].append({"market": mk, "ticker": t, "date": b, "dev_pct": round((f - 1) * 100, 2),
                                           "implied_prev": round(rows[b]["price"] / (1 + rows[b]["change_1d"] / 100), 4), "ledger_prev": rows[a].get("price")})
        report["holes"][mk] = dict(holes)
        report.setdefault("long_gaps", {})[mk] = dict(long_gaps)
        report["holiday_rows"] += [[mk, d] for d in hol]
        print(f"[{mk}] 스냅샷 {len(days)}일({days[0]}~{days[-1]}) · 종목 {len(series)} · 이웃 거래일 쌍 {npairs:,}")
        print(f"   분할·역분할 {nsplit} · 중간 봉 누락 흔적(0.5% 넘게 어긋남) {ngap} · 종목 구멍 {sum(holes.values())}행({len(holes)}종목)"
              f" · 긴 공백(연속 4거래일+, 관심종목 이탈·재편입 등) {sum(long_gaps.values())}행({len(long_gaps)}종목)"
              f" · 스냅샷 없는 거래일 {len(miss_files)}{(' ' + ','.join(miss_files[:6])) if miss_files else ''} · 휴장일 스냅샷 {len(hol)} · 중복 {dup}")

    # ── signals.json hist: 중복·역순·결측·국장 미국 지표 시점 ──
    us_vxn, us_days = {}, set()
    for s in sig["stocks"]:
        if is_kr(s["ticker"]):
            continue
        for h in s.get("hist") or []:
            us_days.add(h[0])
            v = h[I["market_vxn"]] if len(h) > I["market_vxn"] else None
            if v is not None:
                us_vxn.setdefault(h[0], v)
    q20 = {str(x[0]): x[3] for x in ((sig.get("market") or {}).get("hist") or []) if isinstance(x, list) and len(x) >= 4}
    ukeys, qkeys = sorted(us_vxn), sorted(q20)

    def prev_key(keys, d):
        i = bisect.bisect_left(keys, d)
        return keys[i - 1] if i > 0 else None

    la = Counter(); bad_order = 0; dupd = 0
    miss = Counter(); nrows = 0
    KEYF = ["price", "change_1d", "ma5", "ma20", "ma60", "rsi", "macd_hist", "bb_pos", "vol_ratio", "atr_pct", "open"]
    for s in sig["stocks"]:
        t = s["ticker"]; hs = s.get("hist") or []
        ds = [h[0] for h in hs]
        if ds != sorted(ds):
            bad_order += 1
        dupd += len(ds) - len(set(ds))
        for h in hs[-20:]:
            nrows += 1
            for k in KEYF:
                if I[k] >= len(h) or h[I[k]] is None:
                    miss[k] += 1
        if not is_kr(t):
            continue
        for h in hs:
            d = h[0]
            v = h[I["market_vxn"]] if len(h) > I["market_vxn"] else None
            a, p = us_vxn.get(d), us_vxn.get(prev_key(ukeys, d) or "")
            if v is None: la["vxn_none"] += 1
            elif a is not None and abs(v - a) < 1e-4 and not (p is not None and abs(v - p) < 1e-4): la["vxn_same_date"] += 1
            elif p is not None and abs(v - p) < 1e-4 and not (a is not None and abs(v - a) < 1e-4): la["vxn_prev_date"] += 1
            else: la["vxn_other"] += 1
            r = h[I["market_ret20"]]
            a2, p2 = q20.get(d), q20.get(prev_key(qkeys, d) or "")
            if r is None: la["ret20_none"] += 1
            elif a2 is not None and abs(r - a2) < 1e-6 and not (p2 is not None and abs(r - p2) < 1e-6): la["ret20_same_date"] += 1
            elif p2 is not None and abs(r - p2) < 1e-6: la["ret20_prev_date"] += 1
            else: la["ret20_other"] += 1
    report["kr_lookahead"] = dict(la)
    report["missing"] = {"rows": nrows, **dict(miss)}
    print(f"[hist] 날짜 역순 종목 {bad_order} · 같은 날짜 중복 {dupd} · 최근 20행 결측 {dict(miss) or 0}(행 {nrows:,})")
    print(f"[국장 미국 지표] VXN 같은 날짜(미래 참조) {la['vxn_same_date']:,} · 직전 미국일 {la['vxn_prev_date']:,} · 없음 {la['vxn_none']} · 기타 {la['vxn_other']}"
          f" | QQQ 20일 같은 날짜 {la['ret20_same_date']:,} · 직전 {la['ret20_prev_date']:,} · 없음 {la['ret20_none']} · 기타 {la['ret20_other']}")
    if report["splits"]:
        print("분할·역분할 목록:")
        for x in report["splits"]:
            print(f"   {x['market']} {x['ticker']} {x['date']} {x['kind']} {x['ratio']} (원장 {x['prev_price']}→{x['price']}, 등락률 {x['change_1d']}%)")
    if report["gaps"]:
        g = sorted(report["gaps"], key=lambda x: -abs(x["dev_pct"]))
        print(f"중간 봉 누락 흔적 상위 {min(12, len(g))}/{len(g)}: " + " · ".join(f"{x['ticker']} {x['date'][5:]} {x['dev_pct']:+.1f}%" for x in g[:12]))
    if out_json:
        json.dump(report, open(out_json, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print("상세:", out_json)


if __name__ == "__main__":
    main()
