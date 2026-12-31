# 승인 대기 코드 보관함 (작업 브랜치 전용 · main 병합 금지)
- 각 폴더는 main `939f9ac`에서 갈라진 임시 작업 폴더의 사본이다. `changes.patch.gz`는 기존 파일 변경분, `new/`는 새 파일.
- 되살리기: main 기준 새 작업 폴더에서 `gunzip -k` 후 `git apply changes.patch` 뒤 `new/` 안의 파일을 같은 경로로 복사.
- `2026-12-31-won-paper`: 원화 병기(승인) + 모의주문 BETA(시안). `2026-12-31-weekly`: 주간 리포트(시안).
- `2026-12-31-paper`: 모의주문 BETA 보완본(시안). main `adbf04f`(원화 병기 배포본) 기준이라 이것이 최신이고, `won-paper`의 모의주문 부분은 옛 버전이다.
