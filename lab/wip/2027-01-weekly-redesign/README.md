# 주간 브리핑 6구역 · 세계 긴장도 ⓘ · 모의주문 · 자금 배분 화면 개선 (시안)

- main `b5c7f86`에서 갈라진 사본. 되살리기: main 기준 새 작업 폴더에서 `gunzip -c changes.patch.gz | git apply`.
- **승인 전 main 병합·배포 금지.** 2027-01-01 전후 비교 화면 제출.
- 새 파일: `weekly-more.js`(30초 요약·테마·종목), `tools/weekly-extra.js`(테마·종목 집계), `tools/test-weekly-extra.py`(따로 다시 계산해 대조), `backtest/weekly/wx-2027-01-02.json`(보충 자료 · 발행본 원본과 분리).
- 산식·순위·원장·로봇 규칙 변경 0. `signals.json`·`history/`·`index.html`·`main.py`는 건드리지 않는다.
- 발행 작업에 연결: `weekly-report.yml`에서 발행본을 만든 뒤 보충 자료를 만든다. 실패하면 그 파일만 빼고 발행한다.
