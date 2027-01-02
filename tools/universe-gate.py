#!/usr/bin/env python3
"""종목군 재검증을 언제 돌릴지 정하고, 새 결과를 올려도 되는지 본다(읽기 전용).

  ① 관심종목에 들어왔는데 아직 과거 신호를 검증하지 않은 종목이 있으면 → added
  ①-2 검증한 종목이 관심종목에서 빠졌으면                              → removed (나라별 성적에서 그 종목이 빠진 값으로 다시 센다. 지난 결과 파일은 그대로)
  ② 그 주 한국·미국 마지막 거래가 끝났는데 그 뒤의 검증이 없으면        → weekly (토요일 주간 브리핑의 로봇 자체 점검이 이 결과를 읽는다)
  장중이거나 곧 열리면 기다린다 — 덜 끝난 하루치 가격이 섞이기 때문이다.

사용: python tools/universe-gate.py [--force]                              (GITHUB_OUTPUT에 go=1/0 · why=added|removed|weekly|manual)
      python tools/universe-gate.py --verify NEW --old OLD --dir NEWDIR    (이상하면 1로 끝난다 → 아무것도 올리지 않고 지난 결과를 그대로 둔다)
      python tools/universe-gate.py --selftest
"""
import argparse, datetime as dt, importlib.util, json, math, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); KST = dt.timezone(dt.timedelta(hours=9)); U = os.path.join(ROOT, "backtest", "universe")
J = lambda p: json.load(open(p, encoding="utf-8")) if p and os.path.exists(p) else None
iso = lambda s: dt.datetime.fromisoformat(s.replace("Z", "+00:00"))


def theme_only():
    """테마 계산에만 쓰고 신호를 내지 않는 종목 — 화면 코드의 목록을 그대로 읽는다."""
    m = re.search(r"const THEME_ONLY_TICKERS = new Set\(\[(.*?)\]\)", open(os.path.join(ROOT, "index.html"), encoding="utf-8").read(), re.S)
    return set(re.findall(r'"([^"]+)"', re.sub(r"/\*.*?\*/|//[^\n]*", "", m.group(1), flags=re.S)))


def week(now, C):
    """가장 최근에 끝난 거래 주 — (두 시장 중 늦은 마감, {시장: 마지막 거래일}). C = tools/weekly-journal.py의 거래소 달력."""
    d = now.astimezone(KST).date(); mon = d - dt.timedelta(days=d.weekday())
    for k in range(3):
        five = [mon - dt.timedelta(days=7 * k - i) for i in range(5)]; last = {m: max((x for x in five if C.on(m, x)), default=None) for m in ("us", "kr")}
        end = [C.close(m, x) for m, x in last.items() if x]
        if end and max(end) <= now:
            return max(end), last
    return None, {}


def busy(now, C):
    """장중이거나 20분 안에 여는 시장."""
    for m in ("us", "kr"):
        for o, c in C.S[m].values():
            if o - dt.timedelta(minutes=20) <= now <= c + dt.timedelta(minutes=25):
                return m
    return None


def decide(now, stocks, chk, C, skip=(), force=False):
    m = busy(now, C)
    if m:
        return 0, "", ("미국" if m == "us" else "한국") + "장이 열려 있거나 막 끝나 기다림"
    made = iso(chk["made"]) if chk else None; tried = set(chk["t"]) | ({f.split(" ")[0] for f in chk["fail"]["now"]} if now - made < dt.timedelta(days=6) else set()) if chk else set()
    new = sorted(s["ticker"] for s in stocks if s["ticker"] not in tried and s["ticker"] not in skip)
    gone = sorted(set(chk["t"]) - {s["ticker"] for s in stocks}) if chk else []
    fin, last = week(now, C); due = fin and (not made or made < fin)
    if due and now < fin + dt.timedelta(hours=6):                     # 이 주 마지막 종가가 원장에 들어온 뒤에 센다. 여섯 시간이 지나도 안 들어오면 그냥 센다
        have = {k: max((s.get("last_date") or "" for s in stocks if s["ticker"].endswith((".KS", ".KQ")) == (k == "kr")), default="") for k in ("us", "kr")}
        if any(x and have[k] < x.isoformat() for k, x in last.items()):
            due = False
    if due:
        return 1, "weekly", f"이번 주 마지막 거래({max(x for x in last.values() if x)}) 뒤의 검증이 없음" + (f" · 새 종목 {', '.join(new)}" if new else "")
    if new:
        return 1, "added", "처음 검증할 종목 " + ", ".join(new)
    if gone:
        return 1, "removed", "관심종목에서 빠진 종목 " + ", ".join(gone)
    return (1, "manual", "직접 실행") if force else (0, "", "새 종목도 뺀 종목도 새 주도 없음")


