/* 모의주문봇 BETA — 종목 카드의 '모의주문 해보기' · 장바구니 매매 계획 · 도움말 '나의 모의주문' 탭이 모두 이 파일 하나를 쓴다. 누를 때만 받는다.
   · 실제 주문이 아니다. 증권 계좌와 연결하지 않고, 주문·투자금은 이 기기(localStorage "ss-paper")에만 둔다.
   · 신호·등급·순위·원장에는 쓰지 않는다. 가격 자료는 signals.json의 확정 일봉(ohlc60)만 읽는다.
   · 추천 매수가를 내지 않는다 — 2026-12-31 연구(docs/2026-12-31-paper-order-result.md)에서 기준을 넘은 자리가 없었다.
   · 채점 규칙은 연구 도구(tools/po-lab.py의 fill·sell)와 같다. 고치면 tools/test-paper-ui.js의 대조가 깨진다. */
(() => {
  "use strict";
  if (window.PAPER) return;
  const KEY = "ss-paper", RULE = 1, MAXA = 5, EPS = 1e-7;

  /* ══ 1. 채점 — 화면·사이트와 상관없이 도는 순수 함수 ══
     o = {buy 지정가, trig 손절 감지가, stop 손절 지정가, t1·t2 익절가, q 주수, q1 1차에 파는 주수, tick 호가, valid 유효 거래일, hold 최대 보유 거래일}
     B = [[날짜, 시, 고, 저, 종, 거래량], …] 주문이 살아 있는 날만 · fine = {날짜: [[시, 고, 저, 종], …]} 5분봉으로 다시 볼 날 */
  function score(o, B, fine) {
    const R = { st: "wait", ev: [], buy: null, left: 0, in: 0, touch: 0, amb: null, same: null, miss: 0, end: null, day: null };
    const tk = o.tick; let on = -1, d0 = -1, dump = false;
    const sell = (d, px, k, q) => { R.in += q * px; R.left -= q; R.ev.push({ d: d, k: k, px: px, q: q }); if (R.left <= 0) R.end = d; };
    for (let i = 0; i < B.length && !R.end; i++) {
      const b = B[i], d = b[0], ok = b[1] > 0 && b[2] > 0 && b[3] > 0 && b[4] > 0 && b[5] !== 0, f = fine && fine[d], S = f || [b.slice(1, 5)]; let missed = false;
      R.day = d;
      if (R.buy == null && i >= o.valid) { R.st = "none"; R.end = B[i - 1][0]; break; }
      if (ok) for (let j = 0; j < S.length && !R.end; j++) {
        const O = S[j][0], H = S[j][1], L = S[j][2]; let first = false, gap = false;
        if (R.buy == null) {
          if (O <= o.buy * (1 + EPS)) { R.buy = O; gap = true; } else if (L <= o.buy - tk * .999) R.buy = o.buy; else { if (L <= o.buy * (1 + EPS)) R.touch = d; continue; }
          first = true; d0 = i; R.left = o.q; R.st = "hold"; R.ev.push({ d: d, k: "buy", px: R.buy, q: o.q, gap: gap });
        }
        if (dump) { sell(d, O, "dump", R.left); break; }
        if (on >= 0) {   /* 감지가를 지났고 손절 지정가가 걸려 있는 상태 */
          if (O >= o.stop) sell(d, O, "stop", R.left); else if (H >= o.stop + tk * .999) sell(d, o.stop, "late", R.left); else missed = true;
          if (R.end) break; continue;
        }
        let u1 = H >= o.t1 + tk * .999, u2 = H >= o.t2 + tk * .999; const dn = L <= o.trig;
        if (first && !gap) { if (u1) R.same = d; u1 = u2 = false; }   /* 산 봉의 고가는 사기 전일 수 있다 */
        if (O <= o.trig && (!first || gap)) {
          if (O >= o.stop) { sell(d, O, "stop", R.left); break; }
          on = i; if (H >= o.stop + tk * .999) { sell(d, o.stop, "late", R.left); break; }
          missed = true; continue;
        }
        if (dn) { if (R.left === o.q ? u1 : u2) R.amb = d; sell(d, o.stop, "stop", R.left); break; }
        if (R.left === o.q && u1) sell(d, Math.max(o.t1, O), "t1", o.q1);
        if (!R.end && R.left < o.q && u2) sell(d, Math.max(o.t2, O), "t2", R.left);
      }
      if (R.end) break;
      if (R.buy == null) { if (i === o.valid - 1) { R.st = "none"; R.end = d; } continue; }
      if (missed) { R.miss++; R.ev.push({ d: d, k: "miss" }); if (i - on >= 3) dump = true; }
      if (i - d0 >= o.hold && !dump) { sell(d, b[4], "end", R.left); }
    }
    if (R.buy != null) { const l = R.ev.filter(e => e.k !== "buy").pop(), sold = R.ev.some(e => e.k === "t1"); R.st = !R.end ? (on >= 0 ? "miss" : sold ? "part" : "hold") : l.k === "t1" || l.k === "t2" ? "win" : l.k === "end" ? "end" : l.k === "dump" ? "dump" : "stop"; }
    return R;
  }

  /* ══ 2. 가격·비용 ══ */
  const KRT = [[2e3, 1], [5e3, 5], [2e4, 10], [5e4, 50], [2e5, 100], [5e5, 500], [Infinity, 1e3]];
  const tickOf = (p, kr, etf) => (!kr ? .01 : etf ? (p < 2000 ? 1 : 5) : KRT.find(x => p < x[0])[1]);
  const down = (p, kr, etf) => { const t = tickOf(p, kr, etf); return +(Math.floor(p / t + 1e-6) * t).toFixed(kr ? 0 : 2); };
  const near = (p, kr, etf) => { const t = tickOf(p, kr, etf); return +(Math.round(p / t) * t).toFixed(kr ? 0 : 2); };
  /* 살 때·팔 때 드는 비율(수수료+미끄러짐+세금) — 연구에 쓴 값(tools/ix-lib.py)과 같은 계산. 시가총액 자료가 없어 미국 주식은 가운데 값을 쓴다 */
  function costOf(kd, p) { const kr = kd === "kr" || kd === "kretf"; if (!kr) { const a = .001 + { us: .0005, etf: .0002, lev: .0004 }[kd]; return [a, a + .0000206]; } const a = .000186 + Math.max(tickOf(p, true, kd === "kretf") / p, .0005); return [a, a + (kd === "kr" ? .002 : 0)]; }
  const GAP = { us: .1, kr: .1, etf: .5, lev: .25, kretf: .5 };   /* 손절 감지가 → 지정가 간격(변동폭의 배수). 과거 손절 중 그날 못 판 비율로 정했다 */
  const MISS = { us: "100번 중 4번", kr: "100번 중 2~3번", etf: "100번 중 3~4번", lev: "100번 중 4번", kretf: "100번 중 3~4번" };
  if (typeof document === "undefined" || !document.getElementById("main")) { window.PAPER = { score: score, tickOf: tickOf, down: down, costOf: costOf }; return; }

  /* ══ 3. 사이트에서 읽는 값 ══ */
  const E = t => esc(String(t)), nf = v => Number(v).toLocaleString("ko-KR"), md = d => { const m = /^\d{4}-(\d\d)-(\d\d)/.exec(String(d || "")); return m ? `${+m[1]}/${+m[2]}` : ""; };
  const isKr = s => s.currency === "KRW", ETFS = new Set(["HQH", "229200.KS", "069500.KS"]);
  const kindOf = s => (LEVERAGED[s.ticker] || s.leveraged ? "lev" : /ETF|KODEX|TIGER|ETN/i.test(s.name || "") || ETFS.has(s.ticker) ? (isKr(s) ? "kretf" : "etf") : isKr(s) ? "kr" : "us");
  const KN = { us: "미국 주식", kr: "한국 주식", etf: "1배 ETF", kretf: "1배 ETF", lev: "레버리지 ETF" }, TB = { kretf: "etf" };
  const $p = (o, v) => (v == null || !isFinite(v) ? "–" : o.kr ? "₩" + nf(Math.round(v)) : "$" + Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const won = v => nf(Math.round(v)) + "원", pc = (v, d) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d == null ? 1 : d) + "%", ud = v => (v > 0 ? "up" : v < 0 ? "down" : "");
  const num = v => { const n = parseFloat(String(v == null ? "" : v).replace(/[^\d.]/g, "")); return n > 0 && isFinite(n) ? n : null; };
  const stock = t => allStocks().find(s => s.ticker === t);
  /* 주문을 만든 날의 환율(원/달러). 한국 종목은 1. 모르면 null — 원화를 지어내지 않는다 */
  const rate = (s, d) => { if (isKr(s)) return 1; const r = typeof fxAt === "function" ? fxAt(d) : null; return r && r.r ? r.r : null; };
  function view(s) {   /* 저장할 때 고정할 값: 변동폭(ATR 14일)·지지·저항·볼린저 하단 */
    const kd = kindOf(s), kr = isKr(s), etf = kd !== "kr" && kr, C = s.price, D = (s.ohlc60 || []).filter(r => r && r[4] > 0), atr = has(s.atr_pct) ? C * s.atr_pct / 100 : null, V = cartLevels(s);
    const c20 = D.slice(-20).map(r => r[4]), m = c20.reduce((a, b) => a + b, 0) / 20, sd = c20.length === 20 ? Math.sqrt(c20.reduce((a, b) => a + (b - m) * (b - m), 0) / 19) : null, l5 = D.slice(-5).map(r => r[3]), dn = p => (p == null || !isFinite(p) ? null : down(p, kr, etf));
    const P = [["P1", "종가", C, () => "마지막 종가 그대로예요"], ["P2", "5일 저점", l5.length === 5 ? Math.min.apply(null, l5) : null, () => "최근 5거래일에서 가장 낮았던 가격이에요"], ["P3", "지지선 바로 위", V.sup1 != null && atr ? V.sup1 + .1 * atr : null, () => `20일 최저가 ${$p({ kr }, V.sup1)}보다 조금(변동폭의 0.1배) 위예요`],
      ["P4", "20일선", V.ma20, () => "최근 20일 종가의 평균이에요"], ["P5", "볼린저 하단", sd != null ? m - 2 * sd : null, () => "최근 20일 움직임에서 아래쪽 끝이에요"], ["P6", "조금 아래", atr ? C - .5 * atr : null, () => `종가에서 변동폭 ${$p({ kr }, atr)}의 절반만큼 아래예요`], ["P7", "더 아래", atr ? C - atr : null, () => `종가에서 변동폭 ${$p({ kr }, atr)}만큼 아래예요`]]
      .map(x => { const v = dn(x[2]); return { k: x[0], n: x[1], v: v, why: x[3](), no: v == null ? "자료 부족" : v > C * (1 + EPS) ? "종가보다 위예요" : atr && C - v > 2 * atr ? "너무 멀어요" : "" }; });
    return { s, kd, kr, etf, C, atr, V, P, day: s.last_date, fx: rate(s, s.last_date), D };
  }
  /* 매물대(추정) — 최근 60거래일 거래량을 그날 저가~고가에 고르게 나눠 40칸에 쌓는다. 평균의 1.3배 이상이 이어진 구간 가운데 종가 아래에서 가장 가까운 것. 실제 체결 가격별 거래량이 아니다 */
  function shelf(v) {
    if (v.sh !== undefined) return v.sh; const D = v.D.filter(r => r[5] > 0 && r[2] >= r[3]); if (D.length < 40) return (v.sh = null);
    const N = 40, a = Math.min.apply(null, D.map(r => r[3])), b = Math.max.apply(null, D.map(r => r[2])), w = (b - a) / N, f = new Array(N).fill(0); if (!(w > 0)) return (v.sh = null);
    D.forEach(r => { const g = Math.max(r[2] - r[3], w * 1e-3); for (let i = 0; i < N; i++) f[i] += Math.max(0, Math.min(a + w * (i + 1), r[3] + g) - Math.max(a + w * i, r[3])) / g * r[5]; });
    const m = f.reduce((x, y) => x + y, 0) / N * 1.3, Z = []; for (let i = 0; i < N; i++) if (f[i] >= m) { const z = Z[Z.length - 1]; if (z && z[1] === i) z[1] = i + 1; else Z.push([i, i + 1]); }
    const z = Z.filter(q => a + w * q[0] < v.C * (1 - 1e-9)).pop(); return (v.sh = { a, w, f, top: Math.max.apply(null, f), z, lo: z ? a + w * z[0] : null, hi: z ? a + w * z[1] : null });
  }
  /* 가격 채우기 — 변동폭 기준(연구의 E1) / 지지·저항 기준(연구의 E4). 성적을 확인한 값이 아니라 계산을 시작하는 값이다 */
  function fillBy(v, mode, buy) {
    if (!v.atr || !buy) return null; const a = v.atr, n = p => near(p, v.kr, v.etf), dn = p => down(p, v.kr, v.etf); let trig = buy - 1.5 * a, t1 = buy + 1.5 * a, t2 = buy + 3 * a; const w = ["변동폭 1.5배 아래", "변동폭 1.5배 위", "변동폭 3배 위"];
    if (mode === "lv") { if (v.V.sup1 != null && v.V.sup1 - .5 * a < buy) { trig = v.V.sup1 - .5 * a; w[0] = "20일 지지선 조금 아래"; } if (v.V.res1 != null && v.V.res1 >= buy + a) { t1 = v.V.res1; w[1] = "20일 저항선"; } if (v.V.res2 != null && v.V.res2 > t1) { t2 = v.V.res2; w[2] = "60일 저항선"; } else t2 = Math.max(t2, t1 + a); }
    if (mode === "zn") { const z = shelf(v); if (z && z.lo != null && z.lo - .5 * a < buy) { trig = z.lo - .5 * a; w[0] = "매물대 조금 아래"; } else if (v.V.sup1 != null && v.V.sup1 - .5 * a < buy) { trig = v.V.sup1 - .5 * a; w[0] = "20일 지지선 조금 아래"; } }
    const st = trig - GAP[v.kd] * a; if (!(st > 0) || !(dn(st) > 0)) return null;   /* 0 이하로는 팔 수 없다 — 이런 주문을 판 것으로 채점하면 손실이 100%를 넘는다 */
    return { trig: dn(trig), stop: dn(st), t1: n(t1), t2: n(t2), w: w };
  }

  /* ══ 4. 저장 — 지우지 않는다. 취소·보관도 표시만 바꾼다 ══ */
  let DB = null;
  const load = () => { if (DB) return DB; try { DB = JSON.parse(localStorage.getItem(KEY)); } catch (e) { DB = null; } if (!DB || !Array.isArray(DB.o)) DB = { v: 1, o: [] }; return DB; };
  const put = () => { try { localStorage.setItem(KEY, JSON.stringify(DB)); return true; } catch (e) { return false; } };
  /* 알림을 켠 주문 수 — 국장·미장을 합쳐 한국 날짜 하루에 다섯 건. 취소한 주문은 알릴 것이 없어 세지 않는다 */
  const kday = t => new Date(t + 9 * 36e5).toISOString().slice(0, 10), used = () => { const d = kday(Date.now()); return load().o.filter(o => o.al && !o.x && kday(o.at) === d).length; };
  /* 그날 정규장이 열리는 시각. 저장한 뒤에 열리는 장부터만 채점한다 — 이미 시작한 날의 저가로 체결시키지 않는다 */
  function openAt(d, kr) { if (kr) return Date.parse(d + "T09:00:00+09:00"); for (const h of [13, 14]) { const t = Date.parse(`${d}T${h}:30:00Z`); if (new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", hour12: false }).format(t) === "09") return t; } return Date.parse(d + "T14:30:00Z"); }
  /* 확정 일봉을 주문에 붙여 고정한다. 한 번 붙인 봉은 나중에 자료가 바뀌어도 그대로 둔다 */
  function feed(o) {
    if (o.x || o.fin) return false; const s = stock(o.t), D = s && (s.ohlc60 || []).filter(r => r && r[4] > 0); if (!D || !D.length) { o._hold = 1; return false; } delete o._hold;
    const last = o.bars.length ? o.bars[o.bars.length - 1] : [o.day, 0, 0, 0, o.px], ref = D.find(r => r[0] === last[0]); let ch = false;
    if (D[0][0] > last[0]) { o.fin = { st: "na", why: "60거래일 넘게 열지 않아 사이 가격이 비어 있어요" }; return true; }
    if (ref && Math.abs(ref[4] / last[4] - 1) > .005) { o.fin = { st: "na", why: "저장한 뒤 과거 가격이 고쳐졌어요(주식 분할 등)" }; return true; }
    D.filter(r => r[0] > last[0]).forEach(r => { if (o.fin) return; o.bars.push(r.slice(0, 6)); ch = true; const R = judge(o); if (R.end) o.fin = { st: R.st }; });
    return ch;
  }
  const live = o => o.bars.filter(b => openAt(b[0], o.kr) > o.at), judge = o => score(o, live(o), o.fine);
  function result(o) {
    if (o.x) return { st: "cancel", ev: [], left: 0, in: 0 }; if (o.fin && o.fin.st === "na") return { st: "na", ev: [], left: 0, in: 0, why: o.fin.why };
    const R = judge(o); if (R.buy != null) { const l = R.left > 0 ? o.bars[o.bars.length - 1][4] : 0, paid = R.buy * o.q * (1 + o.c[0]), got = (R.in + R.left * l) * (1 - o.c[1]); R.pl = got - paid; R.pr = (got / paid - 1) * 100; R.lastC = l; } return R;
  }
  const SN = { wait: "기다리는 중", none: "매수 미체결", hold: "보유 중", part: "부분 익절", win: "전량 익절", stop: "손절 완료", miss: "손절 미체결", dump: "늦은 손절", end: "기간 끝 정리", na: "검증 불가", cancel: "취소함" };
  const open = r => ["wait", "hold", "part", "miss"].includes(r.st);
  /* 결과를 한 문장으로 — 산 것으로 '봤다'고 적는다. 실제 체결을 보장하지 않는다 */
  function say(o, r) {
    const p = (v, d) => { const f = rate({ currency: "USD" }, d || o.day); return $p(o, v) + (o.kr ? "" : f ? ` (${won(v * f)})` : " (원화 미확인)"); }, b = r.ev.find(e => e.k === "buy"), l = r.ev[r.ev.length - 1], L = live(o), loB = L.slice(0, o.valid).reduce((a, x) => (!a || x[3] < a[3] ? x : a), null), lo = loB && loB[3], loD = loB && loB[0];
    if (r.st === "wait") return L.length ? `아직 ${p(o.buy)}까지 내려오지 않았어요. 가장 낮았던 가격은 ${p(lo, loD)}이에요.` : o._hold ? "이 종목의 가격 자료가 지금 없어 채점을 미뤘어요." : `${nextTx(o)} 장이 끝나면 확정된 가격으로 채점해요.`;
    if (r.st === "none") return r.touch ? `${p(o.buy)}에 닿기만 하고 더 내려가지 않아, 샀다고 보지 않았어요.` : `${p(o.buy)}까지 내려오지 않아 사지 못했어요. 가장 낮았던 가격은 ${p(lo, loD)}이에요.`;
    if (r.st === "na") return r.why + ". 성공이나 실패로 세지 않아요."; if (r.st === "cancel") return `${md(o.x)}에 취소했어요. 기록은 남겨 둬요.`;
    const bt = b.gap && b.px < o.buy ? `${md(b.d)} 시작 가격이 더 낮아 ${p(b.px, b.d)}에 산 것으로 봤고` : `${md(b.d)}에 ${p(b.px, b.d)}에 산 것으로 봤고`;
    if (r.st === "hold") return `${bt}, 아직 익절·손절 가격에 닿지 않았어요.`; if (r.st === "part") return `${bt}, ${md(l.d)}에 ${l.q}주를 ${p(l.px, l.d)}에 팔았어요. ${r.left}주가 남았어요.`;
    if (r.st === "miss") return `${bt}, 손절 감지가 아래로 떨어졌지만 손절 지정가 ${p(o.stop)}보다 낮게 거래돼 아직 팔지 못했어요.`;
    if (r.st === "win") return `${bt}, ${md(l.d)}까지 익절 가격에서 모두 팔았어요.`; if (r.st === "end") return `${bt}, ${o.hold}거래일이 지나 ${md(l.d)} 종가 ${p(l.px, l.d)}에 정리했어요.`;
    if (r.st === "dump") return `${bt}, 급락해 3거래일 동안 손절되지 않아 ${md(l.d)} 시작 가격 ${p(l.px, l.d)}에 정리했어요.`;
    return `${bt}, ${md(l.d)}에 ${p(l.px, l.d)}에 손절했어요.` + (r.amb === l.d ? " 같은 날 익절 가격에도 닿았지만 순서를 알 수 없어 손절로 처리했어요." : "");
  }
  /* 다음 거래일 — 미국은 휴장일 달력으로, 한국은 달력이 없어 날짜를 말하지 않는다 */
  function nextTx(o) { if (o.kr) return "다음 한국 거래일"; for (let i = 1, d = o.day; i < 12; i++) { d = isoAddDays(d, 1); const v = evSess(d); if (v == null) break; if ((v === "open" || v === "early") && openAt(d, 0) > o.at) return `${evMd(d)} 미국`; } return "다음 미국 거래일"; }

  /* ══ 5. 그래프 — 일봉·볼린저밴드·지지·저항·내 가격선 ══ */
  function chart(v, w, n, L, ev) {
    const cl = v.D.map(r => r[4]), bb = v.D.map((r, i) => { if (i < 19) return null; const a = cl.slice(i - 19, i + 1), m = a.reduce((x, y) => x + y, 0) / 20, sd = Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / 19); return [m + 2 * sd, m, m - 2 * sd]; }), V = v.D.slice(-n), B = bb.slice(-n); if (V.length < 5) return `<p class="po-s">일봉 자료가 아직 부족해요.</p>`;
    const H = 268, R = 96, all = V.map(r => r[2]).concat(V.map(r => r[3]), L.map(l => l.v), B.filter(Boolean).map(b => b[0]), B.filter(Boolean).map(b => b[2])), h0 = Math.max.apply(null, all), l0 = Math.min.apply(null, all), pad = (h0 - l0) * .04 || 1, hi = h0 + pad, lo = l0 - pad, y = p => 6 + (hi - p) / (hi - lo) * (H - 28), cw = (w - R - 2) / V.length, x = i => 1 + cw * (i + .5), f = z => z.toFixed(1);
    const line = k => B.map((b, i) => (b ? `${f(x(i))},${f(y(b[k]))}` : "")).filter(Boolean).join(" "), up = B.map((b, i) => (b ? `${f(x(i))},${f(y(b[0]))}` : "")).filter(Boolean), dn = B.map((b, i) => (b ? `${f(x(i))},${f(y(b[2]))}` : "")).filter(Boolean).reverse();
    let g = up.length > 1 ? `<polygon class="bb" points="${up.concat(dn).join(" ")}"/><polyline class="bl" points="${line(0)}"/><polyline class="bl" points="${line(2)}"/><polyline class="bm" points="${line(1)}"/>` : "";
    const Z = shelf(v), bq = L.find(l => l.c === "lb") || L.find(l => l.c === "lp"), xq = L.find(l => l.c === "lx"), pw = w - R; if (bq && xq) g += `<rect class="gp" x="1" width="${f(pw - 1)}" y="${f(y(bq.v))}" height="${f(y(xq.v) - y(bq.v))}"/>`;
    if (Z) Z.f.forEach((q, i) => { const p1 = Math.min(hi, Z.a + Z.w * (i + 1)), p0 = Math.max(lo, Z.a + Z.w * i); if (p1 <= p0 || !(q > 0)) return; const l = q / Z.top * pw * .3, on = Z.z && i >= Z.z[0] && i < Z.z[1]; g += `<rect class="vz${on ? " on" : ""}" x="${f(pw - l)}" width="${f(l)}" y="${f(y(p1) + .6)}" height="${f(Math.max(1, y(p0) - y(p1) - 1.2))}" rx="1"/>`; });
    V.forEach((r, i) => { const c = r[4] >= r[1] ? "cu" : "cd"; g += `<g class="${c}"><line x1="${f(x(i))}" x2="${f(x(i))}" y1="${f(y(r[2]))}" y2="${f(y(r[3]))}"/><rect x="${f(x(i) - cw * .34)}" width="${f(cw * .68)}" y="${f(y(Math.max(r[1], r[4])))}" height="${f(Math.max(1, Math.abs(y(r[1]) - y(r[4]))))}"/></g>`; });
    const q = L.map(l => Object.assign({ y: y(l.v) }, l)).sort((a, b) => a.y - b.y), gp = Math.max(26, Math.min(31, (H - 50) / Math.max(1, L.length))); q.forEach((l, i) => { l.ty = Math.max(l.y, i ? q[i - 1].ty + gp : 10); }); for (let i = q.length - 1, m = H - 34; i >= 0; i--) { if (q[i].ty > m) q[i].ty = m; m = q[i].ty - gp; }
    q.forEach(l => { g += `<g class="${l.c}"><path d="M1 ${f(l.y)}H${f(w - R)}l6 ${f(l.ty - l.y)}h3"${l.da ? ` stroke-dasharray="${l.da}"` : ""}/><text x="${f(w - R + 12)}" y="${f(l.ty)}">${E(l.n)}</text><text class="v" x="${f(w - R + 12)}" y="${f(l.ty + 12.5)}">${E($p(v, l.v))}</text></g>`; });
    (ev || []).forEach(e => { const i = V.findIndex(r => r[0] === e.d); if (i >= 0 && e.px) g += `<circle class="${e.k === "buy" ? "eb" : e.k[0] === "t" ? "et" : "es"}" cx="${f(x(i))}" cy="${f(y(e.px))}" r="4.5"/>`; });
    return `<svg class="po-c" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" role="img" aria-label="실제 일봉과 볼린저밴드, 가격선">${g}<text class="ax" x="1" y="${H - 4}">${md(V[0][0])}</text><text class="ax" x="${f(w - R)}" y="${H - 4}" text-anchor="end">${md(V[V.length - 1][0])}</text></svg>`;
  }

  /* ══ 6. 모양 ══ */
  const CSS = `.pow{position:fixed;inset:0;z-index:65;background:rgba(15,23,42,.42);display:flex;align-items:flex-end;justify-content:center;animation:poF .15s ease-out}@keyframes poF{from{opacity:0}to{opacity:1}}@media (prefers-reduced-motion:reduce){.pow{animation:none}}
.po-d{position:relative;display:flex;flex-direction:column;width:100%;max-width:560px;max-height:calc(100% - 28px);background:var(--surface);color:var(--ink);border-radius:20px 20px 0 0;overflow:hidden;line-height:1.5;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
@media (min-width:700px){.pow{align-items:center}.po-d{border-radius:20px;max-height:calc(100% - 60px)}}
.po-h{display:flex;align-items:flex-start;gap:8px;padding:16px 18px 10px}.po-h>div{flex:1;min-width:0}.po-h small{display:block;font-size:12.5px;font-weight:600;color:var(--cx-ac)}.po-h h2{margin:1px 0 0;font-size:20px;font-weight:700;letter-spacing:-.03em;line-height:1.35}.po-h h2 em{font-style:normal;font-size:13px;font-weight:500;color:var(--muted);margin-left:6px;letter-spacing:0}.po-h h2:focus{outline:none}.po-h p{margin:2px 0 0;font-size:13.5px;color:var(--muted)}.po-h p b{color:var(--ink);font-weight:600}
.po-x{flex:none;display:grid;place-items:center;width:44px;height:44px;margin:-6px -10px 0 0;border:0;border-radius:12px;background:none;color:var(--muted);cursor:pointer}.po-x svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}
.po-b{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 18px 18px}
.po,.po-d{--po-r:#d92f3a;--po-u:#2f6fd6}html[data-theme="dark"] :is(.po,.po-d){--po-r:#ff8a8f;--po-u:#82b4ff}.po .up,.po-d .up{color:var(--po-r)}.po .down,.po-d .down{color:var(--po-u)}
.po{color:var(--ink);line-height:1.5;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.po-c{display:block;overflow:visible}.po-c text{font-size:11px;fill:var(--muted)}.po-c text.v{font-size:12.5px;font-weight:600;fill:var(--ink)}.po-c path{fill:none;stroke-width:1.3}.po-c .bb{fill:var(--cx-ac);opacity:.06}.po-c .bl{fill:none;stroke:var(--cx-ac);opacity:.45}.po-c .bm{fill:none;stroke:var(--faint);stroke-dasharray:3 3;opacity:.8}
.po-c .gp{fill:var(--po-u);opacity:.07}.po-c .vz{fill:var(--muted);opacity:.2}.po-c .vz.on{fill:#9067D8;opacity:.5}html[data-theme="dark"] .po-c .vz.on{fill:#b79bf0;opacity:.55}
.po-zl{display:flex;flex-wrap:wrap;gap:2px 14px;margin:6px 0 0;font-size:12.5px;color:var(--muted)}.po-zl span{display:inline-flex;align-items:center;gap:6px}.po-zl i{width:14px;height:9px;border-radius:2px;background:#9067D8;opacity:.6}.po-zl i.g{background:var(--po-u);opacity:.18}.po-zl b{color:var(--ink);font-weight:600}
.po-cp{width:100%;margin:12px 0 0;border-collapse:collapse;font-size:13.5px}.po-cp th{padding:6px 0;border-bottom:1px solid var(--line);font-size:12.5px;font-weight:500;color:var(--muted);text-align:right}.po-cp th{white-space:nowrap}.po-cp td{padding:9px 0;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}.po-cp :is(th,td):first-child{text-align:left}.po-cp td small{display:block;font-size:12px;color:var(--muted);font-weight:400}.po-cp tr.on td{color:var(--cx-ac);font-weight:600}.po-cp tr.on td small{color:var(--muted)}
.po-c .cu line{stroke:var(--po-r)}.po-c .cu rect{fill:var(--po-r)}.po-c .cd line{stroke:var(--po-u)}.po-c .cd rect{fill:var(--po-u)}.po-c .lp path{stroke:var(--muted)}.po-c .ls path{stroke:var(--cx-ac);opacity:.75}.po-c .lr path{stroke:var(--faint)}.po-c .lb path{stroke:var(--cx-ac);stroke-width:2.2}.po-c .lb text{fill:var(--cx-ac);font-weight:600}.po-c .lt path{stroke:var(--po-r);stroke-width:1.8}.po-c .lt text:not(.v){fill:var(--po-r)}.po-c .lx path{stroke:var(--po-u);stroke-width:1.8}.po-c .lx text:not(.v){fill:var(--po-u)}.po-c :is(.eb,.et,.es){stroke:var(--surface);stroke-width:2}.po-c .eb{fill:var(--cx-ac)}.po-c .et{fill:var(--po-r)}.po-c .es{fill:var(--po-u)}
.po-seg{display:flex;gap:2px;padding:3px;border-radius:11px;background:var(--surface2)}.po-seg button{flex:1;min-width:0;min-height:36px;padding:4px 6px;border:0;border-radius:9px;background:none;color:var(--muted);font:inherit;font-size:13.5px;font-weight:600;white-space:nowrap;cursor:pointer}.po-seg button[aria-pressed=true]{background:var(--surface);color:var(--cx-ac);box-shadow:0 1px 3px rgba(20,40,80,.12)}html[data-theme="dark"] .po-seg button[aria-pressed=true]{background:var(--cx-soft)}
.po-seg.sm{display:inline-flex}.po-seg.sm button{flex:none;min-height:30px;padding:2px 11px;font-size:12.5px}@media (max-width:374px){.po-seg.sm button{padding:2px 7px}}
.po-hd{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 10px;margin:22px 0 8px;font-size:16px;font-weight:700;letter-spacing:-.03em;white-space:nowrap}.po-hd small{font-size:12.5px;font-weight:500;color:var(--muted)}
.po-s{margin:6px 0 0;font-size:13px;color:var(--muted);word-break:keep-all}.po-s b{color:var(--ink);font-weight:600}
.po-no{margin:10px 0 0;padding:12px 14px;border-radius:14px;background:var(--cx-soft);font-size:13.5px;word-break:keep-all}.po-no>b{display:block;font-size:14.5px}.po-no details{margin-top:4px}.po-no summary,.po-f>summary{cursor:pointer;list-style:none;min-height:32px;display:flex;align-items:center;color:var(--cx-ac);font-weight:600;font-size:13px}.po-no summary::-webkit-details-marker,.po-f>summary::-webkit-details-marker{display:none}
.po-t{width:100%;border-collapse:collapse;font-size:12.5px}.po-t th{padding:5px 0;border-bottom:1px solid var(--line);color:var(--muted);font-weight:500;text-align:right}.po-t td{padding:6px 0;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}.po-t :is(th,td):first-child{text-align:left}
.po-rc{display:flex;justify-content:space-between;gap:10px;margin:0 0 3px}.po-rc b{font-size:14.5px}.po-rc span{font-size:14.5px;font-weight:700;color:var(--muted)}.po-rf{margin:14px 0 0;font-size:12.5px;color:var(--muted);word-break:keep-all}.po-rf b{margin-right:7px;font-size:13px;font-weight:600;color:var(--ink)}.po-chips{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:6px;margin:8px 0 0}.po-chips button i{display:block;font-style:normal;font-size:11.5px;color:var(--faint)}.po-chips button{min-width:0;min-height:48px;padding:5px 10px;border:1px solid var(--line);border-radius:12px;background:none;color:var(--muted);font:inherit;font-size:12px;line-height:1.35;text-align:left;cursor:pointer}.po-chips button b{display:block;font-size:13.5px;font-weight:600;color:var(--ink)}.po-chips button[aria-pressed=true]{border-color:var(--cx-ac);background:var(--cx-soft)}.po-chips button:disabled{opacity:.6;cursor:default}
.po-ld{--c:var(--buy);border:1px solid var(--line);border-radius:14px;overflow:hidden}.po-ld>.po-i,.po-ld>.bu{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,158px);align-items:center;gap:0 12px;padding:9px 12px 9px 18px}.po-ld>*+*{border-top:1px solid var(--line)}.po-ld>*::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--c)}.po-ld [data-f^=t]{--c:#e5484d}.po-ld [data-f=t1]{--c:#f2898c}.po-ld [data-f=trig]{--c:#7fa9ee}.po-ld [data-f=stop]{--c:#2f6fd6}.po-ld .po-i>span{margin:0;font-size:14.5px;color:var(--ink);grid-column:1}.po-ld .po-i>small b{font-size:13.5px;font-weight:600}.po-ld [data-f^=t][data-f$="1"]>small b,.po-ld [data-f=t2]>small b{color:#d92f3a}.po-ld [data-f=trig]>small b,.po-ld [data-f=stop]>small b{color:#2f6fd6}html[data-theme=dark] .po-ld [data-f=t1]>small b,html[data-theme=dark] .po-ld [data-f=t2]>small b{color:#ff8a8f}html[data-theme=dark] .po-ld [data-f=trig]>small b,html[data-theme=dark] .po-ld [data-f=stop]>small b{color:#82b4ff}.po-ld .po-i>small{grid-column:1;margin:0;font-size:12.5px}.po-ld .po-i>i{grid-column:2;grid-row:1/3;height:42px}.po-ld .bu{--c:#13815d;background:var(--surface2);font-size:14.5px;font-weight:600}.po-ld .bu b{text-align:right;font-size:17px;padding-right:12px}.po-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 12px;margin-top:12px}.po-g .w{grid-column:1/-1}.po-i{display:block;min-width:0}.po-i>span{display:block;margin-bottom:4px;font-size:13px;font-weight:600;color:var(--muted)}.po-i i{display:flex;align-items:center;height:46px;padding:0 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface);font-style:normal;font-size:16px;color:var(--muted)}.po-i i:focus-within{border-color:var(--cx-ac);box-shadow:0 0 0 1px var(--cx-ac)}.po-i input{flex:1;min-width:0;height:100%;padding:0 0 0 3px;border:0;outline:0;background:none;color:var(--ink);font:inherit;font-size:17px;font-weight:600;letter-spacing:-.02em}.po-i input::placeholder{color:var(--faint);font-weight:400;font-size:14px}.po-i small{display:block;margin-top:4px;font-size:12px;line-height:1.45;color:var(--muted);word-break:keep-all}.po-i.bad i{border-color:var(--sell)}
.po-l{margin:12px 0 0;padding:0}.po-l>div{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:9px 0;border-bottom:1px solid var(--line);font-size:14px}.po-l dt{flex:none;color:var(--muted)}.po-l dd{margin:0;text-align:right;font-weight:600}.po-l dd small{display:block;font-size:12px;font-weight:400;color:var(--muted)}
.po-f{border-bottom:1px solid var(--line)}.po-f>summary{min-height:50px;color:var(--ink);font-size:14.5px;justify-content:space-between;gap:10px}.po-f>summary small{font-size:12.5px;font-weight:500;color:var(--muted);text-align:right;word-break:keep-all}.po-f>div{padding:0 0 14px}.po-f h4{margin:10px 0 6px;font-size:13px;font-weight:600;color:var(--muted)}.po-f ul{margin:6px 0 0;padding:0 0 0 16px;font-size:13px;color:var(--muted);word-break:keep-all}.po-f li{margin:3px 0}
.po-k{display:flex;align-items:center;gap:10px;min-height:44px;font-size:14px;cursor:pointer}.po-k input{width:20px;height:20px;margin:0;accent-color:var(--cx-ac)}.po-k small{flex:none;margin-left:auto;font-size:12.5px;color:var(--muted)}.po-k span{min-width:0;font-weight:600}.po-k em{display:block;font-style:normal;font-size:12px;font-weight:400;color:var(--muted);word-break:keep-all}.po-k.off{padding-top:6px;cursor:default}.po-k.off span{color:var(--muted)}.po-ks{display:flex;flex-wrap:wrap;gap:0 18px}
.po-rk{margin:18px 0 0;padding:14px;border-radius:14px;background:var(--cx-soft)}.po-rk h3{margin:0 0 4px;font-size:14.5px;font-weight:700;letter-spacing:-.03em}.po-rk dl{margin:0}.po-rk dl>div{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:7px 0}.po-rk dt{min-width:0;font-size:13.5px;font-weight:600}.po-rk dd{flex:none;margin:0;font-size:15px;font-weight:700;text-align:right}.po-rk :is(dt,dd) small{display:block;font-size:12px;font-weight:400;color:var(--muted)}.po-rk dd.down small{color:var(--muted)}.po-bar{display:flex;gap:2px;height:8px;margin:4px 0 0}.po-bar i{border-radius:2px;background:var(--po-u)}.po-bar .dn{border-radius:4px 2px 2px 4px}.po-bar .up{flex:1;border-radius:2px 4px 4px 2px;background:var(--po-r)}.po-bl{display:flex;justify-content:space-between;margin:4px 0 6px;font-size:12px;font-weight:600}.po-rk .po-s{margin-top:2px;font-size:12.5px}.po-s b.down{color:var(--po-u)}.po-ft p i{font-style:normal;font-weight:600}
.po-w{margin:14px 0 0;padding:0;list-style:none}.po-w li{position:relative;margin:5px 0;padding-left:14px;font-size:13px;color:var(--ink);word-break:keep-all}.po-w li::before{content:"";position:absolute;left:0;top:8px;width:6px;height:6px;border-radius:50%;background:var(--sell)}
.po-ft{display:flex;align-items:center;gap:12px;padding:10px 18px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--line);background:var(--surface)}.po-ft p{flex:1;min-width:0;margin:0;font-size:12.5px;color:var(--muted);line-height:1.4}.po-ft p b{display:block;color:var(--ink);font-size:14.5px;font-weight:600}
.po-go{flex:none;min-height:48px;padding:0 20px;border:0;border-radius:13px;background:#2f6fd6;color:#fff;font:inherit;font-size:15.5px;font-weight:700;cursor:pointer}.po-go:disabled{background:var(--surface2);color:var(--faint);cursor:default}
.po-bt{min-height:40px;padding:0 14px;border:1px solid var(--line);border-radius:11px;background:none;color:var(--ink);font:inherit;font-size:13.5px;font-weight:600;cursor:pointer}.po-bs{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.po-sum{margin:0;padding:14px 0 12px;border-bottom:1px solid var(--line)}.po-sum b{display:block;font-size:17px;font-weight:700;letter-spacing:-.03em}.po-sum span{display:block;margin-top:2px;font-size:13px;color:var(--muted);word-break:keep-all}
.po-o{border-bottom:1px solid var(--line)}.po-o>button{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;width:100%;padding:13px 0;border:0;background:none;color:inherit;font:inherit;letter-spacing:inherit;text-align:left;cursor:pointer}.po-o>button b{font-size:15.5px;font-weight:700}.po-o>button b small{margin-left:5px;font-size:12px;font-weight:500;color:var(--muted)}.po-o>button .st{font-size:13.5px;font-weight:600;color:var(--muted);text-align:right;white-space:nowrap}.po-o>button .st.on{color:var(--cx-ac)}.po-o>button p{grid-column:1/-1;margin:2px 0 0;font-size:13px;color:var(--muted);word-break:keep-all}.po-o>button .nw{display:inline-block;width:6px;height:6px;margin:0 0 3px 5px;border-radius:50%;background:var(--po-r)}.po-o>div{padding:0 0 16px}
.po-tl{margin:12px 0 0;padding:0;list-style:none}.po-tl li{position:relative;display:flex;gap:10px;padding:0 0 10px 16px;font-size:13.5px}.po-tl li::before{content:"";position:absolute;left:0;top:7px;width:7px;height:7px;border-radius:50%;background:var(--faint)}.po-tl li:not(:last-child)::after{content:"";position:absolute;left:3px;top:16px;bottom:-5px;width:1px;background:var(--line)}.po-tl li.b::before{background:var(--cx-ac)}.po-tl li.t::before{background:var(--po-r)}.po-tl li.x::before{background:var(--po-u)}.po-tl time{flex:none;width:38px;color:var(--muted)}.po-tl span{color:var(--muted)}
.po-e{padding:26px 0;text-align:center;font-size:14px;color:var(--muted);word-break:keep-all}.po-pk{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.po-pk button{min-height:38px;padding:0 13px;border:1px solid var(--line);border-radius:19px;background:none;color:var(--ink);font:inherit;font-size:13.5px;font-weight:600;cursor:pointer}
:is(.pow,.po) :is(button,input,summary):focus-visible{outline:2px solid var(--cx-ac);outline-offset:-2px;border-radius:9px}.po-i input:focus-visible{outline:none}@media (max-width:359px){.po-i input{font-size:15.5px}.po-i i{padding:0 9px}.po-go{padding:0 15px}}`;
  const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
  const seg = (k, L, on, sm) => `<div class="po-seg${sm ? " sm" : ""}" role="group">${L.map(x => `<button type="button" data-po-${k}="${x[0]}" aria-pressed="${String(on) === String(x[0])}">${x[1]}</button>`).join("")}</div>`;

  /* ══ 7. 과거 결과 표 — 연구 기록(backtest/paper-table.json)을 그대로 보여 준다 ══ */
  let TBL = null, tblP = null; const table = () => tblP || (tblP = fetch("backtest/paper-table.json").then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => (TBL = j)));
  const TN = { gold: "황금신호", strict: "기회신호", multi: "정밀신호", strong: "매수신호" };
  function tier(s) { try { const r = window.__muKit.rowOf(s), k = ["gold", "strict", "multi", "strong"].find(k => r && r.on && r.on[k] && r.on[k].last === 0); return k || null; } catch (e) { return null; } }
  const past = (v, k) => (TBL && k ? (TBL[TB[v.kd] || v.kd] || {})[k] : null), sg = n => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%";
  function noPick(v, k) {
    const t = past(v, k), row = (p, i) => { const a = t[1][i + 1]; return a ? `<tr><td>${p.n}</td><td>${a[1]}%</td><td class="${ud(a[4])}">${sg(a[4])}</td><td class="${ud(a[5])}">${sg(a[5])}</td></tr>` : ""; };
    return `<div class="po-no"><p class="po-rc"><b>검증된 추천 가격</b><span>없음</span></p>${t ? `<details><summary>시험 결과 보기</summary><p class="po-s">아래 참고 가격 일곱 자리를 과거 자료로 시험했지만 기준을 넘은 곳이 없었어요.</p><table class="po-t"><thead><tr><th>${KN[v.kd]} · ${TN[k]}</th><th>산 비율</th><th>신호당 수익</th><th>시가에 샀다면</th></tr></thead><tbody>${v.P.map(row).join("")}</tbody></table><p class="po-s">2022~2026년 신호 ${nf(t[1][0])}건, 10거래일 뒤 종가 기준, 비용을 뺀 값이에요. 못 산 신호는 0%로 넣었어요. 2017~2021년까지 두 기간 모두 기준을 넘은 자리는 없었어요.</p></details>` : `<p class="po-s">${k ? "시험 결과를 불러오지 못했어요." : "지금은 매수 신호가 없는 종목이라 비교할 과거 결과도 없어요."}</p>`}</div>`;
  }

  /* ══ 8. 주문 창 ══ */
  let W = null, F = null, VW = null, lastFocus = null;
  function shell() {
    if (W) return W; lastFocus = document.activeElement; W = document.createElement("div"); W.className = "pow"; W.innerHTML = `<div class="po-d cx" role="dialog" aria-modal="true" aria-labelledby="poT"></div>`; document.body.appendChild(W); document.documentElement.style.overflow = "hidden";
    W.addEventListener("click", e => { if (e.target === W) close(); else click(e); }); W.addEventListener("input", input); W.addEventListener("change", change); W.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); close(); } }); return W;
  }
  function close() { if (!W) return; W.remove(); W = F = VW = null; document.documentElement.style.overflow = ""; try { if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true }); } catch (e) { } }
  const X = `<button type="button" class="po-x" data-po-close aria-label="닫기"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
  function start(t, pre) {
    const s = stock(t); if (!s || !["USD", "KRW"].includes(s.currency) || !has(s.price)) { toast("이 종목은 모의주문을 만들 수 없어요"); return; }
    VW = view(s); const c = JSON.parse(localStorage.getItem(KEY + "-in") || "{}");
    F = { t: t, src: null, mode: "atr", buy: "", trig: "", stop: "", t1: "", t2: "", r: 50, by: VW.fx ? "won" : "qty", won: c.won || "", qty: "", valid: 1, hold: 20, al: 0, ab: 1, at: 1, ax: 1, n: 40, k: tier(s), w: [] };
    if (pre) { ["buy", "trig", "t1", "qty"].forEach(k => { if (pre[k]) F[k] = String(pre[k]); }); if (pre.qty) F.by = "qty"; if (pre.trig || pre.t1) { F.mode = "me"; if (pre.trig && VW.atr) F.stop = String(down(pre.trig - GAP[VW.kd] * VW.atr, VW.kr, VW.etf)); if (pre.t1) F.t2 = String(near(pre.t1 + 1.5 * (VW.atr || 0), VW.kr, VW.etf)); } else auto(); }
    shell(); table().then(() => { if (F && F.t === t) paint(); }); paint(); const h = W.querySelector("#poT"); if (h) h.focus({ preventScroll: true });
  }
  function auto() { const b = num(F.buy), r = F.mode === "me" ? null : fillBy(VW, F.mode, b); if (F.mode !== "me") { ["trig", "stop", "t1", "t2"].forEach(k => { F[k] = r ? String(r[k]) : ""; }); F.w = r ? r.w : []; } }
  /* 입력값 → 계산. 투자금은 수량에만 쓰고 가격에는 쓰지 않는다 */
  function calc() {
    const v = VW, o = { kr: v.kr, buy: num(F.buy), trig: num(F.trig), stop: num(F.stop), t1: num(F.t1), t2: num(F.t2), bad: {} }, c = costOf(v.kd, o.buy || v.C), w = num(F.won); o.c = c;
    if (F.by === "won") o.q = o.buy && w && v.fx ? Math.floor(w / (v.fx * o.buy * (1 + c[0])) + 1e-9) : null; else o.q = num(F.qty) ? Math.floor(num(F.qty)) : null;
    if (o.buy && o.trig && o.trig >= o.buy) o.bad.trig = "매수가보다 낮아야 해요"; if (o.trig && o.stop && o.stop > o.trig) o.bad.stop = "감지가보다 높을 수 없어요"; if (o.buy && o.t1 && o.t1 <= o.buy) o.bad.t1 = "매수가보다 높아야 해요"; if (o.t1 && o.t2 && o.t2 < o.t1) o.bad.t2 = "1차보다 낮을 수 없어요";
    if (o.q) { o.q1 = Math.min(o.q, Math.max(1, Math.floor(o.q * F.r / 100))); o.q2 = o.q - o.q1; if (o.buy) { o.cost = o.buy * o.q; o.fee = o.cost * c[0]; o.pay = o.cost + o.fee; const g = (p, q) => p * q * (1 - c[1]); if (o.t1) o.g1 = g(o.t1, o.q1) - o.pay * o.q1 / o.q; if (o.t1 && o.t2) o.g2 = g(o.t1, o.q1) + g(o.t2, o.q2) - o.pay; if (o.stop) { o.gx = g(o.stop, o.q) - o.pay; if (VW.atr) { o.low = Math.max(0, o.stop - VW.atr); o.gm = g(o.low, o.q) - o.pay; } } o.gt = o.q2 ? o.g2 : o.g1; o.rr = o.gx < 0 && o.gt != null ? o.gt / -o.gx : null; if (F.by === "won" && w) o.rest = w - o.pay * v.fx; } }
    o.ok = !!(o.buy && o.trig && o.stop && o.t1 && o.t2 && o.q >= 1 && !Object.keys(o.bad).length); return o;
  }
  const W2 = (v, p, big) => (v.kr ? "" : v.fx ? `(${won(p * v.fx)})` : "(원화 미확인)");
  const money = (v, p, g) => (p == null ? "–" : `${p < 0 ? "−" : g && p > 0 ? "+" : ""}${$p(v, Math.abs(p))}${v.kr ? "" : ` <small>${v.fx ? `(${p < 0 ? "−" : g && p > 0 ? "+" : ""}${won(Math.abs(p) * v.fx)})` : "(원화 미확인)"}</small>`}`);
  function field(k, n, o, base, why) { const p = o[k], bad = o.bad[k]; return `<label class="po-i${bad ? " bad" : ""}${k === "buy" ? " w" : ""}" data-f="${k}"><span>${n}</span><i>${VW.kr ? "₩" : "$"}<input inputmode="decimal" autocomplete="off" data-po-in="${k}" value="${E(F[k])}" placeholder="${k === "buy" ? "참고 가격을 고르거나 직접 입력" : ""}"></i><small data-po-u="${k}">${under(k, o, base, why)}</small></label>`; }
  function under(k, o) {
    const p = o[k], v = VW; if (o.bad[k]) return o.bad[k]; if (!p) return k === "buy" ? "살 가격을 정하면 나머지를 채워 드려요" : "";
    const a = W2(v, p).replace(/[()]/g, ""); return k === "buy" ? `${a ? a + " · " : ""}종가보다 ${pc((p / v.C - 1) * 100)}` : `${o.buy ? `<b>${pc((p / o.buy - 1) * 100)}</b>` : ""}${a ? `<br>${a}` : ""}`;
  }
  function risks(o) {
    const v = VW, s = v.s, L = [], ed = s.earnings && s.earnings.date, B = v.D.slice(-20), tv = B.length ? B.reduce((a, r) => a + (r[5] || 0) * r[4], 0) / B.length : 0;
    if (s.earnings_hold) L.push("실적 발표 앞뒤라 사이트의 신호도 보류 중이에요."); else if (ed && ed > v.day && ed <= isoAddDays(v.day, Math.ceil(F.hold * 1.5))) L.push(`${md(ed)}에 실적 발표가 ${s.earnings.estimated ? "예상돼요" : "예정돼 있어요"}. 발표 뒤 크게 벌어져 시작할 수 있어요.`);
    if (!v.kr) { const ev = nextSessionEvents(v.day); if (ev.length) L.push(`${md(ev[0].date)} ${[...new Set(ev.map(x => evName(String(x.name || x.type || ""))))].slice(0, 2).join(" · ")} 발표가 있어요.`); }
    if (o.buy && o.buy >= v.C * 1.0001) L.push("지정가가 종가보다 높아요. 시작 가격에 바로 살 수 있어요."); if (o.q && o.buy && tv && o.q * o.buy > tv * .01) L.push("하루 거래대금의 1%가 넘는 금액이라 실제로는 다 사지 못할 수 있어요."); if (tv && tv * (v.kr ? 1 : v.fx || 1400) < 1e9) L.push("하루 거래대금이 10억원 아래로 적은 종목이에요.");
    if (v.kd === "lev") L.push("레버리지 상품은 하루에 두세 배로 움직여 손절 가격을 건너뛰는 일이 잦아요."); return L;
  }
  const lines = o => { const V = VW.V, a = [{ v: VW.C, n: "종가", c: "lp" }]; if (V.sup1 != null) a.push({ v: V.sup1, n: "지지 20일", c: "ls", da: "4 3" }); if (V.res1 != null) a.push({ v: V.res1, n: "저항 20일", c: "lr", da: "4 3" }); if (o.buy && Math.abs(o.buy / VW.C - 1) < .5) { if (Math.abs(o.buy / VW.C - 1) < 1e-4) a.shift(); a.push({ v: o.buy, n: "매수", c: "lb" }); } if (o.trig && !o.bad.trig) a.push({ v: o.trig, n: "손절 감지", c: "lx" }); if (o.t1 && !o.bad.t1) a.push({ v: o.t1, n: "1차 익절", c: "lt" }); if (o.t2 && !o.bad.t2) a.push({ v: o.t2, n: "2차 익절", c: "lt" }); return a.filter((l, i) => !a.some((m, j) => j > i && l.v === m.v)); };
  const outHtml = o => { const v = VW, row = (a, b, c) => `<div><dt>${a}</dt><dd class="${c || ""}">${b}</dd></div>`; if (!o.buy || !o.q) return F.by === "won" && num(F.won) && o.buy && o.q === 0 ? `<p class="po-s">이 금액으로는 1주를 살 수 없어요. 1주에 ${v.kr ? won(o.buy) : W2(v, o.buy).slice(1, -1)}이에요.</p>` : `<p class="po-s">매수가와 ${F.by === "won" ? "투자금" : "주수"}을 넣으면 계산해요.</p>`;
    return `<dl class="po-l">${row(F.by === "won" ? "살 수 있는 수량" : "수량", nf(o.q) + "주")}${row("매수 금액", money(v, o.cost))}${o.rest != null ? row("남는 현금", won(o.rest)) : ""}${row("살 때 비용", money(v, o.fee) + `<small>수수료와 미끄러짐 ${(o.c[0] * 100).toFixed(2)}%, 팔 때 ${(o.c[1] * 100).toFixed(2)}%</small>`)}${o.g1 != null ? row(`1차 익절 (${nf(o.q1)}주)`, money(v, o.g1, 1), o.g1 < 0 ? "down" : "up") : ""}${o.g2 != null && o.q2 ? row(`2차까지 모두 (${nf(o.q)}주)`, money(v, o.g2, 1), o.g2 < 0 ? "down" : "up") : ""}</dl>${o.q === 1 ? `<p class="po-s">1주라 나눠 팔 수 없어 1차 익절에서 모두 팔아요.</p>` : ""}`; };
  /* 저장 전 확인 — 손절 지정가에 팔렸을 때의 손실이 기준이고, 팔리지 않으면 더 커질 수 있다는 것을 같은 자리에 적는다 */
  const riskHtml = o => { const v = VW; if (!o.ok || o.gx == null) return ""; const up = Math.max(0, o.gt), dn = -o.gx, w = up + dn > 0 ? Math.max(6, Math.min(94, dn / (up + dn) * 100)) : 50, R = o.rr;
    return `<section class="po-rk" aria-label="저장 전 확인"><h3>저장 전에 확인하세요</h3><dl><div><dt>예상 최대 손실금<small>손절 지정가에 모두 팔렸을 때</small></dt><dd class="down">${money(v, o.gx)}<small>넣는 돈의 ${pc(o.gx / o.pay * 100)}</small></dd></div>
      <div><dt>손익비<small>${R > 0 ? "손실 1에 이익이 몇인지" : "비용을 빼면 남는 이익이 없어요"}</small></dt><dd>${R > 0 ? `1 : ${R.toFixed(2)}` : "–"}</dd></div></dl>
      <div class="po-bar" aria-hidden="true"><i class="dn" style="width:${w.toFixed(1)}%"></i><i class="up"></i></div><p class="po-bl"><span class="down">손실 ${v.kr || !v.fx ? $p(v, dn) : won(dn * v.fx)}</span><span class="up">이익 ${v.kr || !v.fx ? $p(v, up) : won(up * v.fx)}</span></p>
      <dl><div><dt>손절이 안 팔릴 위험<small>과거 ${KN[v.kd]} 손절 기준</small></dt><dd>${MISS[v.kd]}<small>그날 못 팔았어요</small></dd></div></dl>${o.gm != null ? `<p class="po-s">안 팔리고 하루 변동폭만큼 더 내리면 손실이 <b class="down">${v.kr || !v.fx ? $p(v, -o.gm) : won(-o.gm * v.fx)}</b>까지 커져요. 더 내리면 더 커질 수 있어요.</p>` : ""}</section>`; };
  const footHtml = o => `<p>${o.buy && o.q ? `<b>${$p(VW, o.buy)} × ${nf(o.q)}주</b>${o.ok && o.gx != null ? `최대 손실 <i class="down">${VW.kr || !VW.fx ? $p(VW, -o.gx) : won(-o.gx * VW.fx)}</i>${o.rr > 0 ? ` · 1 : ${o.rr.toFixed(2)}` : ""}` : VW.kr ? "" : VW.fx ? won(o.cost * VW.fx) : "원화 미확인"}` : "실제 주문이 아니에요"}</p><button type="button" class="po-go" data-po-save${o.ok ? "" : " disabled"}>모의주문 저장</button>`;
  const when = () => `${F.valid === 1 ? "다음 거래일 하루" : F.valid + "거래일"} · 최대 ${F.hold}거래일 보유`;
  function alHtml() { const n = used(), full = n >= MAXA; return `<label class="po-k"><input type="checkbox" data-po-al${F.al ? " checked" : ""}${full ? " disabled" : ""}><span>사이트 접속 알림<em>다음에 사이트를 열 때 결과를 모아 보여 줘요</em></span><small>오늘 ${n}/${MAXA}건</small></label>${F.al ? `<div class="po-ks">${[["ab", "매수 체결"], ["at", "익절"], ["ax", "손절"]].map(x => `<label class="po-k"><input type="checkbox" data-po-ak="${x[0]}"${F[x[0]] ? " checked" : ""}>${x[1]}</label>`).join("")}</div>` : ""}<div class="po-k off"><input type="checkbox" disabled aria-label="휴대폰 푸시 알림(준비 중)"><span>휴대폰 푸시 알림<em>사이트를 닫아도 휴대폰에 뜨는 알림이에요. 보내 주는 서버가 아직 없어 켤 수 없어요</em></span><small>준비 중</small></div><p class="po-s">${full ? "<b>오늘 쓸 수 있는 알림 5건을 모두 썼어요.</b> 주문은 저장할 수 있어요. " : ""}국장과 미장을 합쳐 하루 5건이고, 이 기기에서 저장한 주문으로 세요. 결과는 장이 끝난 뒤 확정된 가격으로 채점해요.</p>`; }
  function paint() {
    const v = VW, o = calc(), d = W.firstChild, b0 = d.querySelector(".po-b"), y = b0 ? b0.scrollTop : 0, src = v.P.find(p => p.k === F.src), pw = src && past(v, F.k), ph = pw && !src.no && pw[1][+src.k[1]], op = [...d.querySelectorAll("details[data-k]")].filter(x => x.open).map(x => x.dataset.k);
    d.innerHTML = `<div class="po-h"><div><small>모의주문봇 BETA</small><h2 id="poT" tabindex="-1">${E(v.s.name || v.s.ticker)}<em>${E(v.s.ticker)}</em></h2><p><b>${$p(v, v.C)}</b> ${W2(v, v.C)} · ${md(v.day)} 종가</p></div>${X}</div><div class="po-b">
      <div class="po-hd" style="margin-top:4px"><small>볼린저밴드 20일 · 지지·저항</small>${seg("n", [[20, "20일"], [40, "40일"], [60, "60일"]], F.n, 1)}</div><div data-po-chart></div><div data-po-zl>${zoneHtml(o)}</div>${v.V.sup1 != null || v.V.res1 != null ? `<p class="po-s">${[["지지", v.V.sup1], ["저항", v.V.res1]].filter(x => x[1] != null).map(x => `20일 ${x[0]} ${$p(v, x[1])}${v.kr ? "" : " " + W2(v, x[1])}`).join("<br>")}</p>` : ""}${noPick(v, F.k)}
      <div class="po-hd">매수</div><div class="po-g" style="margin-top:0">${field("buy", "지정가 매수가", o)}</div><p class="po-rf"><b>기술적 참고 가격</b>차트에서 계산한 자리예요. 추천이 아니에요</p><div class="po-chips">${v.P.map(p => `<button type="button" data-po-p="${p.k}" aria-pressed="${F.src === p.k}"${p.v == null ? " disabled" : ""}><b>${p.n}</b>${p.v == null ? p.no : $p(v, p.v)}${p.v != null && p.no ? `<i>${p.no}</i>` : ""}</button>`).join("")}</div>${src ? `<p class="po-s">${src.why}.${ph ? ` 과거 ${TN[F.k]} 때 이 자리는 100번 중 ${ph[1]}번 체결됐어요.` : ""}</p>` : ""}
      <div class="po-hd">손절 · 익절${seg("m", [["atr", "변동폭"], ["lv", "지지·저항"], ["zn", "매물대"], ["me", "직접"]], F.mode, 1)}</div>
      <div class="po-ld">${field("t2", "2차 익절가", o)}${field("t1", "1차 익절가", o)}<div class="bu"><span>매수가</span><b data-po-lb>${o.buy ? $p(v, o.buy) : "–"}</b></div>${field("trig", "손절 감지가", o)}${field("stop", "손절 지정가", o)}</div>
      <p class="po-s">감지가에 닿으면 지정가로 팔아요. 급락하면 안 팔릴 수 있어요.</p><div data-po-cp>${cmpHtml(o)}</div>${F.mode !== "me" && o.buy && !o.trig ? `<p class="po-s"><b>하루 변동폭이 너무 커서 손절 가격을 계산할 수 없어요.</b> 직접 정해 주세요.</p>` : ""}
      <div class="po-hd">1차에 팔 비율${seg("r", [[30, "30%"], [50, "50%"], [70, "70%"], [100, "전부"]], F.r, 1)}</div>
      <div class="po-hd">얼마나 살까요${v.kr || v.fx ? seg("by", [["won", "원화"], ["qty", "주수"]], F.by, 1) : ""}</div>
      <div class="po-g" style="margin-top:0"><label class="po-i w"><i>${F.by === "won" ? "₩" : ""}<input inputmode="numeric" autocomplete="off" data-po-in="${F.by}" value="${E(F.by === "won" && num(F.won) ? nf(num(F.won)) : F[F.by])}" placeholder="${F.by === "won" ? "투자금" : "몇 주 살지"}">${F.by === "won" ? "원" : "주"}</i></label></div>${!v.kr && !v.fx ? `<p class="po-s">환율을 확인하지 못해 주수로만 계산해요.</p>` : ""}<div data-po-out>${outHtml(o)}</div><div data-po-risk>${riskHtml(o)}</div>
      ${(r => (r.length ? `<ul class="po-w">${r.map(x => `<li>${E(x)}</li>`).join("")}</ul>` : ""))(risks(o))}
      <div style="margin-top:14px;border-top:1px solid var(--line)"><details class="po-f" data-k="when"><summary>주문 기간<small data-po-when>${when()}</small></summary><div><h4>이 기간 안에 못 사면 취소</h4>${seg("v", [[1, "1거래일"], [3, "3거래일"], [5, "5거래일"]], F.valid)}<h4>산 뒤 이만큼 지나면 종가에 정리</h4>${seg("h", [[5, "5거래일"], [10, "10거래일"], [20, "20거래일"]], F.hold)}</div></details>
      <details class="po-f" data-k="al"><summary>알림<small>${F.al ? [["ab", "체결"], ["at", "익절"], ["ax", "손절"]].filter(x => F[x[0]]).map(x => x[1]).join(" · ") || "선택 없음" : "꺼짐"}</small></summary><div data-po-alb>${alHtml()}</div></details></div>
      <p class="po-s">${v.kr ? "" : (typeof fxNote === "function" ? fxNote(v.day, 1) + ". " : "")}저장하면 가격·환율·주수·규칙이 그대로 고정돼요. 투자금은 이 기기 밖으로 보내지 않아요.</p></div><div class="po-ft">${footHtml(o)}</div>`;
    op.forEach(k => { const x = d.querySelector(`details[data-k="${k}"]`); if (x) x.open = true; }); draw(o); d.querySelector(".po-b").scrollTop = y;
  }
  function zoneHtml(o) { const v = VW, z = shelf(v); if (!z) return ""; return `<p class="po-zl">${z.lo == null ? `<span>종가 아래에 거래가 몰린 가격대가 없어요</span>` : `<span><i></i>매물대(추정) <b>${$p(v, z.lo)}~${$p(v, z.hi)}</b></span>`}${o.buy && o.trig && !o.bad.trig ? `<span><i class="g"></i>손절 폭 <b>${pc((o.trig / o.buy - 1) * 100)}</b></span>` : ""}</p>`; }
  /* 기준만 바꿔 나란히 — 잃는 돈을 똑같이 맞추면 손절 폭이 넓을수록 살 수 있는 수량이 줄어든다 */
  function cmpHtml(o) {
    const v = VW; if (!o.buy || !v.atr) return ""; const c = o.c, one = s => o.buy * (1 + c[0]) - s * (1 - c[1]), base = o.gx < 0 && o.q ? -o.gx : null, L = [["atr", "변동폭", "1.5배 아래"], ["lv", "지지선", "20일 최저가 아래"], ["zn", "매물대", "거래 몰린 곳 아래(추정)"]].map(m => { const r = fillBy(v, m[0], o.buy); return r && { k: m[0], n: m[1], s: m[0] === "zn" && r.w[0].startsWith("20") ? "매물대 없음 · 지지선 사용" : m[2], t: r.trig, q: base ? Math.floor(base / one(r.stop) + 1e-9) : null }; }).filter(Boolean);
    return `<table class="po-cp"><thead><tr><th>손절 기준</th><th>감지가</th>${base ? "<th>같은 손실이면</th>" : ""}</tr></thead><tbody>${L.map(x => `<tr class="${x.k === F.mode ? "on" : ""}"><td>${x.n}<small>${x.s}</small></td><td>${$p(v, x.t)}<small>${pc((x.t / o.buy - 1) * 100)}</small></td>${base ? `<td>${nf(x.q)}주</td>` : ""}</tr>`).join("")}</tbody></table><p class="po-s">${base ? `손실을 ${v.kr || !v.fx ? $p(v, base) : won(base * v.fx)}으로 똑같이 맞춘 수량이에요. ` : ""}과거 시험에서 세 기준의 성적은 비슷했어요.</p>`;
  }
  const draw = o => { const c = W.querySelector("[data-po-chart]"); if (c) c.innerHTML = chart(VW, Math.max(260, c.clientWidth), F.n, lines(o)); };
  function soft(skip) { const o = calc(); ["buy", "trig", "stop", "t1", "t2"].forEach(k => { const u = W.querySelector(`[data-po-u="${k}"]`), i = W.querySelector(`[data-po-in="${k}"]`); if (u) { u.innerHTML = under(k, o); u.closest(".po-i").classList.toggle("bad", !!o.bad[k]); } if (i && k !== skip && i.value !== F[k]) i.value = F[k]; }); { const b = W.querySelector("[data-po-lb]"); if (b) b.textContent = o.buy ? $p(VW, o.buy) : "–"; } W.querySelector("[data-po-out]").innerHTML = outHtml(o); W.querySelector("[data-po-risk]").innerHTML = riskHtml(o); W.querySelector("[data-po-zl]").innerHTML = zoneHtml(o); W.querySelector("[data-po-cp]").innerHTML = cmpHtml(o); W.querySelector(".po-ft").innerHTML = footHtml(o); draw(o); W.querySelectorAll("[data-po-p]").forEach(b => b.setAttribute("aria-pressed", b.dataset.poP === F.src)); W.querySelectorAll("[data-po-m]").forEach(b => b.setAttribute("aria-pressed", b.dataset.poM === F.mode)); }
  function input(e) { const i = e.target.closest("[data-po-in]"); if (!i || !F) return; const k = i.dataset.poIn; F[k] = i.value; if (k === "won") { const n = num(i.value), at = i.value.length - i.selectionStart; F.won = n ? String(Math.round(n)) : ""; i.value = n ? nf(Math.round(n)) : ""; const p = Math.max(0, i.value.length - at); try { i.setSelectionRange(p, p); } catch (x) { } } if (k === "buy") { F.src = null; auto(); } else if (["trig", "stop", "t1", "t2"].includes(k)) { F.mode = "me"; F.w = []; } soft(k); }
  function change(e) { const t = e.target; if (!F) return; if (t.matches("[data-po-al]")) { F.al = t.checked ? 1 : 0; paint(); } else if (t.matches("[data-po-ak]")) F[t.dataset.poAk] = t.checked ? 1 : 0; }
  function save() {
    const v = VW, o = calc(); if (!o.ok) return; const now = Date.now(), al = F.al && used() < MAXA ? { b: F.ab, t: F.at, x: F.ax } : null;
    load().o.unshift({ id: now.toString(36), v: RULE, t: v.s.ticker, n: v.s.name || v.s.ticker, kd: v.kd, kr: v.kr ? 1 : 0, day: v.day, at: now, px: v.C, buy: o.buy, trig: o.trig, stop: o.stop, t1: o.t1, t2: o.t2, q: o.q, q1: o.q1, tick: tickOf(o.buy, v.kr, v.etf), valid: F.valid, hold: F.hold, c: o.c, fx: v.fx, atr: v.atr, src: F.src, mode: F.mode, sig: F.k, al: al, seen: 0, bars: [] });
    if (!put()) { DB.o.shift(); toast("저장 공간이 부족해 저장하지 못했어요"); return; } try { if (num(F.won)) localStorage.setItem(KEY + "-in", JSON.stringify({ won: String(num(F.won)) })); } catch (e) { }
    toast("모의주문을 저장했어요"); F = null; list(); refresh(); document.querySelectorAll("[data-pocnt]").forEach(e => { e.textContent = window.PAPER.count(); }); if (typeof renderSoon === "function" && document.body.classList.contains("cu-on")) renderSoon();
  }

  /* ══ 9. 저장한 주문 — 창과 로봇 탭이 같은 화면을 쓴다 ══ */
  const HOST = new Set(); let OP = null, OLD = false;
  function sync() { let ch = false; load().o.forEach(o => { ch = feed(o) || ch; }); if (ch) put(); }
  function listHtml() {
    sync(); const A = load().o.map(o => ({ o: o, r: result(o) })), S = A.filter(a => !a.o.hid), on = S.filter(a => open(a.r)), done = S.filter(a => !open(a.r)), last = S.reduce((m, a) => a.r.ev.reduce((x, e) => (e.d > x ? e.d : x), a.r.st === "none" && a.r.end > m ? a.r.end : m), ""), T = { b: 0, t: 0, x: 0, n: 0 };
    S.forEach(a => { a.r.ev.forEach(e => { if (e.d !== last) return; if (e.k === "buy") T.b++; else if (e.k === "t1" || e.k === "t2") T.t++; else if (e.k !== "miss") T.x++; }); if (a.r.st === "none" && a.r.end === last) T.n++; });
    const sum = !S.length ? "" : last ? `<b>${md(last)} 결과</b><span>산 주문 ${T.b} · 못 산 주문 ${T.n} · 익절 ${T.t} · 손절·정리 ${T.x}</span>` : `<b>기다리는 주문 ${on.length}건</b><span>장이 끝나면 확정된 가격으로 채점해요</span>`;
    return `${S.length ? `<p class="po-sum">${sum}</p>` : ""}${S.length ? "" : `<p class="po-e">저장한 모의주문이 없어요.<br>종목 카드 아래 '모의주문 해보기'를 눌러 만들어 보세요.</p>`}${on.length ? `<div class="po-hd">진행 중 <small>${on.length}건</small></div>${on.map(row).join("")}` : ""}${done.length ? `<div class="po-hd">끝난 주문 <small>${done.length}건</small></div>${done.slice(0, OLD ? 999 : 8).map(row).join("")}${done.length > 8 && !OLD ? `<div class="po-bs"><button type="button" class="po-bt" data-po-old>${done.length - 8}건 더 보기</button></div>` : ""}` : ""}
      ${pickHtml()}<div style="margin-top:20px;border-top:1px solid var(--line)"><details class="po-f"><summary>채점 방법<small>장 마감 뒤 확정된 가격</small></summary><div><ul><li>지정가보다 한 호가 더 내려가야 산 것으로 봐요. 닿기만 하면 미체결이에요.</li><li>주문을 저장한 뒤에 열리는 장부터 채점해요.</li><li>산 다음에만 익절·손절을 봐요. 산 날의 고가는 사기 전일 수 있어 익절로 세지 않아요.</li><li>같은 날 익절과 손절에 모두 닿고 순서를 모르면 손절로 처리해요.</li><li>시작 가격이 손절 지정가보다 낮으면 그날은 '손절 미체결'이에요. 3거래일 안에 못 팔면 다음 시작 가격에 정리해요.</li><li>수수료·세금·미끄러짐을 뺀 손익이에요. 실제 체결을 보장하지 않아요.</li></ul></div></details>
      <details class="po-f"><summary>알림과 백업<small>이 기기에만 저장</small></summary><div><p class="po-s">알림을 켠 주문의 결과는 다음에 사이트를 열 때 모아서 보여 줘요(하루 5건까지). 사이트를 닫아도 오는 휴대폰 푸시 알림은 아직 없어요.</p><div class="po-bs"><button type="button" class="po-bt" data-po-exp>파일로 백업</button><label class="po-bt" style="display:inline-flex;align-items:center">백업 불러오기<input type="file" accept="application/json" data-po-imp hidden></label>${load().o.some(o => o.hid) ? `<button type="button" class="po-bt" data-po-unhide>보관한 주문 다시 보기</button>` : ""}</div></div></details></div>`;
  }
  function pickHtml() { let L = []; try { L = window.__muKit.sigRows().filter(r => ["gold", "strict", "multi", "strong"].some(k => r.on[k] && r.on[k].last === 0)).slice(0, 12).map(r => r.s); } catch (e) { } return `<div class="po-hd">오늘의 후보</div><div class="po-no"><b>조건을 충족한 후보가 없어요</b>신호 네 가지와 종목군 네 가지를 묶어 과거 자료로 시험했지만 기준을 넘은 매수 자리가 없었어요. 그래서 추천하지 않아요.</div>${L.length ? `<p class="po-s" style="margin-top:12px">신호가 켜진 종목에서 직접 만들어 볼 수 있어요.</p><div class="po-pk">${L.map(s => `<button type="button" data-po-new="${E(s.ticker)}">${E(s.name || s.ticker)}</button>`).join("")}</div>` : ""}`; }
  function row(a) {
    const o = a.o, r = a.r, on = OP === o.id, pl = r.pr != null ? `<span class="${ud(r.pr)}">${pc(r.pr)}</span>` : "", nw = o.al && fresh(o, r) ? `<i class="nw" aria-label="새 결과"></i>` : "";
    return `<div class="po-o"><button type="button" data-po-o="${o.id}" aria-expanded="${on}"><b>${E(o.n)}<small>${E(o.t)}</small>${nw}</b><span class="st${open(r) ? " on" : ""}">${SN[r.st]} ${pl}</span><p>${say(o, r)}</p></button>${on ? `<div>${detail(o, r)}</div>` : ""}</div>`;
  }
  function detail(o, r) {
    const p = v => $p(o, v) + (o.kr ? "" : o.fx ? ` <small>(${won(v * o.fx)})</small>` : " <small>(원화 미확인)</small>"), KT = { buy: ["b", "매수"], t1: ["t", "1차 익절"], t2: ["t", "2차 익절"], stop: ["x", "손절"], late: ["x", "늦게 손절"], miss: ["x", "손절 미체결"], dump: ["x", "시작 가격에 정리"], end: ["", "기간 끝 정리"] }, l = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
    const chk = [r.amb, r.same].filter(Boolean).filter(d => !(o.fine && o.fine[d]))[0], old = chk && o.bars.length && (Date.now() - Date.parse(chk)) / 864e5 > 6;
    return `<div data-po-oc="${o.id}"></div><ol class="po-tl"><li><time>${md(o.day)}</time><div>저장 <span>종가 ${p(o.px)}</span></div></li>${r.ev.map(e => `<li class="${KT[e.k][0]}"><time>${md(e.d)}</time><div>${KT[e.k][1]} ${e.px ? `<span>${$p(o, e.px)} × ${nf(e.q)}주</span>` : `<span>지정가보다 낮게 거래</span>`}</div></li>`).join("")}${r.st === "none" ? `<li><time>${md(r.end)}</time><div>매수 미체결 <span>${r.touch ? "닿기만 함" : "가격이 오지 않음"}</span></div></li>` : ""}</ol>
      ${r.pl != null ? `<dl class="po-l">${l(r.left ? "지금까지 손익" : "손익", `<span class="${ud(r.pl)}">${r.pl > 0 ? "+" : ""}${money(o, r.pl)} · ${pc(r.pr, 2)}</span>`)}${r.left ? l("남은 수량", `${nf(r.left)}주 <small>마지막 종가 ${$p(o, r.lastC)}로 계산</small>`) : ""}</dl>` : ""}
      ${r.same && !(o.fine && o.fine[r.same]) ? `<p class="po-s">산 날(${md(r.same)}) 고가가 1차 익절 가격을 넘었지만, 사기 전일 수 있어 익절로 세지 않았어요.</p>` : ""}${chk ? (old ? `<p class="po-s">5분봉은 최근 5거래일만 볼 수 있어 순서를 더 확인할 수 없어요.</p>` : `<div class="po-bs"><button type="button" class="po-bt" data-po-5m="${o.id}" data-d="${chk}">5분봉으로 순서 확인</button></div>`) : ""}
      <details class="po-f"><summary>저장할 때 고정한 값<small>${md(o.day)} 기준</small></summary><div><dl class="po-l" style="margin:0">${l("지정가 매수", p(o.buy))}${l("손절 감지가", p(o.trig))}${l("손절 지정가", p(o.stop))}${l("1차 익절", p(o.t1) + `<small>${nf(o.q1)}주</small>`)}${o.q > o.q1 ? l("2차 익절", p(o.t2) + `<small>${nf(o.q - o.q1)}주</small>`) : ""}${l("수량", nf(o.q) + "주")}${l("기간", `${o.valid}거래일 유효 · 최대 ${o.hold}거래일`)}${o.kr ? "" : l("환율", o.fx ? `1달러 ${o.fx.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}원` : "미확인")}${l("비용", `살 때 ${(o.c[0] * 100).toFixed(2)}% · 팔 때 ${(o.c[1] * 100).toFixed(2)}%`)}${o.al ? l("알림", [["b", "체결"], ["t", "익절"], ["x", "손절"]].filter(x => o.al[x[0]]).map(x => x[1]).join(" · ") || "없음") : ""}</dl></div></details>
      <div class="po-bs">${r.st === "wait" ? `<button type="button" class="po-bt" data-po-cancel="${o.id}">주문 취소</button>` : ""}<button type="button" class="po-bt" data-po-card="${E(o.t)}">종목 카드</button><button type="button" class="po-bt" data-po-hid="${o.id}">보관하기</button></div>`;
  }
  function drawList(root) { root.querySelectorAll("[data-po-oc]").forEach(b => { const o = load().o.find(x => x.id === b.dataset.poOc), s = o && stock(o.t); if (!o || !b.clientWidth) return; const r = result(o), pre = s ? (s.ohlc60 || []).filter(x => x && x[4] > 0 && x[0] <= o.day) : [], D = pre.concat(o.bars); if (D.length < 5) return; const L = [{ v: o.buy, n: "매수", c: "lb" }, { v: o.trig, n: "손절 감지", c: "lx" }, { v: o.t1, n: "1차 익절", c: "lt" }]; if (o.t2 !== o.t1) L.push({ v: o.t2, n: "2차 익절", c: "lt" }); b.innerHTML = chart({ D: D, kr: o.kr }, Math.max(260, b.clientWidth), 40, L, r.ev); }); }
  const paintList = root => { root.innerHTML = listHtml(); drawList(root); };
  function list() { shell(); F = VW = null; const d = W.firstChild; d.innerHTML = `<div class="po-h"><div><small>모의주문봇 BETA</small><h2 id="poT" tabindex="-1">나의 모의주문</h2><p>실제 주문이 아니에요</p></div>${X}</div><div class="po-b" data-po-list></div>`; paintList(d.querySelector("[data-po-list]")); d.querySelector("#poT").focus({ preventScroll: true }); seen(); }
  function refresh() { HOST.forEach(h => { if (h.isConnected) paintList(h); else HOST.delete(h); }); if (W && W.querySelector("[data-po-list]")) paintList(W.querySelector("[data-po-list]")); }
  /* 로봇 화면 안에 붙인다 */
  function mount(h) { if (!HOST.has(h)) { h.classList.add("po", "cx"); h.addEventListener("click", click); h.addEventListener("change", imp); HOST.add(h); } paintList(h); seen(); }
  let rz = 0; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (W && F) draw(calc()); HOST.forEach(h => h.isConnected && drawList(h)); if (W && !F) drawList(W); }, 150); });

  /* ══ 10. 알림 — 새로 생긴 결과 세기 ══ */
  const evN = (o, r) => (o.al ? r.ev.filter(e => (e.k === "buy" ? o.al.b : e.k === "t1" || e.k === "t2" ? o.al.t : o.al.x)).length + (r.st === "none" && o.al.b ? 1 : 0) : 0), fresh = (o, r) => evN(o, r) > (o.seen || 0);
  function news() { sync(); return load().o.map(o => ({ o: o, r: result(o) })).filter(a => fresh(a.o, a.r)); }
  function seen() { setTimeout(() => { let ch = 0; load().o.forEach(o => { const n = evN(o, result(o)); if (n > (o.seen || 0)) { o.seen = n; ch = 1; } }); if (ch) put(); }, 1500); }

  /* 5분봉 순서 확인 — 누를 때만 조회. 일봉의 고가·저가를 담지 못한 날(국장 15:00 이후 등)은 확인 불가로 둔다 */
  async function five(id, d, b) {
    const o = load().o.find(x => x.id === id), day = o && o.bars.find(x => x[0] === d); if (!day) return; b.disabled = true; b.textContent = "확인하는 중이에요";
    try { const c = await idFetch(o.t), off = c.d.gmtoffset || 0, S = c.d.bars.filter(x => { const t = new Date((x[0] + off) * 1000), m = t.getUTCHours() * 60 + t.getUTCMinutes(); return t.toISOString().slice(0, 10) === d && (o.kr ? m >= 540 && m < 930 : m >= 570 && m < 960); }).map(x => x.slice(1, 5)), hi = Math.max.apply(null, S.map(x => x[1])), lo = Math.min.apply(null, S.map(x => x[2]));
      if (S.length < 30 || hi < day[2] * .998 || lo > day[3] * 1.002) { b.textContent = "5분봉이 모자라 확인할 수 없어요"; return; } const f = Object.assign({}, o.fine, { [d]: S }), R = score(o, live(o), f); if (R.amb === d || R.same === d) { b.textContent = "같은 5분 안이라 순서를 알 수 없어요"; return; }
      o.fine = f; if (o.fin && !R.end) delete o.fin; else if (R.end) o.fin = { st: R.st }; put(); toast("5분봉으로 다시 채점했어요"); refresh();
    } catch (e) { b.disabled = false; b.textContent = "불러오지 못했어요. 다시 누르기"; }
  }
  async function imp(e) { const i = e.target.closest && e.target.closest("[data-po-imp]"); if (!i || !i.files[0]) return; try { const j = JSON.parse(await i.files[0].text()), h = new Set(load().o.map(o => o.id)), a = (j.o || []).filter(o => o && o.id && o.t && !h.has(o.id) && Array.isArray(o.bars)); DB.o = DB.o.concat(a).sort((x, y) => y.at - x.at); put(); toast(a.length ? `${a.length}건을 불러왔어요` : "새로 불러올 주문이 없어요"); refresh(); } catch (x) { toast("백업 파일을 읽지 못했어요"); } }
  function click(e) {
    const q = s => e.target.closest(s); let b;
    if (q("[data-po-close]")) return close(); if ((b = q("[data-po-new]"))) return start(b.dataset.poNew);
    if (F) {
      if ((b = q("[data-po-p]"))) { const p = VW.P.find(x => x.k === b.dataset.poP); F.src = p.k; F.buy = String(p.v); auto(); return paint(); }
      if ((b = q("[data-po-m]"))) { F.mode = b.dataset.poM; auto(); return paint(); } if ((b = q("[data-po-n]"))) { F.n = +b.dataset.poN; return paint(); } if ((b = q("[data-po-r]"))) { F.r = +b.dataset.poR; return paint(); }
      if ((b = q("[data-po-by]"))) { const o = calc(); if (b.dataset.poBy === "qty" && o.q) F.qty = String(o.q); if (b.dataset.poBy === "won" && o.pay && VW.fx) F.won = String(Math.ceil(o.pay * VW.fx)); F.by = b.dataset.poBy; return paint(); }
      if ((b = q("[data-po-v]"))) { F.valid = +b.dataset.poV; return paint(); } if ((b = q("[data-po-h]"))) { F.hold = +b.dataset.poH; return paint(); } if (q("[data-po-save]")) return save(); return;
    }
    if ((b = q("[data-po-o]"))) { OP = OP === b.dataset.poO ? null : b.dataset.poO; return refresh(); } if (q("[data-po-old]")) { OLD = true; return refresh(); }
    if ((b = q("[data-po-cancel]"))) { const o = load().o.find(x => x.id === b.dataset.poCancel); if (o && result(o).st === "wait") { o.x = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10); put(); refresh(); } return; }
    if ((b = q("[data-po-hid]"))) { const o = load().o.find(x => x.id === b.dataset.poHid); if (o) { o.hid = 1; put(); toast("보관했어요. 기록은 지우지 않아요"); refresh(); } return; } if (q("[data-po-unhide]")) { load().o.forEach(o => { delete o.hid; }); put(); return refresh(); }
    if ((b = q("[data-po-card]"))) { close(); return gotoStock(b.dataset.poCard); } if ((b = q("[data-po-5m]"))) return five(b.dataset.po5m, b.dataset.d, b);
    if (q("[data-po-exp]")) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(load())], { type: "application/json" })); a.download = "paper-orders" + ".json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  }
  document.addEventListener("change", e => { if (W && W.contains(e.target)) imp(e); });
  window.PAPER = { open: start, list: list, mount: mount, close: close, news: news, count: () => load().o.filter(o => !o.hid).length, score: score, tickOf: tickOf, down: down, costOf: costOf, isOpen: () => !!W, _db: () => load(), _view: view, _fill: fillBy };
})();
