#!/usr/bin/env python3
"""backtest/*.json을 main에 커밋하는 워크플로가 모두 사이트 배포 경로를 갖는지 점검.
- update.yml은 스스로 배포한다. 그 밖에 'git add backtest/…' + push 하는 워크플로는 pages-static.yml의 workflow_run 목록에 이름이 있어야 한다
  (GITHUB_TOKEN 커밋은 push 이벤트를 만들지 않아 정적 배포가 안 돌기 때문)."""
import re, sys
from pathlib import Path
import yaml
W = Path(__file__).resolve().parent.parent / ".github" / "workflows"
ps = yaml.safe_load((W / "pages-static.yml").read_text(encoding="utf-8"))
on = ps.get("on") or ps.get(True)
listed = set((on.get("workflow_run") or {}).get("workflows") or [])
miss = []
# 화면이 읽지 않아 배포하지 않는 자료만 커밋하는 워크플로는 배포 경로가 필요 없다(tools/build-site.py가 이 폴더를 올리지 않는다).
# 2026-12-18 capture-fixture.yml(캡처 판독 정답 5분봉 · 시험 전용) — 수집할 때마다 사이트를 다시 배포하지 않으려고 뺀다.
# 2026-12-24 fear-greed.yml(공포·탐욕 게이지) — 화면이 main의 새 자료를 먼저 읽고, 배포본은 update.yml이 배포할 때 함께 새로워진다. 하루 2~3번 재배포하지 않는다.
# 2026-12-24 nuclear-status.yml(미국 원전 가동) — 같은 이유. 전문가 전력·산업 칸이 펼칠 때 main의 파일을 먼저 읽는다. 하루 한 번 재배포하지 않는다.
# 2026-12-24 sat-zones.yml(위성 산업권 대기 변화 · 주 1회) — 같은 이유. 전문가 위성 칸이 펼칠 때 main의 파일을 먼저 읽는다. backtest/sat/는 화면이 읽지 않는 일별 기록이다.
# 2026-12-25 fin-industry.yml(금융산업 분기 실적 · 주 1회 확인) — 같은 이유. 전문가 금융산업 칸이 펼칠 때 main의 파일을 먼저 읽는다.
# 2026-12-31 fx-daily.yml(원/달러 환율 · 하루 한 번) — 같은 이유. 화면이 main의 파일을 먼저 읽는다.
NO_DEPLOY = ("backtest/hold-table.json", "backtest/tension_cases.json", "backtest/capture-fixtures", "backtest/robot-forward.json", "backtest/robot-trial.json", "backtest/fear_greed.json", "backtest/nuclear_status.json", "backtest/sat/", "backtest/sat_zones.json", "backtest/fin_industry.json", "backtest/theme_env.json", "backtest/theme_side.json", "backtest/theme_watch.json", "backtest/fx.json", "backtest/fx-hist.json", "backtest/universe-check.json", "backtest/universe-marks.json", "backtest/hit-rates.json", "backtest/universe")
# 2027-01 weekly-report.yml(주간 리포트 · 토요일 1건) — 같은 이유. 화면이 main의 새 리포트를 먼저 읽는다. 목록에 넣으면 발행이 없는 평일에도 하루 한 번 재배포하게 된다.
# 2027-01-01 hold-table.yml(보유 전략 통계 · 일요일 1건) — 같은 이유. 화면이 main의 새 표를 먼저 읽는다.
# 2026-12-31 tension-cases.yml(세계 긴장도 과거 사례) — 같은 이유. ⓘ를 누를 때 main의 파일을 먼저 읽는다.
# 2027-01-02 universe-check.yml(종목군 재검증과 국가별 적중률 · 새 종목이 올 때와 매주 1건) — 같은 이유. 화면이 main의 새 결과를 먼저 읽는다.
# 2027-01-02 robot-forward.yml(개선 후보 시험 원장) — robot-forward.json과 같은 이유. 첫 기록 전에는 파일이 없고 화면은 '시작 전'으로 보여 준다.
for f in sorted(W.glob("*.yml")):
    if f.name in ("update.yml", "pages-static.yml", "weekly-report.yml"): continue
    t = f.read_text(encoding="utf-8")
    adds = [p for m in re.finditer(r"git add([^\n]*)", t) for p in m.group(1).split() if not p.startswith("-")]
    if adds and all(p.startswith(NO_DEPLOY) for p in adds): continue
    if re.search(r"git add[^\n]*backtest/", t) and "git push" in t:
        name = yaml.safe_load(t).get("name")
        if name not in listed: miss.append(f"{f.name} ({name})")
print(f"배포 경로 점검: 목록 {len(listed)}개 · 빠진 워크플로 {len(miss)}")
for m in miss: print(f"::error::pages-static.yml workflow_run 목록에 없음: {m}")
sys.exit(1 if miss else 0)
