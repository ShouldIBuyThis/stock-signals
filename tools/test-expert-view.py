#!/usr/bin/env python3
"""전문가 요약 자료(theme_rel·theme_rel_en) 점검 — 외부 접속 없음.
표시용 설명 자료가 실제 판정에 쓰는 지표 목록(tools/theme-env.py의 MAP)과 어긋나지 않는지, 영어 번역에 빠진 문장이 없는지 본다.
지표 목록을 고치면 여기서 걸리므로 설명 자료도 함께 고쳐야 한다."""
import importlib.util, json, re, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent
J = lambda n: json.loads((R / "backtest" / n).read_text(encoding="utf-8"))
sp = importlib.util.spec_from_file_location("theme_env", R / "tools" / "theme-env.py"); M = importlib.util.module_from_spec(sp); sp.loader.exec_module(M)
rel, en, env, watch = J("theme_rel.json"), J("theme_rel_en.json"), J("theme_env.json"), J("theme_watch.json")
bad = 0
def ok(n, c, x=""):
    global bad
    bad += not c; print("통과" if c else "실패", n, "" if c else x)
want = {k: sorted((t.lstrip("-"), -1 if t.startswith("-") else 1) for t in v.split()) for k, v in M.MAP.items()}
got = {k: sorted((i, g) for i, g, *_ in v) for k, v in rel["m"].items()}
d = [k for k in set(want) | set(got) if want.get(k, []) != got.get(k, [])]
ok(f"지표 목록이 판정 산식과 같음({len(got)}개 테마, {sum(map(len, got.values()))}줄)", not d, d)
ok("설명 자료의 테마가 모두 판정 자료에 있음", set(rel["m"]) <= set(env["th"]), set(rel["m"]) - set(env["th"]))
ok("구분은 직접·대신·금리 셋뿐", {x[2] for v in rel["m"].values() for x in v} <= {"D", "P", "M"})
g = {t[3].split("(")[0] for v in rel["v"].values() for a in v.values() for t in a}
ok("시험 결과 말은 네 가지뿐", g <= {"쓸 만함", "약함", "맞지 않음", "보류"}, g)
ok("시험한 지표가 모두 그 테마의 지표임", all(i in {x[0] for x in rel["m"][k]} for k, v in rel["v"].items() for i in v))
S = set()
for v in rel["m"].values(): S |= {x[3] for x in v}
for v in rel["v"].values(): S |= {t[0] for a in v.values() for t in a}
S |= {a[0] for a in rel["act"].values()}
for u in rel["sub"]: S |= {u["n"]} | {x for c in u.get("co", []) for x in c[:4]}
for x in watch["i"].values(): S |= {x["n"], x["say"]}
for a in watch["src"].values(): S |= {a[0], a[1], a[3]}
S = {s for s in S if re.search("[가-힣]", s)}
ok(f"영어 문장이 모두 있음({len(S)}개)", not [s for s in S if s not in en], [s for s in S if s not in en][:5])
ok("영어 문장에 한글 없음", not [k for k, v in en.items() if not v or re.search("[가-힣]", v)], [k for k, v in en.items() if re.search("[가-힣]", v)][:5])
print("실패 %d" % bad if bad else "모두 통과"); sys.exit(bool(bad))