def verify(N, P, ix0, ix1, want):
    """새 결과가 이상하면 까닭을 모은다. 비어 있어야 올린다."""
    B = []; num = lambda x: isinstance(x, (int, float)) and math.isfinite(x)
    if N.get("v") != 1 or not N.get("t") or "NaN" in json.dumps(N):
        return ["모양이 다름"]
    if N["tickers"] != len(N["t"]) or N["tickers"] < .95 * want:
        B.append(f"종목 {N['tickers']}개 — 관심종목 {want}개의 95%가 안 됨")
    s = lambda o, k: o["sets"]["all"]["s"][k]["5"]
    if not num(s(N, "strong")[1]) or s(N, "strong")[0] < 1000:
        B.append("매수신호 표본이 너무 적음")
    U2 = [N["sets"].get(k) for k in ("us", "kr")]                       # 나라별 묶음 — 합치면 전체와 같아야 한다
    if all(U2):
        if sum(o["n"] for o in U2) != N["tickers"] or sum((o["s"]["strong"]["5"] or [0])[0] for o in U2) != s(N, "strong")[0]:
            B.append("미국·한국으로 나눈 값의 합이 전체와 다름")
    elif P and P["sets"].get("us"):
        B.append("미국·한국으로 나눈 값이 없음")
    if P:
        if N["to"] < P["to"]:
            B.append(f"지난 검증보다 오래된 자료({N['to']} < {P['to']})")
        both = [t for t in N["t"] if t in P["t"]]; a, b = (sum(o["t"][t]["n"] for t in both) for o in (N, P))
        if b and abs(a / b - 1) > .15:
            B.append(f"같은 종목의 매수신호 수가 {b}건 → {a}건으로 크게 달라짐")
        h = [(sum((o["t"][t]["hit"] or 0) * o["t"][t]["n"] for t in both) / max(1, sum(o["t"][t]["n"] for t in both if o["t"][t]["hit"] is not None))) for o in (N, P)]
        if abs(h[0] - h[1]) > 5:
            B.append(f"같은 종목의 적중률이 {h[1]:.1f}% → {h[0]:.1f}%로 크게 달라짐")
    if ix1[:len(ix0)] != ix0 or len(ix1) != len(ix0) + 1:
        B.append("지난 검증 목록이 바뀜 — 지난 줄은 그대로 두고 한 줄만 더해야 함")
    return B


def cal(now):
    sp = importlib.util.spec_from_file_location("wj", os.path.join(ROOT, "tools", "weekly-journal.py")); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m)
    d = now.date(); return m.Cal(d - dt.timedelta(days=21), d + dt.timedelta(days=7))


