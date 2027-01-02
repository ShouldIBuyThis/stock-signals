# ============================================================
# main.py — 관심종목 시세·지표 계산 → signals.json 저장
# (GitHub Actions가 하루 2번 자동 실행)
# 종목을 바꾸려면 아래 WATCHLIST 딕셔너리만 고치세요.
# ------------------------------------------------------------
# [1차 개선 반영]
#  · 거래량 비중 ↑ (0.3 → 0.6~0.8)
#  · MACD 0선 조건 (0선 아래 골든크로스 = 강한 반등 → 가점 크게)
#  · 시장 필터 (QQQ 20일선 아래면 미국 종목 전체 -0.5)
#  · 이동평균 신호 중복 방지 (한 종목당 추세 점수는 한 갈래만)
# ============================================================
import os
import time
from concurrent.futures import ThreadPoolExecutor
import yfinance as yf
import pandas as pd
import numpy as np
import pattern_flags
import json
import exchange_calendars as xcals
from datetime import datetime, date, timedelta, time as dtime
import bisect
from zoneinfo import ZoneInfo

PERIOD = "1y"    # 52주 신고가 계산 위해 1년

# ── 실행 범위 ────────────────────────────────────────────────
#  all : 전 종목 수집 (수동 점검용)
#  us  : 미국 종목만 수집. 한국 종목은 직전 signals.json 값을 그대로 유지한다.
#  kr  : 한국 종목만 수집. 미국 종목은 직전 signals.json 값을 그대로 유지한다.
#        15:40 KST = 뉴욕 02:40 이라 미국장은 닫혀 있어 새 종가가 없다.
#        그래도 다시 부르면 (1) 야후 사후 정정으로 장전에 점수가 흔들리고
#        (2) 불필요한 71건 요청이 레이트리밋을 유발해 종목이 통째로 사라진다.
# 카드 타임라인용 — 최근 며칠치 지표를 함께 내려준다.
# 키를 반복하는 객체 대신 위치 기반 배열이라 용량이 절반 이하다.
# 검증 표본 크기를 결정한다. signals.json의 hist는 이 길이에서 잘린다.
# 10이던 것을 30으로 올렸다 — 10에서는 하루 지날 때마다 가장 오래된 거래일이
# 잘려나가 검증 표본이 영원히 10일에 갇혔고, history/ 폴더 스냅샷이 시작되기 전
# 날짜(2026-08-03~06)는 잘리는 순간 복구할 방법이 없었다.
# 2026-10-16 30 → 60: 사용자 지시 '승률 30일 말고 60일로'. 30일로는 반쪽 검증(§2)이
# 15일씩이라 국면 하나에 휩쓸렸다. 늘어난 앞 구간은 history/ 일자 snapshot에서만 채운다
# (freeze_signal_hist 참조) — 야후 재계산값은 원장에 들이지 않는다.
HIST_DAYS = 60
# QQQ 카드 전용 신호 흐름도 같은 60거래일만 유지한다. 일반 종목 hist와
# 섞지 않는 별도 원장이라, 개별주 산식 변경이 지수 흐름을 바꾸지 않는다.
QQQ_SIGNAL_HIST_DAYS = 60
# 뒤에 필드를 덧붙이는 건 안전하다(옛 행은 짧을 뿐이고 freeze 단계에서 보강한다).
# 순서를 바꾸거나 중간에 끼워 넣으면 이미 저장된 위치 기반 배열이 전부 어긋난다.
HIST_FIELDS = ["date","price","change_1d","ma5","ma10","ma20","ma50","ma60","rsi","macd_hist","macd_cross","macd_zero",
               "bb_pos","stoch_k","stoch_d","stoch_cross","vol_ratio","near_high","pct_from_high",
               "ma20_slope","run5_max","run3_sum","range3","range10","vol3_ratio",
               "res_short","ret20","rs20",
               "atr_pct",
               # 그 날짜의 시장 입력. 산식이 그대로인데 QQQ 재계산만으로 과거 신호가 흔들리는 걸 막는다.
               "market_level","market_weak","market_ret20",
               # 해당 종가 날짜의 주요 미국 시장 이벤트. 점수에는 쓰지 않고 경고 표시만 한다.
               "market_events",
               # 2026-08-17 확장: 미너비니 ③(52주 저점 대비 +25%) 검증용.
               # market_events 뒤에 덧붙였으므로 옛 행은 짧을 뿐 위치가 어긋나지 않는다.
               # validate_signals.py의 append-only 검사도 꼬리 확장을 허용하도록 같이 고쳤다.
               "low_52w", "pct_from_low",
               # 2026-08-17 확장: 미너비니 ①(150·200일선 정배열)·②(200일선 상승세) 검증용
               "ma120", "ma200", "ma200_slope",
               # 2026-08-19 확장: 갭(Gap) 매매 검증용. 시가를 저장하지 않아
               # '갭이 있었는지'조차 잴 수 없었다. 꼬리 확장이라 옛 행은 짧을 뿐이다.
               #   gap_pct    당일 시가 갭 % (시가/전일종가-1)
               #   gap20_pct  최근 20봉 안의 가장 최근 '유효 갭상승'(>=2%) 크기
               #   gap20_ago  그 갭이 몇 봉 전인가 (0=오늘)
               #   gap20_vol  그 갭일의 거래량비 — 돌파갭(대량) vs 보통갭(무덤덤) 구분용
               #   gap20_fill 그 갭을 얼마나 메웠나 0~100% (0=미메움, 100=완전 메움)
               "gap_pct", "gap20_pct", "gap20_ago", "gap20_vol", "gap20_fill",
               # 2026-08-22 확장: 주봉·월봉 상위 시간대 맥락 (사용자 요청).
               # "일봉 타이밍은 상위 시간대 추세 안에서만 유효하다"를 검증하려면
               # 그날 시점의 주봉·월봉 상태가 저장돼 있어야 한다. 전부 **완성된**
               # 봉만 쓴다 — 진행 중인 주/월을 쓰면 미래를 보는 셈이 된다.
               #   w_rsi        완성된 마지막 주봉 기준 RSI(14)
               #   w_ma20_pos   현재가가 20주선 대비 몇 % 위/아래인가
               #   w_streak     연속 주봉 방향 (+n 양봉 n주, -n 음봉 n주)
               #   m_ma6_pos    현재가가 6개월선 대비 몇 % 위/아래인가
               #   m_streak     연속 월봉 방향
               "w_rsi", "w_ma20_pos", "w_streak", "m_ma6_pos", "m_streak",
               # 2026-08-25 확장: 그날의 나스닥 변동성지수(VXN).
               # 189일 실측에서 **VXN>=25인 날 강한매수가 62/67/72/73%**로 그날
               # 기준선(51/52/52/52%)을 +11~+21%p 넘었다. 그런데 VXN 과거값이
               # 원장에 없어 화면·검증 어디에서도 쓸 수 없었다(backtest raw.json의
               # macro.vxn 에만 있었다). market_level과 같은 '그날의 시장 입력'이므로
               # 같은 방식으로 얼려 둔다 — 야후가 소급 수정해도 과거 판정이 안 흔들린다.
               "market_vxn",
               # 2026-09-03 확장: 외부 산식 후보 두 개의 일봉 근사 표시(docs/외부-산식-후보.md).
               #   ext_pair  페어 리버설 근사 — 하락 추세선(스윙고점 3개 회귀) + 수평 넥라인을
               #             같은 봉·1봉 차로 함께 상향 돌파한 날 (1/0)
               #   ext_root  Root 타격 근사 — 20봉 저점 스윕 복귀 → 2봉 안 변위 양봉 → 5봉 안
               #             되돌림 확인 종가가 된 날 (1/0). 3년 실측 74건 57/68/68/68 · 103건 60/64/62/70.
               # 점수·등급에는 쓰지 않는다. 카드 표시와 원장 축적용.
               "ext_pair", "ext_root",
               # 2026-11-05 확장: 캔들 모양(사용자 요청 '볼밴 찢으며 윗꼬리·아랫꼬리·샛별형' 실시간 기록용).
               #   upw/loww/body  윗꼬리·아랫꼬리·몸통이 그날 고가−저가에서 차지하는 비율(0~1)
               #   bb_hi_pos      고가의 볼린저 위치(bb_pos와 같은 %B, 100 초과 = 고가가 상단 밖)
               # 꼬리 확장이라 옛 행은 짧을 뿐이다. 점수·등급에는 쓰지 않는다(표시·원장 축적).
               "upw", "loww", "body", "bb_hi_pos",
               # 2026-11-05 확장: 표시 전용 패턴 뱃지 코드(쉼표 구분, 없으면 ""). 정의 = pattern_flags.py
               #   (연구 tools/theme-trim.py·theme-patterns.py와 봉 단위 대조: tools/test_pattern_flags.py).
               #   익절 후보 T_* · 급락 위험 R_* · 저점 반등 후보 B_*. 점수·등급에는 쓰지 않는다.
               "pat",
               # 2026-11-06 확장: 그날 시가 — 원장에서 '신호 다음 날 시가 체결'로 실제 성적을 추적하기 위해(꼬리 추가).
               "open"]

# freeze 단계에서 옛 행에 뒤늦게 채워 넣는 열. 이미 값이 있으면 절대 덮지 않는다.
HIST_BACKFILL_FIELDS = ["atr_pct", "market_level", "market_weak", "market_ret20", "market_events", "market_vxn"]

RUN_SCOPE = os.environ.get("RUN_SCOPE", "all").strip().lower()
if RUN_SCOPE not in ("all", "kr", "us"):
    RUN_SCOPE = "all"

# 수동 복구 전용. 자동 실행에서는 반드시 false.
# 켜면 현재 RUN_SCOPE의 "오늘 거래일" 스냅샷과 signals.json의 당일 hist 행만 다시 확정한다.
FORCE_RESNAP = os.environ.get("FORCE_RESNAP", "").strip().lower() in ("1", "true", "yes", "on")
if FORCE_RESNAP:
    print(f"⚠ FORCE_RESNAP ON ({RUN_SCOPE}) — 현재 범위의 당일 스냅샷/hist를 재확정합니다.")

def is_kr_ticker(t):
    return t.endswith(".KS") or t.endswith(".KQ")


def market_inputs_for(ticker, level, ret20):
    """그 날짜의 시장 입력 3종을 만든다.

    index.html histRow()의 규칙과 동일해야 한다:
      · 한국 종목에는 QQQ 국면을 적용하지 않는다(항상 neutral / 약세 아님).
      · market_weak는 weak·caution 두 국면에서만 True.
      · market_ret20(QQQ 20일 수익률)은 한국 종목에도 그대로 붙는다(rs20/주도주 보정용).
    """
    if is_kr_ticker(ticker or ""):
        return "neutral", False, ret20
    lv = level or None
    return lv, bool(lv in ("weak", "caution")), ret20


def market_hist_map(mkt):
    """QQQ 일자별 국면/20일수익률. market_state()의 hist는 [date, level, below_ma20, ret20]."""
    out = {}
    for x in (mkt or {}).get("hist") or []:
        if isinstance(x, (list, tuple)) and len(x) >= 4 and x[0]:
            out[str(x[0])] = (x[1], x[3])
    return out


_US_BEFORE_KEYS = {}


def us_value_before(series_map, day):
    """국장 행용 미국 지표: day(국장 날짜)보다 앞선 마지막 미국 거래일의 값.
    같은 날짜 미국 값(VXN·QQQ 20일 수익률)은 국장 마감(15:30 KST) 뒤 다음 날 06:00 KST에 나온다 → 쓰면 미래 참조다.
    2026-12-16 감사 E4·D2 확인: 국장 hist 3,363행 중 3,237행의 market_vxn, 2,547행의 market_ret20이 같은 날짜 값이었다
    (국장 16:10 갱신 때는 비어 있다가 다음 날 미장 갱신이 같은 날짜 값으로 채웠다). 사용자 승인 '확정 오류 수정'."""
    if not series_map or not day:
        return None
    key = id(series_map)
    ks = _US_BEFORE_KEYS.get(key)
    if ks is None or ks[0] is not series_map or ks[1] != len(series_map):
        ks = (series_map, len(series_map), sorted(str(k) for k in series_map))
        _US_BEFORE_KEYS[key] = ks
    i = bisect.bisect_left(ks[2], str(day))
    return series_map.get(ks[2][i - 1]) if i > 0 else None


def market_event_map(events):
    """날짜별 주요 미국 시장 이벤트. 표시/히스토리 경고 전용이며 점수에는 절대 사용하지 않는다."""
    out = {}
    for ev in events or []:
        d = str((ev or {}).get("date") or "")
        if not d:
            continue
        item = {"type": str((ev or {}).get("type") or "시장 이벤트"),
                "name": str((ev or {}).get("name") or (ev or {}).get("type") or "시장 이벤트")}
        bucket = out.setdefault(d, [])
        if not any(x.get("type") == item["type"] and x.get("name") == item["name"] for x in bucket):
            bucket.append(item)
    return out


# ── 이벤트 캘린더 ─────────────────────────────────────────────
# yfinance 1.x Calendars API를 우선 사용한다. 이벤트 조회가 실패해도
# 가격/기술신호 생성은 계속 진행한다(fail-open).
# 시장 전체를 흔드는 '예정된' 발표만 잡는다. 캘린더에 없는 비정기 충격
# (연준 인사 지명·돌발 발언 등)은 원리상 여기서 못 잡는다 — 화면에도 그렇게 적는다.
MAJOR_EVENT_KEYS = {
    "FOMC": ["fomc", "federal open market"],
    "금리": ["fed funds", "interest rate decision", "rate decision", "fed interest",
             "fomc minutes", "powell", "fed chair", "humphrey-hawkins", "monetary policy report"],
    "CPI": ["consumer price index", "cpi"],
    "PCE": ["personal consumption", "pce price"],
    "고용": ["nonfarm", "non-farm", "employment situation", "unemployment rate", "jobless claims", "jolts"],
}

def quad_witching_dates(start_day, end_day):
    """네마녀의 날(Quadruple Witching) — 3·6·9·12월 셋째 금요일.

    지수선물·지수옵션·개별주옵션·개별주선물이 같은 날 만기라 종가 부근 수급이
    평소와 다르다. 경제 캘린더 API에는 안 올라오므로 달력으로 직접 만든다.
    사용자 지시(2026-09-02): "네마녀의 날도 미국시장 이벤트로 추가".
    다른 이벤트와 마찬가지로 경고 표시 전용이며 점수·등급에는 쓰지 않는다.
    """
    out = []
    y, m = start_day.year, start_day.month
    while (y, m) <= (end_day.year, end_day.month):
        if m in (3, 6, 9, 12):
            first = date(y, m, 1)
            # 첫 금요일 = 1일 + (4 - weekday) mod 7, 셋째 금요일은 +14일
            third_fri = first + timedelta(days=(4 - first.weekday()) % 7 + 14)
            if start_day <= third_fri <= end_day:
                out.append({"type": "네마녀의 날",
                            "name": "선물·옵션 동시 만기 (Quadruple Witching)",
                            "date": third_fri.strftime("%Y-%m-%d")})
        m += 1
        if m > 12:
            y, m = y + 1, 1
    return out

def _event_date(v):
    """pandas/yfinance datetime을 YYYY-MM-DD로 안전하게 정규화."""
    try:
        ts = pd.Timestamp(v)
        if pd.isna(ts): return None
        # timezone이 있으면 미국 이벤트는 뉴욕 현지일 기준으로 본다.
        if ts.tzinfo is not None:
            ts = ts.tz_convert("America/New_York")
        return ts.strftime("%Y-%m-%d")
    except Exception:
        s = str(v or "")
        m = __import__("re").search(r"\d{4}-\d{2}-\d{2}", s)
        return m.group(0) if m else None

def _event_utc(v):
    """발표 시각을 UTC 문자열로. 시간대가 없거나 0시(날짜만 있는 값)이면 시각을 모르는 것으로 본다."""
    try:
        ts = pd.Timestamp(v)
        if pd.isna(ts) or ts.tzinfo is None: return None
        ts = ts.tz_convert("UTC")
        if ts.hour == 0 and ts.minute == 0: return None
        return ts.strftime("%Y-%m-%dT%H:%MZ")
    except Exception:
        return None

def _timing_code(v):
    s = str(v or "").strip().lower()
    if "before" in s or s == "bmo": return "BMO"
    if "after" in s or s == "amc": return "AMC"
    return "UNKNOWN"

# NYSE 실제 거래 세션. 주말뿐 아니라 미국 휴장일까지 한 곳에서 처리한다.
_US_CAL = xcals.get_calendar("XNYS")
_KR_CAL = xcals.get_calendar("XKRX")
_NY = ZoneInfo("America/New_York")
_KST = ZoneInfo("Asia/Seoul")

def _session_str(v):
    try:
        return pd.Timestamp(v).strftime("%Y-%m-%d")
    except Exception:
        return None

# 2026-12-16 KRX 특별 거래시간 (감사 D1 · 사용자 승인 '확정 오류 수정').
# exchange_calendars 4.13.4는 2025-11-13 수능일(10:00~16:30)까지만 알고 2026-11-19 수능일은 평일(09:00~15:30)로 본다.
# 그러면 16:10 KST 첫 갱신이 장중 가격을 '확정 종가'로 원장에 고정할 수 있다(2026-11-19는 22:16 KST 실행분이 저장돼
# 실제 피해는 없었다 — 다음 날 등락률로 되짚은 종가와 국장 57종목 전부 일치, tools/ledger-audit.py).
# 매년 봄 교육부 '대학수학능력시험 시행 기본계획'에 나오는 수능일을 여기 더한다(그날 KRX 개장 10:00 · 마감 16:30).
KRX_SPECIAL_HOURS = {
    "2026-11-19": (dtime(10, 0), dtime(16, 30)),   # 2027학년도 수능
}


def kr_close_time(day):
    """그 날짜 KRX 정규장 마감 시각(서울). 특별 거래시간 표 → 거래소 달력 → 15:30 순."""
    sp = KRX_SPECIAL_HOURS.get(str(day))
    if sp:
        return sp[1]
    try:
        s = pd.Timestamp(str(day))
        if _KR_CAL.is_session(s):
            return _KR_CAL.session_close(s).tz_convert("Asia/Seoul").time()
    except Exception:
        pass
    return dtime(15, 30)


def _maybe_csat(day):
    """표에 없는 수능일일 수 있는 날(11월 8~25일 목요일)."""
    try:
        d = pd.Timestamp(str(day))
        return d.month == 11 and 8 <= d.day <= 25 and d.weekday() == 3
    except Exception:
        return False


def recent_sessions(market, n=160):
    """그 시장의 최근 거래일 목록(거래소 공식 달력, 오늘 포함). 화면 검증표가 '+h일'을 원장 칸 수가 아니라
    실제 거래일로 세는 데 쓴다(감사 E3 — 원장 구멍을 건너뛰어 +5일이 +8거래일이 되던 것)."""
    cal = _KR_CAL if market == "kr" else _US_CAL
    end = pd.Timestamp(datetime.now(_KST if market == "kr" else _NY).date())
    try:
        ss = cal.sessions_in_range(end - pd.Timedelta(days=int(n * 1.6) + 15), end)
        return [_session_str(x) for x in ss][-n:]
    except Exception as e:
        print("거래일 목록 실패:", market, e)
        return []

def _as_us_session(day, direction="next"):
    try:
        return _US_CAL.date_to_session(pd.Timestamp(day), direction=direction)
    except Exception:
        return None

def previous_us_session(day):
    s = _as_us_session(day, "next")
    if s is None: return None
    try: return _session_str(_US_CAL.previous_session(s))
    except Exception: return None

def next_us_session(day):
    s = _as_us_session(day, "next")
    if s is None: return None
    try: return _session_str(_US_CAL.next_session(s))
    except Exception: return None

def current_or_next_us_session(now):
    """현재 시각에 실제로 진입 가능한 NYSE 세션. 장 마감 전이면 당일, 마감 뒤면 다음 세션."""
    try:
        ny = now.astimezone(_NY) if now.tzinfo else now.replace(tzinfo=_KST).astimezone(_NY)
        d = pd.Timestamp(ny.date())
        if _US_CAL.is_session(d):
            close = _US_CAL.session_close(d).to_pydatetime().astimezone(_NY)
            if ny <= close:
                return d.strftime("%Y-%m-%d")
            return _session_str(_US_CAL.next_session(d))
        return _session_str(_US_CAL.date_to_session(d, direction="next"))
    except Exception:
        return None

def us_session_open_kst(day):
    try:
        s = _as_us_session(day, "next")
        if s is None: return ""
        dt = _US_CAL.session_open(s).to_pydatetime().astimezone(_KST)
        return dt.strftime("%Y-%m-%d %H:%M KST")
    except Exception:
        return ""

def current_or_next_kr_session(now):
    """현재 시각에 실제로 진입 가능한 KRX 세션. 정규장 마감 전이면 당일, 마감 뒤·휴장일이면 다음 세션."""
    try:
        k = now.astimezone(_KST) if now.tzinfo else now.replace(tzinfo=_KST)
        d = pd.Timestamp(k.date())
        if _KR_CAL.is_session(d):
            return _session_str(d if k.time() <= kr_close_time(_session_str(d)) else _KR_CAL.next_session(d))
        return _session_str(_KR_CAL.date_to_session(d, direction="next"))
    except Exception:
        return None

def _kr_hold_window(day):
    """국장 실적 예정일 → (보류할 세션들, 다시 보는 세션, 예정일의 세션).
    발표 시각을 모르므로 미장의 '시간 미확인'과 같은 규칙(전날·당일·다음 날)을 KRX 달력으로 센다."""
    try:
        ev = _KR_CAL.date_to_session(pd.Timestamp(day), direction="next")
        post = _KR_CAL.next_session(ev)
        return [_session_str(x) for x in (_KR_CAL.previous_session(ev), ev, post)], _session_str(_KR_CAL.next_session(post)), _session_str(ev)
    except Exception:
        return [], "", ""

# 우선주는 회사가 같아 보통주의 발표일을 그대로 쓴다(야후가 우선주에는 날짜를 주지 않는다).
KR_EARN_SAME = {"005935.KS": "005930.KS", "005387.KS": "005380.KS"}
KR_EARN_AHEAD = 100      # 다음 분기 발표까지 보이도록 앞으로 100일

def _kr_earnings_raw(tk):
    """야후 calendarEvents 한 종목 → {dates:[KST 날짜], est:추정 여부}. 응답이 없으면 None(자료 없음과 구분)."""
    for i in range(3):
        try:
            r = yf.Ticker(tk)._quote._fetch(modules=["calendarEvents"])
            res = ((r or {}).get("quoteSummary") or {}).get("result")
            if not res: raise ValueError("빈 응답")
            e = (res[0].get("calendarEvents") or {}).get("earnings") or {}
            raw = [(v.get("raw") if isinstance(v, dict) else v) for v in (e.get("earningsDate") or [])]
            return {"dates": sorted({datetime.fromtimestamp(v, _KST).strftime("%Y-%m-%d") for v in raw if v}),
                    "est": e.get("isEarningsDateEstimate") is not False}
        except Exception:
            time.sleep(0.6 * (i + 1))
    return None

def fetch_kr_earnings(now_kst, wanted_tickers, get=None):
    """국장 관심종목의 실적 예정일(2026-12-30 사용자 요청). 야후가 준 날짜만 쓰고 없으면 만들지 않는다.
    '확정'은 야후가 추정이 아니라고 표시한 날짜뿐이고 나머지는 전부 예상(estimated)이다.
    검증 기록·적중률에는 쓰지 않는다 — blocked_signal_dates를 넣지 않는 이유다."""
    want = [t for t in wanted_tickers if is_kr_ticker(t) and t not in NO_EARNINGS_TICKERS]
    day = (now_kst.astimezone(_KST) if now_kst.tzinfo else now_kst).date()
    lo, hi = str(day - timedelta(days=7)), str(day + timedelta(days=KR_EARN_AHEAD))
    src = sorted({KR_EARN_SAME.get(t, t) for t in want})
    with ThreadPoolExecutor(max_workers=4) as ex:
        raw = dict(zip(src, ex.map(get or _kr_earnings_raw, src)))
    out, failed = {}, []
    for t in want:
        r = raw.get(KR_EARN_SAME.get(t, t))
        if r is None: failed.append(t); continue
        ds = [d for d in r["dates"] if lo <= d <= hi]
        d = next((x for x in ds if x >= str(day)), ds[-1] if ds else None)
        if not d: continue
        hold, release, session = _kr_hold_window(d)
        out[t] = {"date": d, "timing": "UNKNOWN", "timing_raw": "", "market": "KR", "estimated": bool(r["est"]),
                  "source": "Yahoo calendarEvents", "hold_dates": hold, "event_session": session,
                  "release_session": release, "release_open_kst": f"{release} 09:00 KST" if release else ""}
    st = {"eligible": len(want), "matched": len(out), "confirmed": sum(1 for e in out.values() if not e["estimated"]),
          "estimated": sum(1 for e in out.values() if e["estimated"]), "missing": len(want) - len(out) - len(failed), "failed": len(failed)}
    print(f"국장 실적 예정일: 대상 {st['eligible']} · 날짜 있음 {st['matched']}(확정 {st['confirmed']} · 예상 {st['estimated']}) · 자료 없음 {st['missing']} · 조회 실패 {st['failed']}")
    return out, failed, st

def _earnings_windows(ev):
    """실적 이벤트의 신규진입 금지 세션과 실제 가격 오염 종가를 분리한다."""
    if not ev or not ev.get("date"):
        return [], [], None, None
    event_session = _session_str(_as_us_session(ev["date"], "next"))
    if not event_session:
        return [], [], None, None
    pre = previous_us_session(event_session)
    post = next_us_session(event_session)
    post2 = next_us_session(post) if post else None
    timing = ev.get("timing") or "UNKNOWN"
    if timing == "BMO":
        blocked = [pre, event_session]
        affected = [event_session]
        release = post
    elif timing == "AMC":
        blocked = [pre, event_session, post]
        affected = [post]
        release = post2
    else:
        # 시간 미확인은 BMO/AMC 양쪽 가능성을 모두 덮는다.
        blocked = [pre, event_session, post]
        affected = [event_session, post]
        release = post2
    return [x for x in blocked if x], [x for x in affected if x], release, event_session

def _timing_from_timestamp(v):
    try:
        ts = pd.Timestamp(v)
        if ts.tzinfo is None:
            return "UNKNOWN"
        ny = ts.tz_convert("America/New_York")
        h = ny.hour + ny.minute / 60
        if h < 12: return "BMO"
        if h >= 15: return "AMC"
    except Exception:
        pass
    return "UNKNOWN"

def _fallback_earnings(ticker, start_day, end_day, existing=None):
    """전체 캘린더 누락/UNKNOWN만 티커별 API로 보강한다."""
    t = yf.Ticker(ticker)
    target = (existing or {}).get("date")
    # 1) earnings_dates: 인덱스 timestamp에서 BMO/AMC까지 복원 가능하면 우선 사용.
    try:
        df = t.get_earnings_dates(limit=12)
        if df is not None and not df.empty:
            rows=[]
            for idx, _ in df.iterrows():
                d = _event_date(idx)
                if not d: continue
                try:
                    dd = datetime.strptime(d, "%Y-%m-%d").date()
                except Exception:
                    continue
                if start_day <= dd <= end_day:
                    rows.append((d, _timing_from_timestamp(idx), str(idx)))
            if rows:
                if target:
                    match = next((x for x in rows if x[0] == target), None)
                    if match:
                        return {"date": target, "timing": match[1], "timing_raw": match[2],
                                "source": "Yahoo/yfinance Ticker.get_earnings_dates"}
                    # 하루 어긋나는 경우를 버리지 않는다. 전체 캘린더의 'Event Start Date'는
                    # tz가 없는 UTC로 오는 일이 있어(장마감 후 발표 = UTC 다음날) 뉴욕 현지일과
                    # 하루 밀린다. 그 탓에 정확 매칭이 전부 실패해 timing 보강이 0건이었다
                    # (2026-08-22 화면: 시간미확인 18 · fallback 해결 0).
                    # get_earnings_dates 쪽은 tz가 붙은 뉴욕 시각이라 더 정확하므로,
                    # ±1일 후보가 있으면 그쪽 날짜와 timing을 함께 채택한다.
                    try:
                        td = datetime.strptime(target, "%Y-%m-%d").date()
                        near = [x for x in rows
                                if abs((datetime.strptime(x[0], "%Y-%m-%d").date() - td).days) <= 1
                                and x[1] != "UNKNOWN"]
                    except Exception:
                        near = []
                    if near:
                        d, timing, raw = near[0]
                        return {"date": d, "timing": timing, "timing_raw": raw,
                                "source": "Yahoo/yfinance Ticker.get_earnings_dates(±1일 보정)"}
                else:
                    today = datetime.now(_NY).date()
                    rows.sort(key=lambda x: abs((datetime.strptime(x[0], "%Y-%m-%d").date()-today).days))
                    d,timing,raw = rows[0]
                    return {"date": d, "timing": timing, "timing_raw": raw,
                            "source": "Yahoo/yfinance Ticker.get_earnings_dates"}
    except Exception:
        pass
    # 2) calendar: 날짜만이라도 복구한다. timing은 모르면 UNKNOWN 유지.
    try:
        cal = t.get_calendar() if hasattr(t, "get_calendar") else t.calendar
        vals = (cal or {}).get("Earnings Date") if isinstance(cal, dict) else None
        if vals is not None and not isinstance(vals, (list,tuple,pd.Index,np.ndarray)):
            vals = [vals]
        cand=[]
        for v in vals or []:
            d=_event_date(v)
            if not d: continue
            dd=datetime.strptime(d, "%Y-%m-%d").date()
            if start_day <= dd <= end_day: cand.append(d)
        if cand:
            if target and target in cand: d=target
            elif target: return None
            else: d=sorted(cand)[0]
            return {"date":d, "timing":"UNKNOWN", "timing_raw":"", "source":"Yahoo/yfinance Ticker.calendar"}
    except Exception:
        pass
    return None

