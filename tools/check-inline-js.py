#!/usr/bin/env python3
"""index.html 안의 <script> 블록을 꺼내 node --check로 문법 검사(브라우저 스크립트 문법 오류를 배포 전에 잡는다)."""
import re, subprocess, sys, tempfile
from pathlib import Path
src = (Path(__file__).resolve().parent.parent / "index.html").read_text(encoding="utf-8")
blocks = [b for b in re.findall(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", src, flags=re.S) if b.strip()]
bad = 0
for i, b in enumerate(blocks):
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f: f.write(b); p = f.name
    r = subprocess.run(["node", "--check", p], capture_output=True, text=True)
    if r.returncode: bad += 1; print(f"::error::index.html <script> #{i + 1} 문법 오류\n{r.stderr[-800:]}")
# 지연 로딩하는 화면 파일도 같이 본다(옵션·경제 탭·용어 팝업 — 2026-12-16, 캡처 분석 — 2026-12-17)
root = Path(__file__).resolve().parent.parent
NAMES = ("econ.js", "opex.js", "gloss.js", "capture.js", "newsbanner.js", "nb-detail.js", "themeflow.js", "theme-env.js", "hint-ui.js", "weekly.js", "weekly-brief.js", "weekly-more.js", "weekly-voice.js", "weekly-audit.js", "expert-view.js", "help-ui.js", "sig-pyramid.js", "tension-ui.js", "main-ui.js", "full-ui.js", "paper-ui.js", "cart-ui.js", "peak-ui.js", "hold-ui.js", "universe-ui.js", "hit-ui.js", "ai-ui.js", "ai-data.js", "brief-ui.js", "head-ui.js", "hv-list.js", "hv-player.js", "hv-s01.js", "hv-s02.js", "hv-s03.js", "hv-s04.js", "hv-s05.js", "hv-s06.js", "hv-s07.js", "robot-ui.js", "lab-ui.js", "robot-log.js", "robot-guide.js", "robot-cross.js", "alloc-ui.js")
for name in NAMES:
    if not (root / name).exists(): continue
    r = subprocess.run(["node", "--check", str(root / name)], capture_output=True, text=True)
    if r.returncode: bad += 1; print(f"::error::{name} 문법 오류\n{r.stderr[-800:]}")
print(f"inline script {len(blocks)}개 + 화면 파일 {len(NAMES)}개 · 문법 오류 {bad}")
sys.exit(1 if bad else 0)
