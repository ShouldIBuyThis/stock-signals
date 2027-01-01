# 아이폰 위젯 1.2.0 — 갤럭시 종합 위젯 모양으로 (공개 전 보관)

**아직 공개하지 않았다.** `widget/iphone/jigeumini.js`를 작업 브랜치에 올리는 순간
쓰는 사람의 '새 버전 확인'에 나타난다. 사용자가 시안을 보고 승인한 뒤에만 옮긴다.

- 바탕: 작업 브랜치 `cc9a70d`의 `widget/iphone/` (1.1.1)
- 되살리기(저장소 맨 위에서):
  `gunzip -c lab/wip/2027-01-iphone-widget/changes.patch.gz | git apply && python3 widget/iphone/build.py`
  → `jigeumini.js`(69,253바이트)·`지금이니.scriptable`·`install.js`가 다시 만들어진다.
- 점검: `OLD=<1.1.1의 jigeumini.js> node widget/iphone/test.js . <결과폴더> --read` → `ALL OK`

요청 원문과 원인·크기별 내용·제약은 `docs/2027-01-01-요청-아이폰위젯-갤럭시맞춤.md`.
