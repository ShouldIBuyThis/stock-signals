#!/usr/bin/env python3
"""주간 브리핑 해설 — 저장된 숫자와 기사 제목 근거만으로 아나운서 문장을 만든다(표시 전용 · 순위·점수·신호는 바꾸지 않는다).

입력  발행본 wr-<날짜>.json(숫자) · wx-<날짜>.json(테마·종목 집계) · an-news.py 결과(기사 제목 근거)
출력  wv-<날짜>.json(문장 + 근거 목록). 발행본은 고치지 않는다.

지키는 것
  - 사람이 손으로 고치지 않는다. 같은 입력이면 언제나 같은 문장이 나온다(무작위 없음).
  - 숫자는 입력 파일에 있는 값만 쓴다. 없으면 그 문장을 만들지 않는다.
  - 이유는 제목이 움직임과 까닭을 함께 적은 것만 '언론이 꼽은 이유'(k=said)로 쓴다.
    소식은 있었지만 주가와 이어 적은 제목이 없으면 '가능한 해석'(near), 아무것도 없으면 '이유 확인 안 됨'(none).
  - 기사 수(보도량)는 문장에 쓰지 않는다. 이유의 근거도 아니다.
  - 돈이 실제로 옮겨 간 기록은 없으므로 '순환매 가능성'·'상대강도 변화'라고만 쓴다.
사용: python3 tools/an-voice.py --issue wr.json --extra wx.json --news ev.json --out wv.json [--stops backtest/weekly/stops.json]
"""
import argparse, datetime as dt, json, os, re, sys, zlib

# 이유마다 짧은 이름과 초보자용 풀이(일반 상식 설명 — 이번 주에 일어난 일이라고 주장하지 않는다)
WHAT = {
    "cuba": ("쿠바 공습", "전쟁 위험이 커지면 투자자는 주식을 줄이고 안전한 자산을 찾는 경향이 있습니다."),
    "iran": ("이란 긴장", "중동 긴장은 원유 공급이 막힐 수 있다는 걱정으로 이어집니다."),
    "ukraine": ("우크라이나 전쟁", "전쟁 소식은 에너지와 방산 쪽에 먼저 영향을 주는 편입니다."),
    "chip_rule": ("반도체 수출 규제", "규제가 세지면 반도체 회사가 중국에 팔 수 있는 물량이 줄어듭니다."),
    "rare_limit": ("희토류 수출 제한 우려", "중국 공급이 줄면 중국 밖에서 희토류를 캐는 회사가 주목받습니다."),
    "magnet_ban": ("중국산 자석 금지", "중국산을 못 쓰게 되면 미국산 희토류 수요가 늘 수 있습니다."),
    "copper_tariff": ("구리 관세", "수입 구리에 세금이 붙으면 미국에서 구리를 캐는 회사가 유리해질 수 있습니다."),
    "tariff": ("관세", "관세는 수입 가격을 올려 기업 비용과 물가에 부담을 줍니다."),
    "oil_up": ("유가 급등", "유가가 오르면 물가와 기업 비용이 함께 올라 증시에는 부담, 에너지 회사에는 도움이 됩니다."),
    "oil_dn": ("유가 하락", "유가가 내리면 물가 부담은 줄고 에너지 회사의 수입은 줄어듭니다."),
    "yield": ("국채 금리 상승", "금리가 오르면 주식, 특히 성장주의 매력이 상대적으로 줄어듭니다."),
    "fed_up": ("금리 인상 우려", "금리가 오르면 빚 부담이 커지고 성장주의 매력이 줄어듭니다."),
    "fed_dn": ("금리 인하 기대", "금리가 내리면 기업의 이자 부담이 줄고 성장주에 유리합니다."),
    "fed": ("연준 금리 방향", "연준은 미국의 기준금리를 정하는 곳이라 말 한마디에도 증시가 움직입니다."),
    "boj": ("일본 금리 인상", "일본 금리가 오르면 싼 엔화를 빌려 투자한 돈이 빠져나올 수 있습니다."),
    "inflation": ("물가 지표", "물가가 높으면 금리를 내리기 어려워집니다."),
    "jobs": ("고용 지표", "고용이 강하면 경기는 좋지만 금리를 내리기는 어려워집니다."),
    "ai_sell": ("기술주 약세", None), "ai_buy": ("기술주 강세", None),
    "dip_buy": ("저가 매수", "많이 내린 뒤 싸졌다고 보고 사는 움직임입니다."),
    "profit_take": ("차익 실현", "오른 주식을 팔아 이익을 챙기는 움직임입니다."),
    "foreign_sell": ("외국인 매도", None), "foreign_buy": ("외국인 매수", None), "inst_buy": ("기관 매수", None),
    "exdiv": ("배당락", "배당 받을 권리가 사라지는 날이라 그만큼 값이 내려가 보입니다."),
    "rotation": ("업종 순환매", None),
    "index_add": ("지수 편입", "지수를 따라 사는 펀드가 이 종목을 담아야 해서 살 사람이 늘어날 수 있습니다."),
    "class_action": ("소송", None), "probe": ("당국 조사", None),
    "loan_ok": ("자금 조달", "돈을 빌리는 데 성공하면 자금이 마를 걱정이 줄어듭니다."),
    "debt_fear": ("자금 부담", "설비에 큰돈을 빌려 쓴 회사는 금리와 자금 사정에 민감합니다."),
    "offering": ("주식 추가 발행", "새 주식이 시장에 풀리면 한 주의 가치가 묽어질 수 있습니다."),
    "downgrade": ("투자의견 하향", None), "upgrade": ("투자의견 상향", None), "insider": ("경영진 매도", None),
    "labor_ok": ("노사 타결", "파업으로 생산이 멈출 위험이 줄었다는 뜻입니다."), "labor": ("노사 갈등", "파업은 생산 차질로 이어질 수 있습니다."),
    "approval": ("허가", None), "trial": ("임상", None), "contract": ("수주", None), "jv": ("합작 정리", None), "mna": ("인수·합병", None),
    "earn_good": ("좋은 실적", None), "earn_bad": ("실적 실망", None), "earn": ("실적 발표", None), "outlook_dn": ("업황 둔화", None), "outlook_up": ("업황 회복", None),
    "outage": ("보안 사고", None), "attack_demand": ("보안 수요 기대", "공격이 늘면 기업이 보안에 쓰는 돈도 늘 것이라는 기대입니다."),
    "debut": ("신인 데뷔 기대", None), "ces": ("CES 기대", "CES는 1월 초 미국에서 열리는 전자·기술 전시회입니다."), "robot": ("로봇·AI 기대", None), "peak_contract": ("수출 호조", None),
    "policy": ("정부 정책", None), "buyback": ("자사주", None), "lockup": ("보호예수 해제", None), "btc_dn": ("비트코인 약세", None), "btc_up": ("비트코인 강세", None), "gold_up": ("금값 상승", None),
}
# 같은 이유라도 테마에 따라 뜻이 다른 것
WHAT2 = {("chip_rule", "원자재·희토류"): "규제에 맞서 중국이 희토류 공급을 줄일 수 있다는 걱정이 커지면, 중국 밖의 희토류 회사가 주목받습니다.",
         ("oil_up", "원자재·유가"): "원유 값이 오르면 원유를 파는 회사의 수입이 늘어날 수 있습니다.", ("iran", "원자재·유가"): "중동 긴장은 원유 공급이 막힐 수 있다는 걱정으로 이어집니다.",
         ("yield", "암호화폐"): "금리가 오르면 이자가 없는 코인의 매력이 줄어듭니다."}
WARN = {"oil_up": "유가가 더 오르거나", "iran": "중동 긴장이 커지거나", "cuba": "무력 충돌 소식이 이어지거나", "chip_rule": "반도체 수출 규제가 더 세지거나", "fed_up": "금리 인상 우려가 커지거나", "fed": "금리 부담이 커지거나", "yield": "국채 금리가 더 오르거나", "ai_sell": "기술주 약세가 이어지거나", "tariff": "관세 소식이 이어지거나", "inflation": "물가 부담이 커지거나"}
EASE = {"oil_up": "유가가 안정되고", "iran": "중동 긴장이 누그러지고", "cuba": "군사 긴장이 잦아들고", "chip_rule": "수출 규제 걱정이 잦아들고", "fed_up": "금리 인상 걱정이 줄고", "fed": "금리 부담이 줄고", "yield": "국채 금리가 안정되고", "ai_sell": "기술주가 반등하고", "tariff": "관세 걱정이 줄고", "inflation": "물가 부담이 줄고"}
EVN = {"고용": ("고용 지표", "고용이 너무 강하게 나오면 금리를 내리기 어려워진다는 해석이, 너무 약하면 경기 걱정이 나옵니다."), "CPI": ("소비자물가(CPI)", "물가가 예상보다 높으면 금리 부담이 다시 커집니다."), "FOMC": ("연준 금리 결정(FOMC)", "금리를 얼마나, 어떤 말과 함께 정하는지에 증시 전체가 움직입니다."), "PCE": ("개인소비지출 물가(PCE)", "연준이 가장 중요하게 보는 물가 지표입니다.")}
WD = "월화수목금토일"


