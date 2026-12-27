#!/usr/bin/env python3
"""AI 종합 분석 v2(미장) 고정 — 모델 구조·학습 방식·선정 문턱·관망 규칙을 tools/ai-freeze.json에 적힌 대로만 쓴다(2026-12-27 사용자 승인).

매주 바뀌는 것: 최신 가격·통계에 따른 점수와 순위, 26주마다 하는 재학습(원래 절차 그대로).
바뀌지 않는 것: 모델(ENS2)·보유 기간·문턱·관망 규칙·특징 목록·학습 설정·실물 지표 연결. 이 정의가 하나라도 달라지면 연구를 멈추고 이전 결과를 유지한다.
성적은 backtest/ai-model-versions.json에 버전별로 따로 적는다: certified(고정할 때 검증 성적) · rechecks(매주 같은 기준으로 다시 잰 값) · live(실제 운영 픽 결과).

  python tools/ai_freeze.py            # 고정된 정의와 지금 코드가 같은지 확인(다르면 1로 끝남)
  python tools/ai_freeze.py --print    # 지금 코드의 지문 출력(정의를 바꾸기로 승인받았을 때만 json에 옮긴다)
"""
import ast, hashlib, json, os, sys

SPEC = os.path.join("tools", "ai-freeze.json")
VERS = os.path.join("backtest", "ai-model-versions.json")
# 지문에 넣는 정의(주석·빈칸은 무시). 수집 코드·테마 구성 종목은 넣지 않는다 — 자료 갱신은 막지 않기 위해서다.
PARTS = {
    "model": [("tools/liquidity-research.py", ["HORIZONS", "MODEL_FAMILY2", "base_feats", "run_models_v2", "fit_predict_v2", "patch_lr"]),
              ("tools/lead-research.py", ["RETRAIN_W", "SAMPLE_START", "VAL_START", "design", "transformed", "fit_predict"])],
    "features": [("tools/liquidity-research.py", ["LFEATS", "LMKT", "add_liquidity"]),
                 ("tools/lead-research.py", ["FAMS", "FIXED", "FIXED_MIN", "IV_MAP", "VXN_KEYS", "fixed_score", "build_market", "EconPIT"])],
    "rules": [("tools/liquidity-research.py", ["picks_v2"]),
              ("tools/lead-research.py", ["K", "COST", "QS", "TEST_START", "metrics", "split_masks", "baselines", "research_market"])],
    "indicators": [("tools/econ-daily.py", ["REG", "KR_HS", "KR_IMP", "theme_scores_at"])],
}


def _nodes(src, names):
    """이름별 정의(함수·클래스·대입, REG.append처럼 덧붙이는 반복문 포함)를 순서대로."""
    out = {n: [] for n in names}
    for node in ast.parse(src).body:
        got = set()
        if isinstance(node, (ast.FunctionDef, ast.ClassDef)):
            got.add(node.name)
        elif isinstance(node, (ast.Assign, ast.AugAssign, ast.AnnAssign)):
            for t in (node.targets if isinstance(node, ast.Assign) else [node.target]):
                for x in ast.walk(t):
                    if isinstance(x, ast.Name):
                        got.add(x.id)
        elif isinstance(node, (ast.For, ast.Expr, ast.If)):
            for x in ast.walk(node):
                if isinstance(x, ast.Call) and isinstance(x.func, ast.Attribute) and isinstance(x.func.value, ast.Name) and x.func.attr in ("append", "extend", "update"):
                    got.add(x.func.value.id)
        for n in got & set(names):
            out[n].append(_dump(node))
    return out


def _dump(node):
    """설명문(docstring)을 뺀 구문 나무 — 파이썬 판본이 달라도 같은 글자가 나오게 이름·값만 적는다."""
    if isinstance(node, ast.AST):
        f = []
        for k, v in ast.iter_fields(node):
            if k in ("ctx", "type_comment", "kind", "type_params", "returns", "annotation") or v is None or v == []:
                continue
            if k == "body" and isinstance(node, (ast.FunctionDef, ast.ClassDef)) and v and isinstance(v[0], ast.Expr) \
                    and isinstance(v[0].value, ast.Constant) and isinstance(v[0].value.value, str):
                v = v[1:]
            f.append(f"{k}={_dump(v)}")
        return f"{type(node).__name__}({','.join(f)})"
    if isinstance(node, list):
        return "[" + ",".join(_dump(x) for x in node) + "]"
    return repr(node)