def selftest():
    n = bad = 0
    def ok(c, m):
        nonlocal n, bad; n += 1
        if not c: bad += 1; print("✗", m)
    K = lambda s: dt.datetime.fromisoformat(s + "+09:00"); C = cal(K("2027-01-05T12:00")); S = lambda us, kr, *x: [{"ticker": t, "last_date": kr if t.endswith("KS") else us} for t in ("AAPL", "005930.KS") + x]
    chk = {"made": "2027-01-02T09:03:59.122Z", "t": {"AAPL": {}, "005930.KS": {}}, "fail": {"now": ["ZZZZ — 데이터 부족 (0봉 < 30)"]}}; D = lambda t, s, **k: decide(K(t), s, chk, C, **k)[:2]
    ok(D("2027-01-03T12:00", S("2026-12-31", "2026-12-30")) == (0, ""), "검증한 주에 다시 돌지 않는다")
    ok(D("2027-01-04T17:00", S("2026-12-31", "2027-01-04", "NEWT")) == (1, "added"), "새 종목이 오면 바로")
    ok(D("2027-01-04T10:00", S("2026-12-31", "2026-12-30", "NEWT")) == (0, ""), "한국장 중에는 기다린다"); ok(D("2027-01-04T23:20", S("2026-12-31", "2027-01-04", "NEWT")) == (0, ""), "미국장이 곧 열리면 기다린다"); ok(D("2027-01-05T02:00", S("2026-12-31", "2027-01-04", "NEWT")) == (0, ""), "미국장 중에는 기다린다")
    ok(D("2027-01-04T17:00", S("2026-12-31", "2027-01-04", "THEME"), skip={"THEME"}) == (0, ""), "테마 계산 전용 종목은 세지 않는다"); ok(D("2027-01-04T17:00", S("2026-12-31", "2027-01-04", "ZZZZ")) == (0, ""), "자료가 모자라 못 센 종목으로 날마다 돌지 않는다")
    less = [s for s in S("2026-12-31", "2027-01-04") if s["ticker"] != "AAPL"]; ok(D("2027-01-04T17:00", less) == (1, "removed"), "종목을 빼면 다시 센다"); ok(D("2027-01-04T10:00", less) == (0, ""), "종목을 빼도 장중에는 기다린다"); ok(D("2027-01-04T17:00", less + S("2026-12-31", "2027-01-04", "NEWT")[2:]) == (1, "added"), "빼고 더한 것이 겹치면 한 번만")
    ok(D("2027-01-08T07:30", S("2027-01-07", "2027-01-07")) == (0, ""), "목요일 마감으로는 주간 검증을 하지 않는다"); ok(D("2027-01-08T17:00", S("2027-01-07", "2027-01-08")) == (0, ""), "한국만 끝난 금요일 저녁도 기다린다")
    ok(D("2027-01-09T07:20", S("2027-01-08", "2027-01-08")) == (1, "weekly"), "토요일 아침 미국 마감 자료가 들어오면 주간 검증"); ok(D("2027-01-09T07:20", S("2027-01-07", "2027-01-08")) == (0, ""), "원장에 금요일이 없으면 기다린다"); ok(D("2027-01-09T12:40", S("2027-01-07", "2027-01-08")) == (1, "weekly"), "여섯 시간이 지나면 그냥 센다")
    ok(D("2027-01-09T07:20", S("2027-01-08", "2027-01-08", "NEWT")) == (1, "weekly"), "주간과 새 종목이 겹치면 한 번만"); ok(D("2027-01-03T12:00", S("2026-12-31", "2026-12-30"), force=True) == (1, "manual"), "직접 실행"); ok(D("2027-01-04T10:00", S("2026-12-31", "2026-12-30"), force=True) == (0, ""), "직접 실행도 장중에는 안 된다")
    ok(decide(K("2027-01-03T12:00"), S("2026-12-31", "2026-12-30"), None, C)[:2] == (1, "weekly"), "처음에는 돈다"); c2 = dict(chk, made="2027-01-09T07:31:00+09:00"); ok(decide(K("2027-01-10T13:40"), S("2027-01-08", "2027-01-08"), c2, C)[:2] == (0, ""), "주간 검증을 마쳤으면 백업은 건너뛴다")
    ok(week(K("2027-01-02T10:00"), C)[1] == {"us": dt.date(2026, 12, 31), "kr": dt.date(2026, 12, 30)}, "새해 연휴 주의 마지막 거래일"); ok({"453650.KS", "0173Y0.KS"} <= theme_only() and "NVDA" not in theme_only(), "테마 전용 목록 읽기")
    P = J(os.path.join(ROOT, "backtest", "universe-check.json")); ix = J(os.path.join(U, "index.json")); cp = lambda o: json.loads(json.dumps(o)); V = lambda f=None, a=None, w=None: verify((lambda o: (f and f(o), o)[1])(cp(P)), P, ix, a or ix + [{"id": "x"}], w or P["tickers"])
    ok(V() == [], f"정상 결과는 통과 {V()}"); ok(V(w=300), "종목이 많이 빠지면 막는다"); ok(V(a=ix), "목록에 한 줄이 늘지 않으면 막는다"); ok(V(a=[dict(ix[0], low=0), {"id": "x"}] + ix[1:]), "지난 줄이 바뀌면 막는다")
    def cut(o): [x.update(n=int(x["n"] * .7)) for x in o["t"].values()]
    def up(o): [x.update(hit=min(100, x["hit"] + 8)) for x in o["t"].values() if x["hit"] is not None]
    ok(V(cut), "신호 수가 크게 줄면 막는다"); ok(V(up), "적중률이 갑자기 뛰면 막는다"); ok(V(lambda o: o.update(to="2026-01-01")), "오래된 자료면 막는다")
    al = P["sets"]["all"]; two = lambda o, d=0: o["sets"].update(us={"n": o["tickers"] - 3, "s": {"strong": {"5": [al["s"]["strong"]["5"][0] - 20 - d]}}}, kr={"n": 3, "s": {"strong": {"5": [20]}}})
    ok(V(two) == [], "나라별 합이 맞으면 통과"); ok(V(lambda o: two(o, 1)), "나라별 합이 전체와 다르면 막는다")
    print(f"검사 {n} · 실패 {bad}"); return 1 if bad else 0


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--force", action="store_true"); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--verify"); ap.add_argument("--old"); ap.add_argument("--dir"); A = ap.parse_args()
    if A.selftest:
        return selftest()
    sig = J(os.path.join(ROOT, "signals.json")); skip = theme_only() | {s["ticker"] for s in sig["stocks"] if s.get("benchmark")}
    if A.verify:
        B = verify(J(A.verify), J(A.old), J(os.path.join(U, "index.json")) or [], J(os.path.join(A.dir, "index.json")), len([s for s in sig["stocks"] if s["ticker"] not in skip]))
        print("이상 없음" if not B else "::error::새 결과를 올리지 않고 지난 결과를 그대로 둔다 — " + " / ".join(B)); return 1 if B else 0
    now = dt.datetime.now(dt.timezone.utc); go, why, msg = decide(now, sig["stocks"], J(os.path.join(ROOT, "backtest", "universe-check.json")), cal(now), skip, A.force); print("실행" if go else "건너뜀", "·", msg)
    if os.environ.get("GITHUB_OUTPUT"):
        open(os.environ["GITHUB_OUTPUT"], "a").write(f"go={go}\nwhy={why}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