def fetch_event_calendars(now_kst, wanted_tickers):
    """관심종목 어닝 + 주요 거시 이벤트. 전체 페이지를 끝까지 읽고 누락/UNKNOWN만 티커별 fallback."""
    out_earn, out_market = {}, []
    status = {"source":"yfinance Calendars + ticker fallback", "ok":False, "quality_version":2,
              "earnings_rows":0,
              "matched":0, "time_confirmed":0, "time_unknown":0, "fallback_resolved":0,
              "fallback_attempted":0, "missing":0, "eligible":0, "skipped_no_earnings":0,
              "matched_events":[], "economic_events_ok":False, "economic_events_error":"", "error":""}
    ny_now = now_kst.astimezone(_NY) if now_kst.tzinfo else now_kst.replace(tzinfo=_KST).astimezone(_NY)
    today_ny = ny_now.date()
    start_day = today_ny - timedelta(days=16)
    # 전방 21일. +7일이던 것을 늘렸다 — 7일이면 '실적 임박' 표시가 D-7 안쪽에서만
    # 붙어서 발표 2~3주 전 흐름을 보여 줄 수 없었다(2026-08-22 사용자 지적).
    # 먼 이벤트는 _earnings_windows()가 blocked 날짜를 오늘에 걸지 않으므로
    # 창을 넓혀도 등급 보류가 미리 걸리지는 않는다.
    end_day   = today_ny + timedelta(days=21)
    # wanted에는 애초에 미국 종목만 담긴다(한국 종목은 여기서 제외).
    # 따라서 NO_EARNINGS_TICKERS의 한국 ETF 2종목은 이 집계에 등장하지 않는다.
    # 실적 조회 '대상'은 그중 ETF·지수를 뺀 나머지다. 누락 집계는 반드시 이 기준으로 센다.
    wanted = {t.upper() for t in wanted_tickers if not is_kr_ticker(t)}
    no_earn_here = wanted & NO_EARNINGS_TICKERS          # 실제로 스킵되는 미국 ETF·지수만
    earnings_eligible = wanted - NO_EARNINGS_TICKERS     # 실적 일정이 존재할 수 있는 종목
    cal = None
    if hasattr(yf, "Calendars"):
        try:
            cal = yf.Calendars(start=start_day, end=end_day)
            off=0; seen_pages=set()
            while True:
                df = cal.get_earnings_calendar(start=start_day, end=end_day, filter_most_active=False,
                                               limit=100, offset=off, force=True)
                if df is None or df.empty: break
                fp=(len(df), str(df.index[0]) if len(df) else "", str(df.index[-1]) if len(df) else "")
                if fp in seen_pages:
                    print(f"어닝 캘린더: 반복 페이지 감지(offset={off}) — 안전 종료")
                    break
                seen_pages.add(fp)
                status["earnings_rows"] += len(df)
                for tk, r in df.iterrows():
                    tk = str(tk).upper()
                    if tk not in wanted: continue
                    dt = _event_date(r.get("Event Start Date")); timing_raw = r.get("Timing")
                    if not dt: continue
                    out_earn[tk] = {"date":dt, "timing":_timing_code(timing_raw),
                                    "timing_raw":str(timing_raw or ""), "source":"Yahoo/yfinance Calendars"}
                if len(df) < 100: break
                off += 100
            status["ok"] = True
        except Exception as e:
            status["error"] = f"{type(e).__name__}: {e}"
            print("어닝 캘린더 조회 실패:", status["error"])
    else:
        status["error"] = "현재 yfinance에 Calendars API 없음 — 티커별 fallback만 사용"
        print("이벤트 캘린더:", status["error"])

    # 전체 캘린더에서 빠졌거나 timing UNKNOWN인 관심종목만 보강.
    fallback_targets=[tk for tk in sorted(earnings_eligible)
                      if tk not in out_earn or out_earn[tk].get("timing")=="UNKNOWN"]
    if no_earn_here:
        print(f"어닝 캘린더: 실적 조회 비대상 ETF·지수 {len(no_earn_here)}종목 "
              f"({', '.join(sorted(no_earn_here))}) — 누락 집계에서도 제외")
    for tk in fallback_targets:
        status["fallback_attempted"] += 1
        before=out_earn.get(tk)
        fb=_fallback_earnings(tk, start_day, end_day, before)
        if not fb: continue
        if before:
            # timing이 UNKNOWN이던 것을 확정지어 줄 때만 교체한다. 날짜가 하루 어긋난
            # 경우도 포함한다 — tz가 붙은 get_earnings_dates 쪽이 더 정확하기 때문이다.
            if before.get("timing")=="UNKNOWN" and fb.get("timing")!="UNKNOWN":
                out_earn[tk]=fb; status["fallback_resolved"] += 1
        else:
            out_earn[tk]=fb; status["fallback_resolved"] += 1

    # 검증용 메타데이터를 이벤트 자체에 붙인다.
    for ev in out_earn.values():
        blocked, affected, release, event_session = _earnings_windows(ev)
        ev["blocked_signal_dates"] = blocked
        ev["affected_close_dates"] = affected
        ev["event_session"] = event_session or ""
        ev["release_session"] = release or ""
        ev["release_open_kst"] = us_session_open_kst(release) if release else ""

    status["matched"] = len(out_earn)
    status["time_confirmed"] = sum(1 for ev in out_earn.values() if ev.get("timing") in ("BMO","AMC"))
    status["time_unknown"] = sum(1 for ev in out_earn.values() if ev.get("timing") == "UNKNOWN")
    # 누락은 '조회 대상' 대비로만 센다. ETF·지수를 분모에 넣으면 실제보다 부풀어 보인다.
    status["eligible"] = len(earnings_eligible)
    status["skipped_no_earnings"] = len(no_earn_here)
    status["missing"] = max(0, len(earnings_eligible) - len(earnings_eligible & set(out_earn)))
    status["matched_events"] = [{"ticker":tk,"date":ev.get("date"),"timing":ev.get("timing"),"source":ev.get("source")}
                                for tk,ev in sorted(out_earn.items())]
    print(f"어닝 캘린더: 조회 {status['earnings_rows']}행 · 매칭 {status['matched']} · "
          f"시간확인 {status['time_confirmed']} · 시간미확인 {status['time_unknown']} · "
          f"fallback 해결 {status['fallback_resolved']} · "
          f"누락 {status['missing']}/{status['eligible']} · 비대상 ETF {status['skipped_no_earnings']}")

    try:
        # yfinance 경제 캘린더는 한 페이지 최대 100건이므로 끝까지 읽는다.
        # 한 페이지만 읽으면 이벤트가 많은 기간의 뒷부분 경고가 조용히 누락될 수 있다.
        economic_called = False
        if cal is not None:
            off=0; seen_pages=set()
            while True:
                edf = cal.get_economic_events_calendar(start=start_day, end=end_day,
                                                       limit=100, offset=off, force=True)
                economic_called = True
                if edf is None or edf.empty: break
                fp=(len(edf), str(edf.index[0]) if len(edf) else "", str(edf.index[-1]) if len(edf) else "")
                if fp in seen_pages:
                    print(f"경제 이벤트: 반복 페이지 감지(offset={off}) — 안전 종료")
                    break
                seen_pages.add(fp)
                for ev, r in edf.iterrows():
                    name = str(ev); low = name.lower()
                    label = next((k for k, words in MAJOR_EVENT_KEYS.items() if any(w in low for w in words)), None)
                    if not label: continue
                    dt = _event_date(r.get("Event Time")); region = str(r.get("Region") or "")
                    if region and region.upper() not in ("US", "USA"): continue
                    if dt:
                        item = {"type":label, "name":name, "date":dt}
                        at = _event_utc(r.get("Event Time"))      # 발표 시각(UTC) — 화면 표시용. 없으면 넣지 않는다
                        if at: item["at"] = at
                        out_market.append(item)
                if len(edf) < 100: break
                off += 100
        # 호출 자체가 정상 완료되면 빈 결과도 정상으로 본다. 실패한 날에는 과거 hist에 '이벤트 없음'을 고정하지 않는다.
        status["economic_events_ok"] = economic_called
    except Exception as e:
        status["economic_events_error"] = f"{type(e).__name__}: {e}"
        print("경제 이벤트 캘린더 조회 실패:", e)

    # 네마녀의 날은 캘린더 조회와 무관하게 달력으로 넣는다(조회가 실패한 날에도 붙는다).
    out_market.extend(quad_witching_dates(start_day, end_day))

    uniq=[]; seen=set()
    for x in sorted(out_market, key=lambda z:(z.get("date") or "", z.get("name") or "")):
        k=(x.get("date"),x.get("name"))
        if k not in seen: seen.add(k); uniq.append(x)
    return out_earn, uniq, status

def attach_earnings_holds(results, earnings, now_kst):
    """저장 종가가 아니라 현재 시점의 실제 진입 NYSE 세션으로 실적 보류를 판정한다."""
    entry_session = current_or_next_us_session(now_kst)
    kr_session = current_or_next_kr_session(now_kst)
    for r in results:
        ev = earnings.get(r.get("ticker"))
        r["earnings"] = ev
        r["earnings_hold"] = False
        r["earnings_hold_reason"] = ""
        r["earnings_hold_date"] = ""
        r["earnings_release_date"] = ""
        r["earnings_release_open_kst"] = ""
        if not ev: continue

        if ev.get("market") == "KR":      # 국장 — KRX 세션으로만 센다
            hold = list(ev.get("hold_dates") or [])
            if kr_session and kr_session in hold:
                r["earnings_hold"] = True
                r["earnings_hold_reason"] = f"국장 실적 {'예상일' if ev.get('estimated') else '발표일'} {ev['date']} 전후 — 발표 시간 미확인, 신규 진입 보류"
                r["earnings_hold_date"] = hold[0]
                r["earnings_release_date"] = ev.get("release_session") or ""
                r["earnings_release_open_kst"] = ev.get("release_open_kst") or ""
            continue

        blocked = list(ev.get("blocked_signal_dates") or [])
        affected = list(ev.get("affected_close_dates") or [])
        release = ev.get("release_session") or ""
        if not blocked:
            blocked, affected, release, event_session = _earnings_windows(ev)
            ev["blocked_signal_dates"] = blocked
            ev["affected_close_dates"] = affected
            ev["event_session"] = event_session or ""
            ev["release_session"] = release or ""
            ev["release_open_kst"] = us_session_open_kst(release) if release else ""

        if entry_session and entry_session in blocked:
            timing = ev.get("timing") or "UNKNOWN"
            if timing == "BMO": reason="장전 실적 영향권 — 신규 진입 보류"
            elif timing == "AMC": reason="장후 실적 영향권 — 신규 진입 보류"
            else: reason="실적 시간 미확인 — 장전·장후 양쪽 가능성 보수적 보류"
            r["earnings_hold"] = True
            r["earnings_hold_reason"] = reason
            r["earnings_hold_date"] = blocked[0] if blocked else entry_session
            r["earnings_release_date"] = release
            r["earnings_release_open_kst"] = ev.get("release_open_kst") or us_session_open_kst(release)
    return results

def freeze_validation_earnings_dates(results, prev_rows):
    """신뢰도 검증용 실적 제외 날짜를 append-only로 고정한다.

    과거에 이미 제외했던 날짜는 Yahoo 실적 메타데이터가 나중에 바뀌어도 제거하지 않는다.
    반대로 새로 실제 신호/성과 날짜가 된 실적 영향권은 이후 실행에서 추가한다.
    미래 날짜를 미리 얼리지 않아 일정 정정이 과거 검증을 불필요하게 오염시키지 않게 한다.
    """
    for r in results:
        tk = r.get("ticker")
        prev = (prev_rows or {}).get(tk) or {}
        old_b = set(prev.get("validation_blocked_dates") or [])
        old_a = set(prev.get("validation_affected_dates") or [])

        ev = r.get("earnings") or {}
        if ev.get("market") == "KR": ev = {}      # 국장 예정일은 대부분 예상이라 검증 표본을 바꾸는 데 쓰지 않는다
        cur_b = set(ev.get("blocked_signal_dates") or [])
        cur_a = set(ev.get("affected_close_dates") or [])
        if ev.get("date") and not (cur_b or cur_a):
            b, a, _, _ = _earnings_windows(ev)
            cur_b.update(b); cur_a.update(a)

        # 이 종목 데이터가 실제로 도달한 날짜까지만 확정한다.
        cutoff = str(r.get("last_date") or "")
        if cutoff:
            cur_b = {d for d in cur_b if d and str(d) <= cutoff}
            cur_a = {d for d in cur_a if d and str(d) <= cutoff}
        else:
            cur_b, cur_a = set(), set()

        r["validation_blocked_dates"] = sorted(old_b | cur_b)
        r["validation_affected_dates"] = sorted(old_a | cur_a)
    return results

# ── 연구 후보 실제 추적 (2026-11-06 사용자 지시) ─────────────────────────────
# "변동성 주의는 20일 뒤 종가 방향만으로 판단하지 말고, 신호 확정 다음 날 시가부터 60거래일 동안의 최저가를 기록해
#  60일 내 −25% 하락 발생 여부를 기존 연구와 같은 기준으로 추적 · 최대 상승폭도 기록 · 데이터 부족은 '측정 대기'/'측정 불가'".
# 원장(hist)·산식과 별개인 추적 기록(payload["cand_track"]). 사건은 원장에 그날 기록된 pat 코드에서만 만든다(소급 탐지 안 함).
TRACK_CODES = ("K_SV1", "K_SV2", "K_SV3", "K_TOP3", "K_FLAG")
TRACK_START = "2026-11-06"       # 이 코드들이 원장에 쌓이기 시작한 날 — 그 전은 사건으로 만들지 않는다
TRACK_DAYS, TRACK_DROP = 60, -25.0

def update_cand_track(prev_track, results):
    ev = {}
    for e in (prev_track or []):
        if isinstance(e, dict) and e.get("code") and e.get("ticker") and e.get("date"):
            ev[(e["code"], e["ticker"], e["date"])] = dict(e)
    iD, iPat = HIST_FIELDS.index("date"), HIST_FIELDS.index("pat")
    for r in results:
        tk = r.get("ticker")
        for h in (r.get("hist") or []):
            if not isinstance(h, list) or len(h) <= iPat: continue
            d = str(h[iD] or "")
            if d < TRACK_START: continue
            for c in str(h[iPat] or "").split(","):
                if c in TRACK_CODES and (c, tk, d) not in ev:
                    ev[(c, tk, d)] = {"code": c, "ticker": tk, "date": d, "status": "측정 대기", "days": 0}
    by_tk = {r.get("ticker"): r.pop("_ohlc_full", None) for r in results}
    for k, e in ev.items():
        o = by_tk.get(e["ticker"])
        if not o: continue                                  # 이번 실행에서 받지 않은 종목(다른 스코프·조회 실패) — 직전 기록 유지
        if e.get("final"): continue
        ds = o["d"]
        if e["date"] not in ds:
            if ds and e["date"] < ds[0]: e.update(status="측정 불가", note="가격 이력에서 신호일이 빠짐")
            continue
        i = ds.index(e["date"])
        if i + 1 >= len(ds): e.update(status="측정 대기", days=0); continue
        entry = o["o"][i + 1]
        if not (entry and entry == entry and entry > 0): e.update(status="측정 불가", note="다음 날 시가 없음"); continue
        j = min(i + TRACK_DAYS, len(ds) - 1)
        lows, highs = o["l"][i + 1:j + 1], o["h"][i + 1:j + 1]
        mdd = round((min(lows) / entry - 1) * 100, 2); mup = round((max(highs) / entry - 1) * 100, 2)
        days = j - i
        hit_day = next((n + 1 for n, x in enumerate(lows) if (x / entry - 1) * 100 <= TRACK_DROP), None)
        e.update(entry_date=ds[i + 1], entry=round(entry, 4), days=days, max_down=mdd, max_up=mup)
        if hit_day: e.update(status="발생", hit_day=hit_day)
        elif days >= TRACK_DAYS: e.update(status="미발생")
        else: e["status"] = "측정 대기"
        if days >= TRACK_DAYS: e["final"] = True          # 60거래일을 다 채운 뒤에는 다시 계산하지 않는다
    for r in results: r.pop("_ohlc_full", None)
    return sorted(ev.values(), key=lambda x: (x["date"], x["ticker"], x["code"]))[-1000:]

def load_previous():
    """직전 signals.json을 티커별로 읽어둔다. 없으면 빈 dict."""
    try:
        with open("signals.json", encoding="utf-8") as f:
            old = json.load(f)
        return {r["ticker"]: r for r in old.get("stocks", []) if r.get("ticker")}, old
    except Exception:
        return {}, None

