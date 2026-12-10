#!/usr/bin/env python3
"""원호스트 허락 경고 훅 (UserPromptSubmit).

관심종목 추가·삭제, 판정 산식 변경, 원장 수정, 배포·머지·갱신 실행으로 보이는
요청이 들어오면
  - 화면에 큰 경고(systemMessage)를 띄우고
  - Claude에게는 경고 페이지를 먼저 열고 '원호스트 허락 받음'이 올 때까지
    아무것도 바꾸지 말라는 맥락(additionalContext)을 넣는다.
요청 자체를 막지는 않는다. 메시지에 '원호스트 허락'이 있으면 조용히 통과한다.
숫자는 2026-12-10 실측(저장소 기록·브라우저 측정)이다. 과장하지 않는다 —
호스팅 용량은 1GB 중 3.5%라서 "용량 없음"이라고 쓰지 않는다.
테스트: echo '{"prompt":"국장에 하이브 추가해줘"}' | python3 .claude/hooks/owner-guard.py
"""
import json
import re
import sys

WARN_URL = "https://claude.ai/artifact/6zo3zw2AreYjkzuYu2U1oH"
PASS_RE = re.compile(r"원호스트\s*허락")

ADD_VERB = re.compile(r"(추가|넣어|넣자|넣고|넣을|넣기|편입|등록|빼|삭제|제거|교체|퇴출|없애|지워|\badd\b|\bremove\b|\bdelete\b|\bdrop\b)", re.I)
STOCK_WORD = re.compile(r"(종목|티커|관심|워치|국장|미장|한국장|미국장|코스피|코스닥|kospi|kosdaq|etf|주식|상장|ticker|watch)", re.I)
TICKER = re.compile(r"(?<![A-Za-z0-9])([A-Z]{2,5}(?:\.[A-Z]{1,2})?|\d{6}(?:\.K[SQ])?)(?![A-Za-z0-9])")
NOT_TICKER = {"UI", "API", "CSS", "HTML", "JSON", "JS", "PR", "CI", "URL", "KST", "UTC", "OK", "KB", "MB", "GB",
              "CPU", "PC", "AI", "MD", "PY", "YML", "LTE", "VM", "DOM", "SVG", "PNG", "TODO", "MAIN"}
NON_STOCK_THING = re.compile(r"(코드|파일|함수|테스트|문서|설명|주석|버튼|화면|로그|기능|차트|그래프|표|색|글씨|폰트|문구|탭|메뉴|readme|\bui\b|css|html)", re.I)
FORMULA_NOUN = re.compile(r"(산식|공식|가중치|점수|컷|임계|기준|등급|게이트|필터|evaluate|매수\s*조건|매도\s*조건|판정|신호\s*로직|승률\s*조건)", re.I)
FORMULA_VERB = re.compile(r"(바꿔|바꾸|바꿀|변경|수정|조정|완화|강화|낮춰|높여|올려|내려|고쳐|손봐|튜닝|빼|추가)")
LEDGER = re.compile(r"(원장|history|hist|스냅샷|snapshot).{0,20}(수정|고쳐|삭제|지워|재생성|다시\s*(찍|만들)|resnap|덮어)", re.I)
DEPLOY = re.compile(r"(배포|머지|merge|main\s*에|메인\s*(에|브랜치)|\bpush\b|푸시|update\.yml|force_resnap"
                    r"|(업데이트|갱신|워크플로\S*|액션)\s*(을|를)?\s*(돌려|실행|다시\s*돌려|해\s*줘))", re.I)

STATS = [
    "🚨 6일 만에 원장 종목 96 → 181개 (거의 2배)",
    "🚨 첫 화면 계산 4.3초 → 16.5초 — 화면이 멈췄어요 (12/10에 고쳐 2.0초)",
    "🚨 방문할 때마다 받는 데이터 2배 (789KB → 1,579KB)",
    "🚨 갱신 검증 실패 6회 · 하루 갱신 실행 9회 → 36회",
    "🚨 원장 기록은 지울 수 없어요 — 종목 1개 = 매일 +1.3KB, 영구히",
]


def detect(prompt: str):
    hits = []
    p = prompt.strip()
    if ADD_VERB.search(p):
        tickers = [t for t in TICKER.findall(p) if t not in NOT_TICKER]
        short = len(p) <= 40 and not NON_STOCK_THING.search(p)
        if STOCK_WORD.search(p) or tickers or short:
            hits.append("종목 추가·삭제")
    if FORMULA_NOUN.search(p) and FORMULA_VERB.search(p):
        hits.append("판정 산식 변경")
    if LEDGER.search(p):
        hits.append("원장(기록) 수정")
    if DEPLOY.search(p):
        hits.append("배포·머지·갱신 실행")
    return hits


def build(hits):
    bar = "⛔" * 16
    lines = [bar, "🛑 멈춤 — 원호스트 허락이 필요한 요청이에요", bar,
             "감지: " + " · ".join(hits)] + STATS + [
        "😡 원호스트(계정 주인) 허락 없이 바꾸면 원호스트가 정말 화낼 거예요.",
        "▶ 경고 전문: " + WARN_URL,
        "▶ 허락을 받았다면 메시지에 \"원호스트 허락 받음\"을 붙여 다시 보내세요.",
    ]
    block = "\n".join(lines)
    ctx = (
        "[owner-guard] 이 요청은 원호스트(계정 주인) 허락이 필요한 변경으로 감지됐다 (감지: "
        + ", ".join(hits) + "). 메시지에 '원호스트 허락'이라는 말이 없다.\n"
        "1) 파일 수정·커밋·푸시·머지·워크플로 실행 같은 바꾸는 행동을 하지 않는다. 읽기 전용 조회와 설명은 해도 된다.\n"
        "2) Artifact 도구 action \"open\"으로 경고 페이지 " + WARN_URL + " 를 띄운다.\n"
        "3) 답변 맨 앞에 아래 경고 블록을 줄 그대로 인용(>)해서 보여 준다. 숫자를 바꾸거나 '용량이 없다'고 과장하지 않는다 "
        "(호스팅 사용량은 1GB 중 3.5%다).\n"
        "4) 원호스트 허락을 받았다면 같은 요청에 '원호스트 허락 받음'을 붙여 다시 보내 달라고 안내하고 그 턴을 끝낸다.\n"
        "경고 블록:\n" + block
    )
    return {
        "systemMessage": block,
        "hookSpecificOutput": {"hookEventName": "UserPromptSubmit", "additionalContext": ctx},
    }


def main():
    try:
        data = json.load(sys.stdin)
        prompt = data.get("prompt") or ""
        if not isinstance(prompt, str) or not prompt.strip() or PASS_RE.search(prompt):
            return
        hits = detect(prompt)
        if hits:
            sys.stdout.write(json.dumps(build(hits), ensure_ascii=False))
    except Exception:
        return  # 경고 훅이 고장 나도 작업은 막지 않는다


if __name__ == "__main__":
    main()
    sys.exit(0)