def fingerprint(repo="."):
    out = {}
    for part, files in PARTS.items():
        h = hashlib.sha256()
        for path, names in files:
            with open(os.path.join(repo, path), encoding="utf-8") as f:
                got = _nodes(f.read(), names)
            for n in names:
                if not got[n]:
                    raise SystemExit(f"AI 고정 점검: {path}에 {n} 정의가 없다")
                h.update(f"{path}:{n}:{'|'.join(got[n])}\n".encode())
        out[part] = h.hexdigest()[:20]
    return out


def load(repo="."):
    with open(os.path.join(repo, SPEC), encoding="utf-8") as f:
        return json.load(f)


def check(repo="."):
    """고정된 정의와 다른 부분 이름들. 비어 있으면 같다."""
    want, now = load(repo)["fingerprint"], fingerprint(repo)
    return [k for k in PARTS if want.get(k) != now[k]]


def lock(repo="."):
    """lead-research.py의 FREEZE에 넣을 값 — {(시장, 가족): {"h": 표시 지평, "by_h": {지평: (모델, 문턱)}}}"""
    s = load(repo)
    return {(s["market"], s["family"]): {"h": s["display"]["h"], "by_h": {int(h): (m, q) for h, (m, q) in s["by_h"].items()}}}


def _perf(sel, base):
    t = sel.get("test") or {}
    return {"n": t.get("n"), "hit": t.get("hit_abs"), "hit_exc": t.get("hit_exc"), "exc": t.get("exc"), "ci": t.get("ci_abs"), "q_bh": t.get("q_bh"),
            "halves": [t.get("h1_abs"), t.get("h2_abs")], "base": (base or {}).get("all_hit_abs")}


def _ver_of(V, model, h, q):
    for v in V["versions"]:
        if (v["model"], v["h"], v["q"]) == (model, h, q):
            return v
    return None


def record(repo, result, forward, today):
    """버전별 성적 파일 갱신 — 재점검은 날짜마다 한 줄 덧붙이기만 하고, 실제 운영 성적은 전진 기록에서 센다."""
    spec = load(repo)
    with open(os.path.join(repo, VERS), encoding="utf-8") as f:
        V = json.load(f)
    U = (result.get("markets") or {}).get(spec["market"]) or {}
    d = (U.get("display") or {}).get(spec["family"])
    if d:
        v = _ver_of(V, d["model"], d["h"], d["q"])
        if v is None or v["id"] != spec["version"]:
            raise SystemExit(f"AI 고정 점검: 표시 모델 {d}이 고정 버전 {spec['version']}과 다르다")
        h = str(d["h"])
        row = {"date": today, "data": U.get("live_date"), **_perf(U["selected"][spec["family"]][h], (U.get("baselines") or {}).get(h, {}).get("test")),
               "pass": bool(d["adopted"])}
        rc = v.setdefault("rechecks", [])
        if not any(x["date"] == today for x in rc):
            rc.append(row)
    for v in V["versions"]:
        es = [e for e in (forward or {}).get("entries", []) if e["mkt"] == spec["market"] and e["fam"] == spec["family"]
              and (e["model"], e["h"], e["q"]) == (v["model"], v["h"], v["q"])]
        ps = [p for e in es if e.get("result") for p in e["result"]["picks"]]
        n = len(ps)
        v["live"] = {"weeks": len(es), "rest_weeks": sum(1 for e in es if not e["picks"]), "picks": sum(len(e["picks"]) for e in es), "scored": n,
                     "hit": round(sum(1 for p in ps if (p["ret"] or 0) > 0) / n * 100, 1) if n else None,
                     "hit_exc": round(sum(1 for p in ps if (p["exc"] or 0) > 0) / n * 100, 1) if n else None,
                     "exc": round(sum(p["exc"] or 0 for p in ps) / n, 2) if n else None,
                     "from": min((e["signal"] for e in es), default=None), "to": max((e["signal"] for e in es), default=None)}
    V["updated"] = today
    return V


if __name__ == "__main__":
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    if "--print" in sys.argv:
        print(json.dumps(fingerprint(root), indent=1)); sys.exit(0)
    bad = check(root)
    print("AI 종합 분석 v2 고정 정의:", "같음" if not bad else "다름 → " + ", ".join(bad))
    sys.exit(1 if bad else 0)