# ── 관심종목 (카테고리: {티커: 이름}) ──────────────────────
WATCHLIST = {
    # WMT: 2026-12-07 사용자 요청 "월마트도 넣어줘" — 필수소비재 대표 경기방어주(나스닥 상장, 티커 WMT).
    "경기방어": {"KO":"코카콜라", "BRK-B":"버크셔해서웨이B", "SCHD":"미국 배당 ETF", "WMT":"월마트"},
    "헬스케어": {"LLY":"일라이릴리", "UNH":"유나이티드헬스", "HQH":"헬스케어 펀드",
             # MRNA: 2026-08-20 폐기(강한매수 8건 +3일 승률 0%·평균 −6.19%) → 2026-12-04 사용자 요청으로 재편입(위 기록 고지 후 확인)
             "MRNA":"모더나"},
    "금융": {"JPM":"JP모건", "MA":"마스터카드", "V":"비자", "UYG":"금융 2x", "FXO":"금융 ETF",
             "453650.KS":"KODEX 미국S&P500금융"},
    "산업재": {"CAT":"캐터필러", "AIT":"어플라이드인더스트리얼", "DUSL":"산업재 3x"},
    # DRAM: 2026-12-07 사용자 요청 "Dram도 넣어줘" — 라운드힐 메모리 ETF(미국 상장 2026-04, 마이크론·삼성전자·SK하이닉스 중심). 레버리지 아님.
    "반도체·메모리":  {"MU":"마이크론", "SNDK":"샌디스크", "STX":"씨게이트", "SKHY":"SK하이닉스", "DRAM":"메모리 반도체 ETF"},
    "반도체·파운드리":{"TSM":"TSMC", "INTC":"인텔"},
    # SNPS: 2026-12-07 사용자 요청 "미장에 시놉시스 추가해줘" — Synopsys(나스닥, 반도체 설계 소프트웨어 EDA·설계 IP).
    #       반도체 공급망이라 AMAT·ASML과 같은 묶음에 둔다(evaluate()는 이 분류로 갈리는 규칙이 없다).
    #       야후 확인 lab-quick run 47791231726: 일봉 8,756개(1992~), 최근 1년 분할·배당·거래정지 없음, 52주 고점 $539.5(5/26)는 실제 거래가.
    # ARM: 2026-12-08 사용자 요청 "미장에 arm도 추가해줘" — Arm Holdings(나스닥, CPU 설계 IP 라이선스). SNPS처럼 반도체 공급망 묶음.
    #       야후 확인 lab-quick run 47852830480: 일봉 811개(2023-09 상장~), 분할·배당 없음, 52주 고점 $452.7(6/18)은 실제 거래가.
    #       미장 장중(00:20 KST)에 요청받아 ANET과 함께 아침 정기 실행(뉴욕 16:40)에서 합류시킨다.
    # SMCI: 2026-12-08 사용자 요청 "미장에 smci 넣어줘"(17:35 KST) — Super Micro Computer(나스닥, AI 서버·스토리지).
    #       같은 서버 업체 DELL과 같은 묶음에 둔다(evaluate()는 이 분류로 갈리는 규칙이 없다).
    #       야후 확인 lab-quick run 48021076031: 일봉 4,955개(2007-03~), 최근 1년 분할·배당 없음, 거래량 0인 날 없음, 52주 고점 $51.4(6/2)는
    #       실제 거래가. 1년 하루 최대 변동 −33.3%(3/20)·−28.0%(6/10)·+24.5%(5/6)는 평소(4천만 주)의 3~6배 거래량이 실린 실제 움직임.
    #       미장·국장 모두 장 마감 뒤(뉴욕 03:35)에 요청받아 CSCO·AG처럼 scope=us 수동 실행으로 12/7 보충 원장에 합류시킨다.
    # ENTG: 2026-12-08 사용자 요청 "미장에 uuuu eose entg 추가해줘"(21시 무렵 KST) — Entegris(나스닥, 반도체 공정 소재·필터·웨이퍼 운반 용기).
    #       장비주 AMAT·ASML과 같은 묶음에 둔다 — 1년 일간 수익률 상관 AMAT 0.80 · ASML 0.77 · TSM 0.74 · MU 0.71 · NVDA 0.55(120일 AMAT 0.84).
    #       야후 확인 lab-quick run 48057064525: 일봉 6,642개(2000-07~), 최근 1년 분할 없음(분기 배당 $0.10), 거래량 0인 날 없음,
    #       1년 하루 최대 변동 15.5%(8/4). 52주 고점(실제 거래가) $186.94(6/22). 미장 장 마감 뒤(뉴욕 07시)에 요청받아
    #       scope=all 수동 실행으로 12/7 보충 원장에 합류시킨다.
    # LRCX: 2026-12-08 사용자 요청 "미장에 램 리서치 넣어줘."(21시 넘어 KST, 뉴욕 장 시작 전) — Lam Research(나스닥, 식각·증착 장비).
    #       같은 장비주 AMAT·ASML 묶음에 둔다 — 1년 일간 수익률 상관 AMAT 0.93 · ASML 0.87 · ENTG 0.83 · MU 0.81 · TSM 0.79 · NVDA 0.56.
    #       야후 확인 lab-quick run 48064860294: 일봉 10,731개(1984-05~), 최근 1년 분할 없음(분기 배당 $0.26→$0.33), 거래량 0인 날 없음,
    #       1년 하루 최대 변동 18.0%(7/30). 52주 고점(실제 거래가) $438.50(6/30). scope=all 수동 실행으로 12/7 보충 원장에 합류시킨다.
    "반도체·GPU":     {"NVDA":"엔비디아", "AMD":"AMD", "SOXL":"반도체 3x",
                       "ALAB":"아스테라랩스", "AMAT":"어플라이드머티어리얼즈",
                       "DELL":"델", "AVGO":"브로드컴", "MRVL":"마벨테크놀로지", "ASML":"ASML", "CBRS":"세레브라스",
                       "SNPS":"시놉시스", "ARM":"암홀딩스", "SMCI":"슈퍼마이크로컴퓨터", "ENTG":"엔테그리스", "LRCX":"램리서치"},
    # ANET: 2026-08-18 일괄 정리로 제외(RETIRED_TICKERS) → 2026-12-08 사용자 요청 "미장에 anet 추가해줘"로 재편입(아리스타 네트웍스, NYSE).
    #       예전과 같은 데이터센터 분류. 야후 확인 lab-quick run 47852264407: 일봉 3,145개(2014~), 최근 1년 분할·배당 없음,
    #       52주 고점 $217.4(10/9)는 실제 거래가. 미장 장중(00:16 KST)에 요청받아 수동 실행 없이 아침 정기 실행(뉴욕 16:40)에서 합류시킨다.
    # CSCO: 2026-12-08 사용자 요청 "미장에 씨스코 추가해줘" — 시스코 시스템즈(나스닥). ANET(아리스타)의 주 경쟁사라 같은 데이터센터 칸.
    #       야후 확인 lab-quick run 47984614725: 일봉 9,268개(1990~), 최근 1년 분할 없음(분기 배당 $0.41~0.42만), 하루 최대 변동 13.4%(5/14).
    #       6/4 고가는 실제 거래가 $130.4(야후 배당 수정값 $129.4 아님 — analyze()가 auto_adjust=False).
    "데이터센터":    {"APLD":"어플라이드디지털", "NBIS":"네비우스", "CRWV":"코어위브", "IREN":"아이렌", "ANET":"아리스타네트웍스",
                      "CSCO":"시스코"},
    "소프트웨어":    {"MSFT":"마이크로소프트", "NOW":"서비스나우", "PLTR":"팔란티어", "CRWD":"크라우드스트라이크", "SNOW":"스노우플레이크", "DDOG":"데이터독", "NET":"클라우드플레어",
                      # ANT: 2026-11-19 나스닥 상장(공모가 $83) — 2026-12-04 사용자 요청. 상장 11거래일째라 최소 봉 10으로 낮춘다.
                      "ANT":"앤트로픽",
                      # IBM: 2026-12-08 사용자 요청 "미장에 ibm 넣어줘"(NYSE). 야후 분류는 Technology·IT Services — 매출 최대 부문이 소프트웨어라 이 칸에 둔다.
                      #   야후 확인 lab-quick run 47858427155·47858667370·47859027072: 일봉 16,342개(1962~), 최근 1년 분할 없음(분기 배당만).
                      #   7/14 −25.2%(거래량 평소의 약 12배)는 2분기 잠정 실적 경고로 인한 실제 거래. 52주 고점 $332.46(6/2)은 실제 거래가(배당 수정값 $327.8 아님).
                      "IBM":"IBM",
                      # PANW: 2026-12-08 사용자 요청 "팔로알토 네트웍스 추가해줘. 미장"(23:25 KST — 뉴욕 장 시작 5분 전이라 수동 갱신을 돌리지 않았다) —
                      #   Palo Alto Networks(나스닥, 사이버보안). 같은 보안주 CRWD와 1년 일간 수익률 상관 0.86(NET 0.55 · SNOW 0.46 · NOW 0.42 · MSFT 0.34).
                      #   야후 확인 lab-quick run 48081224160: 일봉 3,616개(2012-07 상장~), 최근 1년 분할·배당 없음, 거래량 0인 날 없음,
                      #   하루 최대 변동 14.2%(12/3). 52주 고점 $476.00(12/7 장중). 아침 정기 실행(뉴욕 16:40)에서 12/8 거래일부터 합류.
                      "PANW":"팔로알토네트웍스",
                      # FTNT: 2027-01-01 사용자 요청 "포티넷 티커추가해줘" — Fortinet, Inc.(나스닥, 사이버보안). PANW·CRWD와 같은 칸
                      #   (1년 일간 수익률 상관 CIBR 0.80 · PANW 0.74 · CRWD 0.70).
                      #   야후 확인 lab-quick run 53115767486: 일봉 4,305개(2009-11 상장~), 최근 1년 분할·배당 없음(마지막 분할 2022-06-23 5:1),
                      #   거래량 0인 날 없음. 하루 최대 변동 +20.0%(5/7)·−20.1%(10/29)는 실적 발표 무렵의 실제 거래. 52주 고점 $219.00(12/30).
                      "FTNT":"포티넷"},
    "광통신":        {"AAOI":"어플라이드옵토", "GLW":"코닝", "LITE":"루멘텀", "CIEN":"시에나",
                      "CRDO":"크레도테크놀로지", "COHR":"코히런트",
                      "0173Y0.KS":"KODEX 미국AI광통신네트워크"},
    # PONY: 2026-08-18 일괄 정리로 제외(승률 실측 근거 없음) → 2026-12-07 사용자 요청 "Pony ai 추가해줘"로 재편입(나스닥 ADS, 로보택시)
    "전기차·자율주행":{"TSLA":"테슬라", "PONY":"포니AI"},
    # EOSE: 2026-12-08 사용자 요청 "미장에 uuuu eose entg 추가해줘"(21시 무렵 KST — UUUU는 이미 원자재·희토류에 있어 그대로) —
    #       Eos Energy Enterprises(나스닥, 아연 기반 전력망·데이터센터용 에너지저장장치). 사업 내용대로 AI 전력 묶음에 둔다 — 1년 일간 수익률
    #       상관 BE 0.50 · GEV 0.35 · CEG 0.27(묶음 안에서는 블룸에너지와 가장 가깝다). 다만 QQQ 0.53 · MP 0.49와도 비슷하게 움직이고,
    #       120일로는 MP 0.59 · QQQ 0.58이 BE 0.55보다 조금 높다(소형 성장주 전반을 따라가는 성격).
    #       야후 확인 lab-quick run 48057064525: 일봉 1,531개(2020-11~), 최근 1년 분할·배당 없음, 거래량 0인 날 없음.
    #       ⚠ 52주 고점 $18.74(1/22) 대비 −91.6%($1.58, 12/7). 2/26 −39.4%(1억 5천만 주)·4/9 +29.6%·5/8 +25.9%는 대량 거래 실제 움직임.
    #       scope=all 수동 실행으로 12/7 보충 원장에 합류시킨다.
    # AIPO: 2026-12-28 사용자 요청 "aipo 이티에프도 티커추가" — Defiance AI & Power Infrastructure ETF(나스닥, 1배). AI용 발전·전력망·데이터센터 기업을 담는다.
    #       야후 확인 lab-quick run 52259594709(12/24까지): 일봉 358개(2025-07-25 상장), 분할 없음(2025-12-30 배당 $0.003뿐), 최근 1년 거래량 0인 날 없음.
    #       1년 일간 수익률 상관 GEV 0.83 · BE 0.77 · CEG 0.59 · 전력망 ETF(GRID) 0.93 · QQQ 0.82 → 같은 AI 전력 묶음.
    #       52주 고점 $34.79(6/22) · 저점 $19.94(11/25) · 12/24 종가 $24.25. 하루 최대 변동 −8.6%(11/5).
    "에너지·원전":   {"CEG":"컨스텔레이션에너지", "BE":"블룸에너지", "GEV":"GE버노바", "EOSE":"이오스에너지",
                      "AIPO":"AI전력인프라 ETF", "0123G0.KS":"TIGER 미국AI전력SMR"},
    # AG: 2026-12-08 사용자 요청 "미장에 ag 추가해줘" — 퍼스트 마제스틱 실버(NYSE, 은·금 광산). 귀금속이라 GDXU·GLD와 같은 칸.
    #     이 칸은 DEFENSIVE_CATS(index.html)라 시장 약세 관문(marketGuarded) 때도 강한매수가 막히지 않는다 — GDXU(금광주 3x)와 같은 취급.
    #     야후 확인 lab-quick run 47987094610: 일봉 5,037개(2006~), 최근 1년 분할 없음(소액 분기 배당만), 하루 최대 변동 17.2%(1/30),
    #     52주 고점 $32.0(2/27, 실제 거래가) → 12/7 $12.76(−60%)는 20% 넘는 하루 없이 여러 달에 걸친 하락.
    "원자재·금":     {"GDXU":"금광주 3x", "GLD":"금 현물 ETF", "AG":"퍼스트마제스틱실버"},
    "원자재·유가":   {"XOM":"엑슨모빌", "CVX":"셰브론", "USO":"미국 원유 ETF"},
    "원자재·농산물": {"DBA":"농산물 ETF"},
    # SCCO: 2027-01-01 사용자 요청 "Scco 종목 추가해줘" — Southern Copper Corporation(뉴욕거래소, 페루·멕시코 구리 광산).
    #       야후 확인 lab-quick run 52991812289(12/31 장중까지): 일봉 7,798개(1996-01-05~), 최근 1년 거래량 0인 날 없음.
    #       1년 일간 수익률 상관 구리광산 ETF(COPX) 0.92 · TECK 0.82 · 구리 ETF(CPER) 0.77 · QQQ 0.60 · MP 0.53 → 금·유가·희토류와 따로 둔다
    #       (희토류에 섞으면 기존 테마 평균이 바뀐다). DEFENSIVE_CATS가 아니라 다른 일반 분류와 같은 판정을 받는다.
    #       52주 고점 $218.59(8/24) · 저점 $130.30(11/25). 하루 최대 변동 +11.7%(2/3) · −10.9%(6/5).
    #       ⚠ 분기마다 약 1% 주식 배당을 준다(야후 분할 기록 1.006~1.012). 분할 보정은 2배 이상만 다루므로, 다음 주식 배당 뒤에는
    #         그 전 원장 종가가 야후 수정값보다 약 1% 높게 남는다(원장은 고치지 않는다).
    # FCX: 2027-01-01 사용자 요청 "Fcx도 추가해줘" — Freeport-McMoRan Inc.(뉴욕거래소, 구리·금·몰리브덴 광산).
    #      야후 확인 lab-quick run 52995531044(12/31 장중까지): 일봉 7,923개(1995-07-10~), 최근 1년 분할 없음(분기 배당 $0.15만), 거래량 0인 날 없음.
    #      1년 일간 수익률 상관 SCCO 0.90 · COPX 0.90 · TECK 0.81 · CPER 0.79 · QQQ 0.62 → SCCO와 같은 칸.
    #      52주 고점 $80.24(8/26) · 저점 $45.39(11/25). 확정된 날 중 하루 최대 하락 −12.6%(4/23).
    # CPER·COPX·COPJ: 2027-01-02 사용자 요청 — 구리 원자재 / 구리 광산 ETF / 중소형 구리 광산 ETF. 세 종목 모두 배수 상품이 아니라 LEVERAGED에 넣지 않는다.
    #      야후 확인 lab-quick run 53165729943(12/31 종가까지), 상품 종류는 셋 다 ETF, 최근 1년 거래량 0인 날 없음.
    #      CPER: United States Copper Index Fund(구리 선물을 담는 펀드, 광산 회사 아님). 일봉 3,803개(2011-11-15~), 하루 변동 표준편차 1.92%.
    #      COPX: Global X Copper Miners ETF. 일봉 4,202개(2010-04-20~), 2015-11-18 3대 1 병합, 표준편차 3.18%.
    #      COPJ: Sprott Junior Copper Miners ETF(나스닥). 일봉 982개(2023-02-02~), 표준편차 3.19%(SPY 1.00%). COPX가 1% 움직일 때 0.94% → 배수 상품이 아니라
    #            원래 크게 움직이는 일반 ETF다. 하루 거래대금 중앙값 약 $342만(COPX 약 $2억 5,700만)으로 거래가 적다.
    #      1년 일간 수익률 상관 COPJ–COPX 0.94 · COPX–SCCO 0.92 · COPX–FCX 0.90 · CPER–COPX 0.83 → SCCO·FCX와 같은 칸.
    #      ⚠ COPX·COPJ는 연말에 분배금을 한꺼번에 준다(COPJ 2025-12-18 $4.55). 분배락 날 종가 하락은 시세 하락이 아니다(사이트는 배당을 보정하지 않는다).
    "원자재·구리":   {"SCCO":"서던코퍼", "FCX":"프리포트맥모란",
                      "CPER":"구리 원자재 ETF", "COPX":"구리 광산 ETF", "COPJ":"중소형 구리 광산 ETF"},
    # USAR: 2026-12-28 사용자 요청 "uuuu usar 추가해줘"(UUUU는 이미 이 묶음에 있어 그대로) — USA Rare Earth, Inc.(나스닥, 희토류 광산·영구자석).
    #       야후 확인 lab-quick run 52226409084(12/24까지): 일봉 866개(2023-07-17~), 분할·배당 없음, 최근 1년 거래량 0인 날 없음.
    #       1년 일간 수익률 상관 MP 0.80 · UUUU 0.72 · 희토류 ETF(REMX) 0.67 · QQQ 0.55 → 같은 희토류 묶음.
    #       52주 고점 $32.80(6/3) → $6.09(12/24), 저점 $4.37(12/16). 하루 최대 변동 +18.9%(1/2).
    #       ⚠ 2025-03 합병 상장 전 일봉은 인수목적회사(스팩) 시절 가격이라 희토류 회사의 움직임이 아니다(긴 과거를 보는 연구에서 주의).
    "원자재·희토류": {"MP":"MP머티리얼즈", "UUUU":"에너지퓨얼스", "USAR":"USA레어어스"},
    "암호화폐":      {"BMNR":"비트마인", "CIFR":"사이퍼마이닝", "WULF":"테라울프", "HUT":"허트8"},
    # 리츠는 금리에 먼저 반응해서 헬스케어·경기방어와 움직임이 다르다 — 섹터를 따로 둔다.
    "리츠":          {"WELL":"웰타워(헬스케어 리츠)"},
    # QNT: 2026-12-07 사용자 요청 "미국장에 퀀티넘 추가해줘" — Quantinuum Inc.(나스닥 QNT, 2026-06-04 상장).
    #   야후 확인(lab-quick run 47785035375): 일봉 128개라 30봉 예외(MIN_BARS_OVERRIDE·PENDING_TICKERS) 불필요.
    #   QNTM은 다른 회사(Quantum BioPharma)이고 R5P.*는 독일 거래소 중복 상장분이라 쓰지 않는다.
    "양자컴퓨팅":    {"IONQ":"아이온큐", "QBTS":"디웨이브", "INFQ":"인플렉션", "RGTI":"리게티컴퓨팅", "QNT":"퀀티넘"},
    "우주·UAM":      {"RKLB":"로켓랩", "SPCX":"스페이스X", "PL":"플래닛랩스",
                      "JOBY":"조비에비에이션", "RDW":"레드와이어",
                      "0183J0.KS":"TIGER 미국우주테크"},
    "방산·드론":     {"LMT":"록히드마틴", "AXON":"액손"},
    "주택":          {"ITB":"미국주택건설 ETF", "NAIL":"주택건설 3x"},
    # 의원 주식거래 공시(STOCK Act, 최대 45일 지연)를 따라 사는 ETF — '지금 사는 것'이 아니라
    # '한 달 전에 산 것'을 추종한다(2026-09-03 사용자 요청, 지연을 감안해 참고용으로 둔다).
    "정치·의회 거래": {"NANC":"민주당 의원 거래 ETF", "GOP":"공화당 의원 거래 ETF", "MAGA":"공화당 후원기업 ETF"},
    # FNGU·BULZ: 2026-11-12 사용자 요청 — 빅테크 3배 레버리지(야후 일봉 251봉 확인, lab-quick run 43160832506)
    "빅테크":        {"META":"메타", "AAPL":"애플", "GOOGL":"구글", "AMZN":"아마존",
                      "FNGU":"FANG+ 3x", "BULZ":"FANG·혁신기술 3x"},
    # 2026-12-07 사용자 요청 "spy도 넣어줄수 있어? 지금 확인할수 있게" — S&P500 ETF를 일반 종목(랭킹 포함)으로 추가.
    # 아래 spy_card(시장 보조카드 · 랭킹 제외)는 그대로 둔다. 시장 국면 판정은 여전히 QQQ 기준이다.
    "미국 지수":     {"SPY":"S&P500 ETF"},
    # KORU: 2026-12-08 사용자 요청 "미장에 koru 추가해줘"(18:05 KST) — Direxion MSCI 한국 3배 레버리지 ETF(미국 상장).
    #       미국 상장이라 미장 탭에 뜬다(국장 판별은 .KS/.KQ 접미사). SPY의 '미국 지수'처럼 한 종목짜리 분류 '한국 지수'를 새로 둔다.
    #       레버리지라 FNGU·BULZ처럼 LEVERAGED·NO_EARNINGS_TICKERS와 index.html LEVERAGED·HL_LEV에도 등록한다.
    #       야후 확인 lab-quick run 48026117816: Direxion Daily South Korea Bull 3X Shares(NYSE Arca), 일봉 3,437개(2013-04~),
    #       2026-07-15 20:1 분할은 야후 가격에 반영돼 끊김 없음(그날 큰 변동 없음). 분배금 2025-12-23 $0.07375·2026-03-24 $0.0057.
    #       거래량 0인 날 없음. 52주 고점 $64.0(6/1)은 분할 수정값(분할 전 실제 거래가는 그 20배). 1년 하루 최대 변동 −41.9%(6/5),
    #       ±20% 넘는 날이 20번 — 3배 레버리지라 그렇고 모두 대량 거래가 실린 실제 움직임. 미장 장 마감 뒤라 scope=us로 12/7 보충 원장에 합류.
    "한국 지수":     {"KORU":"한국 3x"},
    "국장":          {
        "069500.KS":"KODEX 200", "229200.KS":"KODEX 코스닥150",
    },
    # 2026-12-07 사용자 요청 "국장에 있는 개별 종목은 별개로 쳐줘" — 지수 ETF(국장 묶음)와 개별 종목을 다른 묶음으로 나눈다.
    # 207940.KS: 같은 날 "삼성바이오로직스도 추가해줘" — 코스피 207940(바이오 CDMO).
    # 009150.KS: 같은 날 "국장에 삼성전기 추가해줘" — 코스피 009150(MLCC·패키지 기판·카메라모듈).
    #   야후 확인 lab-quick run 47788564959: 일봉 6,730개, 최근 1년 분할·병합 기록 없음(배당만).
    # 003490.KS: 같은 날 "국장에 대한항공 추가해줘" — 코스피 003490(항공).
    #   야후 확인 lab-quick run 47789561495: 일봉 6,730개, 최근 1년 분할·병합·거래정지 없음(배당만).
    # 204320.KS·108490.KQ: 같은 날 "국장에 hl만도, 로보티즈 추가해줘" — 코스피 204320(HL만도, 자동차 부품)·코스닥 108490(로보티즈, 로봇 액추에이터).
    #   야후 확인 lab-quick run 47792421211: 일봉 HL만도 2,984개·로보티즈 1,989개, 최근 1년 분할·병합·거래정지 없음(HL만도 3/30 배당만).
    #   큰 하루 변동은 실제 거래다(거래량 동반·수정주가=원주가): HL만도 6/12 +30%(상한가), 로보티즈 6/1 +23.7%·9/4 +22.5%.
    # 078930.KS: 같은 날 "국장에 gs 추가해줘 지주회사 gs" — 코스피 078930 ㈜GS(지주회사, 야후 영문명 GS Holdings Corp.).
    #   야후 확인 lab-quick run 47794938355: 일봉 5,533개(2004~), 최근 1년 분할·병합·거래정지 없음(2/26 배당만). 52주 고점 ₩133,200(8/27)은 실제 거래가.
    # 017670.KS·030200.KS: 같은 날 "국장에 sk텔레콤, kt 추가해줘" — 코스피 017670(SK텔레콤)·030200(KT), 통신.
    #   야후 확인 lab-quick run 47795956420: 일봉 각 6,730개(2000~), 최근 1년 분할·병합·거래정지 없음(분기 배당만).
    #   52주 고점은 실제 거래가다(analyze()가 auto_adjust=False): SK텔레콤 ₩139,500(6/2) · KT ₩69,400(2/23). 야후 배당 수정값(₩136,552·₩66,411)과 다르다.
    # 096770.KS·010950.KS: 같은 날 "국장에 sk이노베이션 s oil 추가해줘" — 코스피 096770(SK이노베이션)·010950(S-Oil), 정유.
    #   야후 확인 lab-quick run 47798856874: 일봉 4,779개(2007~)·6,730개(2000~), 최근 1년 분할·병합·거래정지 없음(S-Oil 배당만).
    #   S-Oil 3/3 +28.5%는 거래량 11배를 동반한 실제 거래. 52주 고점(실제 거래가) SK이노베이션 ₩165,400(10/12)·S-Oil ₩177,100(3/4).
    #   → 010950.KS(S-Oil)는 2026-12-10 사용자 요청으로 관심종목에서 제외(RETIRED_TICKERS, 원장 행은 남는다).
    # 950160.KQ: 같은 날 "국장애 코오롱티슈진 추가해줘" — 코스닥 950160(코오롱티슈진, 미국 법인 Kolon TissueGene, Inc.).
    #   야후 확인 lab-quick run 47800251505·47800492685: 일봉 2,225개(2017~), 최근 1년 분할·병합·배당 없음.
    #   2026-07 급락은 거래량을 동반한 실제 거래다: 7/16 −20.3% → 7/21~24 −29.9·−30·−30·−28.7%(₩77,900 → ₩15,000, 마지막 날 거래량 2,576만).
    #   52주 고점 ₩149,000(5/12) 대비 −90%대. 거래량 0인 날은 7/1·10/1 이틀(이유는 야후 데이터로 알 수 없다).
    # 005940.KS·010130.KS: 같은 날 "국장에 nh투자증권, 고려아연 추가해줘" — 코스피 005940(NH투자증권 보통주)·010130(고려아연).
    #   야후 확인 lab-quick run 47815145585·47815302457: 일봉 각 6,730개(2000~), 최근 1년 분할·병합·거래정지 없음(배당만).
    #   52주 고점(실제 거래가) NH ₩42,600(2/20)·고려아연 ₩2,188,000(2/25). 이후 하락은 여러 달에 걸친 실제 하락이다(하루 최대 변동 ±19% 이내).
    # 122640.KQ: 12/8(KST) 새벽 "국장에 예스티 넣어줘" — 코스닥 122640(예스티).
    #   야후 확인 lab-quick run 47854201776·47854925592: 일봉 2,217개(2017~), 최근 1년 분할·병합·배당 없음, 거래량 0인 날 없음.
    #   12/7 일봉은 야후가 OHLC를 비워 줬다 → _fetch_daily()가 quote 정규장 확정값으로 복원(종가 ₩24,700·고 ₩27,900·저 ₩24,550).
    #   7/10 +26.3%·7/31 +25.0%는 거래량이 실린 실제 거래(평균 38만 주 대비 88만·50만 주, 코스닥 가격제한 ±30% 이내).
    #   52주 고점(실제 거래가) ₩44,000(6/23).
    # 032640.KS·018260.KS: 12/8(KST) 14:3x "국장에 lg유플러스랑 삼성에스디에스도 마찬가지로 추가해줘" — 코스피 032640(LG유플러스, 통신)·
    #   018260(삼성에스디에스, IT서비스). 야후 확인 lab-quick run 47995001251: 일봉 6,652개(2000~)·3,011개(2014~), 최근 1년 분할·병합 없음(배당만),
    #   거래량 0인 날 없음. 삼성에스디에스 5/27 +29.8%·5/29 +20.3%·6/1 +21.1%는 거래량이 실린 실제 거래(평균 26만 주 대비 313만·388만·296만 주).
    #   52주 고점(실제 거래가) LG유플러스 ₩18,800(6/1, 야후 배당 수정값 ₩18,474)·삼성에스디에스 ₩388,500(6/1).
    #   디앤디파마텍과 같이 국장 마감 뒤(16:14 점검) main에 넣는다.
    # 005490.KS·003670.KS: 12/8(KST) 14:44 "국장에 포스코홀딩스 포스코퓨처엠 추가해줘" — 코스피 005490(POSCO홀딩스, 철강·지주)·
    #   003670(포스코퓨처엠, 이차전지 소재). 야후 확인 lab-quick run 47996648859: 일봉 6,731개(2000~)·6,253개(2001~), 최근 1년 분할·병합 없음
    #   (배당만: 포스코홀딩스 분기 ₩2,000~2,500, 포스코퓨처엠 3/30 ₩250), 거래량 0인 날 없음, 하루 최대 변동 14.2%·18.2%(둘 다 3/4).
    #   52주 고점(실제 거래가) 포스코홀딩스 ₩542,000(5/7, 야후 배당 수정값 ₩531,905)·포스코퓨처엠 ₩299,500(5/8).
    #   다른 국장 신규 종목과 같이 국장 마감 뒤(16:14 점검) main에 넣는다.
    #   → 005490.KS(포스코홀딩스)는 2026-12-10 사용자 요청으로 관심종목에서 제외(RETIRED_TICKERS, 원장 행은 남는다).
    # 005935.KS: 12/8(KST) 14:5x "국장에 삼성전자 우 넣어줘" — 코스피 005935(삼성전자우, 1우선주. 야후 이름 SamsungElec(1P)).
    #   보통주 005930은 그때 관심종목에 없었다(요청은 우선주 — 보통주는 같은 날 17:45 요청으로 따로 합류). 야후 확인 lab-quick run 47997907031: 일봉 5,234개(2005-09~),
    #   최근 1년 분할·병합 없음(배당만: 분기 ₩372~567, 9/29 ₩4,601), 거래량 0인 날 없음. 7/31 +26.5%는 거래량 867만 주
    #   (평균 406만 주)를 동반한 실제 거래(코스피 가격제한 ±30% 이내). 52주 고점(실제 거래가) ₩243,500(6/2, 야후 배당 수정값 ₩237,684).
    #   다른 국장 신규 종목과 같이 국장 마감 뒤(16:14 점검) main에 넣는다.
    # 036930.KQ: 12/8(KST) 15:06 "국장에 주성엔지니어링 추가해줘" — 코스닥 036930(주성엔지니어링, 반도체·디스플레이·태양전지 증착 장비).
    #   야후 확인 lab-quick run 47999516781: 야후 이름 JEL / JUSUNG ENGINEERING Co.,Ltd.(KOE), 일봉 6,703개(2000-02~),
    #   최근 1년 분할·병합 없음(배당만: 2025-12-29 ₩53), 거래량 0인 날 없음. +20% 넘는 날 9번(3/5·4/20·4/21·5/18·5/22·6/4·6/11·
    #   7/1·7/31, 최대 +30.0% 상한가)은 모두 거래량이 실린 실제 거래(평균 161만 주 대비 247만~1,011만 주). 52주 고점(실제 거래가) ₩284,000(10/7).
    #   다른 국장 신규 종목과 같이 국장 마감 뒤(16:14 점검) main에 넣는다.
    # 053800.KQ: 12/8(KST) 15:11 "국장에 안랩 추가해줘" — 코스닥 053800(안랩, 보안 소프트웨어).
    #   야후 확인 lab-quick run 48000191451: 야후 이름 AHNLAB / AhnLab, Inc.(KOE), 일봉 6,288개(2001-09~), 최근 1년 분할·병합 없음
    #   (배당만: 2025-12-29 ₩1,400), 거래량 0인 날 없음. 11/25 +30.0%(상한가)는 거래량 194만 주(평균 50만 주)를 동반한 실제 거래.
    #   52주 고점(실제 거래가) ₩203,000(12/4 장중). 12/7 종가 ₩192,700은 60일선(₩101,992)의 약 1.9배 — 최근 20일 +81% 급등 구간.
    #   다른 국장 신규 종목과 같이 국장 마감 뒤(16:14 점검) main에 넣는다.
    # 000990.KS: 12/8(KST) 16:10 "국장에 DB 하이텍 추가해줘" — 코스피 000990(DB하이텍, 8인치 파운드리·전력 반도체).
    #   야후 확인 lab-quick run 48008353984: 야후 이름 DB HiTek CO., LTD.(KSC), 일봉 6,731개(2000-01~), 최근 1년 분할·병합 없음
    #   (배당만: 3/9 ₩810), 거래량 0인 날 없음. +20% 넘는 날 3/5 +22.9%(거래량 54만 주)·5/26 +21.8%(128만 주)는 실제 거래.
    #   52주 고점(실제 거래가) ₩230,500(5/27). 국장 마감 뒤 요청이라 바로 main에 넣고 scope=all로 12/8 보충 원장에 합류시킨다.
    # 316140.KS: 12/8(KST) 16:15 "국장에 우리 금융지주 추가해줘" — 코스피 316140(우리금융지주, 은행 지주).
    #   야후 확인 lab-quick run 48009148655: 야후 이름 Woori Financial Group Inc.(KSC), 일봉 1,912개(2019-02-21 지주 재상장~),
    #   최근 1년 분할·병합 없음(배당만: 2/26 ₩760, 5/8·8/7·11/9 각 ₩220), 거래량 0인 날 없음, 하루 최대 변동 9.9%(3/4).
    #   52주 고점(실제 거래가) ₩41,500(2/13, 야후 배당 수정값 ₩39,875). DB하이텍과 같이 scope=all로 12/8 보충 원장에 합류시킨다.
    # 035420.KS: 12/8(KST) 16:26 "국장에 네이버 추가해줘" — 코스피 035420(NAVER, 표시 이름은 상장명). 시세는 야후에서만 받는다.
    #   야후 확인 lab-quick run 48010652499: 야후 이름 NAVER Corporation(KSC), 일봉 5,996개(2002-10~), 최근 1년 분할·병합 없음
    #   (배당만: 2/26 ₩2,630), 거래량 0인 날 없음, 하루 최대 변동 16.0%(6/1). 52주 고점(실제 거래가) ₩304,000(6/1).
    #   scope=all로 12/8 보충 원장에 합류시킨다.
    # 001450.KS: 12/8(KST) 17:01 "국장에 현대해상 추가해줘" — 코스피 001450(현대해상화재보험, 손해보험).
    #   야후 확인 lab-quick run 48015740889: 야후 이름 Hyundai Marine & Fire Insurance Co., Ltd.(KSC), 일봉 6,731개(2000-01~),
    #   최근 1년 분할·병합·배당 없음, 거래량 0인 날 없음, 하루 최대 변동 15.0%(5/18). 52주 고점(실제 거래가) ₩54,700(9/3).
    #   scope=all로 12/8 보충 원장에 합류시킨다.
    # 000660.KS: 12/8(KST) 17:08 "국장에 sk하이닉스 추가해줘" — 코스피 000660(SK하이닉스, 메모리 반도체).
    #   2026-08-18 v11에서 뺐던 종목(RETIRED_TICKERS)이다. 그때 이유는 국장·미국장이 한 원장이라 거래일이 어긋난 것과
    #   그 창의 성적 부진(index.html v11 기록)이었다. 지금은 국장이 별도 원장(history/kr)이라 거래일 문제가 없어
    #   사용자 요청으로 재편입한다 — ANET 재편입과 같이 RETIRED_TICKERS에서 뺐다(옛 원장 어디에도 000660.KS 행이 없다).
    #   미국장 SKHY(반도체·메모리)는 그대로 두고, D_SKH 위험 플래그도 지금처럼 SKHY에만 붙는다(산식 그대로).
    #   야후 확인 lab-quick run 48017180175: 야후 이름 SK hynix Inc.(KSC), 일봉 6,731개(2000-01~), 최근 1년 분할·병합 없음
    #   (배당만: 11/27 ₩20,000 포함 5회), 거래량 0인 날 없음, 하루 최대 변동 +30.0%(7/31). 52주 고점(실제 거래가) ₩2,987,000(6/25).
    #   scope=all로 12/8 보충 원장에 합류시킨다.
    # 042700.KS·403870.KQ·000150.KS·034020.KS: 12/8(KST) 17:18 "국장에 한미반도체 hpsp 두산 자주회사 두산에너빌리티 넣어줘".
    #   야후 확인은 네 종목을 lab-quick run 48018357535 하나로 했다. 분류는 넷 다 '국장 개별종목'
    #   (두산에너빌리티도 여기 — '에너지·원전'은 미장 종목 분류다).
    # 042700.KS: 코스피 042700(한미반도체, 반도체 장비). 야후 이름 HANMI Semiconductor Co., Ltd.(KSC), 일봉 5,282개(2005-07~),
    #   최근 1년 분할·병합 없음(배당만: 3/5 ₩800), 거래량 0인 날 없음, 하루 최대 변동 +29.9%(7/15 — 20% 넘게 움직인 날 6번, 모두 상승).
    #   52주 고점(실제 거래가) ₩426,000(5/12).
    # 403870.KQ: 코스닥 403870(HPSP, 반도체 고압 열처리 장비 — 표시 이름은 상장명). 야후 이름 HPSP Co., Ltd.(KOE), 일봉 1,074개(2022-07~),
    #   최근 1년 분할·병합 없음(배당만: 2025-12-29 ₩500), 거래량 0인 날 없음, 하루 최대 변동 +30.0%(6/12). 52주 고점(실제 거래가) ₩92,000(6/15).
    # 000150.KS: "두산 자주회사" = 지주회사 (주)두산, 코스피 000150(우선주 000155·000157 아님). 야후 이름 Doosan Corporation(KSC),
    #   일봉 6,731개(2000-01~), 최근 1년 분할·병합 없음(배당만: 4/2 ₩4,000 등 4회), 거래량 0인 날 없음, 하루 최대 변동 +30.0%(7/31).
    #   52주 고점(실제 거래가) ₩2,489,000(6/1).
    # 034020.KS: 코스피 034020(두산에너빌리티, 원전·가스터빈). 야후 이름 Doosan Enerbility Co., Ltd.(KSC), 일봉 6,515개(2000-11~),
    #   최근 1년 분할·병합·배당 없음, 거래량 0인 날 없음, 하루 최대 변동 16.8%(3/4). 52주 고점(실제 거래가) ₩139,200(5/7).
    #   네 종목 모두 scope=all로 12/8 보충 원장에 합류시킨다.
    # 010120.KS·298040.KS·005930.KS: 12/8(KST) 17:45 "국장에 ls electric 효성중공업 삼성전자 넣어줘". 분류는 셋 다 '국장 개별종목'.
    #   야후 확인 lab-quick run 48022667401(세 종목 함께), LS ELECTRIC 분할·거래정지 확인 run 48022918208.
    # 010120.KS: 코스피 010120(LS ELECTRIC, 전력기기 — 표시 이름은 상장명). 야후 이름 LS ELECTRIC Co., Ltd.(KSC), 일봉 6,731개(2000-01~).
    #   2026-04-13 5:1 액면분할은 야후 가격에 반영돼 끊김 없음(1년 하루 최대 변동 +23.0%(7/31); 4/7 종가 ₩157,600 → 4/13 ₩179,200).
    #   거래량 0인 날 3일(4/8·4/9·4/10)은 분할 직전 거래정지 — 가격이 4/7 종가로 평평하게 채워져 있고, 60행 hist·20일 거래량 창 밖이다.
    #   배당 2/26 ₩600. 52주 고점(실제 거래가) ₩335,000(5/7, 분할 뒤).
    # 298040.KS: 코스피 298040(효성중공업, 전력기기). 야후 이름 Hyosung Heavy Industries Corporation(KSC), 일봉 2,059개(2018-07~),
    #   최근 1년 분할·병합 없음(배당만: 2025-12-29 ₩7,500), 거래량 0인 날 없음, 하루 최대 변동 +27.6%(7/31). 52주 고점(실제 거래가) ₩4,742,000(5/7).
    # 005930.KS: 코스피 005930(삼성전자 보통주 — 우선주 005935.KS와 별개 종목으로 둘 다 둔다). 야후 이름 Samsung Electronics Co., Ltd.(KSC),
    #   일봉 6,731개(2000-01~), 최근 1년 분할·병합 없음(배당만: 분기 ₩372~566, 9/29 ₩4,601), 거래량 0인 날 없음, 하루 최대 변동 +26.8%(7/31).
    #   52주 고점(실제 거래가) ₩374,500(6/19, 야후 배당 수정값 ₩367,713).
    #   세 종목 모두 scope=all로 12/8 보충 원장에 합류시킨다.
    # 2026-12-08(KST) 18:50 "국장에 성일하이텍 그리고 LG에너지솔루션 그리고 삼성 SDI 추가해줘. 그리고 LG에너지솔루션하고 삼성 SDI는
    #   배터리잖아. 너가 이제 국장에 있는 거 개별 종목 봐서 그 테마별로 구분해줘" — 위 '국장 개별종목' 한 묶음(39종목)을 테마별로 나눴다.
    #   테마 이름은 미장 분류와 글자가 겹치지 않게 지었다. evaluate()가 분류 이름으로 고르는 규칙(DEFENSIVE_CATS의 금융·원자재·금·
    #   원자재·유가, 우주·UAM 볼밴 조건, BAND_CAP_CATS의 빅테크·전기차·자율주행)과 미장 테마별 백테스트 숫자(signal-stats by_cat)가
    #   국장 종목에 붙지 않게 하려는 것이다 — 그래서 국장 금융은 '금융'이 아니라 '은행·증권·보험'이다. 분류만 바뀌고 판정·점수는
    #   그대로다(전 종목 대조). 원장(history/·hist)에는 분류가 저장되지 않는다.
    #   사용자가 직접 '지주회사'라고 부른 ㈜한화·GS·두산은 지주회사로, SK이노베이션·S-Oil은 함께 넣은 대로 정유로 묶었다.
    #   포스코홀딩스는 본업(철강) 기준으로 고려아연과 철강·금속에 두고, 2차전지·배터리는 셀·소재·재활용(포스코퓨처엠·성일하이텍)만 넣었다.
    # 365340.KQ·373220.KS·006400.KS: 같은 요청. 야후 확인 lab-quick run 48034030332(세 종목 함께) — 셋 다 최근 1년 분할·병합·배당 기록 없음,
    #   거래량 0인 날 없음. 52주 고점은 실제 거래가(analyze()가 auto_adjust=False)이고 야후 수정값과 같다.
    #   → 373220.KS(LG에너지솔루션)는 2026-12-10 사용자 요청으로 관심종목에서 제외(RETIRED_TICKERS, 원장 행은 남는다).
    # 365340.KQ: 코스닥 365340(성일하이텍, 2차전지 재활용). 야후 이름 SungEel HiTech Co., Ltd.(KOE), 일봉 1,064개(2022-07 상장~),
    #   하루 최대 변동 16.9%(1/19). 52주 고점 ₩85,500(4/30) → 12/8 종가 ₩23,900.
    # 006400.KS: 코스피 006400(삼성SDI 보통주). 야후 이름 Samsung SDI Co., Ltd.(KSC), 일봉 6,731개(2000-01~),
    #   하루 최대 변동 19.9%(4/21). 52주 고점 ₩723,000(4/30).
    #   세 종목 모두 scope=all로 12/8 보충 원장에 합류시킨다.
    "반도체":           {"005930.KS":"삼성전자", "005935.KS":"삼성전자우", "000660.KS":"SK하이닉스", "000990.KS":"DB하이텍"},
    # 086390.KQ: 12/8(KST) 20:10 "국장에 유니테스트 추가해줘. 유니테스트야. 유닛 말고 유니." — 코스닥 086390(유니테스트, 메모리 검사·번인 장비).
    #   야후 확인 lab-quick run 48047398819: 야후 검색 "Unitest"·"UniTest Inc"·"086390" → 모두 086390.KQ(UniTest Incorporation, KOE).
    #   일봉 4,937개(2006-12~), 최근 1년 분할·병합·배당 없음, 거래량 0인 날 없음. 큰 하루 변동은 전부 거래량 동반 실제 거래:
    #   2/4 +29.0%(368만 주) · 2/9 +22.7%(650만 주) · 3/5 +28.1%(133만 주) · 7/31 +25.7%(41만 주, 그날 삼성전자·LS ELECTRIC·효성중공업도 +23~28%).
    #   52주 고점(실제 거래가) ₩23,700(2/10). scope=all로 12/8 보충 원장에 합류.
    # 067310.KQ: 12/8(KST) 20:38 "국장에 하나 마이크론 추가해줘. 국장에" — 코스닥 067310(하나마이크론, 메모리 패키징·테스트 외주 = 후공정).
    #   장비 회사는 아니지만 같이 움직이는 후공정 묶음(한미반도체·유니테스트)이 여기 있어 반도체 장비에 넣었다(메모리 제조사 묶음 '반도체'가 아니라).
    #   야후 확인 lab-quick run 48051910491: 야후 검색 "Hana Micron"·"067310" → 067310.KQ(HANA Micron Inc., KOE), 일봉 4,675개(2007-12~),
    #   최근 1년 분할·병합 없음(배당만: 2025-12-29 ₩70), 거래량 0인 날 없음, 하루 최대 변동 20.0%(7/31 — 시장 전체 급등일).
    #   52주 고점(실제 거래가) ₩58,500(5/21). scope=all로 12/8 보충 원장에 합류.
    # 036540.KQ·240810.KQ(+ 034730.KS·003550.KS·091810.KS·079160.KS): 12/8(KST) 21시 무렵 "국장에 sk 지주 회사 lg 지주회사 sfa반도체 트리니티항공
    #   원익ips cj cgv 추가해줘" — 여섯 종목을 한 번에 확인했다(야후 확인 lab-quick run 48055108303). 여섯 모두 60행 hist 창(9/10~12/8) 안에
    #   거래량 0인 날 없음. 여섯 종목 모두 scope=all로 12/8 보충 원장에 합류.
    # 036540.KQ: 코스닥 036540(SFA반도체, 메모리 패키징·테스트 외주 = 후공정) — 하나마이크론과 같은 이유로 반도체 장비에 넣었다.
    #   야후 검색 "SFA Semicon"·"036540" → 036540.KQ(SFA Semicon Co., Ltd., KOE), 일봉 6,384개(2001-05~), 최근 1년 분할·병합·배당 없음,
    #   거래량 0인 날 없음. 4/24 +22.2%(4,749만 주)·7/31 +25.4%(426만 주)는 거래량 동반 실제 거래. 52주 고점(실제 거래가) ₩12,370(10/6).
    # 240810.KQ: 코스닥 240810(원익IPS, 증착 장비). 야후 검색 "Wonik IPS"·"240810" → 240810.KQ(Wonik IPS Co., Ltd., KOE), 일봉 2,596개(2016-05~),
    #   최근 1년 분할·병합 없음(배당만: 2025-12-29 ₩200), 거래량 0인 날 없음. 하루 ±20% 넘는 날 8번(2/12 +29.8% · 6/12 +30.0% · 7/2 −20.5% ·
    #   7/31 +27.9% 등) 모두 거래량 동반 실제 거래. 52주 고점(실제 거래가) ₩187,800(7/1).
    "반도체 장비":      {"042700.KS":"한미반도체", "403870.KQ":"HPSP", "036930.KQ":"주성엔지니어링", "122640.KQ":"예스티", "086390.KQ":"유니테스트",
                         "067310.KQ":"하나마이크론", "036540.KQ":"SFA반도체", "240810.KQ":"원익IPS"},
    "2차전지·배터리":   {"006400.KS":"삼성SDI", "003670.KS":"포스코퓨처엠", "365340.KQ":"성일하이텍"},
    "전력기기·원전":    {"010120.KS":"LS ELECTRIC", "298040.KS":"효성중공업", "034020.KS":"두산에너빌리티"},
    # 034730.KS: 코스피 034730(SK㈜, SK그룹 지주회사 — SK하이닉스·SK텔레콤·SK이노베이션과 다른 회사). 야후 검색 "SK Inc"·"034730" → 034730.KS
    #   (SK Inc., KSC — 우선주 03473K.KS 아님), 일봉 4,199개(2009-11~), 최근 1년 분할·병합 없음(배당 3/31 ₩6,500 · 8/14 ₩1,500), 거래량 0인 날 없음.
    #   6/25 +20.5%(85만 주, 평균의 약 4.6배) 실제 거래 — 그날 장중 ₩883,000이 52주 고점(실제 거래가).
    # 003550.KS: 코스피 003550(㈜LG, LG그룹 지주회사). 야후 검색 "LG Corp"·"003550" → 003550.KS(LG Corp., KSC — 우선주 003555.KS 아님),
    #   일봉 5,468개(2004-11~), 최근 1년 분할·병합 없음(배당 3/30 ₩2,100 · 9/10 ₩1,000), 거래량 0인 날 없음.
    #   5/29 +26.6%(618만 주, 평균의 약 25배) 실제 거래. 52주 고점(실제 거래가) ₩185,900(6/1).
    "지주회사":         {"078930.KS":"GS", "000150.KS":"두산", "034730.KS":"SK", "003550.KS":"LG"},
    # 042000.KQ: 12/8(KST) 22시 무렵 "국장에 카페24 추가해줘" — 코스닥 042000(카페24, 온라인 쇼핑몰 구축·운영 플랫폼). 야후 확인 lab-quick run 48069811673:
    #   야후 검색 "Cafe24"·"042000" → 042000.KQ(Cafe24 Corp., KOE), 일봉 2,162개(2018-02 상장~), 최근 1년 분할·병합·배당 없음, 거래량 0인 날 없음.
    #   12/8 +29.8%(상한가 부근, 287만 주 = 평균의 약 10배)·12/2 +21.8%·9/23 +20.2%는 거래량 동반 실제 거래. 52주 고점(실제 거래가) ₩40,600(1/30).
    #   scope=all로 12/8 보충 원장에 합류.
    # 064400.KS: 12/9(KST) 00시 무렵 "국장에 lg cns 추가해즈ㅏ"(12/8 23:35경 요청) — 코스피 064400(LG CNS, IT 서비스·시스템 통합, 2025-02-05 상장).
    #   같은 IT 서비스 삼성에스디에스와 가장 비슷하게 움직인다 — 1년 일간 수익률 상관 삼성에스디에스 0.75 · LG(지주) 0.74 · NAVER 0.65 · 카카오 0.55.
    #   야후 확인 lab-quick run 48098059205: 야후 검색 "LG CNS"·"064400" → 064400.KS(LG CNS Co., Ltd., KSC), 일봉 450개(2025-02-05~),
    #   최근 1년 분할·병합 없음(배당 3/30 ₩1,100 · 8/19 ₩750), 거래량 0인 날 없음. 5/29 +29.9%(855만 주)·6/1 +26.3%(1,108만 주)·
    #   12/3 +20.6%(536만 주)는 거래량 동반 실제 거래. 52주 고점(실제 거래가) ₩153,300(6/2).
    #   미장 장중이라 scope=kr로 12/8 보충 원장에 합류(이때 PANW를 잠시 빼고, 실행 뒤 되돌린다).
    "인터넷·소프트웨어":{"035420.KS":"NAVER", "018260.KS":"삼성에스디에스", "053800.KQ":"안랩",
                         "042000.KQ":"카페24", "064400.KS":"LG CNS"},
    "통신":             {"017670.KS":"SK텔레콤", "030200.KS":"KT", "032640.KS":"LG유플러스"},
    # 105560.KS: 12/8(KST) 19:50 "국장에 KB금융 추가해줘" — 코스피 105560(KB금융지주). 은행 지주라 우리금융지주와 같은 은행·증권·보험에 넣었다.
    #   야후 확인 lab-quick run 48043777090: 야후 이름 KB Financial Group Inc.(KSC — 뉴욕 ADR 'KB'와 다른 원주), 일봉 6,216개(2001-12~),
    #   최근 1년 분할·병합 없음(분기 배당만: 2/26 ₩1,605 · 5/7 ₩1,143 · 8/6 ₩1,155 · 11/11 ₩1,167), 거래량 0인 날 없음,
    #   하루 최대 변동 11.7%(6/8). 52주 고점(실제 거래가) ₩194,500(7/13) — 야후 배당 수정값 ₩191,708과 다르다. scope=all로 12/8 보충 원장에 합류.
    # 032190.KQ: 12/8(KST) 22시 무렵 "국장에 다우 데이터 넣어줘." — 코스닥 032190(다우데이타 — 다우데이타가 다우기술(023590)을, 다우기술이
    #   키움증권(039490)을 거느리는 다우키움그룹 맨 위 회사. 본업은 소프트웨어 유통). 주가가 증권주처럼 움직여 은행·증권·보험에 넣었다 —
    #   1년 일간 수익률 상관 다우기술 0.82 · 키움증권 0.70 · NH투자증권 0.65(120일 0.88 · 0.79 · 0.76), 지주회사 묶음 0.33~0.50,
    #   인터넷·소프트웨어 묶음 0.27~0.55, 코스닥150 0.69. 야후 확인 lab-quick run 48067870724: 야후 검색 "Daou Data"·"032190" →
    #   032190.KQ(Daou Data Corp., KOE), 일봉 6,703개(2000-02~), 최근 1년 분할·병합 없음(배당 2025-12-29 ₩550), 거래량 0인 날 없음.
    #   1/26 +20.2%(100만 주)·2/9 +27.1%(114만 주)는 거래량 동반 실제 거래. 52주 고점(실제 거래가) ₩31,450(2/23). scope=all로 12/8 보충 원장에 합류.
    "은행·증권·보험":   {"105560.KS":"KB금융", "316140.KS":"우리금융지주", "005940.KS":"NH투자증권", "001450.KS":"현대해상",
                         "032190.KQ":"다우데이타"},
    # 12/8(KST) 19:25 "국장에 코어롱 티슈 좀 빼고 셀트리온 넣어줘. 그리고 삼성 바이오 에피스도 넣어줘" — 950160.KQ(코오롱티슈진)를 빼고
    #   (RETIRED_TICKERS — 12/7~12/8 원장 행은 그대로 남는다) 셀트리온·삼성에피스홀딩스를 바이오에 넣었다. 야후 확인 lab-quick run 48040063109.
    # 068270.KS: 코스피 068270(셀트리온). 야후 이름 Celltrion, Inc.(KSC), 일봉 5,286개(2005-07~), 거래량 0인 날 없음, 하루 최대 변동 12.3%(3/4).
    #   2026-06-04 무상증자(야후 split 1.05)는 야후 가격에 소급 반영돼 끊김이 없다 — 그래서 그 전 가격은 실제 거래가 ÷ 1.05다:
    #   52주 고점 ₩239,048(2/24)은 수정값(실제 거래가 약 ₩251,000). 배당 2025-12-29(수정값 ₩714.29 = 실제 ₩750 ÷ 1.05).
    # 0126Z0.KS: 코스피 0126Z0(삼성에피스홀딩스 — 비상장 삼성바이오에피스의 100% 모회사. 2025-11 삼성바이오로직스에서 인적분할·재상장).
    #   사용자가 말한 '삼성 바이오 에피스'는 상장 종목이 아니라 이 지주회사로 거래된다(야후 검색 "Samsung Bioepis" 결과 없음,
    #   "Samsung Epis"·"0126Z0" → 0126Z0.KS). 야후 이름 Samsung Epis Holdings Co., Ltd.(KSC), 일봉 254개(2025-11-25~ — 재상장일 11/24 봉은 야후에 없다),
    #   분할·배당 없음, 거래량 0인 날 없음. 하루 최대 변동 +24.2%(2025-12-03, 거래량 3,759,058 — 실제 거래). 52주 고점(실제 거래가) ₩773,000(2026-01-02).
    #   두 종목 모두 scope=all로 12/8 보충 원장에 합류시킨다.
    "바이오":           {"207940.KS":"삼성바이오로직스", "068270.KS":"셀트리온", "0126Z0.KS":"삼성에피스홀딩스"},
    "정유":             {"096770.KS":"SK이노베이션"},
    "철강·금속":        {"010130.KS":"고려아연"},
    # 012330.KS: 12/9(KST) 10:30 무렵 "국장에 현대모비스 추가해줘 지금 장 돌고 있어서 어제 마감가로" — 코스피 012330(현대모비스, 자동차 부품·모듈).
    #   (당시) 현대차·기아는 목록에 없어 같은 자동차 부품 HL만도가 있는 자동차·로봇에 둔다(보스턴다이내믹스 지분으로 로봇 재료에도 움직인다).
    #   야후 확인 lab-quick run 48205389923: 야후 검색 "Hyundai Mobis"·"012330" → 012330.KS(Hyundai Mobis Co.,Ltd, KSC), 일봉 6,731개(2000-01-04~),
    #   최근 1년 분할·병합 없음(배당 3/19 ₩5,000 · 8/7 ₩1,500), 거래량 0인 날 없음(단 6/10은 1천 주 미만으로 찍혀 있다 — 야후 값, 현재 지표 구간 밖).
    #   5/21 +25.2%(133만 주)는 거래량 동반 실제 거래. 52주 고점(실제 거래가) ₩822,000(6/1) — run 48205790196 월말 종가 2월 517,000 →
    #   5월 768,000 → 6월 500,000 → 11월 357,000으로 실제 경로 확인(종가 70만 원 초과 4일·60만 원 초과 20일).
    #   국장 장중 요청이라 WATCHLIST 반영은 국장 마감 뒤로 미루고, 넣자마자 scope=kr로 돌린다(12/9 정규 snapshot 합류).
    # 005387.KS·000270.KS: 12/28 요청 "현대차2우B·기아 추가" — 완성차라 이 묶음에 둔다(국장에는 자율주행 묶음이 따로 없다).
    #   야후 확인 lab-quick run 52200826313(12/24까지만): 005387.KS HyundaiMtr(2PB)(KSC) 일봉 5,247개(2005-09-29~), 000270.KS KIA CORP.(KSC) 6,744개(2000-01-04~).
    #   둘 다 최근 1년 분할·병합 없음, 거래량 0인 날 없음. 배당: 현대차2우B 2/26 ₩2,600 · 5/28·8/28·11/27 ₩2,500, 기아 3/24 ₩6,800.
    #   52주 고점(실제 거래가) ₩332,000(1/22) · ₩212,500(2/27). 하루 최대 변동 −13.1% · −14.0%(3/4 — 국장 전체가 급락한 날).
    #   현대차2우B는 현대차 보통주(005380.KS, 관심종목 아님)와 하루 수익률 상관 0.90이지만 가격·배당·거래대금이 달라 자기 시세로만 판정한다.
    "자동차·로봇":      {"204320.KS":"HL만도", "108490.KQ":"로보티즈", "012330.KS":"현대모비스", "005387.KS":"현대차2우B", "000270.KS":"기아"},
    # 012450.KS·064350.KS: 12/22(KST) 10:54 "원호스트 허락 한화에어로스페이스 현대로템 추가해줘" — 12/10에 비어서 없앤 조선·방산 묶음을 되살렸다.
    #   야후 확인 lab-quick run 50949126148(장중 봉은 잘라 내고 12/21까지만): 두 종목 1년 일간 수익률 상관 0.71(코스피 0.32·0.52, 두산에너빌리티 0.45·0.64).
    # 012450.KS: 코스피 012450(한화에어로스페이스, 항공엔진·지상방산 K9). 야후 이름 Hanwha Aerospace Co., Ltd.(KSC), 일봉 6,740개(2000-01-04~),
    #   최근 1년 분할·병합 없음(배당 2025-12-29 ₩7,000), 거래량 0인 날 없음. 3/3 +19.8%(130만 주)는 거래량 동반 실제 거래. 52주 고점(실제 거래가) ₩1,655,000(3/4).
    # 064350.KS: 코스피 064350(현대로템, K2 전차 방산·철도). 12/7 추가 → 12/10 적중률 정리로 제외(당시 31%) → 이번 요청으로 재편입
    #   (RETIRED_TICKERS에서 뺐다 — COIN 재편입과 같은 처리. 12/7~12/9 원장 행은 그대로). 야후 이름 Hyundai Rotem Company(KSC), 일봉 3,222개(2013-10-30~),
    #   최근 1년 분할·병합 없음(배당 3/30 ₩600), 거래량 0인 날 없음. 3/4 −18.9%(308만 주)·7/27 −16.4%(108만 주)는 거래량 동반 실제 거래. 52주 고점(실제 거래가) ₩282,000(4/30).
    #   국장 장중 요청이라 main 병합은 국장 마감 뒤로 미루고, 16:10 정기 실행(scope=kr)에서 12/22 snapshot에 합류한다.
    "조선·방산":        {"012450.KS":"한화에어로스페이스", "064350.KS":"현대로템"},
    # 089590.KS·272450.KS·011200.KS: 12/8(KST) 20:18 "국장에 HMM 추가해줘. 그리고 제주왕고하고 진에어도 추가해줘. 그러니까 제주왕고가 아니라 제주항공."
    #   제주항공·진에어는 대한항공과 같은 항공, HMM(컨테이너 해운)은 항공과 움직이는 재료가 달라(운임 vs 유가·여행 수요) 해운을 새로 만들었다.
    #   야후 확인 lab-quick run 48048410144: 야후 검색 "HMM Co"·"Jeju Air"·"Jin Air" → 011200.KS·089590.KS·272450.KS(모두 KSC). 셋 다 최근 1년
    #   분할·병합 없음, 거래량 0인 날 없음.
    # 089590.KS: 코스피 089590(제주항공). 야후 이름 Jeju Air Co., Ltd., 일봉 3,010개(야후 첫 봉 2014-08-26), 최근 1년 배당 없음.
    #   10/14 +24.7%는 거래량 452만 주(평균의 약 4배) 동반 실제 거래. 52주 고점(실제 거래가) ₩9,500(12/7).
    # 272450.KS: 코스피 272450(진에어). 야후 이름 Jin Air Co., Ltd., 일봉 2,202개(2017-12 상장~), 최근 1년 배당 없음.
    #   11/10 +29.9%(상한가 부근)는 거래량 1,046만 주(평균의 약 16배) 동반 실제 거래. 52주 고점(실제 거래가) ₩8,770(12/7).
    # 011200.KS: 코스피 011200(HMM, 옛 현대상선). 야후 이름 HMM Co.,Ltd, 일봉 6,731개(2000~), 배당 2/26 ₩700, 하루 최대 변동 16.3%(3/4).
    #   52주 고점(실제 거래가) ₩24,950(3/3). 세 종목 모두 scope=all로 12/8 보충 원장에 합류.
    # 091810.KS: 코스피 091810(트리니티항공 = 옛 티웨이항공 — 대명소노그룹 인수 뒤 2026-03-31 주총에서 사명 변경 확정, 9/10 브랜드 전환 예정 보도).
    #   야후 검색 "Trinity Air"·"091810" → 091810.KS(Trinity Airways Co., Ltd., KSC), 일봉 2,046개(2018-08~), 최근 1년 배당 없음.
    #   ⚠ 8/31 주식병합 5주→1주(야후 split 0.2) — 야후가 그 이전 가격을 5배로 환산해 둬서 조정 시계열에 급변이 없다(최근 1년 하루 최대 변동은
    #   3/31 −21.9%, 322만 주). 거래량 0인 날 15일은 모두 60행 hist 창 밖(병합 전후 거래정지로 보임). 52주 고점 ₩8,120(2025-12-08, 병합 환산값).
    "항공":             {"003490.KS":"대한항공", "089590.KS":"제주항공", "272450.KS":"진에어", "091810.KS":"트리니티항공"},
    "해운":             {"011200.KS":"HMM"},
    # 356860.KQ: 1/2(KST) 13:18 "티엘비 이마트 종목 추가해줘" — 코스닥 356860(티엘비, 메모리 모듈·SSD용 인쇄회로기판, 2020-12-14 상장).
    #   장비가 아니라 기판을 만드는 회사라 패키지 기판·MLCC의 삼성전기가 있는 전자부품에 둔다. 야후 확인 lab-quick run 53247316262:
    #   야후 검색 "356860" → 356860.KQ(TLB Co., Ltd, KOE), 일봉 1,478개, 거래량 0인 날 없음, 배당 8/20 ₩200, 1년 일간 수익률 상관
    #   삼성전기 0.61 · 반도체 장비 묶음 0.57~0.65 · 코스닥150 0.68. ⚠ 2026-07-16 1주→2주(야후 split 2.0) — 야후가 그 이전 가격을
    #   환산해 둬서 급변이 없다. 1년 하루 변동 15% 넘는 날이 11번(11/5 −20.9% · 11/11 +29.9%, 모두 거래량 동반)인 고변동 종목.
    #   52주 고점 ₩64,724(5/27, 환산값).
    "전자부품":         {"009150.KS":"삼성전기", "356860.KQ":"티엘비"},
    # 079160.KS: 코스피 079160(CJ CGV, 멀티플렉스 영화관). 맞는 묶음이 없어 '영화·엔터'를 새로 만들었다(미장 분류와 겹치지 않음 — 나중에
    #   엔터·콘텐츠 종목이 들어오면 같이 묶을 수 있게 넓게 잡았다). 야후 검색 "CJ CGV"·"079160" → 079160.KS(CJ CGV Co., Ltd., KSC),
    #   일봉 5,433개(2004-12~), 최근 1년 분할·병합·배당 없음, 거래량 0인 날 없음, 하루 최대 변동 13.8%(7/30). 52주 고점 ₩6,330(analyze 창 기준).
    # 352820.KS: 12/9(KST) 10:50 무렵 "국장에 하이브 추가해줘" — 코스피 352820(하이브, 엔터테인먼트·K팝 기획사, 2020-10-15 상장).
    #   엔터 업종이 따로 없어 CJ CGV가 있는 영화·엔터에 둔다.
    #   야후 확인 lab-quick run 48208687012: 야후 검색 "HYBE"·"352820" → 352820.KS(HYBE Co., Ltd., KSC. 검색어 "HYBE"로 같이 나오는 미국 장외 HYBE는 다른 회사),
    #   일봉 1,505개(2020-10-15~), 최근 1년 분할·병합 없음(배당 3/12 ₩500), 거래량 0인 날 없음, 최근 1년 최대 일간 변동폭 16.1%(7/28).
    #   52주 고점(실제 거래가) ₩405,500(2/13) — 2/13~2/25 40만 원 안팎이 이어졌고, 월말 종가 2월 387,500 → 6월 192,100 → 11월 190,500으로 실제 경로 확인.
    #   국장 장중 요청이라 현대모비스와 함께 국장 마감 뒤 반영하고, 넣자마자 scope=kr로 돌린다(12/9 정규 snapshot 합류).
    "영화·엔터":        {"079160.KS":"CJ CGV", "352820.KS":"하이브"},
    # 139480.KS: 같은 요청 — 코스피 139480(이마트, 대형마트·유통, 2011-06 분할 상장). 맞는 묶음이 없어 '유통'을 새로 만들었다(미장 분류와 겹치지 않음).
    #   1년 일간 수익률 상관이 롯데쇼핑 0.58·신세계 0.52(둘 다 관심종목 아님)로 가장 높고 기존 묶음과는 0.46 이하다. 야후 검색 "139480" →
    #   139480.KS(E-MART Inc., KSC), 일봉 3,822개(2011-06-09~), 최근 1년 분할·병합 없음(배당 3/31 ₩2,500), 거래량 0인 날 없음,
    #   하루 최대 변동 13.6%(5/15). 52주 고점(실제 거래가) ₩136,400(2/11). 두 종목 모두 휴장일에 scope=kr로 12/30 보충 원장에 합류.
    "유통":             {"139480.KS":"이마트"},
}

