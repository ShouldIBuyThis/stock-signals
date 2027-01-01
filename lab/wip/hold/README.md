# 내 보유종목 '보유 전략' 시안 (승인 대기 · main 병합 금지)

기준: main `cb4f1f8`. 되살리기:
1. `hold-ui.js`를 저장소 맨 위에, `hold-table.json`을 `backtest/`에 둔다.
2. `index.html`의 `peak-ui.js` 스크립트 뒤에 `<script src="hold-ui.js?v=1" defer></script>`를 넣는다.
3. 모의주문 시안 `lab/wip/po2/paper-ui.js`로 바꾸고, `window.PAPER`에 `_shelf: shelf`를 더한다.
4. 시험: `ROOT=<작업 폴더> PORT=<서버 포트> node tools/test-hold-ui.js` (71개).

표는 `tools/hr-export.py`가 `hr.json`에서 만든다. 반영하려면 표를 매주 만드는 자동 작업, 배포 목록 등록, 사파리 계열 점검이 더 필요하다.