def bat(w):
    """마지막 소리에 받침이 있는가(숫자·영문은 읽는 소리로)."""
    w = re.sub(r"\([^)]*\)$|\*+$", "", w).rstrip("*”’\" "); c = w[-1] if w else ""
    if "가" <= c <= "힣": return (ord(c) - 44032) % 28
    if c.isdigit(): return {"0": 21, "1": 8, "3": 16, "6": 1, "7": 8, "8": 8}.get(c, 0)
    return 8 if c in "LlRr" else 16 if c in "MmNn" else 0
def jo(w, a, b): return w + (a if bat(w) else b)
def ro(w): return w + ("로" if bat(w) in (0, 8) else "으로")
def rd(v): return int((abs(v) + 1e-9) * 10 + .5) / 10
def pc(v): return f"{rd(v):.1f}%"
def short(n): return re.sub(r"^원자재·", "", n)
def wday(d): return WD[dt.date.fromisoformat(d).weekday()] + "요일"
def b(s): return f"**{s}**"
b_ = b
def join(L): return L[0] if len(L) == 1 else jo(L[0], "과 ", "와 ") + ", ".join(L[1:])
HYO = [("확인해 보시기 바랍니다", "확인해 보세요"), ("띕니다", "띄어요"), ("듭니다", "들어요"), ("집니다", "져요"), ("깁니다", "겨요"), ("아닙니다", "아니에요"), ("립니다", "려요"), ("킵니다", "켜요"), ("칩니다", "쳐요"), ("옵니다", "와요"), ("보입니다", "보여요"), ("됩니다", "돼요"), ("봅니다", "봐요"), ("갑니다", "가요"), ("납니다", "나요"), ("큽니다", "커요"), ("줍니다", "줘요"), ("민감합니다", "민감해요"), ("합니다", "해요"), ("쉽습니다", "쉬워요"), ("어렵습니다", "어려워요"), ("받습니다", "받아요"),
       ("없습니다", "없어요"), ("않습니다", "않아요"), ("좋습니다", "좋아요"), ("높습니다", "높아요"), ("낮습니다", "낮아요"), ("같습니다", "같아요"), ("많습니다", "많아요")]
def yo(t):
    """'-습니다'로 쓴 문장을 '-어요'로 바꾼다. 못 바꾼 말이 남으면 시험이 잡는다."""
    for a, c in HYO: t = t.replace(a, c)
    t = re.sub(r"([가-힣])습니다", lambda m: m[1] + ("어요" if (ord(m[1]) - 44032) % 28 == 20 else "습니다"), t)
    return re.sub(r"(\S+)입니다", lambda m: m[1] + ("이에요" if bat(m[1]) else "예요"), t)
def walk(o): return yo(o) if isinstance(o, str) else [walk(x) for x in o] if isinstance(o, list) else {k: v if k in ("src", "by", "u") else walk(v) for k, v in o.items()} if isinstance(o, dict) else o
def news(n): return n if n.endswith("소식") else n + " 소식"
# 회사 하나의 일 — 같은 테마의 다른 종목이나 테마 전체의 이유로 넓히지 않는다
OWN = {"earn", "earn_good", "earn_bad", "contract", "insider", "labor", "labor_ok", "offering", "debt_fear", "loan_ok", "class_action", "probe", "downgrade", "upgrade", "approval", "trial", "jv", "mna", "buyback", "outage", "index_add", "lockup", "ces", "robot"}
CON = {"insider", "class_action", "probe", "downgrade", "upgrade", "offering", "outage", "labor", "debt_fear"}
PREF = {"005935.KS": "005930.KS", "005387.KS": "005380.KS"}
def md(d): return f"{int(d[5:7])}월 {int(d[8:10])}일"