# ── 관심종목에서 빠진 티커 — 과거 frozen snapshot(history/*.json)에는 남아 있다 ──
# validate_signals.py가 옛 snapshot을 검증할 때 이 티커들까지 '알 수 없는 티커'로
# 오탐하지 않도록 허용한다. 현재 실행 결과(rows)에는 여전히 나오면 안 되므로
# validate_current의 WATCHLIST 일치 검사는 그대로 이 티커들을 막는다.
# 관심종목에서 뺀 티커 — 과거 frozen snapshot에는 남아 있어 검증기가 허용해야 한다.
# HXSCL(SK하이닉스 OTC ADR)은 야후가 시세를 안 줘서 실패했다 — 재시도 금지. 미국장 SK하이닉스는
# 나스닥 직상장 티커 SKHY로 간다(아래 PENDING_TICKERS). 국장 원주 000660.KS는 거래일이 미국장과
# 어긋나 2026-08-18 뺐다가, 국장 원장이 분리된 뒤 2026-12-08 사용자 요청 "국장에 sk하이닉스 추가해줘"로
# 국장 개별종목에 재편입해 여기서 뺐다(ANET과 같은 처리).
RETIRED_TICKERS = {"PFE", "0144M0.KS",  # 미국드론UAM — 승률 낮아 2026-09-03 사용자 지시로 제외(테마 입력에도 안 씀)
    
    "MCD", "CURE", "RXL", "HXSCL",
    "VST", "SMR", "OKLO", "RCAT", "LHX", "HIMS",
    "RDDT", "LUNR", "MSTR", "ETHU",  # COIN은 2026-12-08 사용자 요청 "미장에 코인베이스 추가해줘"로 암호화폐에 재편입해 여기서 뺐다(CRCL·PONY와 같은 처리) → 2026-12-10 CRCL과 함께 다시 제외(아래)
    "497570.KS", "0127R0.KS", "453630.KS", "474800.KS",
    "494840.KS", "458730.KS",
    "950160.KQ",  # 코오롱티슈진 — 2026-12-08 사용자 요청 "국장에 코어롱 티슈 좀 빼고 셀트리온 넣어줘"로 제외(12/7~12/8 원장 행은 남는다)
    # 2026-12-10 사용자 요청 "50퍼미만 45퍼이하인 종목들 티커삭제" + "카카오등 0퍼도 다빼" — 사이트 '전체 종목 예측 적중률 순위'
    #   45% 이하 12종목과 국장 강한매수 +5일 0% 7종목(표본 1~7건)을 뺀다. 원장 행(합류일~12/9)은 그대로 남는다.
    #   COIN·CRCL은 두 번째 제외. 조선·방산·화장품·K뷰티·문구 묶음은 이걸로 비어서 함께 없앴다.
    "000880.KS", "267260.KS", "005360.KS", "347850.KQ", "010950.KS", "267250.KS", "042660.KS",  # 064350.KS(현대로템)는 2026-12-22 사용자 요청으로 조선·방산에 재편입해 여기서 뺐다
    "035720.KS", "123330.KQ", "005490.KS", "373220.KS", "090430.KS", "181710.KS", "192820.KS",
    "CRCL", "POET", "COIN", "BITO",
}

# ── 상장 대기 티커 — 야후에 있지만 일봉이 아직 30개가 안 된 신규 상장 ──────
# analyze()는 지표 계산에 최소 30봉을 요구한다(len(df) < 30 -> "데이터 부족").
# 신규 상장은 직전 데이터도 없어서 그대로 누락되고, 검증기가 "WATCHLIST 불일치"로
# 워크플로우를 세운다. 실제로 SKHY가 이렇게 한 번 멈췄다.
# 여기 올려두면 그때까지는 빠져 있어도 통과시키고, 30봉이 쌓이는 날부터 자동으로
# 합류한다. 합류를 확인하면 이 목록에서 지울 것 — 영구 면제가 아니다.
# ⚠ 최근 상장이라고 무조건 넣지 말 것. CBRS(세레브라스)는 상장 직후인데도
#   30봉이 이미 있어 정상 수집됐다. 실제로 실패한 종목만 올린다.
PENDING_TICKERS = {"SKHY"}

# ── 지표 계산 최소 봉 수 ──────────────────────────────────────────────
# 기본 30봉. 볼린저(20)·RSI(14)·MACD(26)가 자리를 잡는 최소선이다.
# 신규 상장은 이걸 못 채우는데, 그렇다고 통째로 빼면 화면에서 아예 안 보인다.
# 종목별로 낮춰 주면 가격·5일선·10일선·당일 등락은 보여줄 수 있다.
# 이때 볼린저·RSI가 null이라 강한매수 관문(pullBandOK는 볼린저, revStrong은
# RSI를 요구)이 구조적으로 막히므로 가짜 신호는 뜨지 않는다 — 중립으로만 나온다.
MIN_BARS = 30
# 신규 상장은 30봉을 못 채운다. 있는 만큼이라도 흐름을 보여주는 게 낫다.
MIN_BARS_OVERRIDE = {"SKHY": 10, "CBRS": 10, "ANT": 10}

# 52주 고·저를 신뢰할 수 있는 최소 봉 수. 우리가 쓰는 가장 긴 이동평균이
# 60일선이므로, 그조차 못 만드는 구간에서는 장기 고·저를 계산하지 않는다.
LONG_REF_BARS = 60

# ── 레버리지(배수) 상품 — 대시보드에서 ❗ 경고 표시 ──────────
LEVERAGED = {"SOXL", "GDXU", "NAIL", "UYG", "DUSL", "FNGU", "BULZ", "KORU"}
LEV_X = {"UYG": 2}   # 배수(없으면 3배) — 고점판독기 이격 조건을 1배로 환산할 때만 쓴다

# ── 기업 실적발표가 없는 상품(ETF·지수) ────────────────────
# 실적 조회를 시도해도 404만 돌아오고 응답 대기시간만 낭비한다.
# 신호 산식·frozen history·검증 표본에는 아무 영향이 없다. 조회를 건너뛸 뿐이다.
NO_EARNINGS_TICKERS = {
    "SOXL", "GDXU", "GLD", "USO", "ITB", "NAIL",
    "UYG", "FXO", "HQH", "DBA", "DUSL", "SCHD", "SPY", "DRAM", "AIPO",
    "CPER", "COPX", "COPJ",
    "NANC", "GOP", "MAGA", "FNGU", "BULZ", "KORU",
    "069500.KS", "229200.KS", "0173Y0.KS", "0123G0.KS",
    "453650.KS", "0183J0.KS",
}

# ── 시장 필터 기준 지수 (QQQ만) ────────────────────────────
MARKET_TICKER = "QQQ"

def safe(x, nd=2):
    try:
        if x is None or (isinstance(x, float) and (np.isnan(x) or np.isinf(x))): return None
        return round(float(x), nd)
    except Exception: return None

def wilder_rsi(close, period=14):
    d = close.diff(); g = d.clip(lower=0); l = -d.clip(upper=0)
    ag = g.ewm(alpha=1/period, min_periods=period).mean()
    al = l.ewm(alpha=1/period, min_periods=period).mean()
    return 100 - 100/(1+ag/al)

def cross_state(fast, slow, lookback=2):
    diff = (fast - slow).dropna()
    if len(diff) < lookback + 1: return "none"
    now = diff.iloc[-1]
    for i in range(2, lookback + 2):
        prev = diff.iloc[-i]
        if now > 0 and prev <= 0: return "golden"
        if now < 0 and prev >= 0: return "dead"
    return "none"

def ichimoku(high, low):
    """일목균형표 5선. 표준 파라미터(9/26/52, 선행 26)를 그대로 쓴다.

    현재는 '기록만' 한다 — 시장 국면 판정에는 아직 반영하지 않는다.
    기존 4단계(20·60일선 기준)와 어느 쪽이 나은지 데이터로 비교한 뒤 결정하기 위한 것이다.
    구름은 26일 전에 만들어진 값이므로 shift(26)이 들어간다.
    """
    conv = (high.rolling(9).max() + low.rolling(9).min()) / 2      # 전환선
    base = (high.rolling(26).max() + low.rolling(26).min()) / 2    # 기준선
    span_a = ((conv + base) / 2).shift(26)                          # 선행스팬1
    span_b = ((high.rolling(52).max() + low.rolling(52).min()) / 2).shift(26)  # 선행스팬2
    return conv, base, span_a, span_b


def ichimoku_state(px, conv, base, span_a, span_b):
    """그 시점의 일목 상태. 값이 없으면 전부 None을 돌려준다."""
    vals = [px, conv, base, span_a, span_b]
    if any(v is None or (isinstance(v, float) and (np.isnan(v) or np.isinf(v))) for v in vals):
        return {"pos": None, "tk": None, "cloud": None, "level": None,
                "conv": None, "base": None, "span_a": None, "span_b": None}
    top, bot = max(span_a, span_b), min(span_a, span_b)
    pos = "above" if px > top else ("below" if px < bot else "in")   # 구름 위/안/아래
    tk = "bull" if conv > base else ("bear" if conv < base else "flat")  # 전환선 vs 기준선
    cloud = "bull" if span_a > span_b else "bear"                    # 양운/음운
    if pos == "above" and tk == "bull" and cloud == "bull":  level = "strong"
    elif pos == "below":                                      level = "weak"
    elif pos == "in":                                         level = "caution"
    else:                                                     level = "neutral"
    return {"pos": pos, "tk": tk, "cloud": cloud, "level": level,
            "conv": safe(conv, 2), "base": safe(base, 2),
            "span_a": safe(span_a, 2), "span_b": safe(span_b, 2)}


def market_state(ticker):
    """시장 국면을 3단계로 판정: strong / neutral / weak"""
    try:
        # 일목 선행스팬2는 52봉 고가/저가를 26봉 앞으로 밀어 쓰므로 최소 78봉이 필요하다.
        # 6개월(약 126봉)로는 30일치 이력을 만들 여유가 빠듯해 1년으로 늘린다.
        df = _fetch_daily(ticker)  # 시장 국면과 종목카드에 같은 최신 거래일 조회 규칙 적용
        df = drop_unclosed(df, ticker)
        df = drop_invalid_price_rows(df, ticker)
        if df is None or len(df) < 61:
            return {"ticker": ticker, "level": "neutral", "below_ma20": False, "detail": "데이터 부족"}
        c = df["Close"]
        m20s, m60s = c.rolling(20).mean(), c.rolling(60).mean()
        ic_conv, ic_base, ic_a, ic_b = ichimoku(df["High"], df["Low"])

        def ichi_at(i):
            def g(sr):
                try:
                    v = float(sr.iloc[i])
                    return None if (np.isnan(v) or np.isinf(v)) else v
                except Exception:
                    return None
            return ichimoku_state(g(c), g(ic_conv), g(ic_base), g(ic_a), g(ic_b))

        def judge(i):
            """i=-1 오늘, i=-2 직전 거래일. 같은 기준으로 판정한다."""
            p = float(c.iloc[i]); a20 = float(m20s.iloc[i]); a60 = float(m60s.iloc[i])
            rising = a20 > float(m20s.iloc[i-5])
            if p >= a20 and a20 >= a60 and rising: return "strong"
            if p < a20 and p < a60:               return "weak"
            if p < a20:                           return "caution"
            return "neutral"

        px = float(c.iloc[-1])
        ma20 = float(m20s.iloc[-1])
        ma60 = float(m60s.iloc[-1])
        ma20_prev = float(m20s.iloc[-6])                      # 5일 전 20일선(기울기)
        rising20 = ma20 > ma20_prev
        ret20 = (float(c.iloc[-1]) / float(c.iloc[-21]) - 1) * 100 if len(c) >= 21 else None
        prev_level = judge(-2) if len(c) >= 66 else None
        prev_below = bool(float(c.iloc[-2]) < float(m20s.iloc[-2])) if len(c) >= 66 else None
        mhist = []
        if len(c) >= 66 + HIST_DAYS:
            for j in range(-HIST_DAYS, 0):
                r20 = (float(c.iloc[j]) / float(c.iloc[j-20]) - 1) * 100 if len(c) >= abs(j)+20 else None
                ij = ichi_at(j)
                # 기존 4칸 뒤에 덧붙인다. 화면은 앞 4칸만 읽으므로 영향이 없다.
                mhist.append([c.index[j].strftime("%Y-%m-%d"), judge(j),
                              bool(float(c.iloc[j]) < float(m20s.iloc[j])), safe(r20),
                              ij["level"], ij["pos"], ij["tk"], ij["cloud"]])

        if px >= ma20 and ma20 >= ma60 and rising20:
            level, detail = "strong", "20일선 위 · 20일선 상승 · 60일선 위"
        elif px < ma20 and px < ma60:
            level, detail = "weak", "20·60일선 모두 아래"
        elif px < ma20:
            level, detail = "caution", "20일선 아래(60일선은 유지)"
        else:
            level, detail = "neutral", "20일선 위이나 추세 약함"
        ic_now = ichi_at(-1)
        # 일목은 아직 판정에 쓰지 않는다. level은 그대로 20·60일선 기준이고,
        # ichimoku는 나중에 비교 검증하기 위해 값만 남긴다.
        return {"ticker": ticker, "last_date": c.index[-1].strftime("%Y-%m-%d"),
                "level": level, "below_ma20": bool(px < ma20),
                "detail": detail, "price": safe(px), "ma20": safe(ma20), "ma60": safe(ma60),
                "ret20": safe(ret20),
                "prev": ({"level": prev_level, "below_ma20": prev_below} if prev_level else None),
                "ichimoku": ic_now, "ichi_applied": False,
                "hist": mhist}
    except Exception as e:
        print("시장 판정 실패:", e)
        return {"ticker": ticker, "level": "neutral", "below_ma20": False, "detail": "조회 실패"}

