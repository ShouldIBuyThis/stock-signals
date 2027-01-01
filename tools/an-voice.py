#!/usr/bin/env python3
"""주간 브리핑 해설 — 저장된 숫자와 기사 제목 근거만으로 아나운서 문장을 만든다(연구·시안용, 사이트 미반영).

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
import argparse, datetime as dt, json, re, zlib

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
def join(L): return L[0] if len(L) == 1 else jo(L[0], "과 ", "와 ") + ", ".join(L[1:])
def news(n): return n if n.endswith("소식") else n + " 소식"
# 회사 하나의 일 — 같은 테마의 다른 종목이나 테마 전체의 이유로 넓히지 않는다
OWN = {"earn", "earn_good", "earn_bad", "contract", "insider", "labor", "labor_ok", "offering", "debt_fear", "loan_ok", "class_action", "probe", "downgrade", "upgrade", "approval", "trial", "jv", "mna", "buyback", "outage", "index_add", "lockup", "ces", "robot"}
CON = {"insider", "class_action", "probe", "downgrade", "upgrade", "offering", "outage", "labor", "debt_fear"}
PREF = {"005935.KS": "005930.KS", "005387.KS": "005380.KS"}
def md(d): return f"{int(d[5:7])}월 {int(d[8:10])}일"


class V:
    def __init__(s, I, W, E, stops=None):
        s.I, s.W, s.E, s.stops = I, W, E, stops; s.B = I["brief"]; s.days = s.B["days"]; s.src = []; s.P = {k: (s.B["week"].get(k) or {}).get("p") for k in ("SPY", "QQQ", "KOSPI")}; s.T = {m: W["themes"][m]["rows"] for m in ("us", "kr")}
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
        if r["r"] > 0: t += f"{pc(r['r'])} 올라 " + (f"지난주 {pk}위에서 {ro(f'{rk}위')} 올라섰습니다" if side == "up" and pk and pk - rk >= 3 else "이번 주 가장 강했습니다" if rk == 1 else "강세를 이어 갔습니다" if r["st"] == "keep" else "상위권에 들었습니다" if side == "up" else "다른 테마보다 덜 올랐습니다")
        else: t += f"{pc(r['r'])} 내" + ("려 가장 약했습니다" if rk == tot else "렸지만 지수보다는 덜 내렸습니다" if side == "up" else f"려 지난주 {pk}위에서 {ro(f'{rk}위')} 밀렸습니다" if pk and rk - pk >= 3 else "려 약세를 이어 갔습니다" if (r["p"] or 0) < 0 else "렸습니다")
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
        return {"n": n, "k": k, "s": O}
    def tk(s, m, t): return s.names.get(t, t)

    # ── 3. 종목 ──
    def stock(s, r, m):
        v = s.E["stocks"].get(r["t"]) or {"days": [], "late": [], "con": []}; n, O, kr = r["n"], [], m == "kr"; x = s.said("s", m, r["t"]); D = x[0] if x else (v["days"] or [None])[0]; u = r["r"] > 0; k = "none"
        t = f"{jo(b(n), '은', '는')} 한 주 동안 {pc(r['r'])} {'올랐' if u else '내렸'}"; hot = D and (D.get("v") or 0) >= 1.5
        if D and abs(D["r"]) >= abs(r["r"]) * .4: w = f"{wday(D['d'])} 하루에 {pc(D['r'])} {'뛰었' if D['r'] >= 5 else '올랐' if u else '내렸'}"; t += f"습니다. {w}고, 거래량은 평소의 {D['v']:.1f}배였습니다." if hot else f"고, {w}습니다."
        else: t += "습니다."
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
        return {"t": r["t"], "k": k, "s": O}

    # ── 4. 순환매 ──
    def rotate(s, m):
        R = s.T[m]; top = s.W["themes"][m]["top"]; was = [short(r["n"]) for r in sorted((r for r in R if r["pk"]), key=lambda r: r["pk"])[:3]]; new = [r for r in R[:top] if r["st"] == "new"]; fd = sorted((r for r in R if r["st"] == "fade"), key=lambda r: r["pk"])[:2]; kp = [r for r in R[:top] if r["st"] == "keep" and r["pk"] <= 3 and r["rk"] <= 3]; O = []
        t = f"지난주에는 {jo(join(was), '이', '가')} 강했습니다. "
        if new: t += f"이번 주에는 {jo(join([b(short(r['n'])) for r in new[:2]]), '이', '가')} 새로 상위권에 들어왔" + (f"고, {jo(join([short(r['n']) for r in fd]), '은', '는')} 밀려났습니다." if fd else "습니다.")
        else: t += "이번 주에도 상위권 얼굴은 크게 바뀌지 않았습니다."
        O.append(s.S(t))
        if fd:
            x = s.said("t", m, fd[0]["n"]); seen = fd[0]["n"] in s.E["themes"][m]
            if x and x[0]["r"] < 0: O.append(s.S(f"{jo(short(fd[0]['n']), '이', '가')} 밀린 이유로는 {(s.tk(m, x[1]['who']) + '의 ') if x[1].get('who') else ''}{jo(b(s.name(x[1], kr=m == 'kr')), '이', '가')} 꼽혔습니다.", "said", [x[1]]))
            elif seen: O.append(s.S(f"{jo(short(fd[0]['n']), '이', '가')} 밀린 이유를 꼽은 보도는 확인되지 않았습니다.", "none"))
        if kp: O.append(s.S(f"{jo(join([short(r['n']) for r in kp[:2]]), '은', '는')} 두 주 연속 3위 안을 지켰습니다."))
        if new:
            r = new[0]; f = [f"지수보다 {rd(r['rs']):.1f}%포인트 {'더 올랐고' if r['rs'] > 0 else '덜 올랐고'}"]; vol = r["ev"]["vol"]; c = r["ev"].get("call")
            f.append(f"거래량은 평소의 {vol:.1f}배" + ("로 늘었습니다" if vol >= 1.2 else "로 오히려 적었습니다")) if vol < .8 or vol >= 1.2 else f.append("거래량은 평소 수준이었습니다"); t = f"{jo(short(r['n']), '은', '는')} {', '.join(f)}."
            if c and abs(c[1] - c[0]) >= 5: t += f" 옵션에서 오르는 쪽 거래 비중은 {c[0]:.0f}%에서 {ro(f'{c[1]:.0f}%')} {'늘었' if c[1] > c[0] else '줄었'}습니다."
            O.append(s.S(t)); rot = next((x for n, v in s.E["themes"][m].items() for o in v["days"] for x in o["said"] if x["k"] == "rotation"), None)
            if rot: O.append(s.S("언론도 이 흐름을 업종 순환매로 전했습니다. 다만 실제 돈이 옮겨 간 기록은 확인되지 않아 순환매 가능성으로 봅니다.", "said", [rot]))
            else: O.append(s.S("실제 돈이 옮겨 간 기록은 확인되지 않아, 순환매 가능성 또는 상대강도 변화로 봅니다.", "near"))
        return O

    # ── 5. 차트 아래 해설: 왜 · 의미 · 볼 것 ──
    def charts(s):
        C, M = {}, s.I.get("market") or {}; g = lambda k: [(d["d"], d["px"][k][0]) for d in s.days if (d.get("px") or {}).get(k)]; U, K, p = g("SPY"), g("KOSPI"), s.P["SPY"]
        if U and K:
            dn = [x for x in U if x[1] < 0]; w = max(U, key=lambda x: abs(x[1])); O = []; z = max(K, key=lambda x: abs(x[1]))
            a = f"S&P500은 {['', '하루', '이틀', '사흘', '나흘', '닷새'][len(U)]} " + ("모두 내렸고" if len(dn) == len(U) else "모두 올랐고" if not dn else f"가운데 {len(U) - len(dn)}일 오르고 {len(dn)}일 내렸고"); O.append(f"{a}, 가장 크게 움직인 날은 {wday(w[0])}({'+' if w[1] > 0 else '−'}{pc(w[1])})입니다. 한국은 {wday(z[0])}에 {pc(z[1])} {'올라' if z[1] > 0 else '내려'} 변화가 가장 컸습니다.")
            sh = abs(w[1]) / max(.01, abs(p or 0)); O.append("하루에 무너진 것이 아니라 조금씩 밀린 한 주였습니다." if p < 0 and len(dn) >= len(U) - 1 and sh < .6 else "한 주 움직임의 대부분이 하루에 나온 만큼, 그날의 이유가 이어지는지가 중요합니다." if sh >= .6 and w[1] * p > 0 else "오르내림이 섞여 방향을 정하지 못한 한 주였습니다." if abs(p) < 1 else "방향이 비교적 꾸준했던 한 주였습니다.")
            if M.get("ma20") and M.get("price"): hi = M["price"] >= M["ma20"]; O.append(f"나스닥100(QQQ)은 {M['price']:.0f}달러로 20일 평균({M['ma20']:.0f}달러) {'바로 위' if hi and M['price'] / M['ma20'] < 1.01 else '위' if hi else '아래'}에 있습니다. 다음 주에 이 선을 {'지키는지' if hi else '되찾는지'} 보면 됩니다.")
            C["wk"] = O
        D = [d for d in s.days if d.get("vix")]; z = s.B["week"].get("d0") or {}
        if D:
            v1 = D[-1]["vix"]; j = max(D, key=lambda d: abs(d.get("dvix") or 0)); O = []; L = s.main(s.by("us", j["d"]), 1)
            O.append(f"VIX는 {wday(j['d'])}에 가장 크게 움직였고({j['vix'] - (j.get('dvix') or 0):.1f} → {j['vix']:.1f}), " + (f"그날 언론은 {jo(s.name(L[0]), '을', '를')} 증시의 이유로 꼽았습니다." if L else "그날 뚜렷한 이유를 꼽은 보도는 확인되지 않았습니다."))
            lv = "편안한" if v1 < 15 else "보통" if v1 < 20 else "불안한" if v1 < 30 else "공포에 가까운"; t = f"VIX는 앞으로 한 달 증시가 얼마나 흔들릴지 예상한 값이고, {jo(format(v1, '.1f'), '은', '는')} {lv} 수준입니다."; n1 = next((d["ndx"] for d in reversed(s.days) if d.get("ndx")), None)
            if n1: t += f" 나스닥 심리 {jo(format(n1, '.0f'), '은', '는')} {'공포' if n1 < 45 else '중립' if n1 < 56 else '탐욕'} 쪽입니다."
            O.append(t); gp = next((d["gpr"] for d in reversed(s.days) if d.get("gpr")), None)
            if gp and z.get("gpr") is not None: O.append(f"세계 긴장도는 {z['gpr']:.0f}에서 {ro(format(gp['p'], '.0f'))} {'올랐' if gp['p'] > z['gpr'] else '낮아졌'}지만 {md(gp['d'])}까지의 기록이라, 그 뒤 소식은 아직 들어 있지 않습니다." if gp["d"] < s.days[-1]["d"] else f"세계 긴장도는 {gp['p']:.0f}입니다.")
            else: O.append("다음 주에 VIX가 20을 넘는지 보면 됩니다.")
            C["md"] = O
        for m in ("us", "kr"):
            R, st = s.T[m], s.W["stocks"][m]; up = sum(r["r"] > 0 for r in R); w = {"us": "미국", "kr": "한국"}[m]; a, z = R[0], R[-1]; bt = sum(r["rs"] > 0 for r in R); ix = {"us": "S&P500", "kr": "KODEX 200"}[m]
            C["br_" + m] = [f"{w} 테마 {len(R)}개 가운데 {up}개가 올랐습니다. 가장 강한 {short(a['n'])}와 가장 약한 {short(z['n'])}의 차이는 {rd(a['r'] - z['r']):.1f}%포인트입니다.".replace(f"{short(a['n'])}와", jo(short(a["n"]), "과", "와")), f"지수보다 강했던 테마는 {bt}개로, " + ("힘이 몇 곳에만 몰렸습니다." if bt < len(R) * .35 else "강세가 비교적 넓게 퍼졌습니다." if bt > len(R) * .6 else "강한 곳과 약한 곳이 절반쯤 나뉘었습니다."), f"다음 주에도 {jo(short(a['n']), '이', '가')} 상위 {s.W['themes'][m]['top']}위 안을 지키는지 보면 한 주짜리 움직임이었는지 가늠할 수 있습니다."]
            h = st.get("hold") or []; C["st_" + m] = [f"{w} 개별주 {st['n']}개 가운데 {st['upn']}개({st['upn'] / st['n'] * 100:.0f}%)가 올랐습니다.", ("지수가 내린 날에도 자주 오른 종목은 " + join([x["n"] for x in h[:2]]) + "입니다." if h else "지수보다 크게 움직인 종목일수록 이유를 먼저 확인하는 것이 좋습니다."), "이유가 확인되지 않은 종목은 다음 주 공시와 거래량을 먼저 확인해 보시기 바랍니다."]
        return C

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
        return {"good": good, "bad": bad, "watch": W[:5]}

    def ai(s):
        T, g = ((s.I.get("types") or {}).get("ai") or {}), s.I.get("signal") or {}
        if not T.get("rows"): return None
        nm = s.I["names"]; R = T["rows"]; a = R[0]; mv = [r for r in T["rows"][:5] if r.get("p") and r["p"] - r["r"] >= 3]; O = [f"1위는 {nm[a['k']]}{'로 지난주와 같습니다' if a.get('p') == a['r'] else '로 바뀌었습니다'}." if bat(nm[a["k"]]) in (0, 8) else f"1위는 {nm[a['k']]}{'으로 지난주와 같습니다' if a.get('p') == a['r'] else '으로 바뀌었습니다'}."]
        if mv: O.append(f"{jo(join([nm[r['k']] for r in mv[:2]]), '이', '가')} 눈에 띄게 올라왔습니다.")
        if g.get("s1") is not None: O.append("1위 점수가 선정 기준을 넘어 공식 픽이 나왔습니다." if g.get("sig") else f"다만 1위 점수({g['s1']:.3f})가 선정 기준({g['thr']:.3f})에 못 미쳐 공식 픽은 없습니다. 지금 순위는 관찰용입니다.")
        return O
    def bot(s):
        R = s.B.get("robot") or {}; L = R.get("robots") or []
        if not L: return None
        if not R.get("n"):
            q = [r for r in L if r["r"] is not None and abs(r["r"] - (R.get("qqq") or 0)) < .02]; O = [f"이번 주 로봇 {['', '하나', '둘', '셋', '넷', '다섯'][len(L)] if len(L) < 6 else len(L)}은 정해 둔 진입 조건이 켜지지 않아 한 번도 사고팔지 않았습니다.".replace("하나은", "하나는")]
            if q and R.get("qqq"): O.append(f"{len(q)}개 로봇은 쉬는 돈을 나스닥100에 두는 규칙이라 지수와 같이 {pc(R['qqq'])} {'올랐' if R['qqq'] > 0 else '내렸'}습니다.")
            O.append("조건이 맞지 않는 주에 쉬는 것도 규칙의 일부입니다."); return O
        return [f"이번 주 로봇은 {R['n']}건을 끝냈고, 익절 {R['w']}건 · 손절 {R['l']}건이었습니다."]

    def build(s, names):
        s.names = names; L = s.lead(); R = {"v": 1, "id": s.I["id"], "week": s.I["week"], "title": s.title, "lead": L}
        R["themes"] = {m: {"up": [s.theme(m, r, "up") for r in s.T[m][:3]], "down": [s.theme(m, r, "down") for r in s.T[m][::-1][:3]]} for m in ("us", "kr")}
        R["stocks"] = {m: {k: [s.stock(r, m) for r in s.W["stocks"][m][k][:5]] for k in ("up", "down")} for m in ("us", "kr")}
        R["rotate"] = {m: s.rotate(m) for m in ("us", "kr")}; R["charts"] = s.charts(); R["days"] = [s.day(i, d) for i, d in enumerate(s.days)]; R["ai"] = s.ai(); R["bot"] = s.bot(); R["next"] = s.nextweek(); R["src"] = s.src; R["by"] = s.E["src"]; R["note"] = "기사 제목에 움직임과 까닭이 함께 적힌 것만 '언론이 꼽은 이유'로 적었습니다."
        return R


def main():
    ap = argparse.ArgumentParser(); [ap.add_argument("--" + k, required=True) for k in ("issue", "extra", "news", "out")]; ap.add_argument("--signals", default="signals.json"); A = ap.parse_args()
    I, W, E = (json.load(open(f, encoding="utf8")) for f in (A.issue, A.extra, A.news)); nm = {x["ticker"]: x["name"] for x in json.load(open(A.signals, encoding="utf8"))["stocks"]}
    R = V(I, W, E).build(nm); json.dump(R, open(A.out, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__": main()