class V:
    def __init__(s, I, W, E, stops=None, core=None):
        s.I, s.W, s.E, s.stops, s.core = I, W, E, stops, core or []; s.B = I["brief"]; s.days = s.B["days"]; s.src = []; s.P = {k: (s.B["week"].get(k) or {}).get("p") for k in ("SPY", "QQQ", "KOSPI")}; s.T = {m: W["themes"][m]["rows"] for m in ("us", "kr")}
        s.nm = {x["t"]: x["n"] for m in ("us", "kr") for k in ("up", "down", "hold", "worse") for x in W["stocks"][m].get(k) or []}

    # ── 공통 ──
    def pick(s, key, *o): return o[zlib.crc32((s.I["id"] + key).encode()) % len(o)]
    def q(s, x):
        """근거 제목을 목록에 넣고 번호를 돌려준다. 날짜는 한국시간."""
        t = {"t": x["q"]["t"], "s": x["q"]["s"], "d": (dt.datetime.fromisoformat(x["q"]["at"]) + dt.timedelta(hours=9)).date().isoformat(), "u": x["q"]["u"], "l": x["q"]["l"]}
        for i, y in enumerate(s.src):
            if y["u"] == t["u"]: return i
        s.src.append(t); return len(s.src) - 1
    def S(s, text, k="fact", q=()): return {"s": text, "k": k, **({"q": [s.q(x) for x in q]} if q else {})}
    def go(s, v, big="뛰었습니다", mid="올랐습니다"):
        """변화 크기에 맞는 서술어"""
        a = rd(v)
        if v > 0: return big if a >= 5 else mid
        return "급락했습니다" if a >= 7 else "내렸습니다"
    def by(s, mk, d): return ((s.E["market"][mk].get(d) or {}).get("by")) or []
    def main(s, L, n=2):
        """그날 이유 가운데 앞에 세울 것 — 많이 나온 차례, 너무 적게 나온 것은 뺀다. 연준은 하나로."""
        if not L: return []
        o = [x for x in L if x["c"] >= max(1, .12 * L[0]["c"])]; ks = {x["k"] for x in o}
        if ks & {"fed_up", "fed_dn"}: o = [x for x in o if x["k"] != "fed"]
        return o[:n]
    def what(s, x, theme=None): return WHAT2.get((x["k"], theme)) or (WHAT.get(x["k"]) or ("", None))[1]
    def name(s, x, theme=None, kr=False):
        if x["k"] in ("ai_sell", "ai_buy") and re.search(r"美|미국|뉴욕", x["q"]["t"]) and kr: return "미국 반도체주 " + ("약세" if x["k"] == "ai_sell" else "강세")
        return x["n"]

    def week_by(s, mk):
        """한 주의 이유 — 주간 방향과 같은 날만, 그날 하락(상승) 폭과 그날 제목 비중으로 무게를 준다."""
        p = s.P["SPY" if mk == "us" else "KOSPI"]; G = {}
        for d, v in s.E["market"][mk].items():
            if not p or v["r"] * p <= 0: continue
            n = sum(x["c"] for x in v["by"]) or 1; f = any(x["k"] in ("fed_up", "fed_dn") for x in v["by"])
            for x in v["by"]:
                k = ("fed_up" if p < 0 else "fed_dn") if x["k"] == "fed" and f else x["k"]; g = G.setdefault(k, {"w": 0, "x": x, "d": d, "m": 0}); w = abs(v["r"]) * x["c"] / n; g["w"] += w
                if w > g["m"]: g.update(x=x if x["k"] == k or k not in ("fed_up", "fed_dn") else g["x"], d=d, m=w)
        L = sorted(G.values(), key=lambda g: -g["w"]); return [g for g in L if g["w"] >= .25 * L[0]["w"]][:3] if L else []

    # ── 1. 종합 해설 ──
    def lead(s):
        """세 문단: 시장과 이유 → 업종 → 심리와 다음 주. 소리 내어 읽어 1분 안쪽."""
        u, q, k = s.P["SPY"], s.P["QQQ"], s.P["KOSPI"]; fl = lambda v: v is None or rd(v) < .3; same = not fl(u) and not fl(k) and u * k > 0; w = lambda v: "보합" if fl(v) else "상승" if v > 0 else "하락"; O = []; P = lambda p, x: O.append({**x, "p": p})
        s.title = f"한미 증시 동반 {w(u)}" if same else f"미국 {w(u)} · 한국 {w(k)}"; up = (u or 0) > 0
        if same and q is not None and q * u > 0: P(0, s.S(f"이번 주 한국과 미국 증시는 함께 {'올랐' if up else '내렸'}습니다. S&P500은 {b(pc(u))}, 나스닥100은 {b(pc(q))}, 한국은 KODEX 200 기준 {b(pc(k))} {w(u)}했습니다."))
        else:
            f = lambda n, v, e: f"{jo(n, '은', '는')} " + (f"거의 제자리{'였습니다' if e else '였고'}" if fl(v) else f"{b(pc(v))} {'올랐' if v > 0 else '내렸'}{'습니다' if e else '고'}"); P(0, s.S("이번 주 " + ", ".join([f("S&P500", u, 0), f("나스닥100", q, 0), f("한국(KODEX 200)", k, 1)]) + "."))
        U = s.week_by("us"); U = ([g for g in U if g["x"]["k"] not in ("ai_sell", "ai_buy")] + [g for g in U if g["x"]["k"] in ("ai_sell", "ai_buy")])[:2]; U = sorted(U, key=lambda g: g["d"])
        if U and not fl(u):
            one = len({g["d"] for g in U}) == 1; n = [("" if one and i else wday(g["d"]) + " ") + b(s.name(g["x"])) for i, g in enumerate(U)]; P(0, s.S(f"뉴욕 증시는 {join(n)}에 {'힘입어 올랐' if up else '눌렸'}다고 언론은 전했습니다.", "said", [g["x"] for g in U]))
        dv = [d for d in s.days if (d.get("px") or {}).get("KOSPI")]
        if dv and not fl(k):
            d = max(dv, key=lambda z: z["px"]["KOSPI"][0] * (1 if k > 0 else -1)); L = s.main(s.by("kr", d["d"]), 1)
            if L: P(0, s.S(f"한국은 {wday(d['d'])} 하루에 {pc(d['px']['KOSPI'][0])} {'오른' if k > 0 else '내린'} 영향이 컸는데, {jo(b(s.name(L[0], kr=True)), '이', '가')} 이유로 꼽혔습니다.", "said", L))
        g = lambda v: ("+" if v > 0 else "−") + pc(v); a, z = s.T["us"][0], s.T["kr"][0]; P(1, s.S(f"업종에서는 미국 {b(short(a['n']))}({g(a['r'])})와 한국 {b(short(z['n']))}({g(z['r'])})".replace(")와", jo(short(a["n"]), ")과", ")와")[len(short(a["n"])):], 1) + f"{jo(short(z['n']), '이', '가')[len(short(z['n'])):]} 가장 강했습니다."))
        for x in s.lead_why(a, z): P(1, x)
        a, z = s.T["us"][-1], s.T["kr"][-1]; f = s.fade("us") or s.fade("kr"); t = f"반대로 미국 {short(a['n'])}({g(a['r'])}){jo(short(a['n']), '과', '와')[len(short(a['n'])):]} 한국 {short(z['n'])}({g(z['r'])}){jo(short(z['n']), '이', '가')[len(short(z['n'])):]} 가장 약했"
        P(1, s.S(t + (f"고, 지난주 {f[1]['pk']}위였던 {f[0]} {jo(short(f[1]['n']), '은', '는')} {ro(str(f[1]['rk']) + '위')} 밀려났습니다." if f else "습니다.")))
        for x in (s.mood(), s.nextone()):
            if x: P(2, x)
        return O
    def up(s, v): return f"{b(pc(v))} 올라" if v > 0 else f"{pc(v)} 내렸지만"
    def lead_why(s, a, z):
        o = []
        for m, r in (("us", a), ("kr", z)):
            x = s.said("t", m, r["n"])
            if x: o.append((short(r["n"]), (f"{s.nm.get(x[1]['who']) or s.tk(m, x[1]['who'])}의 " if x[1].get("who") else "") + s.name(x[1], kr=m == "kr"), x[1]))
        if len(o) == 2: return [s.S(f"{jo(o[0][0], '은', '는')} {o[0][1]}, {jo(o[1][0], '은', '는')} {jo(o[1][1], '이', '가')} 이유로 꼽혔습니다.", "said", [o[0][2], o[1][2]])]
        if len(o) == 1: return [s.S(f"{jo(o[0][0], '은', '는')} {jo(o[0][1], '이', '가')} 이유로 꼽혔습니다.", "said", [o[0][2]])]
        return []
    def fade(s, m):
        L = sorted((r for r in s.T[m] if r["st"] == "fade" and r["pk"] <= 3), key=lambda r: r["pk"]); return ({"us": "미국", "kr": "한국"}[m], L[0]) if L else None
    def mood(s):
        D = [d for d in s.days if d.get("vix")]; z = s.B["week"].get("d0") or {}; v0, v1 = z.get("vix"), D[-1]["vix"] if D else None; n0, n1 = z.get("ndx"), next((d["ndx"] for d in reversed(s.days) if d.get("ndx")), None)
        if v0 is None: v0 = D[0]["vix"] if len(D) > 1 else None
        if v0 is None or v1 is None: return None
        up = v1 - v0; a = "투자 심리도 움츠러들어" if up > 1 else "투자 심리는 한결 편안해져" if up < -1 else "투자 심리는 지난주와 비슷해"
        return s.S(f"{a} 공포지수(VIX)가 {v0:.1f}에서 {ro(b(f'{v1:.1f}'))} {'올랐습니다' if up > 0 else '내렸습니다'}." if abs(up) > 1 else f"{a}, 공포지수(VIX)는 {b(f'{v1:.1f}')}에 머물렀습니다.")
    def ev1(s):
        N = s.B["next"]; L = [(d["d"], e) for d in N["days"] for e in d["ev"]]; return (sorted(L, key=lambda x: {"FOMC": 0, "CPI": 1, "고용": 2}.get(x[1]["t"], 3))[0], True) if L else ((N["later"][0]["d"], N["later"][0]["ev"][0]), False) if N.get("later") and N["later"][0]["ev"] else (None, False)
    def when(s, d, e):
        h = e.get("at") or ""; t = f"{'밤' if int(h[11:13]) >= 20 else '새벽' if int(h[11:13]) < 6 else ''} {int(h[11:13]) % 12 or 12}시" + (f" {int(h[14:16])}분" if h[14:16] != "00" else "") if len(h) >= 16 else ""; return f"{wday(d)}{' ' + t.strip() if t else ''}"
    def nextone(s):
        e, near = s.ev1()
        if not e: return None
        n = EVN.get(e[1]["t"], (e[1]["t"], None))[0]
        return s.S(f"다음 주 가장 큰 관문은 {s.when(*e)}에 나오는 미국 {b(n)}입니다." if near else f"다음 주에는 큰 경제 발표가 없고, 그다음은 {md(e[0])} 미국 {n}입니다.")

    # ── 2. 테마 ──
    SELF = {"반도체·GPU", "반도체·메모리", "반도체", "반도체 장비", "반도체·파운드리"}
    def said(s, kind, m, k):
        """(그날, 이유) — 그 테마/종목 자신의 움직임을 되풀이하는 말은 이유로 치지 않는다."""
        v = (s.E["themes"][m] if kind == "t" else s.E["stocks"]).get(k) or {"days": []}
        for o in v["days"]:
            for x in o["said"]:
                if kind == "t" and x["k"] in OWN and not x.get("who") and x["c"] < 2: continue
                if x["k"] in ("ai_sell", "ai_buy") and kind == "t" and k in s.SELF and not (m == "kr" and re.search(r"美|미국|뉴욕", x["q"]["t"])): continue
                return o, x
        return None
    def theme(s, m, r, side):
        n, nn, O, kr = r["n"], short(r["n"]), [], m == "kr"; pk, rk, tot = r["pk"], r["rk"], len(s.T[m]); v = s.E["themes"][m].get(n) or {"days": []}; x = s.said("t", m, n); D = x[0] if x else (v["days"] or [None])[0]
        t = jo(b(nn), "은", "는") + " "
        if r["r"] > 0: t += (f"지난주 {pk}위에서 {ro(f'{rk}위')} 올라섰습니다" if side == "up" and pk and pk - rk >= 3 else "이번 주 가장 강했습니다" if rk == 1 else (f"지난주 {pk}위에서 {ro(f'{rk}위')} 내려왔지만 여전히 강한 편입니다" if pk and rk > pk else "강세를 이어 갔습니다") if r["st"] == "keep" else "상위권에 들었습니다" if side == "up" else "다른 테마보다 덜 올랐습니다")
        else: t += "이번 주 가장 약했습니다" if rk == tot else "내렸지만 지수보다는 덜 내렸습니다" if side == "up" else f"지난주 {pk}위에서 {ro(f'{rk}위')} 밀렸습니다" if pk and rk - pk >= 3 else "약세를 이어 갔습니다" if (r["p"] or 0) < 0 else "내렸습니다"
        O.append(s.S(t + "."))
        if D and abs(D["r"]) >= max(2, abs(r["r"]) * .35):
            hot = (D.get("v") or 0) >= 1.5; O.append(s.S(f"{wday(D['d'])} 하루에 {pc(D['r'])} {'올랐' if D['r'] > 0 else '내렸'}" + (f"고, 거래량은 평소의 {D['v']:.1f}배였습니다." if hot else "습니다.")))
        k = "none"
        if x:
            o, c = x; k = "said"; cs = [y for y in o["said"] if y is c or (y["k"] not in ("ai_sell", "ai_buy") and y["c"] * 3 >= c["c"])][:2]; who = c.get("who"); nm = join([b(s.name(y, kr=kr)) for y in cs])
            if who: cs = [c]; nm = b(s.name(c, kr=kr))
            O.append(s.S((f"테마 안에서는 {jo(s.nm.get(who) or s.tk(m, who), '이', '가')} {'오른' if r['r'] > 0 else '내린'} 이유로 {jo(nm, '이', '가')} 꼽혔습니다." if who else "언론은 업종 순환매로 설명했습니다." if c["k"] == "rotation" and len(cs) == 1 else f"언론이 꼽은 이유는 {nm}입니다."), "said", cs)); h = next((s.what(y, n) for y in cs if s.what(y, n)), None)
            if h: O.append(s.S(h, "help"))
        else:
            T = [z for z in r["tk"] if z[1] * r["r"] > 0]; z = max(T, key=lambda z: abs(z[1])) if T else None
            O.append(s.S((f"{jo(s.nm.get(z[0]) or s.tk(m, z[0]), '이', '가')} {pc(z[1])} {'올라' if z[1] > 0 else '내려'} {'이끌었지만' if z[1] > 0 else '가장 크게 밀렸지만'}, " if z else "") + "뚜렷한 이유를 꼽은 보도는 확인되지 않았습니다.", "none"))
        c = r["ev"].get("call")
        if c and abs(c[1] - c[0]) >= 10: O.append(s.S(f"옵션시장에서는 오르는 쪽(콜) 거래 비중이 {c[0]:.0f}%에서 {ro(f'{c[1]:.0f}%')} {'늘었' if c[1] > c[0] else '줄었'}습니다."))
        l = s.line(m, r["tk"]); return {"n": n, "k": k, "s": O, **({"l": l} if l else {})}
    def tk(s, m, t): return s.names.get(t, t)
    def line(s, m, tk):
        """테마 종목 평균의 최근 20거래일 — 지난주 마지막 종가를 0으로 둔다. 20일 자료가 다 있는 종목만 쓰고, 한 종목이라도 모자라면 그 수를 그대로 적는다"""
        ref = [x for x in s.bars.get({"us": "SPY", "kr": "069500.KS"}[m], []) if x[0] <= s.I["asof"]][-20:]; D = [x[0] for x in ref]; z = max((i for i, d in enumerate(D) if d < s.days[0]["d"]), default=-1)
        if len(D) < 20 or z < 0: return None
        def one(t): B = {x[0]: x[4] for x in s.bars.get(t, [])}; return [(B[d] / B[D[z]] - 1) * 100 for d in D] if all(B.get(d) for d in D) else None
        L = [x for x in (one(t[0]) for t in tk) if x]; r2 = lambda v: float(f"{v:.2f}")
        return {"d": D[0], "z": z, "k": len(L), "v": [r2(sum(c) / len(c)) for c in zip(*L)], "m": [r2((x[4] / ref[z][4] - 1) * 100) for x in ref]} if len(L) >= 2 else None

    # ── 3. 종목 ──
    def stock(s, r, m):
        v = s.E["stocks"].get(r["t"]) or {"days": [], "late": [], "con": []}; n, O, kr = r["n"], [], m == "kr"; x = s.said("s", m, r["t"]); D = x[0] if x else (v["days"] or [None])[0]; u = r["r"] > 0; k = "none"
        t = f"{jo(b(n), '은', '는')} "; hot = D and (D.get("v") or 0) >= 1.5
        if D and abs(D["r"]) >= abs(r["r"]) * .4: w = f"{wday(D['d'])} 하루에 {pc(D['r'])} {'뛰었' if D['r'] >= 5 else '올랐' if u else '내렸'}"; t += f"{w}고, 거래량은 평소의 {D['v']:.1f}배였습니다." if hot else f"{w}습니다."
        else: t += f"하루에 몰리지 않고 한 주에 걸쳐 {'올랐' if u else '내렸'}습니다."
        if D and ((1 + r["r"] / 100) / (1 + D["r"] / 100) - 1) * 100 * (1 if u else -1) <= -1: t += f" 그날을 빼면 오히려 {'내린' if u else '오른'} 한 주였습니다."
        O.append(s.S(t))
        pr = (D or {}).get("peer"); tn = short(r["c"]); gen = x and x[1]["k"] in ("ai_sell", "ai_buy")
        if x and not (gen and not kr):
            k = "said"; c = x[1]; cs = [y for y in x[0]["said"] if y is c or (y["k"] not in ("ai_sell", "ai_buy") and y["c"] >= c["c"] and y["q"]["u"] != c["q"]["u"] and not y["k"].startswith("fed"))][:2]; O.append(s.S(f"언론이 꼽은 이유는 {join([b(s.name(y, kr=kr)) for y in cs])}입니다.", "said", cs))
            h = next((s.what(y, r["c"]) for y in cs if s.what(y, r["c"])), None)
            if h: O.append(s.S(h, "help"))
            if x[0]["despite"] and x[0]["despite"][0] not in [y["n"] for y in cs]: O.append(s.S(f"{b(x[0]['despite'][0])} 속에서도 {'오른' if u else '내린'} 점이 눈에 띕니다.", "fact"))
        else:
            w = s.said("t", m, r["c"]) if D else None
            bs = s.said("s", m, PREF.get(r["t"], "")) if D else None
            if bs and bs[0]["d"] == D["d"] and bs[0]["r"] * r["r"] > 0: k = "said"; O.append(s.S(f"보통주인 {jo(s.tk(m, PREF[r['t']]), '이', '가')} 같은 날 함께 움직였고, 언론은 {jo(b(s.name(bs[1], kr=kr)), '을', '를')} 이유로 꼽았습니다.", "said", [bs[1]]))
            elif w and w[0]["d"] == D["d"] and w[0]["r"] * r["r"] > 0 and not w[1].get("who") and w[1]["k"] not in OWN and w[1]["c"] >= 2: k = "said"; O.append(s.S(f"같은 날 {tn} 관련주가 함께 움직였고, 언론은 {jo(b(s.name(w[1], kr=kr)), '을', '를')} 이유로 꼽았습니다.", "said", [w[1]]))
            elif D and D["near"] and D["near"][0]["k"] not in ("ces",): k = "near"; c = D["near"][0]; O.append(s.S(f"비슷한 시기에 {b(news(c['n']))}이 있었습니다. 다만 주가와 이어 설명한 보도는 찾지 못해 가능한 해석으로만 봅니다.", "near", [c]))
            elif D and D.get("why") and D.get("head"): k = "said"; O.append(s.S("언론은 이 움직임을 아래 제목처럼 전했습니다.", "said", [{"q": D["head"]}]))
            else: O.append(s.S(s.pick(r["t"], "뚜렷한 이유를 꼽은 보도는 확인되지 않았습니다.", "왜 움직였는지 설명한 보도는 찾지 못했습니다."), "none"))
        if k in ("none", "near") and pr and pr[1] >= 2 and abs(pr[0]) >= 1.5 and pr[0] * r["r"] > 0: O.append(s.S(f"같은 날 {tn} 다른 종목도 평균 {pc(pr[0])} {'올라' if u else '내려'}, 이 종목만의 움직임은 아니었습니다."))
        elif k == "none" and pr and pr[1] >= 2 and (abs(pr[0]) < 1 or pr[0] * r["r"] < 0): O.append(s.S(f"같은 날 {tn} 다른 종목은 평균 {pc(pr[0])} {'올라' if pr[0] > 0 else '내려'}, 이 종목만 따로 움직였습니다."))
        L = v.get("late") or []
        if L and k != "said": O.append(s.S(f"{jo(b(L[0]['n']), '은', '는')} 주가가 움직인 뒤에 나온 소식이라 이유로 보지 않았습니다.", "late", L))
        elif v.get("con") and len(O) < 4 and v["con"][0]["k"] in CON: O.append(s.S(f"{'주가에 나쁠 수 있는' if u else '주가에 좋을 수 있는'} {b(news(v['con'][0]['n']))}도 있었지만 한 주로는 {'올랐' if u else '내렸'}습니다.", "con", v["con"][:1]))
        B = [x for x in s.bars.get(r["t"], []) if x[0] <= s.I["asof"]][-20:]; B = [[x[0]] + [float(f"{v:.5g}") for v in x[1:5]] for x in B]
        return {"t": r["t"], "k": k, "s": O, **({"b": B} if len(B) >= 5 else {}), **({"d": [D["d"], D["r"], D.get("v")]} if D else {})}

    # ── 4. 순환매 ──
    def rotate(s, m):
        R = s.T[m]; a = R[0]; n = short(a["n"]); ix = s.P["SPY" if m == "us" else "KOSPI"]; w = {"us": "미국", "kr": "한국"}[m]; fd = sorted((r for r in R if r["st"] == "fade" and r["pk"]), key=lambda r: r["pk"])[:1]; O = []; x = s.said("t", m, a["n"])
        t = f"{w} 증시가 내린 가운데 " if (ix or 0) <= -.3 and a["r"] > 0 else f"{w}에서는 "
        O.append(s.S(t + (f"{jo(b(n), '이', '가')} 지난주에 이어 1위를 지켰습니다." if a["pk"] == 1 else f"{jo(b(n), '이', '가')} 지난주 {a['pk']}위에서 1위로 올라섰습니다." if a["pk"] else f"{jo(b(n), '이', '가')} 가장 강했습니다.")))
        c, vol = a["ev"].get("call"), a["ev"].get("vol"); more = f"오르는 쪽 옵션(콜) 비중도 {c[0]:.0f}%에서 {ro(f'{c[1]:.0f}%')} 높아졌습니다." if c and c[1] - c[0] >= 5 and a["r"] > 0 else f"거래량도 평소의 {vol:.1f}배로 늘었습니다." if vol and vol >= 1.2 else ""
        if x: who = x[1].get("who"); O.append(s.S((f"{s.nm.get(who) or s.tk(m, who)}의 " if who else "언론은 ") + f"{jo(b(s.name(x[1], kr=m == 'kr')), '이', '가') if who else jo(b(s.name(x[1], kr=m == 'kr')), '을', '를')} 이유로 {'꼽혔' if who else '꼽았'}" + (f"고, {more}" if more else "습니다."), "said", [x[1]]))
        else: O.append(s.S("뚜렷한 이유를 꼽은 보도는 확인되지 않았습니다." + (" " + more if more else ""), "none"))
        if fd:
            f = fd[0]; z = s.said("t", m, f["n"]); y = z if z and z[0]["r"] < 0 else None
            O.append(s.S(f"반대로 지난주 {f['pk']}위였던 {jo(short(f['n']), '은', '는')} {ro(str(f['rk']) + '위')} 밀려났" + (f"고, {(s.nm.get(y[1]['who']) or s.tk(m, y[1]['who'])) + '의 ' if y[1].get('who') else ''}{jo(b(s.name(y[1], kr=m == 'kr')), '이', '가')} 이유로 꼽혔습니다." if y else "습니다."), "said" if y else "fact", [y[1]] if y else ()))
        rot = next((q for v in s.E["themes"][m].values() for o in v["days"] for q in o["said"] if q["k"] == "rotation"), None)
        if rot: O.append(s.S("언론도 순환매로 전했지만, 실제 자금 이동은 확인되지 않았습니다.", "said", [rot]))
        else: O.append(s.S("자금 이동은 미확인이라 순환매 가능성으로만 봅니다.", "near"))
        return O

    # ── 다음 관전 포인트 — 그래프마다 한 문장 ──
    def see(s, e):
        M, Z = s.I.get("market") or {}, {}; n = s.nextone(); Z["ix"] = n["s"] if n else "다음 주에는 지수가 이번 주 저점을 지키는지 보면 됩니다."
        if M.get("ma20") and M.get("price"): hi = M["price"] >= M["ma20"]; Z["wk"] = f"나스닥100(QQQ)은 {M['price']:.0f}달러로 20일 평균({M['ma20']:.0f}달러) {'바로 위' if hi and M['price'] / M['ma20'] < 1.01 else '위' if hi else '아래'}에 있습니다. 다음 주에 이 선을 {'지키는지' if hi else '되찾는지'} 보면 됩니다."
        D = [d["vix"] for d in s.days if d.get("vix")]; v = D[-1] if D else None
        if v is not None: q = 15 if v < 15 else 20 if v < 20 else 30 if v < 30 else 40; Z["md"] = f"VIX가 {q}을 넘으면 불안이 더 커졌다는 뜻입니다." if v < q else "VIX가 내려오기 시작하는지 보면 됩니다."
        o = [d["opt"]["st"][0] for d in s.days if (d.get("opt") or {}).get("st")]
        if o: Z["op"] = "옵션 분위기가 '안정'으로 돌아오는지 보면 됩니다." if o[-1] == "불안" else "옵션 분위기가 '불안'으로 바뀌면 오르내림이 커질 수 있습니다."
        for m in ("us", "kr"):
            a = s.T[m][0]; n = short(a["n"]); x = s.said("t", m, a["n"]); w = s.name(x[1], kr=m == "kr") if x else None; top = s.W["themes"][m]["top"]
            Z["rot_" + m] = f"{w and news(w) + '과 ' or ''}거래량 변화가 {n} 강세가 이어질지 가늠할 핵심입니다."
            Z["br_" + m] = f"다음 주에도 {jo(n, '이', '가')} 상위 {top}위 안을 지키는지 보면 한 주짜리 움직임이었는지 알 수 있습니다."
            none = any(y["k"] == "none" for k in ("up", "down") for y in e["stocks"][m][k][:3]); Z["st_" + m] = "이유가 확인되지 않은 종목은 다음 주 공시와 거래량을 먼저 확인해 보시기 바랍니다." if none else "다음 주에도 같은 방향으로 거래량이 이어지는지 보면 됩니다."
        Z["bot"] = "다음 주에는 로봇의 매수 조건이 새로 켜지는지 보면 됩니다."; Z["ai"] = "1위가 선정 기준을 넘어 공식 픽이 나오는지 보면 됩니다." if not (s.I.get("signal") or {}).get("sig") else "공식 픽이 지수보다 나은지는 60거래일 뒤에 확정합니다."
        return Z

    # ── 5. 차트 아래 해설: 왜 · 의미 · 볼 것 ──
    def charts(s):
        C, M = {}, s.I.get("market") or {}; g = lambda k: [(d["d"], d["px"][k][0]) for d in s.days if (d.get("px") or {}).get(k)]; U, K, p = g("SPY"), g("KOSPI"), s.P["SPY"]
        if U and K:
            dn = [x for x in U if x[1] < 0]; w = max(U, key=lambda x: abs(x[1])); O = []; z = max(K, key=lambda x: abs(x[1]))
            a = f"S&P500은 {['', '하루', '이틀', '사흘', '나흘', '닷새'][len(U)]} " + ("모두 내렸고" if len(dn) == len(U) else "모두 올랐고" if not dn else f"가운데 {len(U) - len(dn)}일 오르고 {len(dn)}일 내렸고"); O.append(f"{a}, 가장 크게 움직인 날은 {wday(w[0])}({'+' if w[1] > 0 else '−'}{pc(w[1])})입니다. 한국은 {wday(z[0])}에 {pc(z[1])} {'올라' if z[1] > 0 else '내려'} 변화가 가장 컸습니다.")
            sh = abs(w[1]) / max(.01, abs(p or 0)); O.append("하루에 무너진 것이 아니라 조금씩 밀린 한 주였습니다." if p < 0 and len(dn) >= len(U) - 1 and sh < .6 else "한 주 움직임의 대부분이 하루에 나온 만큼, 그날의 이유가 이어지는지가 중요합니다." if sh >= .6 and w[1] * p > 0 else "오르내림이 섞여 방향을 정하지 못한 한 주였습니다." if abs(p) < 1 else "방향이 비교적 꾸준했던 한 주였습니다.")
            C["wk"] = O
        D = [d for d in s.days if d.get("vix")]; z = s.B["week"].get("d0") or {}
        if D:
            v1 = D[-1]["vix"]; j = max(D, key=lambda d: abs(d.get("dvix") or 0)); O = []; L = s.main(s.by("us", j["d"]), 1)
            O.append(f"VIX는 {wday(j['d'])}에 가장 크게 움직였고({j['vix'] - (j.get('dvix') or 0):.1f} → {j['vix']:.1f}), " + (f"그날 언론은 {jo(s.name(L[0]), '을', '를')} 증시의 이유로 꼽았습니다." if L else "그날 뚜렷한 이유를 꼽은 보도는 확인되지 않았습니다."))
            lv = "편안한" if v1 < 15 else "보통" if v1 < 20 else "불안한" if v1 < 30 else "공포에 가까운"; t = f"VIX는 앞으로 한 달 증시가 얼마나 흔들릴지 예상한 값이고, {jo(format(v1, '.1f'), '은', '는')} {lv} 수준입니다."; n1 = next((d["ndx"] for d in reversed(s.days) if d.get("ndx")), None)
            if n1: t += f" 나스닥 심리 {jo(format(n1, '.0f'), '은', '는')} {'공포' if n1 < 45 else '중립' if n1 < 56 else '탐욕'} 쪽입니다."
            O.append(t); gp = next((d["gpr"] for d in reversed(s.days) if d.get("gpr")), None)
            if gp and z.get("gpr") is not None: O.append(f"세계 긴장도는 {z['gpr']:.0f}에서 {ro(format(gp['p'], '.0f'))} {'올랐' if gp['p'] > z['gpr'] else '낮아졌'}지만 {md(gp['d'])}까지의 기록이라, 그 뒤 소식은 아직 들어 있지 않습니다." if gp["d"] < s.days[-1]["d"] else f"세계 긴장도는 {gp['p']:.0f}입니다.")
            C["md"] = O
        for m in ("us", "kr"):
            R, st = s.T[m], s.W["stocks"][m]; up = sum(r["r"] > 0 for r in R); w = {"us": "미국", "kr": "한국"}[m]; a, z = R[0], R[-1]; bt = sum(r["rs"] > 0 for r in R); ix = {"us": "S&P500", "kr": "KODEX 200"}[m]
            C["br_" + m] = [f"{w} 테마 {len(R)}개 가운데 {up}개가 올랐습니다. 가장 강한 {short(a['n'])}와 가장 약한 {short(z['n'])}의 차이는 {rd(a['r'] - z['r']):.1f}%포인트입니다.".replace(f"{short(a['n'])}와", jo(short(a["n"]), "과", "와")), f"지수보다 강했던 테마는 {bt}개로, " + ("힘이 몇 곳에만 몰렸습니다." if bt < len(R) * .35 else "강세가 비교적 넓게 퍼졌습니다." if bt > len(R) * .6 else "강한 곳과 약한 곳이 절반쯤 나뉘었습니다.")]
            h = st.get("hold") or []; C["st_" + m] = [f"{w} 개별주 {st['n']}개 가운데 {st['upn']}개({st['upn'] / st['n'] * 100:.0f}%)가 올랐습니다.", ("지수가 내린 날에도 자주 오른 종목은 " + join([x["n"] for x in h[:2]]) + "입니다." if h else "지수보다 크게 움직인 종목일수록 이유를 먼저 확인하는 것이 좋습니다.")]
        o = [(d["d"], d["opt"]["st"][0]) for d in s.days if (d.get("opt") or {}).get("st")]; nl = [(d["d"], d["liq"]["nl"][0]) for d in s.days if (d.get("liq") or {}).get("nl")]; O = []
        if o:
            ch = next((i for i in range(1, len(o)) if o[i][1] != o[i - 1][1]), None); O.append(f"옵션시장 분위기는 {wday(o[ch][0])}에 '{o[ch - 1][1]}'에서 '{o[ch][1]}'{'로' if bat(o[ch][1]) in (0, 8) else '으로'} 바뀌었습니다." if ch else f"옵션시장 분위기는 한 주 내내 '{o[-1][1]}'이었습니다.")
            O.append({"불안": "'불안'은 작은 소식에도 주가가 평소보다 크게 흔들리기 쉬운 상태를 뜻합니다.", "안정": "'안정'은 주가가 한쪽으로 크게 쏠리기 어려운 상태를 뜻합니다."}.get(o[-1][1], "'보통'은 흔들림을 키우지도 줄이지도 않는 상태를 뜻합니다."))
            e = next((x for d in reversed(s.days) for x in d.get("econ") or [] if x.get("u") == "%" and x.get("p") is not None and x["v"] != x["p"]), None); t = ""
            if len(nl) > 1 and abs(nl[-1][1] - nl[0][1]) >= 10: t = f"시중에 도는 달러는 {wday(nl[0][0])}보다 {abs(nl[-1][1] - nl[0][1]) * 10:,.0f}억 달러 {'줄었' if nl[-1][1] < nl[0][1] else '늘었'}"
            if e: t += ("고, " if t else "") + f"{jo(e['n'], '은', '는')} {e['p']:g}%에서 {ro(format(e['v'], 'g') + '%')} {'올랐' if e['v'] > e['p'] else '내렸'}"
            if t: O.append(t + "습니다.")
            C["op"] = O
        return C

    # ── 모의주문 연구 사례(과거 시험) — 산 값·판 값·이후 종가만으로 쓴다 ──
    def cases(s):
        L = s.B.get("lab") or {}; C = dict(L.get("cases") or {}); b = L.get("bal") or ((s.stops or {}).get("bal") or {}).get(s.I["id"]) or {}; lb = (s.stops or {}).get("lab") or {}; C.update(b.get("cases") or {}); R = {}
        mn = lambda c, v: f"{v:,.0f}원" if c.get("kr") else f"{v:,.2f}달러" if v < 100 else f"{v:,.0f}달러"; gap = lambda c, d: sum(1 for x in c["bars"] if c["b"] < x[0] <= d)
        for k, c in C.items():
            if k not in ("part", "stop", "up", "dn", "miss", "none", "fill"): continue
            n, ev = b_(c["n"]), c.get("ev") or []; buy = next((e for e in ev if e["k"] == "buy"), None); O = []
            if k == "none": R[k] = [f"{jo(n, '은', '는')} {md(c['s'])} 신호 뒤 {mn(c, c['buy'])}에 사려고 기다렸지만, 값이 거기까지 내려오지 않아 사지 않았습니다.", "지정가를 쓰면 비싸게 사는 일은 줄지만, 이렇게 기회를 놓칠 수도 있습니다."]; continue
            if not buy: continue
            if k == "fill": R[k] = [f"{jo(n, '은', '는')} {md(buy['d'])} {mn(c, buy['px'])}에 사서 아직 들고 있습니다. 결과는 목표가나 손절가에 닿은 뒤에 정해집니다."]; continue
            out = [e for e in ev if e["k"] != "buy" and e.get("px")]; x = out[-1]; h = gap(c, x["d"]); when = f"{h}거래일 뒤" if h > 1 else "바로 다음 거래일"
            if k == "part" and len(out) >= 2:
                O.append(f"{jo(n, '은', '는')} {md(buy['d'])} {mn(c, buy['px'])}에 사서, {md(out[0]['d'])}에 절반, {md(out[1]['d'])}에 나머지를 팔아 {b_(pc(c['r']))} 이익으로 끝났습니다.")
                w = next((o for o in (s.E["stocks"].get(c["t"]) or {"days": []})["days"] if o["said"] and c["b"] <= o["d"] <= x["d"] and o["r"] > 0), None)
                if w: O.append(f"{wday(w['d'])}에 {jo(w['said'][0]['n'], '이', '가')} 이유로 꼽히며 {pc(w['r'])} 오른 것이 컸습니다.")
                O.append("나눠 팔면 이익을 먼저 챙기면서도 더 오를 기회를 남겨 둘 수 있습니다.")
            elif k in ("stop", "up", "dn"):
                a = c.get("after") or lb.get(f"{c['t']}|{c['s']}"); O.append(f"{jo(n, '은', '는')} {md(buy['d'])} {mn(c, buy['px'])}에 샀지만, {when} 손절가에 닿아 {b_(pc(c['r']))} 손실로 끝났습니다.")
                if a and a.get("r"):
                    q = sorted((int(i), v) for i, v in a["r"].items() if v is not None); d, v = q[-1]
                    O.append(f"그런데 팔고 나서 {a['back']}거래일째에 산 값을 되찾았고, {d}거래일 뒤에는 판 값보다 {pc(v)} 높았습니다. 짧은 급락에 팔려 반등을 놓친 사례입니다." if v > 0 and a.get("back") else f"팔고 나서 {a['back']}거래일째에 산 값을 되찾기도 했지만, {d}거래일 뒤에는 판 값보다 {pc(v)} 낮았습니다. {d}거래일 기준으로는 손절이 손실을 줄여 준 사례입니다." if v < 0 and a.get("back") else f"팔고 나서 {d}거래일 뒤에는 판 값보다 {pc(v)} {'높았습니다' if v > 0 else '더 내려가, 손절이 손실을 줄여 준 사례입니다'}.")
                if k != "stop" and c["b"] < s.days[0]["d"]: O.append("당시 왜 떨어졌는지는 저장된 뉴스가 없어 확인하지 못했습니다.")
            elif k == "miss": O.append(f"{jo(n, '은', '는')} 손절가를 건너뛰고 더 낮은 값에서 거래가 시작돼, 제때 팔지 못하고 {b_(pc(c['r']))} 손실로 끝났습니다. 손절가를 정해 두어도 그 값에 팔린다는 뜻은 아닙니다.")
            if O: R[k] = O
        if b.get("n"): R["sum"] = [f"손절한 {b['n']}건을 {b['h']}거래일 뒤에 다시 보니 {b['up']}건은 {b['cut']}% 넘게 반등했고, {b['dn']}건은 {b['cut']}% 넘게 더 내렸습니다.", "손절이 아쉬웠던 경우와 다행이었던 경우가 비슷하게 섞여 있습니다." if abs(b["up"] - b["dn"]) <= b["n"] * .1 else "손절 뒤 반등한 경우가 더 많았습니다." if b["up"] > b["dn"] else "손절 뒤 더 내린 경우가 더 많았습니다."]
        return R or None

    # ── 6. 요일 일지 ──
    def day(s, i, d):
        w, O, us, kr = wday(d["d"]), [], d["us"] != "closed" and (d["px"] or {}).get("SPY"), d["kr"] != "closed" and (d["px"] or {}).get("KOSPI")
        if not us and not kr: return {"d": d["d"], "h": "미국·한국 휴장", "s": [s.S(f"{jo(w, '은', '는')} 두 나라 증시가 모두 쉬었습니다.")]}
        U, K = s.main(s.by("us", d["d"])) if us else [], s.main(s.by("kr", d["d"])) if kr else []; nx = lambda a, e: e if rd(a) >= .05 else "제자리"
        vu = f"{pc(us[0])} {'올랐' if us[0] > 0 else '내렸'}" if us else ""; vk = f"{pc(kr[0])} {'올랐' if kr[0] > 0 else '내렸'}" if kr else ""
        if us and kr: t = (f"{w} 한국 증시는 {pc(kr[0])}, 뉴욕 증시는 {vu}습니다." if us[0] * kr[0] > 0 else f"{w} 한국 증시는 {vk}지만, 뉴욕 증시는 {vu}습니다.")
        else: t = f"{w} {'뉴욕' if us else '한국'} 증시는 {vu or vk}고, {'한국' if us else '미국'}은 쉬었습니다."
        if us:                                                                    # 며칠째인지
            n = 0
            for x in reversed(s.days[:i + 1]):
                p = (x["px"] or {}).get("SPY")
                if not p: continue
                if p[0] * us[0] <= 0: break
                n += 1
            if n >= 3: t += f" S&P500은 {['', '', '', '사흘', '나흘', '닷새'][min(n, 5)]} 연속 {'상승' if us[0] > 0 else '하락'}했습니다."
        O.append(s.S(t)); N = lambda L, k: join([b(s.name(x, kr=k)) for x in L])
        if U and K and us[0] * kr[0] > 0 and K[0]["k"] in [x["k"] for x in U]: O.append(s.S(f"언론은 {jo(N(U, False), '을', '를')} 이유로 꼽았습니다.", "said", U))
        elif U and K: O.append(s.S(f"한국은 {N(K[:1], True)}, 뉴욕은 {jo(N(U, False), '이', '가')} 이유로 꼽혔습니다.", "said", K[:1] + U))
        elif U or K: O.append(s.S(f"언론은 {jo(N(U or K, bool(K)), '을', '를')} 이유로 꼽았습니다.", "said", U or K))
        else: O.append(s.S("뚜렷한 이유를 꼽은 보도는 확인되지 않았습니다.", "none"))
        e = next((x for x in s.W["days"] if x["d"] == d["d"]), None) or {}; L = [(m, h, e[m][h]) for m in ("us", "kr") if e.get(m) for h in ("hi", "lo")]
        if L:
            m, h, z = max(L, key=lambda x: abs(x[2]["r"]) * (1.15 if x[2]["r"] * ((us if x[0] == "us" else kr) or [0])[0] < 0 else 1)); n = short(z["n"]); g = (us if m == "us" else kr)[0]; c = next((x for o in (s.E["themes"][m].get(z["n"]) or {"days": []})["days"] if o["d"] == d["d"] for x in o["said"] if not (x["k"] in ("ai_sell", "ai_buy") and z["n"] in s.SELF) and x["n"] not in {y["n"] for y in U + K} and (x["k"] not in OWN or x.get("who"))), None)
            t = f"{'그 와중에도 ' if z['r'] > 0 and g < 0 else '업종에서는 '}{'미국' if m == 'us' else '한국'} {jo(b(n), '이', '가')} {pc(z['r'])} {'올라' if z['r'] > 0 else '내려'} 가장 크게 움직였"
            if c: who = c.get("who"); O.append(s.S(t + f"고, {(s.nm.get(who) or s.tk(m, who)) + '의 경우 ' if who else ''}{jo(b(s.name(c, kr=m == 'kr')), '이', '가')} 이유로 꼽혔습니다.", "said", [c]))
            else: O.append(s.S(t + "습니다."))
        kw = []; [kw.append(WHAT.get(x["k"], (x["n"],))[0]) for x in (U + K) if WHAT.get(x["k"], (x["n"],))[0] not in kw]; mv = lambda p: "보합" if rd(p[0]) < .05 else "상승" if p[0] > 0 else "하락"
        hd = (f"한미 동반 {mv(us)}" if us and kr and us[0] * kr[0] > 0 else f"미국 {mv(us)} · 한국 {mv(kr)}" if us and kr else f"미국 {mv(us)} · 한국 휴장" if us else f"한국 {mv(kr)} · 미국 휴장")
        return {"d": d["d"], "h": hd, "w": kw[:2], "s": O}

    # ── 7. 다음 주 ──
    def nextweek(s):
        M, N, G = s.I.get("market") or {}, s.B["next"], [g for g in s.week_by("us") if g["x"]["k"] in WARN]; e, near = s.ev1(); en = EVN.get(e[1]["t"], (e[1]["t"], None)) if e else None; neg = (s.P["SPY"] or 0) < 0; O = []
        line = f"나스닥100(QQQ)이 20일 평균 {M['ma20']:.0f}달러" if M.get("ma20") else None; hi = line and M["price"] >= M["ma20"]; rate = {"fed", "fed_up", "yield", "inflation"}; G = [g["x"]["k"] for g in G if neg and not (near and g["x"]["k"] in rate)][:1]; k = G[0] if G else None; ev = en and near and jo(en[0], "이", "가")
        good = (f"{ev} 무난하게 나오고 " if ev else "") + (re.sub("고$", "면서 ", EASE[k]) if k else "") + (f"{line}{' 위를 지키면' if hi else '를 되찾으면'}, " if line else "새 악재가 없으면, ") + ("이번 주 하락은 숨 고르기로 볼 여지가 생깁니다." if neg else "이번 주 강세가 이어질 여지가 있습니다.")
        bad = (WARN[k] + " " if k else "") + (f"{ev} 금리 부담을 키우면" if ev else "새 악재가 나오면") + (f", {M['ma20']:.0f}달러 아래로 밀리며 약세가 길어질 수 있습니다." if line and hi else ", 약세가 길어질 수 있습니다." if neg else ", 이번 주 오른 폭을 되돌릴 수 있습니다.")
        W = []
        if near: W.append({"h": f"{s.when(*e)} · 미국 {en[0]}", "s": en[1]})
        for d in N["days"]:
            for x in d["er"]: W.append({"h": f"{wday(d['d'])} · {x['n']} 실적", "s": "장 마감 뒤 발표라 주가 반응은 다음 날 나옵니다." if x.get("w") == "AMC" else "장 시작 전 발표입니다." if x.get("w") == "BMO" else None, "t": x["k"]})
        a, z = s.T["us"][0], s.T["kr"][0]; W.append({"h": f"미국 {short(a['n'])} · 한국 {short(z['n'])}", "s": "이번 주 가장 강했던 두 테마가 다음 주에도 지수보다 강한지 봅니다."})
        Q = [x for x in s.bars.get("QQQ", []) if x[0] <= s.I["asof"]]; q = {"b": [[x[0]] + [float(f"{v:.5g}") for v in x[1:5]] for x in Q[-20:]], "m": [round(sum(y[4] for y in Q[i - 19:i + 1]) / 20, 1) for i in range(len(Q) - 20, len(Q))]} if len(Q) >= 40 else None
        return {"good": good, "bad": bad, "watch": W[:5], **({"q": q} if q else {})}

    def ai(s):
        T, g = ((s.I.get("types") or {}).get("ai") or {}), s.I.get("signal") or {}
        if not T.get("rows"): return None
        nm = s.I["names"]; R = T["rows"]; a = R[0]; mv = [r for r in T["rows"][:5] if r.get("p") and r["p"] - r["r"] >= 3]; O = [f"1위는 {nm[a['k']]}{'로 지난주와 같습니다' if a.get('p') == a['r'] else '로 바뀌었습니다'}." if bat(nm[a["k"]]) in (0, 8) else f"1위는 {nm[a['k']]}{'으로 지난주와 같습니다' if a.get('p') == a['r'] else '으로 바뀌었습니다'}."]
        if mv: O.append(f"{jo(join([nm[r['k']] for r in mv[:2]]), '이', '가')} 눈에 띄게 올라왔습니다.")
        if g.get("s1") is not None: O.append("1위 점수가 선정 기준을 넘어 공식 픽이 나왔습니다." if g.get("sig") else f"다만 1위 점수({g['s1']:.3f})가 선정 기준({g['thr']:.3f})에 못 미쳐 공식 픽은 없습니다. 지금 순위는 관찰용입니다.")
        sc = {r["key"]: r.get("score") for r in s.core}
        return {"s": O, "rows": [{"k": r["k"], "n": nm[r["k"]], "r": r["r"], "p": r.get("p"), "sc": sc.get(r["k"])} for r in R[:5]]}
    def bot(s):
        R = s.B.get("robot") or {}; L = R.get("robots") or []
        if not L: return None
        if not R.get("n"):
            q = [r for r in L if r["r"] is not None and abs(r["r"] - (R.get("qqq") or 0)) < .02]; O = [f"이번 주 로봇 {['', '하나', '둘', '셋', '넷', '다섯'][len(L)] if len(L) < 6 else len(L)}은 정해 둔 진입 조건이 켜지지 않아 한 번도 사고팔지 않았습니다.".replace("하나은", "하나는")]
            if q and R.get("qqq"): O.append(f"{len(q)}개 로봇은 쉬는 돈을 나스닥100에 두는 규칙이라 지수와 같이 {pc(R['qqq'])} {'올랐' if R['qqq'] > 0 else '내렸'}습니다.")
            return O
        return [f"이번 주 로봇은 {R['n']}건을 팔았고, {R['w']}건은 이익, {R['l']}건은 손실로 끝났습니다." + (" " + " · ".join(f"{n} {R['by'][k]}건" for k, n in (("익절", "익절"), ("기한", "기간 만료 매도"), ("50일선 아래", "추세 이탈 매도")) if R["by"].get(k)) + "입니다." if R.get("by") else "")]

    bars = {}
    def build(s, names, bars=None):
        s.bars = bars or {}; return walk(s.make(names))
    def make(s, names):
        s.names = names; L = s.lead(); R = {"v": 1, "id": s.I["id"], "week": s.I["week"], "title": s.title, "lead": L}
        R["themes"] = {m: {"up": [s.theme(m, r, "up") for r in s.T[m][:3]], "down": [s.theme(m, r, "down") for r in s.T[m][::-1][:3]]} for m in ("us", "kr")}
        R["stocks"] = {m: {k: [s.stock(r, m) for r in s.W["stocks"][m][k][:5]] for k in ("up", "down")} for m in ("us", "kr")}
        R["rotate"] = {m: s.rotate(m) for m in ("us", "kr")}; R["charts"] = s.charts(); R["days"] = [s.day(i, d) for i, d in enumerate(s.days)]; R["ai"] = s.ai(); R["bot"] = s.bot(); R["cases"] = s.cases(); R["next"] = s.nextweek(); R["see"] = s.see(R); R["src"] = s.src; R["by"] = s.E["src"]; R["note"] = "기사 제목에 움직임과 까닭이 함께 적힌 것만 '언론이 꼽은 이유'로 적었습니다."
        return R