def drop_unclosed(df, ticker):
    """아직 장 마감 전이면 '오늘 봉'(미완성)을 잘라내 항상 확정 종가만 쓴다."""
    if df is None or len(df) == 0:
        return df
    is_kr = ticker.endswith(".KS") or ticker.endswith(".KQ")
    # .HK는 '홍콩 따로 보기'(HK_WATCH) 전용이다 — 관심종목에는 없어 기존 종목의 판정은 그대로다.
    # 홍콩은 16:00 마감 + 종가 동시호가 10분 → 현지 16:10이 지나야 오늘 봉을 확정으로 본다.
    is_hk = ticker.endswith(".HK")
    tz = ZoneInfo("Asia/Seoul") if is_kr else ZoneInfo("Asia/Hong_Kong") if is_hk else ZoneInfo("America/New_York")
    now = datetime.now(tz)
    # 한국 15:30(수능일 등 특별 거래시간은 KRX_SPECIAL_HOURS), 홍콩 16:10, 미국 16:00(현지)
    close_t = kr_close_time(now.date().isoformat()) if is_kr else dtime(16, 10) if is_hk else dtime(16, 0)
    last_date = df.index[-1].date()
    if last_date < now.date():
        return df                                          # 과거 봉 → 이미 확정
    if now.time() >= close_t:
        return df                                          # 오늘 봉이지만 마감 지남 → 확정
    return df.iloc[:-1]                                    # 장중 → 미완성 봉 제거

def drop_invalid_price_rows(df, ticker):
    """Yahoo가 OHLC는 비우고 Volume만 주는 비정상 일봉을 제거한다.

    이런 행을 통과시키면 날짜는 최신인데 가격·이평·점수가 빈 카드가 될 수 있다.
    정상 행의 값은 건드리지 않고, Close·High·Low가 유한하고 양수인 행만 남긴다.
    """
    if df is None or len(df) == 0:
        return df
    required = [c for c in ("Close", "High", "Low") if c in df.columns]
    if len(required) != 3:
        raise ValueError(f"{ticker} OHLC 열 누락")
    mask = pd.Series(True, index=df.index)
    for c in required:
        vals = pd.to_numeric(df[c], errors="coerce")
        mask &= vals.notna() & np.isfinite(vals) & (vals > 0)
    removed = int((~mask).sum())
    if removed:
        print(f"데이터 품질 보호: {ticker} 비정상 OHLC {removed}행 제외")
    return df.loc[mask].copy()

def latest_closed_us_session(now=None):
    """휴장·조기폐장·서머타임을 반영한 마지막 확정 미국 거래일."""
    now = pd.Timestamp(now if now is not None else datetime.now(_NY))
    if now.tzinfo is None:
        raise ValueError("now must be timezone-aware")
    day = now.tz_convert(_NY).date()
    session = _US_CAL.date_to_session(pd.Timestamp(day), direction="previous")
    if now.tz_convert("UTC") < _US_CAL.session_close(session):
        session = _US_CAL.previous_session(session)
    return _session_str(session)


def latest_closed_kr_session(now=None):
    """휴장을 반영한 마지막 확정 한국(KRX) 거래일. 15:30 마감 전이면 직전 거래일.

    2026-11-03·11-05: 야후가 국장 최신 거래일 일봉을 OHLC 없이(거래량만) 돌려줬는데, 국장은
    신선도 검사 자체가 없어서 그 행이 drop_invalid_price_rows()에서 조용히 지워지고
    '새 거래일 0행'으로 성공 처리됐다 → 11/3 국장 행이 원장에서 영구히 빠졌다.
    미장과 같은 기준(가격이 든 마지막 날)으로 판정하려고 만든다."""
    now = pd.Timestamp(now if now is not None else datetime.now(_KST))
    if now.tzinfo is None:
        raise ValueError("now must be timezone-aware")
    day = now.tz_convert(_KST).date()
    session = _KR_CAL.date_to_session(pd.Timestamp(day), direction="previous")
    close = _KR_CAL.session_close(session)
    sp = KRX_SPECIAL_HOURS.get(_session_str(session))
    if sp:   # 수능일 등 — 달력이 모르는 늦은 마감
        close = pd.Timestamp(datetime.combine(pd.Timestamp(session).date(), sp[1])).tz_localize("Asia/Seoul")
    if now.tz_convert("UTC") < close.tz_convert("UTC"):
        session = _KR_CAL.previous_session(session)
    return _session_str(session)


def latest_closed_session_for(ticker, now=None):
    return latest_closed_kr_session(now) if is_kr_ticker(ticker) else latest_closed_us_session(now)


def _valid_last_day(frame):
    """가격(Close·High·Low)이 실제로 들어 있는 마지막 날짜. 야후가 OHLC를 비우고
    Volume만 준 행은 날짜가 최신이어도 '미갱신'으로 본다 — drop_invalid_price_rows()가
    나중에 그 행을 지우므로, 신선도도 같은 기준으로 판정해야 재조회·복원이 작동한다."""
    if frame is None or not len(frame):
        return ""
    cols = [c for c in ("Close", "High", "Low") if c in frame.columns]
    if not cols:
        return ""
    vals = frame[cols].apply(pd.to_numeric, errors="coerce")
    mask = (vals.notna() & (vals > 0)).all(axis=1)
    idx = frame.index[mask.values]
    return idx[-1].strftime("%Y-%m-%d") if len(idx) else ""


def _quote_bar(t, expected, prev_close, tz=None):
    """야후 시세(quote) 응답의 '정규장 확정값'으로 그날 일봉 한 개를 만든다.

    2026-10-01~10-07: 장 마감 4~5시간 뒤에도 야후 일봉(history)이 40여 종목의 최신 행을
    OHLC 없이(거래량만) 돌려줘 미국 갱신이 매일 실패했다. 같은 시각 quote 응답에는
    regularMarketOpen/DayHigh/DayLow/Price/Volume이 들어 있다 — 장 마감 뒤의 이 값은 그날
    정규장 확정값이다. 아래를 전부 만족할 때만 쓰고, 하나라도 어긋나면 None(기존처럼 실패)이다.
      · regularMarketTime의 거래소 현지 날짜(미장 뉴욕, 국장 서울) == 필요한 거래일(expected)
      · 시가·고가·저가·종가가 유한한 양수이고 저가 ≤ 시가·종가 ≤ 고가
      · quote의 전일 종가가 우리 일봉의 직전 종가와 2% 이내(분할·다른 시계열 방지)
    """
    import math
    try:
        info = t.get_info() if hasattr(t, "get_info") else t.info
    except Exception as e:
        print(f"종가 복원 실패: quote 조회 오류 — {e}")
        return None
    if not isinstance(info, dict):
        return None
    ts = info.get("regularMarketTime")
    if not isinstance(ts, (int, float)):
        return None
    if datetime.fromtimestamp(ts, tz or _NY).strftime("%Y-%m-%d") != expected:
        return None
    o, h, l, c = (info.get(k) for k in ("regularMarketOpen", "regularMarketDayHigh",
                                        "regularMarketDayLow", "regularMarketPrice"))
    if not all(isinstance(v, (int, float)) and math.isfinite(v) and v > 0 for v in (o, h, l, c)):
        return None
    if not (l <= o <= h and l <= c <= h):
        return None
    pc = info.get("regularMarketPreviousClose")
    if prev_close is not None and isinstance(pc, (int, float)) and pc > 0:
        if abs(pc / prev_close - 1) > 0.02:
            print(f"종가 복원 거부: quote 전일종가 {pc} vs 일봉 직전종가 {prev_close:.4f}")
            return None
    v = info.get("regularMarketVolume")
    return {"Open": float(o), "High": float(h), "Low": float(l), "Close": float(c),
            "Volume": float(v) if isinstance(v, (int, float)) and v >= 0 else None}


def kr_official_close_gate(results, expected, quote=None):
    """국장 '그날' 행이 15:30 공식 종가로 확정됐는지 야후 quote로 확인한다 (2026-11-10 사용자 지시).

    국장 첫 갱신을 16:00 KST로 당기면서 넣은 안전장치다. 야후 국장 시세는 약 20분 늦어서
    마감 직후에는 일봉 종가가 종가 단일가(15:20~15:30) 전 가격일 수 있다. 원장은 append-only라
    한 번 잘못 쓰면 고칠 수 없으므로, 아래를 모두 만족하지 않으면 그 실행을 실패시켜 원장에 쓰지 않는다
    (실패 → 16:30·16:50 KST 재시도가 다시 돌린다).
      · quote의 마지막 체결(regularMarketTime)이 expected 거래일 15:30 KST 이후
      · 우리가 쓸 종가(row['price'])가 quote의 regularMarketPrice와 같음(0.5원 이내)
    이전 실행에서 이미 기록돼 그대로 넘겨받은 행(data_status 있음)은 건드리지 않는다.
    반환: 문제 목록(비면 통과)."""
    bad = []
    for r in results:
        tk = str(r.get("ticker") or "")
        if not is_kr_ticker(tk) or str(r.get("last_date") or "") != expected or r.get("data_status"):
            continue
        try:
            if quote is not None:
                info = quote(tk)
            else:
                t = yf.Ticker(tk)
                info = t.get_info() if hasattr(t, "get_info") else t.info
        except Exception as e:
            bad.append(f"{tk} quote 조회 실패({e})"); continue
        info = info if isinstance(info, dict) else {}
        ts, qp = info.get("regularMarketTime"), info.get("regularMarketPrice")
        if not isinstance(ts, (int, float)) or not isinstance(qp, (int, float)):
            bad.append(f"{tk} quote에 마지막 체결 시각·가격 없음"); continue
        qt = datetime.fromtimestamp(ts, _KST)
        ct = kr_close_time(expected)
        if qt.strftime("%Y-%m-%d") != expected or qt.time() < ct:
            bad.append(f"{tk} 마지막 체결 {qt:%m-%d %H:%M} — {expected} {ct:%H:%M} 공식 종가 전"); continue
        # 표에 없는 수능일일 수 있는 날(11월 8~25일 목요일): 마지막 체결이 마감보다 15분 넘게 늦으면
        # 장이 아직 열려 있던 것이다 → 쓰지 않는다(KRX_SPECIAL_HOURS에 그날을 넣고 다시 돌린다).
        if expected not in KRX_SPECIAL_HOURS and _maybe_csat(expected) and \
                qt.time() >= (datetime.combine(qt.date(), ct) + timedelta(minutes=15)).time():
            bad.append(f"{tk} 마지막 체결 {qt:%H:%M} — 마감 {ct:%H:%M}보다 늦음(수능일 등 특별 거래시간일 수 있음 · KRX_SPECIAL_HOURS 확인)"); continue
        px = r.get("price")
        if not isinstance(px, (int, float)) or abs(float(px) - float(qp)) > 0.5 + 1e-6 * abs(float(qp)):
            bad.append(f"{tk} 일봉 종가 {px} ≠ 공식 종가 {qp}")
    return bad


def _patch_last_session(df, t, ticker, expected):
    """expected 거래일 일봉이 비었거나 없으면 quote 확정값으로 그 한 행만 채운다.
    과거 행은 절대 건드리지 않는다. 채우지 못하면 원래 df를 그대로 돌려준다."""
    if df is None or not len(df) or _valid_last_day(df) >= expected:
        return df
    valid_last = _valid_last_day(df)
    if not valid_last:
        return df
    # 직전 확정 종가 = 비어 있지 않은 마지막 행. 그 행이 expected 바로 앞 거래일이어야 한다
    # (이틀 이상 비면 하루만 채워서는 시계열이 맞지 않는다 — 기존처럼 실패시킨다).
    kr = is_kr_ticker(ticker)
    cal = _KR_CAL if kr else _US_CAL
    if _session_str(cal.previous_session(pd.Timestamp(expected))) != valid_last:
        return df
    prev_close = float(df.loc[df.index.strftime("%Y-%m-%d") == valid_last, "Close"].iloc[-1])
    bar = _quote_bar(t, expected, prev_close, _KST if kr else _NY)
    if bar is None:
        return df
    out = df.copy()
    hit = out.index.strftime("%Y-%m-%d") == expected
    if hit.any():
        key = out.index[hit][-1]
    else:
        tz = getattr(out.index, "tz", None)
        key = pd.Timestamp(expected).tz_localize(tz) if tz is not None else pd.Timestamp(expected)
        out.loc[key] = np.nan
        for col in ("Dividends", "Stock Splits", "Capital Gains"):
            if col in out.columns:
                out.loc[key, col] = 0.0
    for col in ("Open", "High", "Low", "Close"):
        if col in out.columns:
            out.loc[key, col] = bar[col]
    if "Adj Close" in out.columns:
        out.loc[key, "Adj Close"] = bar["Close"]   # 당일 행은 배당·분할 조정 전 = 종가
    if "Volume" in out.columns:
        cur_v = pd.to_numeric(pd.Series([out.loc[key, "Volume"]]), errors="coerce").iloc[0]
        if not (pd.notna(cur_v) and cur_v > 0) and bar["Volume"] is not None:
            out.loc[key, "Volume"] = bar["Volume"]
    out = out.sort_index()
    print(f"종가 복원: {ticker} {expected} 일봉 OHLC 비어 있음 → 야후 quote 정규장 확정값 "
          f"(종가 {bar['Close']}, 고 {bar['High']}, 저 {bar['Low']})")
    return out


def _fetch_daily(ticker, days_back=520):
    """일봉을 받는다. period= 가 잘려 오면 명시적 날짜 범위로 한 번 더 시도한다.

    야후는 .KS(KRX) 같은 일부 시장에서 period="1y"를 줘도 최근 몇 주만 돌려줄 때가
    있다(2026-08-18 실측: 코스피·코스닥이 19봉). 같은 티커라도 start/end를 명시하면
    정상적으로 1년치가 온다. 첫 응답이 충분하면 추가 호출은 하지 않는다.
    신선도는 '가격이 들어 있는 마지막 날'로 판정한다(_valid_last_day). 두 번 받아도
    최신 거래일 OHLC가 비어 있으면 quote 확정값으로 그 하루만 채운다(_patch_last_session).
    """
    t = yf.Ticker(ticker)
    df = t.history(period=PERIOD, interval="1d", auto_adjust=False)
    # 국장도 미장과 같은 신선도 기준을 쓴다(예전에는 None — 2026-11-03 국장 행 유실의 원인).
    expected = latest_closed_session_for(ticker)
    last_day = _valid_last_day
    stale = expected is not None and last_day(df) < expected
    if df is not None and len(df) >= 120 and not stale:
        return df
    try:
        end = datetime.now(_NY).date() + timedelta(days=1)
        alt = t.history(start=str(end - timedelta(days=days_back)), end=str(end),
                        interval="1d", auto_adjust=False)
        if alt is not None and len(alt) and (last_day(alt) > last_day(df) or
                (last_day(alt) == last_day(df) and len(alt) > (0 if df is None else len(df)))):
            print(f"데이터 보정: {ticker} period={PERIOD} {0 if df is None else len(df)}봉 "
                  f"→ 날짜범위 조회 {len(alt)}봉")
            df = alt
    except Exception as e:
        print(f"데이터 보정 실패: {ticker} — {e}")
    if expected is not None and last_day(df) < expected:
        try:
            df = _patch_last_session(df, t, ticker, expected)
        except Exception as e:
            print(f"종가 복원 실패: {ticker} — {e}")
    return df

# ── 시장 보조 지표 (표시 전용) ──────────────────────────────────────────
# 점수·등급에는 쓰지 않는다. 화면 뱃지와 앞으로의 검증용으로 값만 쌓는다.
#
# ^TNX(10년물)는 야후가 16일치만 줘서 188거래일 검증이 불가능했다. 같은 금리를
# 보는 티커를 순서대로 시도해 가장 긴 이력을 쓴다 — ^TNX(CBOE 지수) →
# ZN=F(CME 10년물 선물) → IEF/TLT(채권 ETF, 금리와 역방향).
MARKET_EXTRA_SYMBOLS = {
    "vxn": ["^VXN"],
    "tnx": ["^TNX", "ZN=F", "IEF", "TLT"],
}

CONGRESS_ETFS = {"NANC": "민주당 의원 거래", "GOP": "공화당 의원 거래", "MAGA": "공화당 후원기업"}

def fetch_congress_holdings(today):
    """의회 거래 ETF 상위 보유 10종·비중(야후 funds_data). 운용사 CSV는 403/404라 이것이 유일한 무료 출처다.
    holdings/YYYY-MM-DD.json 에 그날 것을 한 번만 저장한다(append-only 원장) — 편입·편출·비중 변화는
    이 파일들의 차이로 나중에 잰다. 실패해도 사이트는 그대로 돈다."""
    out = {}
    for tk, label in CONGRESS_ETFS.items():
        try:
            fd = yf.Ticker(tk).funds_data
            th = fd.top_holdings
            top = []
            for sym, r in th.iterrows():
                w = r.get("Holding Percent", None)
                top.append({"ticker": str(sym), "name": str(r.get("Name", ""))[:40],
                            "weight": safe(float(w) * 100, 2) if w is not None else None})
            sw = fd.sector_weightings or {}
            out[tk] = {"label": label, "top": top,
                       "sectors": {k: safe(float(v) * 100, 1) for k, v in sw.items()}}
        except Exception as e:
            print(f"  의회 ETF 보유 내역 실패 {tk}: {e}")
    if not out:
        return None
    out["date"] = today
    try:
        os.makedirs("holdings", exist_ok=True)
        path = os.path.join("holdings", f"{today}.json")
        if not os.path.exists(path):
            with open(path, "w", encoding="utf-8") as f:
                json.dump(out, f, ensure_ascii=False, indent=1)
            print(f"  의회 ETF 보유 내역 저장: {path}")
    except Exception as e:
        print(f"  holdings 저장 실패: {e}")
    return out

def fetch_market_extra():
    """오늘/직전 값과 이력 길이를 함께 돌려준다. 실패해도 사이트는 그대로 돈다."""
    out = {}
    for key, syms in MARKET_EXTRA_SYMBOLS.items():
        best = None
        for sym in syms:
            try:
                df = drop_unclosed(_fetch_daily(sym), sym)
                if df is None or len(df) < 2:
                    print(f"보조 지표 {sym}: 데이터 부족")
                    continue
                c = df["Close"].dropna()
                if len(c) < 2:
                    continue
                cand = {"symbol": sym, "days": int(len(c)),
                        "value": round(float(c.iloc[-1]), 4),
                        "prev": round(float(c.iloc[-2]), 4),
                        "date": c.index[-1].strftime("%Y-%m-%d"),
                        "inverse": sym in ("IEF", "TLT"),
                        # 일자별 이력. hist에 '그날의 값'을 얼려 넣는 데만 쓰고
                        # payload에서는 빼낸다(파일만 커진다).
                        "series": {d.strftime("%Y-%m-%d"): round(float(v), 4)
                                   for d, v in c.tail(400).items()}}
                # QQQ 전용 등급의 VXN 꺾임은 과거 날짜별 값이 있어야 다시
                # 판정할 수 있다. 화면에 이 전체 시계열을 노출하지는 않고,
                # 아래에서 QQQ 전용 30일 원장을 최초 1회 채우는 데만 쓴다.
                if key == "vxn":
                    cand["hist"] = [
                        {"date": day.strftime("%Y-%m-%d"), "value": round(float(value), 4)}
                        for day, value in c.tail(QQQ_SIGNAL_HIST_DAYS + 2).items()
                    ]
                print(f"보조 지표 {sym}: {cand['days']}일 · 최신 {cand['value']} ({cand['date']})")
                if best is None or cand["days"] > best["days"]:
                    best = cand
                if cand["days"] >= 120:
                    break            # 충분히 길면 더 시도하지 않는다
            except Exception as e:
                print(f"보조 지표 {sym} 실패: {e}")
        if best:
            out[key] = best
    return out


def breadth_by_date(results):
    """날짜별 20일선 위 종목 비율(%). 관심종목 hist의 price·ma20으로 직접 센다.
    나스닥 전용 등급의 '바닥권' 축에 쓴다(2026-09-02). 20종목 미만인 날은 값을 주지 않는다."""
    di, pi, mi = HIST_FIELDS.index("date"), HIST_FIELDS.index("price"), HIST_FIELDS.index("ma20")
    acc = {}
    for r in results or []:
        for row in r.get("hist") or []:
            if not isinstance(row, list) or len(row) <= max(di, pi, mi):
                continue
            d, p, m = row[di], row[pi], row[mi]
            if not d or p is None or m is None:
                continue
            a = acc.setdefault(str(d), [0, 0])
            a[1] += 1
            if float(p) > float(m):
                a[0] += 1
    return {d: round(a[0] / a[1] * 100, 1) for d, a in acc.items() if a[1] >= 20}


def qqq_tier_rule(streak, vxn, vxn_prev, breadth):
    """index.html의 qqqTierRule()과 같은 규칙. 두 곳이 어긋나면 화면과 원장이 갈린다."""
    peak = bool(vxn is not None and vxn_prev is not None and vxn >= 28 and vxn < vxn_prev)
    bottom = bool(breadth is not None and breadth < 30)
    vxn_down = bool(vxn is not None and vxn_prev is not None and vxn < vxn_prev)
    why = []
    if streak >= 3:
        why.append(f"{streak}일 연속 하락")
    if peak:
        why.append(f"VXN {vxn:.1f} 꺾임")
    if bottom and vxn_down:
        why.append(f"바닥권(20일선 위 {breadth:.1f}%) + VXN 꺾임")
    if why:
        return 2, why, peak, len(why) >= 2      # 강한 축 2개 이상 겹침 = 💡 (index.html qqqTierRule과 동일)
    if streak == 2:
        why.append("2일 연속 하락")
    if bottom:
        why.append(f"바닥권 · 20일선 위 {breadth:.1f}%")
    return (1 if why else 0), why, peak, False


def build_qqq_signal_hist(qqq_card, vxn_history, previous_payload, breadth_map=None):
    """QQQ 전용 등급의 표시용 30거래일 원장.

    일반 종목의 ``hist``는 개별주 evaluate()를 재현하기 위한 원시값이다.
    QQQ는 그 점수로 등급을 정하지 않으므로, 연속 하락·VXN 꺾임만 담은 별도
    행을 만든다. 처음 한 번만 현재 시계열로 과거 30일을 채우고, 그 뒤 같은
    날짜는 절대 덮어쓰지 않아 화면에서 본 전용 등급도 고정된다.
    """
    fields = HIST_FIELDS
    date_i, price_i = fields.index("date"), fields.index("price")
    raw = [r for r in (qqq_card or {}).get("hist") or []
           if isinstance(r, list) and len(r) > max(date_i, price_i) and r[date_i] and r[price_i] is not None]
    raw.sort(key=lambda r: str(r[date_i]))
    if not raw:
        return []

    old = {}
    for r in (previous_payload or {}).get("qqq_signal_hist") or []:
        if isinstance(r, dict) and r.get("date"):
            old[str(r["date"])] = r

    vxn_by_date = {}
    for r in vxn_history or []:
        if not isinstance(r, dict) or not r.get("date") or r.get("value") is None:
            continue
        vxn_by_date[str(r["date"])] = safe(r["value"], 4)

    out, streak = [], 0
    prev_price = None
    for row in raw:
        day, price = str(row[date_i]), safe(row[price_i], 4)
        if prev_price is not None and price is not None and price < prev_price:
            streak += 1
        else:
            streak = 0
        prev_price = price

        # 이미 공개한 날짜는 다시 계산하지 않는다. 새 필드는 '오늘'부터만
        # 원장으로 고정되고, 최초 30일은 source=backfill로 성격을 남긴다.
        if day in old:
            out.append(old[day])
            continue

        vxn = vxn_by_date.get(day)
        # VXN은 미국 거래일이 같으므로 직전 QQQ 행의 날짜를 쓴다.
        prev_day = str(raw[len(out) - 1][date_i]) if out else ""
        vxn_prev = vxn_by_date.get(prev_day)
        breadth = (breadth_map or {}).get(day)
        tier, why, peak, bulb = qqq_tier_rule(streak, vxn, vxn_prev, breadth)
        out.append({
            "date": day, "price": price, "streak": streak,
            "vxn": vxn, "vxn_prev": vxn_prev, "vxn_peak": peak,
            "breadth": breadth,
            "tier": tier, "bulb": bulb, "why": why, "source": "backfill",
        })

    # 새로 추가되는 마지막 날짜만 실제 일일 스냅샷이다. 기존 행은 위에서
    # 보존하므로, 롤링 창에서 사라지는 것 외에는 수정되지 않는다.
    if out:
        newest = out[-1]
        if str(newest.get("date")) not in old:
            newest["source"] = "snapshot"
    return out[-QQQ_SIGNAL_HIST_DAYS:]

def seed_past_hist(kept, tk, nm, cat, date_i):
    """원장에 1~2행뿐인 신규 종목만, carry 중에도 '지난 날짜'를 채워 준다.

    합류 직후 종목은 hist가 한 줄이라 '최근 30거래일 신호 흐름'이 안 그려진다.
    그런데 미국 피드가 역행하는 날에는 carry로 빠져 영원히 한 줄에 머문다.

    여기서 하는 건 last_date를 앞으로 옮기는 게 아니다 — 현재 행(top-level)은
    직전 값 그대로 두고, **그보다 이전 날짜의 hist 행만** 붙인다. 그 날짜들은
    원장에 한 번도 기록된 적이 없으므로 append-only 원칙에 어긋나지 않는다.
    """
    if len(kept.get("hist") or []) > 2:
        return kept
    try:
        fresh = analyze(tk, nm, cat)
    except Exception as e:
        print(f"  과거 보충 실패 {tk}: {e}")
        return kept
    cur = str(kept.get("last_date") or "")
    rows = [h for h in (fresh.get("hist") or [])
            if isinstance(h, list) and len(h) > date_i and str(h[date_i] or "") < cur]
    if not rows:
        return kept
    kept["hist"] = rows + list(kept.get("hist") or [])
    print(f"  과거 보충 {tk}: {len(rows)}행 (~{rows[-1][date_i]}) · 현재 행은 {cur} 유지")
    return kept

def _swing_highs_lows(H, L, k=3):
    hi, lo = [], []
    for i in range(k, len(H) - k):
        if H[i] == max(H[i-k:i+k+1]): hi.append(i)
        if L[i] == min(L[i-k:i+k+1]): lo.append(i)
    return hi, lo

def restore_52w_blocks(ticker, blk, lev=1, fetch=None):
    """2026-11-12 사용자 지시: 고점판독기 52주 블록(P_NEAR·P_RT5·C_FB)은 야후 1년치(약 250봉)로는 연구와 같은 '이전 251봉'을 못 채워 판정 보류였다.
    전 종목 호출을 늘리지 않고, 고점 위험 후보(검증 통과 조합 22개의 공통 조건 '이격 25%↑(3일 안)'이 최근 5거래일에 켜진 종목)만
    2년치를 따로 받아 52주 블록만 다시 계산한다. 매수 산식 입력(1년치 df·hist)은 건드리지 않는다. 표시 전용.
    받은 2년치의 마지막 5거래일 날짜·종가가 1년치와 같을 때만 쓴다(출처 일치). 실패하면 판정 보류 그대로."""
    if not isinstance(blk, dict) or not blk.get("na"): return blk
    days = blk.get("days") or {}
    # 후보 = 이격 25%↑(검증 조합 22개 공통) 또는 스토캐스틱 데드 ∩ 20일선 이탈(20일 하락 소표본 후보의 52주 아닌 조건)이 최근 5거래일에 켜진 종목
    if not any("O_EXT" in v or ("I_STO" in v and "K_20" in v) for v in days.values()): return blk
    try:
        long = (fetch or (lambda tk: yf.Ticker(tk).history(period="2y", interval="1d", auto_adjust=False)))(ticker)
        long = drop_invalid_price_rows(drop_unclosed(long, ticker), ticker)
        if long is None or len(long) < 260: blk["na_reason"] = f"2년치 {0 if long is None else len(long)}봉"; return blk
        ld = [d.strftime("%Y-%m-%d") for d in long.index]
        keys = list(days.keys())
        if ld[-len(keys):] != keys: blk["na_reason"] = "2년치 날짜가 1년치와 다름"; return blk
        nb = pattern_flags.combo_blocks_now(long["Open"].values, long["High"].values, long["Low"].values, long["Close"].values, long["Volume"].values,
                                            ld, lev=lev, ticker=ticker, win=len(keys))
        if nb["na"]: blk["na_reason"] = "2년치도 251봉 부족"; return blk
        na = set(blk["na"])
        blk["days"] = {d: [k for k in pattern_flags.COMBO_STOCK_BLOCKS if k in days[d] or (k in na and k in nb["days"].get(d, []))] for d in keys}
        blk["na"] = []; blk["src52"] = "2y"
    except Exception as e:
        blk["na_reason"] = f"2년치 조회 실패: {type(e).__name__}"
        print(f"  ⚠ {ticker} 52주 블록 복구 실패: {e}")
    return blk


def ext_pair_reversal(C, H, L, end):
    """페어 리버설 일봉 근사 — end-1 봉이 '하락 추세선 + 수평 넥라인 동시 상향 돌파'인가.
    추세선: 최근 60봉 스윙고점 마지막 3개 회귀선(기울기 음수, 터치 ±1.5%). 넥라인: 최근 40봉 고점(2회 이상 반응).
    같은 봉 또는 1봉 차로 둘 다 위로 넘어선 날 1, 아니면 0. 데이터 부족이면 None. tools/external-lab.py와 같은 규칙."""
    i = end - 1
    if i < 80: return None
    hi, _ = _swing_highs_lows(H[i-60:i+1], L[i-60:i+1]); hi = [x + i - 60 for x in hi if x + i - 60 < i - 2]
    if len(hi) < 3: return 0
    xs, ys = np.array(hi[-3:], dtype=float), np.array(H[hi[-3:]], dtype=float)
    a, b = np.polyfit(xs, ys, 1)
    if a >= 0: return 0
    if any(abs(H[x] - (a*x + b)) / H[x] > 0.015 for x in hi[-3:]): return 0
    seg = H[i-40:i-1]; neck = float(max(seg))
    touches = sum(1 for v in seg if abs(v - neck) / neck <= 0.015)
    if touches < 2: return 0
    tl = a*i + b
    cross_tl = C[i] > tl and (C[i-1] <= a*(i-1)+b or C[i-2] <= a*(i-2)+b)
    cross_nk = C[i] > neck and (C[i-1] <= neck or C[i-2] <= neck)
    return 1 if (cross_tl and cross_nk) else 0

