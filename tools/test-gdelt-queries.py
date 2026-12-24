#!/usr/bin/env python3
"""뉴스 보도량 검색어가 두 곳에서 같은지 본다 — tools/econ-daily.py GDELT_Q(CI 수집)와 econ.js GDQ(브라우저 보완).
어긋나면 같은 주제의 저장 값과 브라우저가 받은 값이 서로 다른 것을 세게 된다."""
import ast
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def py_queries():
    src = (ROOT / "tools" / "econ-daily.py").read_text(encoding="utf-8")
    m = re.search(r"^GDELT_Q = (\[.*?\])\n\n", src, re.S | re.M)
    return {k: q for k, _, q in ast.literal_eval(m.group(1))}


def js_queries():
    src = (ROOT / "econ.js").read_text(encoding="utf-8")
    m = re.search(r"const GDQ = \{(.*?)\};", src, re.S)
    out = {}
    for k, q in re.findall(r"""(\w+):\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")""", m.group(1)):
        out[k] = ast.literal_eval(q)
    return out


if __name__ == "__main__":
    a, b = py_queries(), js_queries()
    bad = sorted(k for k in set(a) | set(b) if a.get(k) != b.get(k))
    if bad or not a:
        print("뉴스 검색어 불일치:", bad or "검색어를 읽지 못함")
        for k in bad:
            print(f"  {k}: 수집 {a.get(k)!r} / 화면 {b.get(k)!r}")
        sys.exit(1)
    print(f"뉴스 검색어 {len(a)}개 일치")