def missing(dr, now=None, days=3):
    """가장 최근 발행본에 해설이 없고 발행한 지 3일 안이면 그 번호. 지난 주차는 거슬러 채우지 않는다(보충 자료가 없으면 만들 수 없다)."""
    L = sorted(f for f in os.listdir(dr) if re.fullmatch(r"wr-\d{4}-\d{2}-\d{2}\.json", f)); now = now or dt.datetime.now(dt.timezone.utc)
    if not L: return ""
    d = L[-1][3:-5]; I = json.load(open(os.path.join(dr, L[-1]), encoding="utf8"))
    if os.path.exists(os.path.join(dr, f"wv-{d}.json")) or not os.path.exists(os.path.join(dr, f"wx-{d}.json")): return ""
    return I["id"] if dt.timedelta() <= now - dt.datetime.fromisoformat(I["publish_at"]) <= dt.timedelta(days=days) else ""


def make(issue, extra, ev, signals="signals.json", stops="backtest/weekly/stops.json", dash="backtest/econ_dash.json"):
    I, W, E = (json.load(open(f, encoding="utf8")) for f in (issue, extra, ev)); SJ = json.load(open(signals, encoding="utf8")); SS = SJ["stocks"]; nm = {x["ticker"]: x["name"] for x in SS}
    try: st = json.load(open(stops, encoding="utf8"))
    except OSError: st = None
    try: core = next((c["rows"] for c in json.load(open(dash, encoding="utf8"))["core"] if c["id"] == "c3" and c["asof"] == I["asof"]), [])   # 같은 날 기준일 때만 점수를 쓴다
    except (OSError, KeyError): core = []
    return V(I, W, E, st, core).build(nm, {**{x["ticker"]: x.get("ohlc60") or [] for x in SS}, "QQQ": (SJ.get("qqq_card") or {}).get("ohlc60") or []})


def main():
    if "--missing" in sys.argv: return print(missing(sys.argv[sys.argv.index("--missing") + 1]))
    ap = argparse.ArgumentParser(); [ap.add_argument("--" + k, required=True) for k in ("issue", "extra", "news", "out")]; [ap.add_argument("--" + k, default=v) for k, v in (("signals", "signals.json"), ("stops", "backtest/weekly/stops.json"), ("dash", "backtest/econ_dash.json"))]; A = ap.parse_args()
    json.dump(make(A.issue, A.extra, A.news, A.signals, A.stops, A.dash), open(A.out, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__": main()