def ext_root_strike(C, H, L, O, end):
    """Root 타격 일봉 근사 — end-1 봉이 '스윕 → 변위 → 되돌림 확인' 진입 봉인가 (1/0, 부족하면 None)."""
    k = end - 1
    if k < 80 or O is None: return None
    tr = np.maximum(H[1:k+1] - L[1:k+1], np.maximum(abs(H[1:k+1] - C[:k]), abs(L[1:k+1] - C[:k])))
    if len(tr) < 15: return None
    atr = float(np.mean(tr[-14:]))
    for i in range(max(20, k - 8), k):
        prior_low = float(min(L[i-20:i]))
        if not (L[i] < prior_low and C[i] > prior_low): continue
        disp = None
        for j in range(i, min(i + 3, k + 1)):
            if C[j] > O[j] and (C[j] - O[j]) >= atr and C[j] > H[i-1]: disp = j; break
        if disp is None or disp >= k: continue
        lo_d, hi_d = O[disp], C[disp]; mid = (lo_d + hi_d) / 2
        for m in range(disp + 1, min(disp + 6, k + 1)):
            if L[m] <= hi_d and C[m] >= mid:
                return 1 if m == k else 0
    return 0

# ── 2026-12-16 중간 봉 누락 탐지·재수집 (감사 E2 · 사용자 승인 '확정 오류 수정') ─────────────────
# 야후가 분할 처리 중이거나 일시 장애일 때 일봉 이력 '중간'의 거래일 봉을 빼고 줄 때가 있다.
# 2026-11-24~27 SNDK: 11-20·11-23 봉이 빠진 이력으로 이평·등락률이 계산돼 원장에 고정됐다
# (11-24 등락률 −17.4% → 실제 −11.1%). 2026-09-23에도 미국 21종목이 같은 흔적(tools/ledger-audit.py).
# 그 종목 첫 봉~마지막 봉 사이의 거래소 거래일 중 빠진 날을 찾아 날짜 범위로 한 번 더 받는다.
# 그래도 빠져 있으면 행에 _bar_gaps만 남기고, 루프가 끝난 뒤 시장 전체를 보고 판단한다(bar_gap_postpass).
# 값을 멈추지는 않는다 — 거래가 없는 날 야후가 봉을 안 주는 얇은 ETF(예: MAGA, 87일 중 11일)는
# '누락'이 진짜 무거래일이라, 직전 값으로 묶으면 최대 10거래일 동안 카드가 멈춘다.
# 대신 그 종목 행에 bar_gaps(최근 누락 날짜)를 남겨 원장에서 추적하고, 화면 검증은 읽을 때
# 이웃 거래일 쌍 대조(normalize의 LFX)로 어긋난 신호일을 표본에서 뺀다.
GAP_LOOKBACK = 70     # 이 거래일 수 안의 누락만 본다(60일선·ATR·스토캐스틱 창)
GAP_RECENT = 10       # 가장 최근 누락이 이 거래일 안일 때만 표시한다(오래된 영구 누락·거래정지는 로그만)
GAP_COMMON = 0.8      # 그 시장 종목의 80% 이상이 같은 날 빠졌으면 휴장·달력 차이로 본다


def _internal_missing_sessions(df, ticker):
    if df is None or len(df) < 3 or str(ticker).endswith(".HK"):
        return []
    cal = _KR_CAL if is_kr_ticker(ticker) else _US_CAL
    have = {d.strftime("%Y-%m-%d") for d in df.index}
    first, last = df.index[0].strftime("%Y-%m-%d"), df.index[-1].strftime("%Y-%m-%d")
    try:
        sess = [_session_str(x) for x in cal.sessions_in_range(pd.Timestamp(first), pd.Timestamp(last))]
    except Exception:
        return []
    return [d for d in sess[-GAP_LOOKBACK:] if d not in have]


def _refetch_if_gaps(df, ticker):
    """중간 봉 누락이면 날짜 범위로 한 번 더 받아 메운다. 반환 (df, 남은 누락 날짜). 점검 자체가 실패하면 그대로 통과."""
    try:
        miss = _internal_missing_sessions(df, ticker)
        if not miss:
            return df, []
        print(f"중간 봉 누락: {ticker} {len(miss)}개 ({', '.join(miss[-4:])}) — 날짜 범위로 재수집")
        end = datetime.now(_NY).date() + timedelta(days=1)
        alt = yf.Ticker(ticker).history(start=str(end - timedelta(days=520)), end=str(end), interval="1d", auto_adjust=False)
        alt = drop_invalid_price_rows(drop_unclosed(alt, ticker), ticker)
        if alt is not None and len(alt) >= 0.9 * len(df) and _valid_last_day(alt) >= _valid_last_day(df):
            m2 = _internal_missing_sessions(alt, ticker)
            if len(m2) < len(miss):
                print(f"   재수집으로 {len(miss) - len(m2)}개 메움 (남은 {len(m2)}개)")
                df, miss = alt, m2
        return df, miss
    except Exception as e:
        print(f"중간 봉 점검 생략: {ticker} — {e}")
        return df, []


def bar_gap_postpass(results):
    """analyze()가 남긴 _bar_gaps를 시장 단위로 판단한다. 반환: 표시할 [(티커, 누락 날짜)].
    · 그 시장 종목 80% 이상이 같은 날 빠짐 → 휴장·달력 차이(거래소 달력이 모르는 임시휴장 등) → 무시
    · 몇 종목만 빠졌고 가장 최근 누락이 최근 10거래일 안 → 그 종목 행에 bar_gaps를 남긴다(값은 그대로 갱신)
    · 더 오래된 누락 → 로그만
    점검이 실패해도 갱신은 그대로 간다."""
    from collections import Counter
    out = []
    try:
        by_mk = {"us": [], "kr": []}
        for r in results:
            if r.get("data_status") or not r.get("ticker") or str(r["ticker"]).endswith(".HK"):
                continue
            by_mk["kr" if is_kr_ticker(r["ticker"]) else "us"].append(r)
        for mk, rows in by_mk.items():
            n = len(rows)
            cnt = Counter(d for r in rows for d in (r.get("_bar_gaps") or []))
            common = {d for d, c in cnt.items() if n >= 10 and c >= GAP_COMMON * n}
            if common:
                print(f"[{mk}] {len(common)}일은 종목 80% 이상이 같이 비어 휴장·달력 차이로 보고 넘어감: {sorted(common)[-4:]}")
            cal = _KR_CAL if mk == "kr" else _US_CAL
            for r in rows:
                g = [d for d in (r.get("_bar_gaps") or []) if d not in common]
                if not g:
                    continue
                last = str(r.get("last_date") or "")
                try:
                    ss = [_session_str(x) for x in cal.sessions_in_range(pd.Timestamp(last) - pd.Timedelta(days=30), pd.Timestamp(last))]
                    recent = set(ss[-GAP_RECENT:])
                except Exception:
                    recent = set()
                if any(d in recent for d in g):
                    out.append((r["ticker"], g))
                else:
                    print(f"   {r['ticker']} 오래된 중간 봉 누락 {g[-3:]} — 경고만(최근 {GAP_RECENT}거래일 밖)")
    except Exception as e:
        print("중간 봉 누락 후처리 생략:", e)
    finally:
        for r in results:
            r.pop("_bar_gaps", None)
    return out


# ── 2026-12-24 원장 연속성 관문 (사용자 지시: "기록 전 거래일 연속성 및 데이터 완전성 검사 추가",
#    "누락 발견 시 잘못된 원장을 확정하지 말고 경고") ─────────────────────────────────────────────
# 2026-12-23 미장: 야후가 전 종목의 12-22 일봉을 뺀 채 응답했다. 위 GAP_COMMON 규칙이 그날을
# '휴장·달력 차이'로 보고 넘겨, 105종목의 12-23 행이 이틀치 등락률로 원장에 고정됐다(12-24 재확정).
# 달력만으로는 임시 휴장과 '야후가 봉을 빠뜨린 날'을 가를 수 없다. 원장은 가를 수 있다 —
# 그 날짜의 행을 우리가 이미 기록했다면 그날은 거래일이었고, 지금 응답이 불완전한 것이다.
#   ① 날짜 검사: 원장에 행이 있는 거래일(새 행 직전 GATE_RECENT거래일 안)의 봉이 응답에 없다
#   ② 값 검사: 새 행 등락률이 '새 종가 ÷ 원장의 직전 거래일 종가 − 1'과 GATE_CHANGE_TOL(%p) 넘게 다르다
#      (원장 9,639쌍 실측: 차이 중앙값 0.003%p · 95%가 0.005%p 안. 12-23 사고 행은 105개 중 98개가 0.2%p를 넘었다)
# 그 시장 종목의 10% 이상(최소 5개)이 ①이거나 절반 이상이 ②면 그 실행은 원장에 쓰지 않는다 — 실패로 끝나야
# 다음 실행이 다시 받는다. 몇 종목만 ①이면 그 종목만 직전 확정 행을 유지한다(최대 GATE_RECENT거래일).
# ②가 몇 종목뿐이면 분할·소급 수정일 수 있어 경고만 한다. 원장에 빈 거래일이 있으면 경고만 한다(채우지 않는다).
# 산식·등급과 무관한 수집 검증이다. 검사 자체가 실패하면 갱신은 그대로 간다. BAR_GAP_GATE=off 로 끌 수 있다(비상용).
LEDGER_GATE = os.environ.get("BAR_GAP_GATE", "on").strip().lower() not in ("off", "0", "false", "no")
GATE_RECENT = 3           # 새 행 직전 이 거래일 수 안의 누락만 막는다(등락률·3일 신호에 직접 들어가는 봉)
GATE_ABORT_SHARE = 0.10   # 그 시장 종목의 이 비율 이상이 ①이면 실행 전체를 멈춘다
GATE_ABORT_MIN = 5
GATE_CHANGE_TOL = 0.2     # %p
GATE_CHANGE_SHARE = 0.5   # 비교할 수 있는 종목의 이 비율 이상이 ②면 실행 전체를 멈춘다(최소 10종목)


def ledger_continuity_gate(results, prev_rows, scope=None):
    """기록 전에 새 행을 원장과 맞춰 본다. 반환 {"abort": [사유], "carry": {티커: [빠진 날짜]}, "warn": [문장]}.
    bar_gap_postpass()가 _bar_gaps를 지우기 전에 불러야 한다. 아무것도 고치지 않는다(판단만).
    이번 실행이 새로 받은 시장만 본다(scope 밖 시장의 행은 직전 값을 그대로 넘긴 것이라 볼 것이 없다)."""
    from collections import Counter
    out = {"abort": [], "carry": {}, "warn": []}
    if not LEDGER_GATE:
        return out
    scope = scope or RUN_SCOPE
    try:
        iD, iP = HIST_FIELDS.index("date"), HIST_FIELDS.index("price")
        by_mk = {"us": [], "kr": []}
        for r in results:
            tk = str(r.get("ticker") or "")
            if not tk or r.get("data_status") or tk.endswith(".HK"):
                continue
            by_mk["kr" if is_kr_ticker(tk) else "us"].append(r)
        for mk, rows in by_mk.items():
            if not rows or (scope == "kr" and mk == "us") or (scope == "us" and mk == "kr"):
                continue
            cal, name = (_KR_CAL, "국장") if mk == "kr" else (_US_CAL, "미장")
            cache = {}

            def before(day):
                if day not in cache:
                    try:
                        ss = [_session_str(x) for x in cal.sessions_in_range(pd.Timestamp(day) - pd.Timedelta(days=25), pd.Timestamp(day))]
                        cache[day] = [d for d in ss if d < day]
                    except Exception:
                        cache[day] = []
                return cache[day]

            miss, off, cmp_n, holes, nobar = {}, [], 0, Counter(), Counter()
            for r in rows:
                tk, day = r["ticker"], str(r.get("last_date") or "")
                led = {}
                for h in ((prev_rows.get(tk) or {}).get("hist") or []):
                    if isinstance(h, list) and len(h) > iP and h[iD]:
                        led[str(h[iD])] = h
                sess = before(day) if day else []
                if not led or not sess:
                    continue
                recent = set(sess[-GATE_RECENT:])
                g = sorted(d for d in (r.get("_bar_gaps") or []) if d in led and d in recent)
                if g:
                    miss[tk] = g
                older = [d for d in led if d < day]
                if older:
                    for d in sess:
                        if d > max(older):
                            holes[d] += 1
                            if d in (r.get("_bar_gaps") or []):
                                nobar[d] += 1
                ph = led.get(sess[-1])
                try:
                    if ph and ph[iP] and r.get("price") and r.get("change_1d") is not None:
                        cmp_n += 1
                        exp = (float(r["price"]) / float(ph[iP]) - 1) * 100
                        if abs(float(r["change_1d"]) - exp) > GATE_CHANGE_TOL:
                            off.append(f"{tk} {float(r['change_1d']):+.2f}%(원장 기준 {exp:+.2f}%)")
                except Exception:
                    pass
            n = len(rows)
            if len(miss) >= max(GATE_ABORT_MIN, int(GATE_ABORT_SHARE * n + 0.999)):
                days = Counter(d for g in miss.values() for d in g)
                out["abort"].append(f"{name} 일봉 이력 불완전: 원장에 이미 기록된 거래일 "
                                    + ", ".join(f"{d}({c}종목)" for d, c in sorted(days.items()))
                                    + f"의 봉이 응답에 없음 ({len(miss)}/{n}종목)")
            else:
                out["carry"].update(miss)
            if cmp_n >= 10 and len(off) >= GATE_CHANGE_SHARE * cmp_n:
                out["abort"].append(f"{name} 등락률이 원장의 직전 거래일 종가와 맞지 않음: {len(off)}/{cmp_n}종목이 "
                                    f"{GATE_CHANGE_TOL}%p 넘게 차이 (예: {'; '.join(off[:4])})")
            else:
                rest = [o for o in off if o.split(" ", 1)[0] not in out["carry"]]   # 직전 값으로 돌린 종목은 다시 알리지 않는다
                if rest:
                    out["warn"].append(f"{name} 등락률이 원장 기준과 {GATE_CHANGE_TOL}%p 넘게 다른 종목 {len(rest)}개"
                                       f"(분할·소급 수정일 수 있어 기록은 진행): {'; '.join(rest[:6])}")
            if holes:
                out["warn"].append(f"{name} 원장에 빈 거래일: " + ", ".join(f"{d}({c}종목)" for d, c in sorted(holes.items())[-4:])
                                   + " — 그날 기록이 없어 채우지 않음")
            both = sorted(d for d, c in nobar.items() if c >= GAP_COMMON * n)
            if both:   # 원장에도 없고 응답에도 없다 — 임시 휴장과 야후 누락을 가를 근거가 없다(막지 않고 알린다)
                out["warn"].append(f"{name} {', '.join(both)}: 달력에는 거래일인데 원장에도 응답에도 봉이 없음 — 임시 휴장인지 "
                                   "야후 누락인지 가릴 수 없음. 누락이라면 이번 등락률은 이틀치임")
    except Exception as e:
        print(f"::warning::원장 연속성 검사 생략(검사 오류): {e}")
        return {"abort": [], "carry": {}, "warn": []}
    return out


def analyze(ticker, name, category):
    df = _fetch_daily(ticker)
    df = drop_unclosed(df, ticker)
    df = drop_invalid_price_rows(df, ticker)
    df, bar_gaps = _refetch_if_gaps(df, ticker)
    need = MIN_BARS_OVERRIDE.get(ticker, MIN_BARS)
    if df is None or len(df) < need: raise ValueError(f"데이터 부족 ({0 if df is None else len(df)}봉 < {need})")
    close, high, low, vol = df["Close"], df["High"], df["Low"], df["Volume"]
    # 갭 판정에는 시가가 필요하다. 야후가 늘 주지만 없는 피드도 있어 방어한다.
    op = df["Open"] if "Open" in df.columns else None
    ma5 = close.rolling(5).mean()
    ma10 = close.rolling(10).mean()
    ma20 = close.rolling(20).mean()
    ma50 = close.rolling(50).mean()
    ma60 = close.rolling(60).mean()
    # 미너비니 ①②(150·200일선 정배열 / 200일선 상승세) 검증용.
    # PERIOD가 1년(약 252거래일)이라 ma200은 초반 구간이 NaN이다 — safe()가 None으로 내보낸다.
    ma120 = close.rolling(120).mean()
    ma200 = close.rolling(200).mean()
    rsi = wilder_rsi(close)
    bar_day = pd.DatetimeIndex([d.strftime("%Y-%m-%d") for d in df.index])   # 52주 창 계산용(시간대·시각 제거)
    # 표시 전용 패턴 뱃지(pattern_flags.py) — 시가가 없는 피드는 기록하지 않는다.
    try:
        pat_series = (pattern_flags.flag_series(op.values, high.values, low.values, close.values, vol.values, ticker)
                      if op is not None else None)
    except Exception as e:
        print(f"  ⚠ {ticker} 패턴 뱃지 계산 실패: {e}")
        pat_series = None
    ema12, ema26 = close.ewm(span=12, adjust=False).mean(), close.ewm(span=26, adjust=False).mean()
    macd = ema12 - ema26; sig = macd.ewm(span=9, adjust=False).mean()
    std = close.rolling(20).std(); upper, lower = ma20 + 2*std, ma20 - 2*std
    ll, hh = low.rolling(14).min(), high.rolling(14).max()
    k = ((close - ll) / (hh - ll) * 100).rolling(3).mean(); d = k.rolling(3).mean()
    vavg = vol.rolling(20).mean().shift(1)
    tr = pd.concat([(high-low), (high-close.shift()).abs(), (low-close.shift()).abs()], axis=1).max(axis=1)
    atr_s = tr.rolling(14).mean()
    is_kr = ticker.endswith(".KS") or ticker.endswith(".KQ")
    nd = 0 if is_kr else 2

    # ── 상위 시간대(주봉·월봉) 맥락 ──────────────────────────────────
    # 티커당 한 번만 만든다. 봉마다 resample하면 180배 느려진다.
    # ⚠ 진행 중인 주/월은 쓰지 않는다. 각 봉 i에서는 **그 날짜보다 먼저 끝난**
    #   주/월만 참조한다 — 안 그러면 그 주의 남은 날들을 미리 보게 된다.
    def _tf(freq, ma_n):
        try:
            ser = close.resample(freq).last().dropna()
        except Exception:
            return None
        if len(ser) < 3:
            return None
        ends = [pd.Timestamp(x).normalize() for x in ser.index]   # 각 봉의 마지막 날짜(달력)
        return {"end": ends, "val": ser.values.astype(float),
                "ma": ser.rolling(ma_n).mean().values.astype(float),
                "rsi": wilder_rsi(ser).values.astype(float)}
    WK = _tf("W-FRI", 20)          # 주봉 · 20주선
    MO = _tf("ME", 6)              # 월봉 · 6개월선  (12개월선은 1년 데이터로 못 만든다)

    def _tf_at(tf, day):
        """day(그 봉의 날짜)보다 먼저 끝난 마지막 상위봉의 인덱스. 없으면 None."""
        if not tf:
            return None
        j = -1
        for k, e in enumerate(tf["end"]):
            if e < day:
                j = k
            else:
                break
        return j if j >= 1 else None

    def _streak(tf, j):
        """연속 방향. 양봉이 이어지면 +n, 음봉이 이어지면 -n."""
        v = tf["val"]
        if j is None or j < 1:
            return None
        up = v[j] > v[j-1]
        n = 0
        k = j
        while k >= 1 and ((v[k] > v[k-1]) == up):
            n += 1
            k -= 1
        return n if up else -n

    def snap(i):
        """i=-1이면 오늘(확정 종가), i=-2면 직전 거래일. 같은 로직을 그대로 재사용한다."""
        end = len(close) + i + 1              # 해당 시점까지만 보이도록 자르는 위치
        c_i = close.iloc[i]
        # ── 갭(Gap) ──────────────────────────────────────────────
        # 갭은 '전일 종가와 오늘 시가 사이의 빈 구간'이다. 그 구간은 거래가
        # 없었으므로 매물대가 얇고, 되돌림이 오면 빠르게 통과하는 성질이 있다.
        # 여기서는 판정을 하지 않고 사실만 기록한다 — 점수 반영 여부는 실측 후
        # 사용자 승인으로 정한다(방법론 §0: 산식은 index.html 한 곳).
        p_abs = end - 1                      # 이 시점 봉의 절대 위치
        def gap_at(q):
            if op is None or q < 1: return None
            try:
                o_q, pc_q = float(op.iloc[q]), float(close.iloc[q-1])
            except Exception:
                return None
            if not np.isfinite(o_q) or not np.isfinite(pc_q) or pc_q <= 0: return None
            return (o_q / pc_q - 1) * 100
        gap_pct = gap_at(p_abs)
        g20_pct = g20_ago = g20_vol = g20_fill = None
        if op is not None and p_abs >= 1:
            for q in range(p_abs, max(1, p_abs - 19) - 1, -1):
                gq = gap_at(q)
                if gq is None or gq < 2.0:      # 2% 미만은 갭으로 보지 않는다(노이즈)
                    continue
                top, bot = float(op.iloc[q]), float(close.iloc[q-1])
                span = top - bot
                lo_since = low.iloc[q:p_abs+1].min()
                if span > 0 and np.isfinite(lo_since):
                    g20_fill = max(0.0, min(100.0, (top - float(lo_since)) / span * 100))
                v_q = vavg.iloc[q]
                g20_vol = (float(vol.iloc[q]) / float(v_q)) if v_q and float(v_q) > 0 else None
                g20_pct, g20_ago = gq, p_abs - q
                break
        bw = (upper.iloc[i] - lower.iloc[i])
        bb = ((c_i - lower.iloc[i]) / bw * 100) if bw and bw > 0 else None
        # 캔들 모양 — 그날 OHLC만 쓴다. 시가가 없는 피드는 None.
        h_i, l_i = float(high.iloc[i]), float(low.iloc[i])
        o_i = float(op.iloc[i]) if op is not None else None
        rng_i = h_i - l_i
        if o_i is not None and np.isfinite(o_i) and np.isfinite(rng_i) and rng_i > 0:
            upw_i = (h_i - max(o_i, c_i)) / rng_i
            loww_i = (min(o_i, c_i) - l_i) / rng_i
            body_i = abs(c_i - o_i) / rng_i
        else:
            upw_i = loww_i = body_i = None
        bb_hi = ((h_i - lower.iloc[i]) / bw * 100) if bw and bw > 0 else None
        va = vavg.iloc[i]
        vr = (vol.iloc[i] / va) if va and va > 0 else None
        chg = (c_i / close.iloc[i-1] - 1) * 100 if len(close) >= abs(i)+1 else None
        atr_pct = (atr_s.iloc[i] / c_i * 100) if c_i else None
        # 52주 고·저는 '있는 봉 중 최대/최소'라, 상장 직후처럼 봉이 짧으면
        # 실제로는 '최근 몇 주 고점'이면서 52주 고점인 척한다. 신규 상장이
        # "고점대비 -2%"로 보이는 착시가 여기서 나온다. 장기 기준선(ma60)조차
        # 없는 구간에서는 값을 아예 주지 않는다 — 틀린 값보다 없는 값이 낫다.
        # 2026-12-23: 받은 봉 '전부'가 아니라 그날부터 1년 안의 봉만 본다. 야후 1년치가 불완전해 날짜범위(약 360봉 · 17개월)로
        # 다시 받은 종목은 1년보다 오래된 고점이 52주 고점으로 잡혔다(12-23 늦은 백업 실행 20종목). 정상 1년치에서는 결과가 같다.
        long_ref_ok = end >= LONG_REF_BARS
        y0 = int(bar_day.searchsorted(bar_day[end-1] - pd.DateOffset(years=1), side="right"))
        h52 = high.iloc[y0:end].max() if long_ref_ok else None
        pfh = (c_i / h52 - 1) * 100 if h52 else None
        l52 = low.iloc[y0:end].min() if long_ref_ok else None
        pfl = (c_i / l52 - 1) * 100 if l52 else None
        # 미너비니 ②: "200일선이 최소 1개월 이상 상승세". 20거래일 전 대비 기울기로 본다.
        m200_now = ma200.iloc[i]
        m200_ago = ma200.iloc[i-20] if abs(i-20) <= len(ma200) else None
        ma200_slope = ((m200_now / m200_ago - 1) * 100) \
            if (m200_now is not None and m200_ago is not None
                and not np.isnan(m200_now) and not np.isnan(m200_ago) and m200_ago > 0) else None

        # ── 진입 위치(Positioning) 판단용 파생값 ────────────────────
        # 점수 계산은 하지 않는다. 산식은 index.html 한 곳에만 둔다.
        # 신규 상장은 hist가 봉 수만큼만 나오므로 i가 배열 끝까지 간다.
        # i-5가 범위를 벗어나면 IndexError로 analyze() 전체가 죽는다 — 없으면 None.
        m20_now = ma20.iloc[i]
        m20_ago = ma20.iloc[i-5] if abs(i-5) <= len(ma20) else None
        ma20_slope = ((m20_now / m20_ago - 1) * 100) if (m20_ago and m20_ago > 0) else None
        chg_s = close.pct_change() * 100
        run5_max = chg_s.iloc[end-5:end].max() if end >= 5 else None       # 최근 5일 중 최대 일간 상승률
        run3_sum = ((c_i / close.iloc[i-3] - 1) * 100) if end >= 4 else None  # 최근 3일 누적 등락률
        rng = ((high - low) / close * 100)
        range3  = rng.iloc[end-3:end].mean()  if end >= 3  else None       # 최근 3일 평균 변동폭
        range10 = rng.iloc[end-13:end-3].mean() if end >= 13 else None     # 그 직전 10일 평균 변동폭
        v3 = vol.iloc[end-3:end].mean() if end >= 3 else None
        vol3_ratio = (v3 / va) if (v3 is not None and va and va > 0) else None
        # 2026-11-13 표시 전용(사용자 지시): 5일 누적 거래량비 = 최근 5일 합 ÷ (평가 5일을 뺀 앞 20·60일 일평균 × 5).
        # 연구 docs/2026-11-13-peak-volume-precise.md와 같은 정의. 판정·원장(HIST_FIELDS)에는 쓰지 않는다.
        def _v5(nb):
            if end < 5 + nb: return None
            base = vol.iloc[end-5-nb:end-5].mean(); s5 = vol.iloc[end-5:end].sum()
            return (s5 / (5 * base)) if (base and base > 0) else None
        vol5_ratio20, vol5_ratio60 = _v5(20), _v5(60)

        # ── 지지·저항 (표시용 + 자리 보정용) ────────────────────────
        # 52주 고가 하나만 저항으로 쓰면 현재가와 지나치게 먼 값이 나올 수 있다.
        # 지금 당장 부딪힐 가격(단기)과 그다음 매물대(중기)를 나눠서 계산한다.
        def hi_above(n_):
            if end < n_: return None
            h = float(high.iloc[end-n_:end].max())
            return h if h > c_i * 1.005 else None      # 이미 뚫었으면 저항이 아니다
        def lo_below(n_):
            if end < n_: return None
            l = float(low.iloc[end-n_:end].min())
            return l if l < c_i * 0.995 else None
        res_short = hi_above(20)          # 최근 20거래일 고점 중 현재가 위
        res_mid   = hi_above(60)          # 최근 60거래일 고점
        sup_short = lo_below(20)
        sup_mid   = lo_below(60)
        ret20 = ((c_i / close.iloc[i-20] - 1) * 100) if end >= 21 else None

        # ── 주봉·월봉 맥락 (완성된 상위봉만 참조) ────────────────────
        day_i = pd.Timestamp(close.index[i]).normalize()
        wj = _tf_at(WK, day_i)
        mj = _tf_at(MO, day_i)
        w_rsi = w_ma20_pos = w_streak = None
        m_ma6_pos = m_streak = None
        if wj is not None:
            r_ = WK["rsi"][wj]
            w_rsi = float(r_) if not np.isnan(r_) else None
            ma_ = WK["ma"][wj]
            if not np.isnan(ma_) and ma_ > 0 and c_i:
                w_ma20_pos = (c_i / float(ma_) - 1) * 100
            w_streak = _streak(WK, wj)
        if mj is not None:
            ma_ = MO["ma"][mj]
            if not np.isnan(ma_) and ma_ > 0 and c_i:
                m_ma6_pos = (c_i / float(ma_) - 1) * 100
            m_streak = _streak(MO, mj)

        return {
            "price": safe(c_i, nd), "change_1d": safe(chg),
            "volume": int(vol.iloc[i]) if not np.isnan(vol.iloc[i]) else None,
            "vol_ratio": safe(vr),
            "ma5": safe(ma5.iloc[i], nd), "ma10": safe(ma10.iloc[i], nd),
            "ma20": safe(ma20.iloc[i], nd), "ma50": safe(ma50.iloc[i], nd), "ma60": safe(ma60.iloc[i], nd),
            "prev_price": safe(close.iloc[i-1], nd) if abs(i) < len(close) else None,
            "prev_ma5": safe(ma5.iloc[i-1], nd) if abs(i) < len(ma5) else None,
            "prev_ma20": safe(ma20.iloc[i-1], nd) if abs(i) < len(ma20) else None,
            "rsi": safe(rsi.iloc[i]),
            "macd": safe(macd.iloc[i], 4), "macd_signal": safe(sig.iloc[i], 4),
            "macd_hist": safe(macd.iloc[i] - sig.iloc[i], 4),   # index.html이 읽는 이름
            "macd_zero": "above" if macd.iloc[i] > 0 else "below",
            "macd_cross": cross_state(macd.iloc[:end], sig.iloc[:end]),
            "bb_pos": safe(bb),
            "stoch_k": safe(k.iloc[i]), "stoch_d": safe(d.iloc[i]),
            "stoch_cross": cross_state(k.iloc[:end], d.iloc[:end]),
            "atr_pct": safe(atr_pct),
            "pct_from_high": safe(pfh),
            "near_high": bool(pfh is not None and pfh >= -5),
            "ma20_slope": safe(ma20_slope), "run5_max": safe(run5_max), "run3_sum": safe(run3_sum),
            "res_short": safe(res_short, nd), "res_mid": safe(res_mid, nd),
            "sup_short": safe(sup_short, nd), "sup_mid": safe(sup_mid, nd),
            "high_52w": safe(h52, nd), "ret20": safe(ret20),
            "low_52w": safe(l52, nd), "pct_from_low": safe(pfl),
            "ma120": safe(ma120.iloc[i], nd), "ma200": safe(ma200.iloc[i], nd),
            "ma200_slope": safe(ma200_slope),
            "range3": safe(range3), "range10": safe(range10), "vol3_ratio": safe(vol3_ratio),
            "vol5_ratio20": safe(vol5_ratio20), "vol5_ratio60": safe(vol5_ratio60),
            "gap_pct": safe(gap_pct), "gap20_pct": safe(g20_pct), "gap20_ago": g20_ago,
            "gap20_vol": safe(g20_vol), "gap20_fill": safe(g20_fill),
            "w_rsi": safe(w_rsi, 1), "w_ma20_pos": safe(w_ma20_pos, 1),
            "w_streak": w_streak,
            "m_ma6_pos": safe(m_ma6_pos, 1), "m_streak": m_streak,
            "ext_pair": ext_pair_reversal(close.values, high.values, low.values, end),
            "ext_root": ext_root_strike(close.values, high.values, low.values, (op.values if op is not None else None), end),
            "upw": safe(upw_i, 2), "loww": safe(loww_i, 2), "body": safe(body_i, 2), "bb_hi_pos": safe(bb_hi),
            "pat": (pattern_flags.flags_at(pat_series, i) if pat_series is not None else None),
            "open": (safe(o_i, nd) if o_i is not None else None),
            "last_date": df.index[i].strftime("%Y-%m-%d"),
        }

    row = snap(-1)
    # 최근 HIST_DAYS 거래일 지표(오래된 것 → 최신 순). 마지막 항목이 오늘이다.
    # 점수 계산은 index.html의 evaluate() 한 곳에서만 한다.
    # (산식을 파이썬으로 옮기면 두 곳이 반드시 어긋난다)
    hist = []
    # 워밍업(61 + HIST_DAYS봉)을 채운 종목은 HIST_DAYS 전부를 내려준다.
    # 못 채운 신규 상장은 예전에 SPCX만 이름으로 예외 처리했는데, 그 뒤 들어온
    # SKHY·CBRS가 같은 이유로 hist 1~2행에 묶여 '신호 흐름'이 안 그려졌다.
    # 이름 대신 이력 길이로 판단해 같은 상황을 자동으로 처리한다.
    # 짧은 구간의 장기 지표(52주 고저·ma200 등)는 snap()이 None으로 내리므로
    # 없는 값을 지어내지 않는다 — 그날 계산 가능한 것만 들어간다.
    hist_days = HIST_DAYS if len(close) >= 61 + HIST_DAYS else min(HIST_DAYS, len(close))
    for j in range(-hist_days, 0):
        d_ = snap(j)
        d_["date"] = d_.pop("last_date")
        hist.append([d_.get(k) for k in HIST_FIELDS])
    row["hist"] = hist
    row.update({
        "ticker": ticker, "name": name, "category": category,
        "currency": "KRW" if is_kr else "USD",
        "leveraged": ticker in LEVERAGED,
    })
    # 연구 후보 추적용 1년치 OHLC — main()의 update_cand_track()이 쓰고 곧바로 지운다(signals.json·원장에 안 남음).
    try:
        row["_ohlc_full"] = {"d": [d.strftime("%Y-%m-%d") for d in df.index],
                             "o": [float(x) for x in df["Open"].values], "h": [float(x) for x in df["High"].values],
                             "l": [float(x) for x in df["Low"].values]}
    except Exception as e:
        print(f"  ⚠ {ticker} 추적용 OHLC 생략: {e}")
    # 2026-11-06 사이트 '실제 발생 사례' 일봉 차트용 최근 60봉 OHLCV — 화면 표시 전용.
    # SNAPSHOT_FIELDS·HIST_FIELDS에 없으므로 원장(hist·history/)에는 들어가지 않는다.
    try:
        tail = df.iloc[-60:]
        pr = 0 if is_kr else 4
        row["ohlc60"] = [[d.strftime("%Y-%m-%d"),
                          safe(float(tail["Open"].iloc[k]), pr) if op is not None else None,
                          safe(float(tail["High"].iloc[k]), pr), safe(float(tail["Low"].iloc[k]), pr),
                          safe(float(tail["Close"].iloc[k]), pr),
                          int(tail["Volume"].iloc[k]) if np.isfinite(float(tail["Volume"].iloc[k])) else None]
                         for k, d in enumerate(tail.index)]
    except Exception as e:
        print(f"  ⚠ {ticker} ohlc60 생성 실패: {e}")
    # 2026-11-10 고점 위험 3단계 경고(🟡 고점 경계 → 🔴 석별형 → 🔴 단기 지지 붕괴) — 표시 전용.
    # 정의는 pattern_flags.peak_risk_series 한 곳(docs/2026-11-10-peak-risk.md). 확정 일봉만 쓴다(drop_unclosed 뒤 df).
    # SNAPSHOT_FIELDS·HIST_FIELDS에 없으므로 원장에는 들어가지 않는다. 점수·등급·판정에는 쓰지 않는다.
    try:
        if pat_series is not None and "X_ESTAR" in pat_series:
            ps = pattern_flags.peak_risk_series(op.values, high.values, low.values, close.values, pat_series["X_ESTAR"])
            row["peak_risk"] = pattern_flags.peak_risk_now(ps, [d.strftime("%Y-%m-%d") for d in close.index], close.values)
    except Exception as e:
        print(f"  ⚠ {ticker} 고점 위험 경고 계산 실패: {e}")
    # 2026-11-12 국면(표시 전용 · 원장 아님): 종가 vs 200일선 · 60거래일 수익 — 황금 × 국면별 고적중 조합 표시가 QQQ(미장)·069500(국장)의 값을 쓴다.
    # 연구(tools/gold-3y-lab.js RG)와 같은 식: 위·플러스 = 상승 / 아래·마이너스 = 하락 / 그 밖 횡보.
    try:
        _m200 = ma200.iloc[-1]; _r60 = (close.iloc[-1] / close.iloc[-61] - 1) if len(close) > 60 else None
        row["mkt_regime"] = None if _r60 is None or pd.isna(_m200) else {
            "date": close.index[-1].strftime("%Y-%m-%d"), "r60": round(float(_r60), 4), "ma200": round(float(_m200), 4),
            "rg": "상승" if close.iloc[-1] > _m200 and _r60 > 0 else "하락" if close.iloc[-1] < _m200 and _r60 < 0 else "횡보"}
    except Exception:
        row["mkt_regime"] = None
    # 2026-11-12 🔬 고점판독기(실험실) — 오늘 급등 국면 여부 · 최근 5거래일에 켜진 조건. 표시 전용.
    # 정의는 pattern_flags.peak_reader_flags 한 곳(docs/2026-11-12-peak-reader.md). 단계 판정은 화면이
    # backtest/peak-reader.json의 '유효' 조건으로만 한다. 원장(HIST_FIELDS)에는 넣지 않는다.
    try:
        if op is not None:
            fl = pattern_flags.peak_reader_flags(op.values, high.values, low.values, close.values, vol.values,
                                                 lev=LEV_X.get(ticker, 3) if ticker in LEVERAGED else 1, ticker=ticker)
            _dates = [d.strftime("%Y-%m-%d") for d in close.index]
            row["peak_reader"] = pattern_flags.peak_reader_now(fl, _dates, close.values)
            # 2026-11-12 위험 캔들 참고(52주 위치·%B 포함) — 표시 전용 · docs/2026-11-12-peak-reader.md 2차 연구
            if row["peak_reader"] is not None:
                row["peak_reader"].update(pattern_flags.risk_candle_now(op.values, high.values, low.values, close.values, vol.values, fl, _dates, ticker=ticker))
                # 2026-11-12 5차 교집합 연구 블록(최근 5거래일 · 표시 전용 · 원장 아님) — 조합 판정은 화면이 backtest/peak-highlights.json(검증 통과 조합)으로만 한다.
                # 실패해도 다른 표시를 지우지 않도록 따로 잡고, 실패 사실은 blk_err로 남긴다(tools/check-display-data.py가 갱신마다 감지).
                try:
                    row["peak_reader"]["blk"] = restore_52w_blocks(ticker, pattern_flags.combo_blocks_now(op.values, high.values, low.values, close.values, vol.values, _dates,
                                                                               lev=LEV_X.get(ticker, 3) if ticker in LEVERAGED else 1, ticker=ticker),
                                                                   lev=LEV_X.get(ticker, 3) if ticker in LEVERAGED else 1)
                except Exception as e:
                    row["peak_reader"]["blk"] = None; row["peak_reader"]["blk_err"] = f"{type(e).__name__}: {e}"[:200]
                    print(f"  ⚠ {ticker} 교집합 블록 계산 실패: {e}")
                # 2026-11-13 대형 안정주 거래량 조합(표시 전용 · 원장 아님): 52주 고가 5% 안 ∩ 단기 지지 붕괴(현행 3단계) ∩ 5일 누적 1.6배↑.
                # 52주 칸은 이전 251봉이 필요 — 1년치로 모자라면 나머지 두 조건이 최근 3일에 켜진 종목만 2년치를 받아 다시 잰다.
                if ticker not in LEVERAGED and not is_kr_ticker(ticker):
                    try:
                        vs = pattern_flags.vol_stage3_now(op.values, high.values, low.values, close.values, vol.values, _dates, ticker=ticker)
                        if vs["na"]:
                            pt = pattern_flags.vol_stage3(op.values, high.values, low.values, close.values, vol.values, ticker=ticker, parts=True)
                            if any(pt["STAGE3"][j] and pt["VR"][j] for j in range(max(0, len(close) - 3), len(close))):
                                lg = drop_invalid_price_rows(drop_unclosed(yf.Ticker(ticker).history(period="2y", interval="1d", auto_adjust=False), ticker), ticker)
                                ld = [d.strftime("%Y-%m-%d") for d in lg.index] if lg is not None else []
                                if lg is not None and len(lg) >= 260 and ld[-3:] == list(_dates[-3:]):
                                    vs = pattern_flags.vol_stage3_now(lg["Open"].values, lg["High"].values, lg["Low"].values, lg["Close"].values, lg["Volume"].values, ld, ticker=ticker)
                                    vs["src52"] = "2y"
                            else:
                                vs = {"days": [], "na": False, "k": vs["k"], "note": "나머지 두 조건 꺼짐"}
                        row["peak_reader"]["vs3"] = vs
                    except Exception as e:
                        print(f"  ⚠ {ticker} 거래량 조합 계산 실패: {e}")
    except Exception as e:
        print(f"  ⚠ {ticker} 고점판독기 계산 실패: {e}")
    if bar_gaps:
        row["_bar_gaps"] = bar_gaps   # bar_gap_postpass()가 시장 단위로 판단한 뒤 지운다(원장·payload에 안 남음)
    return row

