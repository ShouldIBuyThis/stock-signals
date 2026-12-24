#!/usr/bin/env python3
"""누락분 보완 시험 실행의 전후 비교(읽기 전용) — 저장소의 저장분(backtest/)과 시험 출력 폴더를 견줘 요약만 찍는다.
사용: python tools/econ-supplement-diff.py <출력 폴더>   (저장소 파일은 바꾸지 않는다 · 연구용, main에는 올리지 않는다)"""
import json, os, sys
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); BT = os.path.join(REPO, "backtest"); OUT = sys.argv[1]
J = lambda p: json.load(open(p, encoding="utf-8")) if os.path.exists(p) else None
o, n = J(os.path.join(BT, "alternative_data.json")), J(os.path.join(OUT, "alternative_data.json"))
print("== 출력 파일", sorted(os.listdir(OUT)))
print("== 옵션 자료: 다시 저장 안 함" if not os.path.exists(os.path.join(OUT, "option_daily.json")) else "!! option_daily.json이 다시 저장됨")
oh = [f for _, _, fs in os.walk(os.path.join(OUT, "option_history")) for f in fs]; print("== 옵션 일별 기록 새 파일", oh)
if not n: sys.exit("실물경제 출력 없음")
print("== 기준", o["meta"]["updated"], o["meta"].get("generated_et"), "→", n["meta"]["updated"], n["meta"].get("generated_et"), "· 오류", len(n.get("errors") or []), [(e["part"], e["error"][:70]) for e in (n.get("errors") or [])][:6])
for k in sorted(set(o["sources"]) | set(n["sources"])):
    a, b = o["sources"].get(k, {}), n["sources"].get(k, {})
    if a.get("ok") != b.get("ok") or a.get("fail") != b.get("fail"):
        print(f"  출처 {k}: 정상 {len(a.get('ok') or [])}→{len(b.get('ok') or [])} · 실패 {[str(x)[:60] for x in (a.get('fail') or [])][:3]} → {[str(x)[:80] for x in (b.get('fail') or [])][:3]}")
for mk in ("us", "kr"):
    A, B = [((x.get(mk) or {}).get("lists") or {}).get("A", {}).get("rows", []) for x in (o, n)]
    a = {r["key"]: r for r in A}; ch = [(r, a.get(r["key"])) for r in B if not a.get(r["key"]) or any(a[r["key"]].get(f) != r.get(f) for f in ("rank", "score", "n"))]
    print(f"== {mk} 실물경제 강세 목록: {len(A)}→{len(B)}행 · 달라진 테마 {len(ch)}개 · 지표 수가 직전 기록과 다른 테마 {[(r['name'], r.get('n_prev'), r['n']) for r in B if r.get('n_prev') is not None and r['n'] != r['n_prev']]}")
    for r, p in sorted(ch, key=lambda x: -abs((x[0].get("score") or 0) - ((x[1] or {}).get("score") or 0)))[:12]:
        p = p or {}
        print(f"   {r['name']}: 순위 {p.get('rank')}→{r['rank']} · 점수 {p.get('score')}→{r['score']} · 지표 {p.get('n')}/{p.get('n_map')}→{r['n']}/{r['n_map']} · 최근 발표 {p.get('latest')}→{r.get('latest')}")
io, inn = o.get("indicators") or {}, n.get("indicators") or {}
if isinstance(inn, dict):
    for k in sorted(inn):
        a, b = io.get(k) or {}, inn[k] or {}
        la, lb = a.get("last") or a.get("latest"), b.get("last") or b.get("latest")
        if la != lb or (a.get("ok") is not None and a.get("ok") != b.get("ok")):
            print(f"   지표 {k} {str(b.get('name'))[:24]}: 관측일 {la}→{lb} · 값 {a.get('v', a.get('value'))}→{b.get('v', b.get('value'))} · 상태 {a.get('status')}→{b.get('status')}")
else: print("   지표 목록 형식", type(inn).__name__, len(inn))
c0, c1 = J(os.path.join(BT, "cross_analysis.json")), J(os.path.join(OUT, "cross_analysis.json"))
if c1:
    a = {r["key"]: r for r in c0["rows"]}; f = ("tech", "opt", "econ", "site_rank")
    d = {k: sum(1 for r in c1["rows"] if a.get(r["key"]) and a[r["key"]].get(k) != r.get(k)) for k in f}
    print("== 교차 비교 기준일", c0["asof"], "→", c1["asof"], "· 순위가 달라진 테마 수", d, "· 옵션 순위 빈 행", sum(1 for r in c1["rows"] if r.get("opt") is None), "/", len(c1["rows"]))
    for L in sorted(c1.get("lists") or {}):
        x, y = [[r.get("key") if isinstance(r, dict) else r for r in ((c.get("lists") or {}).get(L) or {}).get("rows", [])][:5] for c in (c0, c1)]
        if x != y: print(f"   목록 {L} 위쪽 5개 {x} → {y}")
r0, r1 = J(os.path.join(BT, "econ_rank_history.json")), J(os.path.join(OUT, "econ_rank_history.json"))
for s in sorted(r1):
    old = r0.get(s, {}); print(f"== 순위 이력 {s}: 새 날짜 {sorted(set(r1[s]) - set(old))} · 값이 바뀐 과거 날짜 {[k for k in old if k in r1[s] and old[k] != r1[s][k]]} · 없어진 날짜 {sorted(set(old) - set(r1[s]))[:3]}")
print("== 지표별 이력(관측일 → [값, 우리가 처음 받은 날, 처음 값, 개정일])")
hd = os.path.join(OUT, "economic_history")
for fn in sorted(os.listdir(hd)):
    a, b = J(os.path.join(BT, "economic_history", fn)), J(os.path.join(hd, fn))
    if fn.startswith("_"):
        if fn == "_daily.json" and a:
            print("   뉴스 보도량 저장분 그대로" if a.get("gdelt") == b.get("gdelt") else "!! 뉴스 보도량 저장분이 바뀜", "· TSA 새 날짜", sorted(set(b.get("tsa") or {}) - set(a.get("tsa") or {}))[-5:])
        continue
    oa, ob = (a or {}).get("obs", {}), b.get("obs", {}); new = sorted(set(ob) - set(oa)); rev = [k for k in oa if k in ob and oa[k][0] != ob[k][0]]; gone = sorted(set(oa) - set(ob))
    if new or rev or gone:
        print(f"   {fn[:-5]} {str(b.get('name'))[:22]}: 새 관측 {len(new)}건 {new[-3:]} 값 {[ob[k][0] for k in new[-3:]]} 받은 날 {sorted({ob[k][1] for k in new})} · 개정 {len(rev)}건 {rev[-2:]} · 사라진 관측 {gone[:2]}")
s0, s1 = J(os.path.join(BT, "econ_summary.json")), J(os.path.join(OUT, "econ_summary.json"))
if s1: print("== 한 줄 요약\n   전:", str(s0.get("summary"))[:260], "\n   후:", str(s1.get("summary"))[:260])