# evaluate() 재현에 필요한 입력값을 모두 보관한다. 점수 자체는 저장하지 않는다.
SNAPSHOT_FIELDS = [
    "ticker", "last_date", "price", "change_1d", "volume", "vol_ratio",
    "ma5", "ma10", "ma20", "ma50", "ma60", "rsi",
    "macd_hist", "macd_cross", "macd_zero",
    "bb_pos", "stoch_k", "stoch_d", "stoch_cross",
    "near_high", "pct_from_high", "atr_pct",
    "ma20_slope", "run5_max", "run3_sum", "range3", "range10", "vol3_ratio",
    "res_short", "ret20", "rs20",
    "prev_change_1d", "prev_vol_ratio", "prev_macd_hist", "prev_price", "prev_ma5", "prev_ma20",
    "market_level", "market_weak", "market_ret20", "market_events",
    "low_52w", "pct_from_low", "ma120", "ma200", "ma200_slope",
    "gap_pct", "gap20_pct", "gap20_ago", "gap20_vol", "gap20_fill",
    "w_rsi", "w_ma20_pos", "w_streak", "m_ma6_pos", "m_streak",
    "market_vxn",
    "ext_pair", "ext_root",
    "upw", "loww", "body", "bb_hi_pos", "pat", "open",
]

def _storage_row(r, mkt):
    out={k:r.get(k) for k in SNAPSHOT_FIELDS}
    # 행이 자기 시장 입력을 갖고 있으면 그것이 우선이다(그날 고정값).
    if out.get("market_ret20") is None:
        out["market_ret20"] = mkt.get("ret20") if isinstance(mkt, dict) else None
    hist=r.get("hist") or []
    if len(hist)>=2:
        prev=hist[-2]; idx={k:i for i,k in enumerate(HIST_FIELDS)}
        def hv(k):
            i=idx.get(k); return prev[i] if i is not None and i < len(prev) else None
        out.update({"prev_change_1d":hv("change_1d"), "prev_vol_ratio":hv("vol_ratio"),
                    "prev_macd_hist":hv("macd_hist"), "prev_price":hv("price"),
                    "prev_ma5":hv("ma5"), "prev_ma20":hv("ma20")})
    return out

def sync_prev_from_hist(results):
    """top-level prev_* 를 frozen hist의 직전 행에서 채운다.

    왜 필요한가 — 같은 '어제 값'을 두 곳이 서로 다른 출처로 만들고 있었다.
      · 일자별 snapshot: _storage_row()가 frozen hist[-2]에서 뽑는다
      · top-level 카드:  analyze()가 야후 원본 df[-2]에서 새로 계산한다
    야후가 전날 값을 소급 수정하거나(실제로 있었다: 8/11 RSI ±0.6) 새로 편입된
    티커라 top 쪽이 None이면 둘이 어긋나고, validate_current의
    "snapshot/top 불일치"가 워크플로우를 세운다. 실제 정지 사례가 두 번이다
    (2026-08-17 KO). 지금 데이터에도 27건이 어긋나 있었다.

    원장이 하나면 어긋날 수 없다. frozen hist를 유일한 '어제' 출처로 삼는다 —
    화면도 이미 "변화 칩과 신호 히스토리는 같은 고정 스냅샷 기준"이라고 안내한다.
    반드시 freeze_signal_hist() 뒤에 부른다(그래야 hist[-1]이 오늘 행이다).
    """
    idx = {k: i for i, k in enumerate(HIST_FIELDS)}
    # 확정된 날의 카드는 그날 snapshot이 진실이다. 신규 종목 과거 보충
    # (seed_past_hist)으로 hist[-2]가 '동결 이후에' 생기면, hist에서 다시 계산한
    # prev_*가 이미 고정된 snapshot(당시 None)과 어긋나 검증이 선다
    # (2026-08-18 SKHY prev_change_1d 실패 — carried 예외만으로는 재수집 실행을
    # 못 막았다). 그래서 그 티커가 그날 snapshot에 있으면 prev_*는 snapshot 값을
    # 글자 그대로 쓴다. 없을 때만 frozen hist[-2]에서 계산한다.
    PREV_KEYS = ("prev_change_1d", "prev_vol_ratio", "prev_macd_hist",
                 "prev_price", "prev_ma5", "prev_ma20")
    snap_prev = {}
    for region in ("us", "kr"):
        sel = [r for r in results
               if is_kr_ticker(r.get("ticker", "")) == (region == "kr") and r.get("last_date")]
        if not sel:
            continue
        day = max(str(r["last_date"]) for r in sel)
        path = os.path.join("history", region, f"{day}.json")
        if not os.path.exists(path):
            continue
        try:
            with open(path, encoding="utf-8") as fh:
                snap = json.load(fh)
        except Exception:
            continue
        for s0 in (snap.get("stocks") or []):
            tk = s0.get("ticker")
            if tk and str(s0.get("last_date") or "") == day:
                snap_prev[tk] = (day, {k: s0.get(k) for k in PREV_KEYS})
    for r in results:
        # snapshot 원문이 있으면 carried 여부와 무관하게 그 값이 진실이다.
        sp = snap_prev.get(r.get("ticker"))
        if sp is not None and str(r.get("last_date") or "") == sp[0]:
            for k, v in sp[1].items():
                r[k] = v
            continue
        # carry된 행은 이미 고정된 snapshot과 글자 하나까지 같아야 한다.
        if str(r.get("data_status") or "").startswith("carried"):
            continue
        hist = r.get("hist") or []
        if len(hist) < 2:
            continue
        prev = hist[-2]
        def hv(k):
            i = idx.get(k)
            return prev[i] if i is not None and i < len(prev) else None
        r["prev_change_1d"] = hv("change_1d")
        r["prev_vol_ratio"] = hv("vol_ratio")
        r["prev_macd_hist"] = hv("macd_hist")
        r["prev_price"]     = hv("price")
        r["prev_ma5"]       = hv("ma5")
        r["prev_ma20"]      = hv("ma20")


def frozen_day_rows(region, day):
    """혼합 날짜의 옛 snapshot은 보존하되 요청 날짜와 일치하는 행만 읽는다."""
    from pathlib import Path
    folder = Path('history') / region
    rows = {}
    base = folder / f'{day}.json'
    if base.exists():
        payload = json.loads(base.read_text(encoding='utf-8'))
        rows = {r['ticker']: r for r in payload.get('stocks', [])
                if r.get('ticker') and r.get('last_date') == day}
    for path in sorted((folder / day).glob('*.json')):
        row = json.loads(path.read_text(encoding='utf-8'))
        if row.get('last_date') != day or not row.get('ticker'):
            raise ValueError(f'보충 원장 날짜/티커 오류: {path}')
        if row['ticker'] in rows and rows[row['ticker']] != row:
            raise ValueError(f'보충 원장 충돌: {path}')
        rows[row['ticker']] = row
    return rows


def save_history(results, mkt, now_kst):
    """미국/한국 일자별 원장을 분리해 append-only로 저장한다.

    scope=all은 두 시장을 모두 재수집하므로 US·KR snapshot을 모두 남겨야 한다.
    한 쪽만 남기면 업로드 충돌 후 반대 시장의 당일 원장을 복원할 근거가 사라진다.
    """
    regions = ["us", "kr"] if RUN_SCOPE == "all" else ["kr" if RUN_SCOPE == "kr" else "us"]
    for region in regions:
        selected = [r for r in results if is_kr_ticker(r.get("ticker", "")) == (region == "kr")]
        dates = [r.get("last_date") for r in selected if r.get("last_date")]
        if not dates:
            print(f"이력 저장 건너뜀: {region} last_date 없음")
            continue
        day = max(dates)
        folder=f"history/{region}"; os.makedirs(folder, exist_ok=True)
        slim=[_storage_row(r,mkt) for r in selected]
        path=f"{folder}/{day}.json"; existed=os.path.exists(path)
        payload={
            "date":day, "market":"KR" if region=="kr" else "US",
            "saved_at":now_kst.strftime("%Y-%m-%d %H:%M")+" KST",
            # FORCE_RESNAP으로 기존 파일을 교체한 경우 원장 안에 흔적을 남긴다.
            "resnapped": bool(existed and FORCE_RESNAP),
            "market_state":{k:mkt.get(k) for k in ("ticker","level","below_ma20","ret20") if k in mkt},
            "stocks":slim,
        }
        if existed and not FORCE_RESNAP:
            # 이전 조회에서 일부 종목만 최신이었던 날: 기존 파일은 고치지 않고
            # 빠진 ticker+date만 별도 최초 기록으로 추가한다.
            frozen = frozen_day_rows(region, day)
            for row in slim:
                if row.get('last_date') != day or row['ticker'] in frozen:
                    continue
                extra_dir = f'{folder}/{day}'
                os.makedirs(extra_dir, exist_ok=True)
                with open(f"{extra_dir}/{row['ticker']}.json", 'x', encoding='utf-8') as f:
                    json.dump(row, f, ensure_ascii=False)
            # 자동/일반 수동 재실행은 최초 확정 스냅샷을 보존한다.
            print(f"이력 고정 유지: {path} — 기존 파일 보존")
            continue
        if existed and FORCE_RESNAP:
            print(f"⚠ 재촬영: {path} — 기존 당일 스냅샷을 명시적으로 교체")
        with open(path,"w",encoding="utf-8") as f:
            json.dump(payload,f,ensure_ascii=False)
        size=os.path.getsize(path)/1024
        print(f"이력 저장: {path} ({size:.0f}KB, {len(slim)}종목) — 최초 스냅샷 고정")


def hist_row_from_current(r):
    """오늘 카드에 쓰는 top-level 값을 hist 형식으로 직렬화한다.
    HIST_FIELDS의 첫 필드는 "date"인데 top-level row는 "last_date"를 쓰므로 그 항목만 보정한다.
    (analyze()는 hist를 만들 때만 d_["date"] = d_.pop("last_date")로 개명한다)
    나머지 필드는 이름이 동일하다. rs20은 main()에서 freeze 호출 전에 top-level에 채워진다."""
    return [
        r.get("last_date") if f == "date" else r.get(f)
        for f in HIST_FIELDS
    ]


def freeze_signal_hist(results, prev_rows, mkt=None, market_events=None, market_events_ok=False, vxn_series=None):
    """
    공개된 종가 스냅샷을 append-only로 고정한다.

    - 이미 존재하는 과거 ticker+date hist는 재계산값으로 덮지 않는다.
    - 같은 last_date가 이미 history/{us|kr}/YYYY-MM-DD.json에 있으면
      top-level 현재 카드 입력값도 그 최초 스냅샷으로 복원한다.
    - 기존 positional hist에 빠져 있던 열(atr_pct·시장 입력)은 Yahoo 재계산값이 아니라
      immutable 일자별 history snapshot에서 우선 보강하고, 없으면 그 날짜의
      QQQ hist 값으로 한 번만 채운 뒤 그대로 고정한다. 이미 값이 있으면 건드리지 않는다.
    - 새 거래일만 오늘 계산값을 1회 append한다.
    """
    idx = {k:i for i,k in enumerate(HIST_FIELDS)}
    date_i = idx["date"]
    qmap = market_hist_map(mkt)
    emap = market_event_map(market_events)
    vmap = vxn_series or {}
    snap_cache = {}

    def day_snapshot(ticker, day):
        if not ticker or not day:
            return None
        region = "kr" if is_kr_ticker(ticker) else "us"
        key = (region, day)
        if key not in snap_cache:
            snap_cache[key] = frozen_day_rows(region, day)
        return snap_cache[key].get(ticker)

    backfilled = {k: 0 for k in HIST_BACKFILL_FIELDS}

    def backfill(h, tk, d):
        """빈 칸만 채운다. 채우는 순서는 '고정된 것 → 덜 고정된 것' 순.
           1) 그날 확정된 immutable 일자별 snapshot
           2) 이번 실행의 QQQ 일자별 hist (최초 1회만, 이후 실행에서는 이미 값이 있어 건드리지 않음)
           이미 값이 있으면 어느 경우에도 덮지 않는다."""
        # 패딩은 backfill이 실제로 쓰는 마지막 칸(market_events)까지만 한다.
        # HIST_FIELDS 전체 길이로 늘리면 확장 필드가 붙을 때마다 모든
        # 옛 행의 배열 길이가 바뀌어 append-only 검사가 '변조'로 판정한다
        # (2026-08-16 실제 실패: GDXU 2026-07-06 — 33칸 행이 35칸으로 패딩됨).
        # 옛 행은 바이트 단위로 동일하게 유지하고, 확장 필드는 새 거래일 행에만 존재한다.
        pad_i = max(idx[f] for f in HIST_BACKFILL_FIELDS)
        while len(h) <= pad_i:
            h.append(None)
        snap = None
        for f in HIST_BACKFILL_FIELDS:
            i = idx[f]
            if h[i] is not None:
                continue
            if snap is None:
                snap = day_snapshot(tk, d) or {}
            if snap.get(f) is not None:
                h[i] = snap.get(f)
                backfilled[f] += 1
        # snapshot에도 없던 시장 입력만 그날 QQQ 값으로 채우고 이후 영구 고정한다.
        ilv, iwk, irt = idx["market_level"], idx["market_weak"], idx["market_ret20"]
        if h[ilv] is None or h[irt] is None:
            q = us_value_before(qmap, d) if is_kr_ticker(tk or "") else qmap.get(str(d))
            if q:
                lv, wk, rt = market_inputs_for(tk, q[0], q[1])
                if h[ilv] is None: h[ilv] = lv;  backfilled["market_level"] += 1
                if h[iwk] is None: h[iwk] = wk;  backfilled["market_weak"] += 1
                if h[irt] is None: h[irt] = rt;  backfilled["market_ret20"] += 1
        # 시장 이벤트는 점수 입력이 아니라 표시용 메타데이터다.
        # 경제캘린더 조회가 정상 완료된 실행에서만 빈 배열까지 고정해, 조회 실패를 '이벤트 없음'으로 오인하지 않는다.
        iev = idx.get("market_events")
        if iev is not None and h[iev] is None and market_events_ok:
            h[iev] = emap.get(str(d), [])
            backfilled["market_events"] += 1
        # 그날의 VXN. attach_historical_market()가 채운 값은 여기서 prev 원장으로
        # 되돌리며 사라지므로(2026-09-02 배포 #286: 미국 80종목 전부 None) 같은 시계열로
        # 여기서도 한 번 채운다. 값이 있으면 건드리지 않는다.
        ivx = idx.get("market_vxn")
        if ivx is not None and h[ivx] is None:
            v = us_value_before(vmap, d) if is_kr_ticker(tk or "") else vmap.get(str(d))
            if v is not None:
                h[ivx] = v
                backfilled["market_vxn"] += 1
        return h

    frozen_count = 0
    appended_count = 0
    restored_current = 0
    gap_filled = 0
    snap_seeded = 0
    restored_from_hist = 0

    for r in results:
        tk = r.get("ticker")
        last_date = str(r.get("last_date") or "")
        prev = (prev_rows or {}).get(tk) or {}

        # 수동 재촬영 때는 기존 "오늘" snapshot으로 top-level 값을 되돌리지 않는다.
        # 방금 수집한 값을 그대로 사용해 당일 snapshot/hist를 새로 확정한다.
        fixed_today = None if FORCE_RESNAP else day_snapshot(tk, last_date)
        if fixed_today:
            for k in SNAPSHOT_FIELDS:
                if k in ("ticker", "last_date"):
                    continue
                if k in fixed_today:
                    r[k] = fixed_today.get(k)
                else:
                    # 확장 필드(low_52w 등)가 옛 snapshot에 없으면 top-level도 비운다.
                    # 이미 고정된 날의 카드는 원장과 완전히 일치해야 하고,
                    # 새 필드는 다음 '새 거래일'부터 쌓인다.
                    r[k] = None
            restored_current += 1
        elif not FORCE_RESNAP and last_date:
            # 일자별 snapshot 커밋이 실패했더라도 signals.json의 기존 hist는
            # 사용자가 이미 본 최초 frozen 원장이다. 같은 거래일을 다시 받았을 때
            # Yahoo 사후 정정값으로 카드만 바뀌지 않도록 top-level을 원장으로 복원한다.
            frozen_rows = [h for h in (prev.get("hist") or [])
                           if isinstance(h, list) and len(h) > date_i and h[date_i]]
            frozen_rows.sort(key=lambda h: str(h[date_i]))
            pos = next((i for i,h in enumerate(frozen_rows) if str(h[date_i]) == last_date), None)
            if pos is not None:
                today_h = frozen_rows[pos]
                for f, i in idx.items():
                    if f == "date":
                        continue
                    # 고정 행이 짧으면(확장 전 행) 그 필드는 top-level도 비운다 —
                    # 위 snapshot 복원과 같은 이유. 안 비우면 top/hist 불일치로
                    # validate_signals.py가 막는다 (2026-08-16 실제 실패 사례: KO low_52w).
                    r[f] = today_h[i] if i < len(today_h) else None
                if pos > 0:
                    prev_h = frozen_rows[pos-1]
                    for dst, src in (("prev_change_1d","change_1d"), ("prev_vol_ratio","vol_ratio"),
                                     ("prev_macd_hist","macd_hist"), ("prev_price","price"),
                                     ("prev_ma5","ma5"), ("prev_ma20","ma20")):
                        i = idx[src]
                        r[dst] = prev_h[i] if i < len(prev_h) else None
                restored_current += 1
                restored_from_hist += 1

        old_hist = []
        seen = set()
        for h0 in (prev.get("hist") or []):
            if not isinstance(h0, list) or len(h0) <= date_i:
                continue
            h = list(h0)
            d = str(h[date_i] or "")
            if not d or d in seen:
                continue
            active_market = (
                RUN_SCOPE == "all" or
                (RUN_SCOPE == "kr" and is_kr_ticker(tk)) or
                (RUN_SCOPE == "us" and not is_kr_ticker(tk))
            )
            # 수동 재촬영 시 현재 갱신 범위의 당일 기존 행만 버린다.
            # 반대 시장 carry 행은 절대 건드리지 않는다.
            if FORCE_RESNAP and active_market and last_date and d == last_date:
                continue
            old_hist.append(backfill(h, tk, d))
            seen.add(d)

        if old_hist:
            frozen_count += len(old_hist)

        # 신규 종목은 직전 signals.json에 frozen hist가 없으므로 analyze()가 계산한
        # 과거 행으로 최대 9일을 먼저 채운다. 오늘 행은 아래에서 반드시 top-level 값으로 만든다.
        # 이미 오늘 한 줄만 저장된 신규 종목도 immutable 일자 snapshot에 티커가 없으면 1회 복구한다.
        # 아직 원장에 한 줄뿐인 종목은 analyze()가 계산한 과거 행으로 앞을 채운다.
        # 예전에는 '그날 snapshot에 티커가 없을 때'만 허용했는데, SKHY처럼 합류 첫날
        # snapshot에 이미 실린 종목은 영원히 1행에 묶여 신호 흐름이 안 그려졌다.
        # 아래 seed 루프가 이미 frozen된 날짜(seen)와 오늘(last_date)을 건드리지 않으므로,
        # 여기서 푸는 것은 '한 번도 기록된 적 없는 그 이전 날짜'뿐이다 — 원장 변조가 아니다.
        bootstrap_hist = (not prev or len(old_hist) <= 1)
        if bootstrap_hist:
            seed=[]
            seed_seen=set()
            for h0 in (r.get("hist") or []):
                if not isinstance(h0,list) or len(h0)<=date_i:
                    continue
                h=list(h0)
                d=str(h[date_i] or "")
                # 오늘 값은 analyze() 재계산값이 아니라 실제 카드 top-level 값으로 고정한다.
                if not d or d == last_date or d in seen or d in seed_seen:
                    continue
                seed.append(backfill(h, tk, d)); seed_seen.add(d)
            old_hist=(seed + old_hist)[-HIST_DAYS:]
            seen.update(seed_seen)

        # 오늘 hist는 analyze()가 따로 계산한 snap(-1)을 믿지 않고,
        # 화면 카드에 쓰는 top-level current row를 그대로 직렬화해서 넣는다.
        # 사용자가 실제로 본 신호와 그날 frozen hist가 갈라지지 않게 하기 위한 것이다.
        # 과거 행은 건드리지 않는다 — 여기서 만드는 건 오늘 한 줄뿐이다.
        current_hist_row = hist_row_from_current(r) if last_date else None

        if last_date and last_date not in seen and current_hist_row is not None:
            old_hist.append(current_hist_row)
            seen.add(last_date)
            appended_count += 1

        # 창이 아직 HIST_DAYS에 못 미치면 '한 번도 hist에 남지 않은 과거 날짜'를 채운다.
        # 이미 있는 행은 절대 건드리지 않으므로 고정 원칙은 그대로다.
        # (HIST_DAYS를 올린 직후 창이 즉시 넓어지게 하는 장치다)
        # 2026-10-16 30→60일 확장: 그날의 immutable 일자별 snapshot이 있으면 그것을
        # 그대로 hist 행으로 만든다(그날 카드 top-level = 그날 append된 hist 행과 같은 출처).
        # snapshot이 없는 30일 밖 날짜는 야후 재계산밖에 없으므로 채우지 않고
        # 원장이 하루씩 자라서 창을 채우게 둔다.
        # 재계산 보충은 '그 종목 원장이 시작되기 전, 최근 30거래일 안쪽'에만 허용한다
        # — 편입 직후 종목의 앞 구간을 예전처럼 그리기 위해서다. 원장 중간의 빈 날
        # (예: 미국 9/30~10/2, 자동 갱신 누락)은 그날 본 값이 없으므로 비워 둔다.
        if len(old_hist) < HIST_DAYS:
            calc_days = [str(h0[date_i] or "") for h0 in (r.get("hist") or [])
                         if isinstance(h0, list) and len(h0) > date_i]
            recalc_from = calc_days[-30] if len(calc_days) >= 30 else ""
            first_frozen = min((str(h[date_i]) for h in old_hist if h[date_i]), default="9999")
            for h0 in (r.get("hist") or []):
                if not isinstance(h0, list) or len(h0) <= date_i:
                    continue
                d = str(h0[date_i] or "")
                if not d or d in seen or (last_date and d > last_date):
                    continue
                snap = day_snapshot(tk, d)
                if snap:
                    old_hist.append(backfill(hist_row_from_current(snap), tk, d))
                    snap_seeded += 1
                elif bootstrap_hist or recalc_from <= d < first_frozen:
                    old_hist.append(backfill(list(h0), tk, d))
                else:
                    continue
                seen.add(d)
                gap_filled += 1

        old_hist.sort(key=lambda h: str(h[date_i] or ""))
        r["hist"] = old_hist[-HIST_DAYS:]

    bf = " · ".join(f"{k} {v}행" for k, v in backfilled.items() if v)
    print(
        f"hist 고정: 기존 {frozen_count}행 유지 · 새 거래일 {appended_count}행 추가 · "
        f"과거 빈칸 보충 {gap_filled}행(일자 snapshot {snap_seeded}행) · 현재카드 frozen 복원 {restored_current}종목"
        + (f"(hist fallback {restored_from_hist}종목)" if restored_from_hist else "")
        + (f" · 보강 {bf}" if bf else " · 보강 없음")
    )


def attach_historical_rs20(results, mkt):
    """각 과거 날짜의 종목 ret20에서 같은 날짜 QQQ ret20을 빼 rs20을 채운다.

    이미 값이 있는 행은 건드리지 않는다. rs20은 그 날짜의 시장 대비 상대강도라
    나중에 QQQ가 재계산됐다고 과거 값을 다시 쓰면 과거 신호가 바뀐다.
    """
    qmap = market_hist_map(mkt)
    if not qmap: return
    idx={k:i for i,k in enumerate(HIST_FIELDS)}
    idate, iret, irs = idx.get("date"), idx.get("ret20"), idx.get("rs20")
    if None in (idate,iret,irs): return
    for r in results:
        for h in r.get("hist") or []:
            if len(h) <= max(idate,iret,irs): continue
            if h[irs] is not None: continue          # 이미 고정된 값은 유지
            rr = h[iret]; qr = (qmap.get(str(h[idate])) or (None, None))[1]
            if rr is not None and qr is not None:
                h[irs] = safe(float(rr)-float(qr))


def sync_market_vxn_from_hist(results):
    """top 행의 market_vxn을 last_date와 같은 hist 행 값으로 맞춘다(원장이 진실)."""
    idx = {k: i for i, k in enumerate(HIST_FIELDS)}
    idate, ivx = idx["date"], idx["market_vxn"]
    for r in results:
        day = str(r.get("last_date") or "")
        for h in reversed(r.get("hist") or []):
            if isinstance(h, list) and len(h) > ivx and str(h[idate]) == day:
                r["market_vxn"] = h[ivx]
                break


def attach_historical_market(results, mkt, vxn_series=None):
    """각 hist 행에 '그 날짜의' 시장 입력을 붙인다. 이미 있으면 덮지 않는다.

    이 값이 행 안에 없으면 화면이 매번 최신 QQQ 계산으로 과거를 다시 채점하게 되고,
    산식을 하나도 안 건드렸는데 어제 신호 등급이 오늘 바뀌는 일이 생긴다.
    """
    qmap = market_hist_map(mkt)
    vmap = vxn_series or {}
    idx={k:i for i,k in enumerate(HIST_FIELDS)}
    idate = idx["date"]; ilv = idx["market_level"]; iwk = idx["market_weak"]; irt = idx["market_ret20"]
    ivx = idx["market_vxn"]
    need = max(idate, ilv, iwk, irt, ivx)
    for r in results:
        tk = r.get("ticker")
        for h in r.get("hist") or []:
            while len(h) <= need: h.append(None)
            # VXN은 뒤늦게 추가된 열이라 국면이 이미 고정된 옛 행에도 채워야 한다.
            # 값이 있으면 절대 덮지 않는다(append-only) — 없을 때만 한 번 채운다.
            kr = is_kr_ticker(tk or "")
            if h[ivx] is None:
                # 국장 행은 그 날짜 전 마지막 미국 거래일 값(같은 날짜 값은 국장 마감 뒤에 나온다 — us_value_before)
                v = us_value_before(vmap, h[idate]) if kr else vmap.get(str(h[idate]))
                if v is not None: h[ivx] = v
            if h[ilv] is not None and h[irt] is not None: continue   # 이미 고정됨
            q = us_value_before(qmap, h[idate]) if kr else qmap.get(str(h[idate]))
            if not q: continue
            lv, wk, rt = market_inputs_for(tk, q[0], q[1])
            if h[ilv] is None: h[ilv] = lv
            if h[iwk] is None: h[iwk] = wk
            if h[irt] is None: h[irt] = rt

# ── 🇭🇰 홍콩 따로 보기 ──────────────────────────────────────────────
# 2026-12-07 사용자 요청: "호라이즌 로보틱스 홍콩 섹터만 따로 추가 · 다른 데에는 영향 안 가게 별도로 확인할 수 있게".
# WATCHLIST가 아니다 — 랭킹·다중신호·원장(hist·history/)·검증(validate_signals)·시장 판정 어디에도 넣지 않는다.
# 공개 payload의 hk_cards에만 싣고, 화면은 테마 탭 '홍콩 따로 보기' 칸에서만 보여 준다(index.html hkStocks()).
# 장중 봉은 drop_unclosed()가 홍콩 시간 기준으로 잘라 확정 종가만 남긴다.
# 받기에 실패하면 직전 payload 값을 그대로 넘기고, 실행은 절대 멈추지 않는다.
# 같은 날 사용자 요청 "화홍 반도체도 넣어줘" → 1347.HK(화홍반도체, 홍콩 상장분)를 같은 칸에 추가.
# 같은 날 사용자 요청 "홍콩장에 smic 중국 국제 반도체 추가해줘" → 0981.HK(SMIC 中芯国际, 홍콩 상장분)를 같은 칸에 추가.
#   야후 확인 lab-quick run 47802472813: 일봉 5,615개(2004~), HKD, 최근 1년 분할·배당 없음, 52주 고점 HK$93.0(5/26)은 실제 거래가.
# 2026-12-08 사용자 요청 "홍콩장에 센스타임 추가해줘" → 0020.HK(SenseTime 商汤, 홍콩 상장 W주)를 같은 칸에 추가.
#   야후 확인 lab-quick run 47987968128: 일봉 1,214개(2021-12-30 상장~), HKD, 최근 1년 분할·배당 없음,
#   하루 최대 변동 12.0%(7/8), 거래량 0인 날 3일 = 홍콩 반일장(2025-12-24·12-31·2026-02-16) — 기존 세 종목과 같은 날짜·같은 야후 표기(run 47988849959).
HK_WATCH = {"9660.HK": "호라이즌 로보틱스", "1347.HK": "화홍반도체", "0981.HK": "SMIC(중신궈지)",
            "0020.HK": "센스타임"}

def build_hk_cards(prev_payload):
    prev = {c.get("ticker"): c for c in ((prev_payload or {}).get("hk_cards") or []) if isinstance(c, dict)}
    out = []
    for tk, nm in HK_WATCH.items():
        card = None
        try:
            row = analyze(tk, nm, "홍콩")
            card = {k: v for k, v in row.items() if not str(k).startswith("_")}   # _ohlc_full 등 내부 필드 제외
            card["currency"] = "HKD"
            print(f"홍콩 따로 보기: {tk} {card.get('last_date')} 종가 · 랭킹·원장 제외")
        except Exception as e:
            card = prev.get(tk)
            print(f"홍콩 따로 보기 수집 실패(무시 · 직전 값 {'유지' if card else '없음'}): {tk} — {e}")
        if card:
            out.append(card)
    return out

def prepare_qqq_card(row, market_events, market_events_ok):
    """QQQ를 일반 evaluate() 입력 모양으로 만들되 자기 자신에 QQQ 시장필터는 적용하지 않는다. 랭킹에는 넣지 않는다."""
    if not row:
        return None
    emap = market_event_map(market_events)
    row["market_level"] = "neutral"
    row["market_weak"] = False
    row["market_ret20"] = row.get("ret20")
    row["rs20"] = 0.0 if row.get("ret20") is not None else None
    if market_events_ok:
        row["market_events"] = emap.get(str(row.get("last_date") or ""), [])
    else:
        row["market_events"] = row.get("market_events") or []

    idx = {k:i for i,k in enumerate(HIST_FIELDS)}
    last_i = len(HIST_FIELDS)-1
    for h in row.get("hist") or []:
        while len(h) <= last_i:
            h.append(None)
        d = str(h[idx["date"]] or "")
        rt = h[idx["ret20"]]
        h[idx["rs20"]] = 0.0 if rt is not None else None
        h[idx["market_level"]] = "neutral"
        h[idx["market_weak"]] = False
        h[idx["market_ret20"]] = rt
        if market_events_ok:
            h[idx["market_events"]] = emap.get(d, [])
    return row


def main():
    prev_rows, prev_payload = load_previous()
    print(f"실행 범위: {RUN_SCOPE} · 직전 데이터 {len(prev_rows)}종목 보유")

    # QQQ 시장 국면은 어느 실행이든 새로 본다 (요청 1건)
    mkt = market_state(MARKET_TICKER)
    mkt_level = mkt["level"]
    print(f"시장({MARKET_TICKER}) 국면: {mkt_level} — {mkt['detail']}")

    # 한국장 실행에서도 미국 가격은 유지하되 실적 일정만 다시 조회해 장 시작 전 변경을 잡는다.
    all_tickers = [tk for items in WATCHLIST.values() for tk in items]
    now_kst = datetime.now(_KST)
    earnings_map, market_events, calendar_status = fetch_event_calendars(now_kst, all_tickers)
    kr_earn, kr_earn_failed = {}, None
    try:
        kr_earn, kr_earn_failed, calendar_status["kr"] = fetch_kr_earnings(now_kst, all_tickers)
        earnings_map.update(kr_earn)
    except Exception as e:
        print("국장 실적 예정일 조회 실패(무시 · 직전 값 유지):", type(e).__name__, e)
    event_map_now = market_event_map(market_events)
    market_events_ok = bool((calendar_status or {}).get("economic_events_ok"))

    # QQQ는 시장 기준 미니카드 전용. 일반 종목과 같은 기술입력을 계산하지만 랭킹 유니버스에는 넣지 않는다.
    # 자기 자신에게 QQQ 시장필터/상대강도 보정을 다시 먹이지 않도록 neutral·rs20=0으로 고정한다.
    qqq_card = None
    try:
        qqq_card = prepare_qqq_card(analyze(MARKET_TICKER, "나스닥100 ETF", "시장 기준"), market_events, market_events_ok)
        print(f"QQQ 기준카드: {qqq_card.get('last_date')} 종가 · 랭킹 제외")
    except Exception as e:
        print("QQQ 기준카드 생성 실패:", e)

    # 오래된 응답을 정상 갱신으로 배포하지 않는다. 실패 시 워크플로우가 재시도한다.
    if RUN_SCOPE in ("us", "all"):
        expected_us = latest_closed_us_session()
        actual_us = str((qqq_card or {}).get("last_date") or "")
        if actual_us < expected_us:
            raise RuntimeError(f"미국 종가 지연: QQQ {actual_us or '없음'}, 필요 {expected_us}")
        if str(mkt.get('last_date') or '') != actual_us:
            raise RuntimeError(f"미국 시장 국면/QQQ 날짜 불일치: {mkt.get('last_date')} / {actual_us}")

    # ── 야후 잘린 이력 대응 ────────────────────────────────────────────────
    # 야후는 가끔 전 종목에 대해 며칠 전까지의 이력만 준다(2026-08-18 05:41 UTC 사례:
    # 8/17이 아니라 8/14, 국장은 18봉). 그대로 받으면 카드 종가 날짜가 과거로 되돌아가
    # 이미 고정된 그날 snapshot과 어긋난다.
    #
    # 여기서 실행을 세우면 관심종목 정리 같은 야후와 무관한 변경까지 같이 막히고,
    # 재시도해도 야후가 낫기 전에는 계속 죽는다. 그래서 **중단하지 않고**
    # 직전 시장카드를 그대로 유지한 채 계속 간다. 가격은 안 바뀌지만 원장이 역행하지
    # 않고, WATCHLIST 변경은 정상 반영된다.
    stale_feed = False
    prev_qqq = str(((prev_payload or {}).get("qqq_card") or {}).get("last_date") or "")
    now_qqq = str((qqq_card or {}).get("last_date") or "")
    if prev_qqq and now_qqq and now_qqq < prev_qqq:
        stale_feed = True
        qqq_card = (prev_payload or {}).get("qqq_card")
        mkt = (prev_payload or {}).get("market") or mkt
        mkt_level = (mkt or {}).get("level", mkt_level)
        print(f"⚠ 야후 이력 역행: QQQ가 {now_qqq} — 직전 {prev_qqq}보다 과거다. "
              f"직전 시장카드({prev_qqq})를 유지하고 전 종목도 직전 값으로 간다. "
              f"가격은 이번 실행에서 갱신되지 않는다.")

    market_extra = {}
    try:
        market_extra = fetch_market_extra()
        congress_holdings = fetch_congress_holdings(date.today().isoformat())
    except Exception as e:
        print("보조 지표 수집 실패:", e)
    # fetch_market_extra()가 VXN 이력을 잠깐 붙여 주지만, 공개 payload에는
    # 오늘/전일 값만 남긴다. 과거값은 QQQ 전용 신호 원장에 날짜별로 고정한다.
    vxn_history = []
    if isinstance(market_extra.get("vxn"), dict):
        vxn_history = market_extra["vxn"].pop("hist", []) or []
    vxn_series = ((market_extra.get("vxn") or {}).get("series") or {})

    # SPY 보조 시장카드 — 나스닥(QQQ)만으로는 시장 전반을 못 본다는 지적에 따라 추가.
    # 국면 판정에는 아직 쓰지 않는다(판정은 여전히 QQQ 기준). 데이터를 쌓아
    # QQQ·SPY 겸용 국면이 나은지 tools/qqq-lab.js 방식으로 비교한 뒤 결정한다.
    spy_card = None
    try:
        spy_card = prepare_qqq_card(analyze("SPY", "S&P500 ETF", "시장 기준"), market_events, market_events_ok)
        print(f"SPY 보조카드: {spy_card.get('last_date')} 종가 · 랭킹 제외")
    except Exception as e:
        print("SPY 보조카드 생성 실패:", e)
    if RUN_SCOPE in ('us', 'all') and str((spy_card or {}).get('last_date') or '') < expected_us:
        raise RuntimeError(f"미국 종가 지연: SPY {(spy_card or {}).get('last_date')}, 필요 {expected_us}")
    try:
        hk_cards = build_hk_cards(prev_payload)   # 🇭🇰 표시 전용 — 실패해도 실행을 멈추지 않는다
    except Exception as e:
        print("홍콩 따로 보기 전체 실패(무시):", e)
        hk_cards = list((prev_payload or {}).get("hk_cards") or [])
    if stale_feed:
        spy_card = (prev_payload or {}).get("spy_card") or spy_card

    # 조회 실패/누락 시 직전 이벤트를 보조적으로 유지한다.
    prev_earn = {r.get("ticker"): r.get("earnings") for r in (prev_payload or {}).get("stocks", []) if r.get("earnings")}
    for tk, ev in prev_earn.items():
        if tk not in earnings_map and ev:
            # 국장은 조회 자체가 실패한 종목만 직전 값을 쓴다. 정상 응답인데 날짜가 없으면 '자료 없음'이다.
            if ev.get("market") == "KR" and (kr_earn_failed is not None and tk not in kr_earn_failed
                                              or (ev.get("release_session") or "") < now_kst.strftime("%Y-%m-%d")): continue
            earnings_map[tk]=ev

    results, failed, carried, fetch_carried = [], [], 0, []
    for cat, items in WATCHLIST.items():
        for tk, nm in items.items():
            is_kr = is_kr_ticker(tk)

            # 스코프 밖 종목은 건드리지 않고 직전 값을 그대로 넘긴다.
            # kr 실행: 미국 carry / us 실행: 한국 carry / all 실행: 전 종목 재수집
            if (RUN_SCOPE == "kr" and not is_kr) or (RUN_SCOPE == "us" and is_kr):
                if tk in prev_rows:
                    kept = dict(prev_rows[tk])
                    kept["name"], kept["category"] = nm, cat  # 가격은 유지, 메타데이터는 현재 WATCHLIST에 맞춘다.
                    results.append(kept); carried += 1; print("KEEP", tk)
                else:
                    failed.append(f"{tk} ({nm}) — 직전 데이터 없음")
                continue

            # 미국 시장 피드가 과거로 돌아간 실행에서는 미국 종목을 새로 받지 않는다.
            # 일부만 최신이면 그 행의 시장 입력(market_level)이 다른 날 값으로 섞인다.
            #
            # 한국 종목은 여기서 제외한다 — histRow()가 국장 행의 market_level을 항상
            # neutral로 고정하므로 QQQ가 며칠 전 값이어도 국장 판정은 오염되지 않는다.
            # 이걸 안 갈라 뒀더니 미국 쪽 야후 문제 하나로 국장 종가까지 며칠씩
            # 멈춰 있었다(2026-08-18: kr 스코프 실행인데 전 종목 carry).
            if stale_feed and not is_kr and tk in prev_rows:
                kept = dict(prev_rows[tk])
                kept["name"], kept["category"] = nm, cat
                kept["data_status"] = "carried_stale_feed"
                kept["data_status_message"] = f"야후 이력 역행 — 직전 값 유지 ({prev_qqq})"
                # 원장이 1~2행뿐인 신규 종목만 지난 날짜를 보충한다(현재 행은 그대로).
                kept = seed_past_hist(kept, tk, nm, cat, HIST_FIELDS.index("date"))
                results.append(kept); carried += 1
                continue

            try:
                row = analyze(tk, nm, cat)
                # ── 시간 역행 차단 ────────────────────────────────────────
                # 야후는 가끔 잘린 이력을 준다(2026-08-18 05:41 UTC 사례: 전 종목이
                # 8/17이 아니라 8/14로 돌아오고 국장은 18봉만 왔다). 그대로 받으면
                # 카드의 종가 날짜가 **과거로 되돌아가고**, 이미 고정된 그날 snapshot과
                # 어긋나 검증이 엉뚱한 필드명(prev_change_1d)으로 실패한다.
                # 원장은 앞으로만 간다 — 뒤로 가는 응답은 데이터 오류로 보고 직전 값을 지킨다.
                prev_day = str((prev_rows.get(tk) or {}).get("last_date") or "")
                new_day = str(row.get("last_date") or "")
                if prev_day and new_day and new_day < prev_day:
                    raise ValueError(f"야후 이력 역행 ({new_day} < 직전 {prev_day}) — 직전 값 유지")
                # 시장 필터: 미국 종목이고 QQQ가 약세면 표시 (대시보드가 -0.5 반영)
                # 이 값은 오늘 hist 행에도 그대로 실려 그날의 시장 입력으로 고정된다.
                lv, wk, rt = market_inputs_for(tk, mkt_level, mkt.get("ret20") if isinstance(mkt, dict) else None)
                if is_kr:   # 국장 행은 그 날짜 전 마지막 미국 거래일의 QQQ 20일 수익률(미래 참조 방지 — us_value_before)
                    q_kr = us_value_before(market_hist_map(mkt), new_day)
                    rt = q_kr[1] if q_kr else None
                row["market_level"] = lv
                row["market_weak"] = wk
                row["market_ret20"] = rt
                # 그날의 VXN — v12 공포 구간 가점의 입력. hist 행에는 attach_historical_market()가
                # 같은 시계열로 채우므로 출처가 하나다(야후 소급 수정에도 hist가 기준).
                # 국장 행은 그 날짜 전 마지막 미국 거래일 값(국장 마감 15:30 KST에 알 수 있던 값).
                row["market_vxn"] = us_value_before(vxn_series, new_day) if is_kr else vxn_series.get(new_day)
                results.append(row); print("OK", tk)
            except Exception as e:
                # 실패해도 대시보드에서 사라지지 않게 직전 값을 유지한다
                if tk in prev_rows:
                    kept = dict(prev_rows[tk])
                    kept["name"], kept["category"] = nm, cat
                    kept["data_status"] = "carried_after_fetch_error"
                    kept["data_status_message"] = str(e)
                    kept = seed_past_hist(kept, tk, nm, cat, HIST_FIELDS.index("date"))
                    results.append(kept); carried += 1
                    fetch_carried.append(tk)
                    print("SKIP→KEEP", tk, e)
                else:
                    failed.append(f"{tk} ({nm}) — {e}"); print("SKIP", tk, e)
    # 원장 연속성 관문(2026-12-24): 원장에 이미 기록된 거래일의 봉이 응답에 없으면 그 행을 확정하지 않는다.
    # bar_gap_postpass()가 _bar_gaps를 지우기 전에 본다.
    gate = ledger_continuity_gate(results, prev_rows, RUN_SCOPE)
    incomplete_ok = set()
    for i, r in enumerate(results):
        tk_c = r.get("ticker")
        if tk_c in gate["carry"] and tk_c in prev_rows:
            kept = dict(prev_rows[tk_c])
            kept["name"], kept["category"] = r.get("name"), r.get("category")
            kept["data_status"] = "carried_incomplete_bars"
            kept["data_status_message"] = (f"야후 일봉 누락({', '.join(gate['carry'][tk_c])}) — "
                                           f"{kept.get('last_date')} 값 유지")
            results[i] = kept; carried += 1
            fetch_carried.append(tk_c); incomplete_ok.add(tk_c)
            print(f"::warning::일봉 누락으로 직전 확정값 유지: {tk_c} — 원장에 있는 "
                  f"{', '.join(gate['carry'][tk_c])} 봉이 응답에 없음")
    for w in gate["warn"]:
        print("::warning::" + w)
    if gate["abort"]:
        for a in gate["abort"]:
            print("::error::" + a)
        raise RuntimeError("원장에 쓰지 않음 — " + " / ".join(gate["abort"]))
    # 중간 봉 누락(감사 E2): 재수집해도 최근 봉이 빠진 종목은 값을 멈추지 않고 누락 날짜만 남긴다(위 GAP_* 설명).
    for tk_gap, gap_days in bar_gap_postpass(results):
        for r in results:
            if r.get("ticker") == tk_gap:
                r["bar_gaps"] = gap_days[-5:]
        print("GAP→NOTE", tk_gap, gap_days[-3:])
    # 현재 카드에도 그 종가 날짜의 시장 이벤트를 붙인다. 경고 표시 전용이며 점수에는 사용하지 않는다.
    if market_events_ok:
        for r in results:
            r["market_events"] = event_map_now.get(str(r.get("last_date") or ""), [])

    # 실적 보류 판정은 가격 수집이 끝난 뒤 한 번만 적용한다.
    attach_earnings_holds(results, earnings_map, now_kst)
    if RUN_SCOPE in ("us", "all"):
        outdated = [r["ticker"] for r in results if not is_kr_ticker(r["ticker"])
                    and str(r.get("last_date") or "") < expected_us]
        # 숨은 입력(의회 거래 ETF)은 화면·등급·순위에 안 나오고 테마 예측 입력으로만 쓴다.
        # 이 셋은 거래가 얇아 야후가 종가를 늦게 올리는 날이 있는데, 그것 하나로 미국 전체
        # 갱신이 멈췄다 — 2026-10-16 KST 08:15·08:40 두 번 연속 'MAGA 미갱신'으로 실패하고
        # 사이트가 15:04까지 전날 화면에 머물렀다(사용자 지적 "미장 새로고침이 안 됐다").
        # 이 셋만 늦은 경우에는 직전 날짜 그대로 두고(원장은 날짜가 같으면 덧붙지 않는다)
        # 상태 표시만 남긴 채 진행한다. 화면에 나오는 종목이 하나라도 늦으면 지금처럼 멈춘다.
        lagging_ok = [t for t in outdated if t in CONGRESS_ETFS]
        outdated = [t for t in outdated if t not in CONGRESS_ETFS and t not in incomplete_ok]
        # 다른 carry 경로(carried_stale_feed 등)와 같게 직전 signals.json 행을 통째로 쓴다
        # — 야후가 다시 계산한 어제 행이 아니라 사용자가 이미 본 고정 행이다.
        for i, r in enumerate(results):
            if r["ticker"] in lagging_ok and r["ticker"] in prev_rows:
                kept = dict(prev_rows[r["ticker"]])
                kept["name"], kept["category"] = r.get("name"), r.get("category")
                kept["data_status"] = "carried_late_feed"
                kept["data_status_message"] = f"야후 종가 지연 — {kept.get('last_date')} 값 유지 (숨은 입력이라 갱신을 막지 않음)"
                results[i] = kept
        if lagging_ok:
            print(f"::warning::숨은 입력 종가 지연, 직전 값 유지하고 진행: {', '.join(lagging_ok)}")
        if outdated:
            raise RuntimeError(f"미국 종가 미갱신 ({expected_us} 필요): {', '.join(outdated)}")
    if RUN_SCOPE in ("kr", "all"):
        # 2026-11-03 국장 행 유실 재발 방지: 미장과 같은 기준으로 '최신 확정 거래일'이 안 들어왔으면
        # 성공으로 끝내지 않는다. 실패해야 16:30·16:50 KST 재시도가 한 번 더 돌린다.
        # (예전에는 OHLC 빈 행이 조용히 지워지고 '새 거래일 0행'으로 성공 처리됐다)
        expected_kr = latest_closed_kr_session()
        outdated_kr = [r["ticker"] for r in results if is_kr_ticker(r["ticker"])
                       and str(r.get("last_date") or "") < expected_kr and r["ticker"] not in incomplete_ok]
        if outdated_kr:
            raise RuntimeError(f"국장 종가 미갱신 ({expected_kr} 필요): {', '.join(outdated_kr)}")
        # 16:10 첫 갱신 안전장치: 그날 종가가 15:30 공식 종가로 확인될 때만 저장한다.
        unconfirmed = kr_official_close_gate(results, expected_kr)
        if unconfirmed:
            raise RuntimeError(f"국장 공식 종가 미확정 ({expected_kr}) — 원장에 쓰지 않음: {'; '.join(unconfirmed)}")

    # 신뢰도 검증의 실적 제외일도 과거 기록처럼 append-only로 고정한다.
    freeze_validation_earnings_dates(results, prev_rows)
    print(f"수집 {len(results)}종목 (직전 값 유지 {carried}건) · 실패 {len(failed)}건 · 실적보류 {sum(1 for r in results if r.get('earnings_hold'))}건")

    # ── 섹터별 평균 등락률 (핫/약세 섹터 표시용) ──
    sector_moves = {}
    for r in results:
        c = r.get("category") or "기타"
        v = r.get("change_1d")
        if v is None: continue
        sector_moves.setdefault(c, []).append(v)
    sectors = [{"name": k, "avg_change": safe(sum(v)/len(v)), "count": len(v)}
               for k, v in sector_moves.items() if v]
    sectors.sort(key=lambda x: (x["avg_change"] if x["avg_change"] is not None else -999), reverse=True)

    # 상대강도(20일): 종목 20일 수익률 - QQQ 20일 수익률. 미너비니식 RS의 단순 근사치.
    mret20 = None
    try:
        mret20 = mkt.get("ret20") if isinstance(mkt, dict) else None
    except Exception:
        mret20 = None
    for _s in results:
        if _s.get("ret20") is not None and mret20 is not None:
            _s["rs20"] = round(float(_s["ret20"]) - float(mret20), 2)
        else:
            _s["rs20"] = None
    attach_historical_rs20(results, mkt)
    # 각 hist 행에 '그 날짜의' 시장 입력을 붙인다. 이미 붙어 있으면 그대로 둔다.
    attach_historical_market(results, mkt,
                             ((market_extra.get("vxn") or {}).get("series") or {}))

    # 신뢰도용 최근 hist는 여기서 고정한다.
    # 과거 날짜는 직전 signals.json 값을 그대로 유지하고 새 거래일만 append한다.
    freeze_signal_hist(results, prev_rows, mkt, market_events, market_events_ok, vxn_series)
    # '어제 값'의 출처를 frozen 원장 하나로 통일한다 — snapshot/top 불일치 방지.
    sync_prev_from_hist(results)
    # 그날의 VXN도 출처를 원장 하나로 통일한다. carry된 종목(스코프 밖·조회 실패)은
    # top 행에 market_vxn이 없는데 hist 행은 attach_historical_market()가 채워 둬서
    # validate_signals가 top/hist 불일치로 멈췄다(2026-09-02 run #281·#283 실제 사례).
    sync_market_vxn_from_hist(results)

    # QQQ는 개별주 evaluate()가 아닌 전용 등급(연속 하락·VXN 꺾임·바닥권)을 쓴다.
    # 일반 종목 hist·신뢰도 검증·시장국면에는 전혀 관여하지 않는 표시용 원장이다.
    qqq_signal_hist = build_qqq_signal_hist(qqq_card, vxn_history, prev_payload,
                                            breadth_by_date(results))
    # 연구 후보 실제 추적 — 원장 hist는 읽기만 한다. _ohlc_full은 여기서 모두 지운다.
    try:
        cand_track = update_cand_track((prev_payload or {}).get("cand_track"), results)
    except Exception as e:
        print("  ⚠ 후보 추적 갱신 실패(직전 기록 유지):", e)
        cand_track = (prev_payload or {}).get("cand_track") or []
        for r in results: r.pop("_ohlc_full", None)

    payload = {
        "generated_at": now_kst.strftime("%Y-%m-%d %H:%M") + " KST",
        "generation_status": {
            "scope": RUN_SCOPE,
            "force_resnap": FORCE_RESNAP,
            "carried_after_fetch_error": sorted(fetch_carried),
            "carried_incomplete_bars": sorted(incomplete_ok),
            "ledger_warnings": [str(w)[:300] for w in gate["warn"][:6]],
        },
        "hist_fields": HIST_FIELDS,
        "note": "yfinance 무료 데이터 · 15~20분 지연 · 참고용",
        "market": mkt,
        "qqq_card": qqq_card,
        "qqq_signal_hist": qqq_signal_hist,
        "spy_card": spy_card,
        "hk_cards": hk_cards,   # 🇭🇰 홍콩 따로 보기 — 표시 전용(랭킹·원장·검증 제외)
        # series(일자별 이력)는 hist에 얼려 넣는 용도라 payload에서는 뺀다.
        "market_extra": {k: {kk: vv for kk, vv in (v or {}).items() if kk != "series"}
                         for k, v in (market_extra or {}).items()},
        "market_events": market_events,
        "congress_holdings": congress_holdings,
        "calendar_status": calendar_status,
        "sectors": sectors,
        "stocks": results, "failed": failed,
        "cand_track": cand_track,
        # 2026-12-16 거래소 공식 거래일(최근 160일) — 화면 검증표가 '+h일'을 원장 칸이 아니라 실제 거래일로 센다(감사 E3).
        "sessions": {"us": recent_sessions("us"), "kr": recent_sessions("kr")},
    }
    # 2026-12-16 용량 2단계: 공백 없이 쓴다(4.97MB → 4.30MB, 휴대폰 해석 시간 −13%). 값·순서는 같다 — 읽는 쪽은 모두 json 파서.
    with open("signals.json", "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

    # ── 신호 이력 보관 (나중에 백테스트/승률 분석용) ──────────────
    # 규칙 세 가지:
    #  1) 파일은 "거래일 하루에 하나". 같은 날 몇 번을 돌려도 덮어써서 중복이 안 쌓인다.
    #  2) 점수는 저장하지 않는다. 산식이 바뀌면 옛 점수는 죽은 값이 되지만,
    #     지표만 남겨두면 나중에 어떤 산식으로도 다시 채점할 수 있다.
    #  3) 이름·카테고리·통화 같은 표시용 값은 빼고, evaluate() 재현에 필요한 입력만 남긴다.
    # 브라우저는 이 폴더를 절대 읽지 않는다. 채점 스크립트 전용이다.
    save_history(results, mkt, now_kst)

    print(f"저장 완료: 성공 {len(results)} / 실패 {len(failed)}")

if __name__ == "__main__":
    main()
