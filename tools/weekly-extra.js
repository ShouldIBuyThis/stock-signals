/* 주간 브리핑 — 테마·개별주·요일별 강약 집계(읽기 전용 · 표시 전용)
 *
 * 저장된 종가(signals.json hist)와 저장된 자료만 센다. 신호·등급은 사이트 함수(evaluate → currentMultiRanked → sbDailyTier · sbGoldCands)를
 * 하네스로 그대로 돌려 읽는다(재구현 없음, §0). 산식·순위·원장은 건드리지 않는다.
 * 발행본(wr-*.json)은 고치지 않는다. 결과는 따로 backtest/weekly/wx-<같은 날짜>.json에 둔다.
 *
 * 사용: node tools/weekly-extra.js --issue backtest/weekly/wr-2027-01-02.json [--out 파일]
 *   테마 = 사이트의 종목 분류(category). 종목 2개 이상인 테마만 순위에 넣는다(1개짜리는 종목 등락일 뿐이라 single에 따로).
 *   테마 등락 = 소속 종목 등락의 단순 평균. 레버리지 상품은 사이트 규칙대로 하루 등락을 배수로 나눈 뒤 이어 붙인다.
 *   상대강도 = 테마 등락 − 같은 기간 지수(미국 SPY · 한국 KODEX 200).
 *   흐름 = 지난주와 이번 주 순위의 위쪽 1/3 안팎: new(밖→안) · keep(안→안) · fade(안→밖).
 */
const fs = require('fs'), path = require('path');
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const outPath = arg('--out') && path.resolve(arg('--out')), issPath = path.resolve(arg('--issue'));
process.chdir(path.join(__dirname, '..'));
const J = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
const I = J(issPath), raw = J('signals.json'), env = J('backtest/theme_env.json', {}), ok = v => typeof v === 'number' && isFinite(v), r2 = v => ok(v) ? Math.round(v * 100) / 100 : null;

/* 1. 사이트 판정 그대로 */
const H = require('./_harness'), c = H.loadPage({ patch: [] }); c.raw = raw;
const site = JSON.parse(c.runInPage(`(() => {
  state.data = normalize(raw); const L = allStocks(), mm = new Map(currentMultiRanked().map(x => [x.ticker, x])), g = new Set((() => { try { return sbGoldCands(L).map(x => x.s ? x.s.ticker : x.ticker); } catch (e) { return []; } })()), o = {};
  L.forEach(s => { let t = null; try { t = sbDailyTier(s, mm); } catch (e) {} o[s.ticker] = { n: s.name, c: s.category || '기타', x: levX(s.ticker), sg: g.has(s.ticker) ? 'gold' : t ? (/기회/.test(t) ? 'opp' : /정밀/.test(t) ? 'pre' : 'buy') : null, gr: s.sig ? s.sig.grade : null, hold: !!s.earnings_hold, ln: s.sig ? s.sig.line || '' : '' }; });
  return JSON.stringify({ o, only: [...THEME_ONLY_TICKERS], cong: [...CONGRESS_TICKERS] });
})()`));
const FUND = new Set((fs.readFileSync('main.py', 'utf8').match(/NO_EARNINGS_TICKERS = \{([\s\S]*?)\}/) || ['', ''])[1].match(/"([^"]+)"/g).map(x => x.slice(1, -1)).concat(site.only));
const SKIP = new Set(['국장', '미국 지수', '한국 지수', '정치·의회 거래']), isKR = t => /\.K[SQ]$/.test(t);

/* 2. 기간 — 한 주의 시작 전 마지막 종가부터 마지막 종가까지. 지난주도 같은 방법 */
const F = raw.hist_fields || (raw.stocks[0].hist_fields), ix = k => F.indexOf(k), iD = ix('date'), iP = ix('price'), iC = ix('change_1d'), iV = ix('vol_ratio');
const mon = I.week[0], back = n => new Date(Date.parse(mon + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10), pm = back(7), end = I.brief.days[4].d;
const S = raw.stocks.map(s => ({ t: s.ticker, kr: isKR(s.ticker), cur: s.currency, h: s.hist.map(r => [r[iD], r[iP], r[iC], r[iV]]), ...(site.o[s.ticker] || { n: s.name, c: s.category, x: 1, sg: null }) }));
const cut = (s, a, b) => { const e = s.h.filter(r => r[0] < a).pop(), w = s.h.filter(r => r[0] >= a && r[0] < b); return e && w.length ? { e, w } : null; };
const ret = (s, a, b) => { const k = cut(s, a, b); if (!k) return null; return s.x > 1 ? (k.w.reduce((m, r) => m * (1 + (r[2] || 0) / 100 / s.x), 1) - 1) * 100 : (k.w[k.w.length - 1][1] / k.e[1] - 1) * 100; };
const nx = new Date(Date.parse(end + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
S.forEach(s => { s.r = ret(s, mon, nx); s.p = ret(s, pm, mon); const k = cut(s, mon, nx); s.vol = k ? k.w.map(r => r[3]).filter(ok).reduce((a, v, i, A) => a + v / A.length, 0) : null; });
const by = t => S.find(s => s.t === t), B = { us: by('SPY'), kr: by('069500.KS') }, lastOf = s => s.h[s.h.length - 1];

/* 3. 근거 — 저장돼 있는 것만. 없으면 비운다 */
const KEY = { '광통신': 'optical', '데이터센터': 'datacenter', '반도체·GPU': 'ai_semi', '반도체·메모리': 'hbm', '방산·드론': 'defense', '빅테크': 'bigtech', '산업재': 'industrials', '소프트웨어': 'software', '암호화폐': 'crypto', '양자컴퓨팅': 'quantum', '에너지·원전': 'nuclear', '우주·UAM': 'space', '원자재·구리': 'copper', '원자재·금': 'gold', '원자재·유가': 'oil', '원자재·희토류': 'rare_earth', '전기차·자율주행': 'autonomous', '주택': 'homebuilder', '헬스케어': 'healthcare', '경기방어': 'staples', '금융': 'financials', '리츠': 'reit' };
const optDays = (a, b) => { const o = []; for (let t = Date.parse(a + 'T00:00:00Z'); t < Date.parse(b + 'T00:00:00Z'); t += 864e5) { const d = new Date(t).toISOString().slice(0, 10), j = J(`backtest/option_history/${d.slice(0, 4)}/${d.slice(5, 7)}/${d}.json`, null); if (j && j.t && Object.keys(j.t).length > 50) o.push(j); } return o; };
const O1 = optDays(mon, nx), O0 = optDays(pm, mon);
const callSh = (D, ts) => { let c = 0, p = 0; D.forEach(j => { const a = j.fields.indexOf('vol_call'), b = j.fields.indexOf('vol_put'); ts.forEach(t => { const r = j.t[t]; if (r && ok(r[a]) && ok(r[b])) { c += r[a]; p += r[b]; } }); }); return c + p > 0 ? c / (c + p) * 100 : null; };
const rank = (t, k) => { const T = (I.types || {})[t] || {}, i = (T.order || []).findIndex(x => (Array.isArray(x) ? x[0] : x) === k), r = (T.rows || []).find(x => x.k === k); return i >= 0 ? i + 1 : r ? r.r : null; };

/* 4. 테마 */
function themes(mk) {
  const kr = mk === 'kr', g = {}, b = B[mk]; S.filter(s => s.kr === kr && !SKIP.has(s.c) && ok(s.r)).forEach(s => (g[s.c] = g[s.c] || []).push(s));
  const avg = (L, k) => { const v = L.map(s => s[k]).filter(ok); return v.length ? v.reduce((a, x) => a + x, 0) / v.length : null; };
  const all = Object.entries(g).map(([n, L]) => ({ n, L, k: L.length, r: avg(L, 'r'), p: avg(L, 'p'), up: L.filter(s => s.r > 0).length, vol: avg(L.filter(s => s.x === 1), 'vol') }));
  const A = all.filter(x => x.k >= 2).sort((a, c) => c.r - a.r), P = [...A].filter(x => ok(x.p)).sort((a, c) => c.p - a.p), T = Math.ceil(A.length / 3);
  return { n: A.length, top: T, single: all.filter(x => x.k < 2).map(x => ({ n: x.n, t: x.L[0].t, r: r2(x.r) })), rows: A.map((x, i) => {
    const pr = P.indexOf(x) + 1 || null, r = i + 1, key = kr ? null : KEY[x.n] || null, e = key && (env.th || {})[key], c1 = kr ? null : callSh(O1, x.L.map(s => s.t)), c0 = kr ? null : callSh(O0, x.L.map(s => s.t)), one = [...x.L].filter(s => s.x === 1).sort((a, c) => c.r - a.r);
    return { n: x.n, key, k: x.k, r: r2(x.r), p: r2(x.p), rs: r2(x.r - b.r), prs: ok(x.p) ? r2(x.p - b.p) : null, rk: r, pk: pr, up: x.up, st: !pr ? null : r <= T ? (pr > T ? 'new' : 'keep') : pr <= T ? 'fade' : null,
      ev: { vol: r2(x.vol), call: c1 == null || c0 == null ? null : [r2(c0), r2(c1)], econ: e ? e.st : null, liq: key ? rank('liq', key) : null, opt: key ? rank('opt', key) : null },
      tk: one.map(s => [s.t, r2(s.r)]) };
  }) };
}

/* 5. 개별주 — ETF·레버리지·지수 상품은 뺀다 */
const SEC = ['CRWD', 'PANW', 'NET', '053800.KQ'];   // 보안 회사만. 소프트웨어 전체에 붙이지 않는다
const NEWS = { 'AI 반도체 수출 규제': ['반도체·GPU', '반도체·메모리', '반도체·파운드리', '반도체', '반도체 장비'], '엔비디아': ['반도체·GPU'], '메모리 반도체 가격': ['반도체·메모리', '반도체'], '구리 가격': ['원자재·구리', '철강·금속'], '금·은 가격': ['원자재·금'], '국제유가': ['원자재·유가', '정유'], '호르무즈 해협 긴장': ['원자재·유가', '정유', '해운'], '데이터센터 건설·전력': ['데이터센터', '에너지·원전', '전력기기·원전'], '대규모 정전': ['에너지·원전', '전력기기·원전'], '원전·우라늄': ['에너지·원전', '전력기기·원전'], '전력 요금·전력망': ['에너지·원전', '전력기기·원전'], '전기차·테슬라': ['전기차·자율주행', '2차전지·배터리'], '가상자산': ['암호화폐'], '희토류·핵심광물 공급': ['원자재·희토류'], '스페이스X 주가·상장': ['우주·UAM'], '비만 치료제': ['헬스케어', '바이오'], 'FDA 신약 심사': ['헬스케어', '바이오'], '미국 약값 정책': ['헬스케어', '바이오'], '주택시장': ['주택', '리츠'], '개인정보 유출 사고': SEC, '사이버 공격': SEC, '빅테크 규제·소송': ['빅테크'], '연준 금리 인상 전망': ['금융', '은행·증권·보험'] };
const week = []; I.brief.days.forEach(d => (d.news || []).forEach((n, i) => { if (!week.some(x => x.n === n.n)) week.push({ n: n.n, x: n.x, d: d.d, w: d.w, t: n.t, url: n.url, top: i + 1 }); }));
const newsOf = (c, t) => { const L = week.filter(n => (NEWS[n.n] || []).some(x => x === c || x === t)).sort((a, b) => b.x - a.x); return L[0] ? { n: L[0].n, x: L[0].x, d: L[0].d, w: L[0].w, url: L[0].url, t: L[0].t } : null; };
const one = S.filter(s => s.x === 1 && !FUND.has(s.t) && !SKIP.has(s.c) && ok(s.r));
function stocks(mk) {
  const kr = mk === 'kr', b = B[mk], L = one.filter(s => s.kr === kr), dn = cut(b, mon, nx).w.filter(r => r[2] < 0).map(r => r[0]), bd = Object.fromEntries(cut(b, mon, nx).w.map(r => [r[0], r[2]]));
  const on = (s, f) => dn.filter(d => { const r = s.h.find(x => x[0] === d); return r && f(r[2], bd[d]); }).length;
  const row = (s, x) => ({ t: s.t, n: s.n, c: s.c, r: r2(s.r), ex: r2(s.r - b.r), px: lastOf(s)[1], d: lastOf(s)[0], sg: s.sg, gr: s.gr, hold: s.hold || undefined, nw: newsOf(s.c, s.t), ...x });
  const U = [...L].sort((a, c) => c.r - a.r), sixty = s => { const f = s.h[0][1], l = lastOf(s)[1], g = b.h[0][1], h = lastOf(b)[1]; return ((l / f) / (h / g) - 1) * 100; };
  const lag = kr ? null : L.map(s => { const k = KEY[s.c], e = k && (env.th || {})[k]; return e && e.st === 'up' && e.good * 2 >= e.of && ok(e.yr && e.yr[3]) && e.yr[3] < 0 ? { s, e, q: sixty(s) } : null; }).filter(x => x && x.q < 0).sort((a, c) => a.q - c.q);
  const pick = []; (lag || []).forEach(x => { if (pick.length < 5 && pick.filter(y => y.s.c === x.s.c).length < 2) pick.push(x); });
  return { n: L.length, upn: L.filter(s => s.r > 0).length, dn: dn.length, up: U.slice(0, 5).map(s => row(s)), down: U.slice(-5).reverse().map(s => row(s)),
    hold: dn.length >= 2 ? L.map(s => ({ s, k: on(s, v => v > 0) })).filter(x => x.k >= Math.ceil(dn.length * 0.75) && x.s.r > 0).sort((a, c) => c.k - a.k || c.s.r - a.s.r).slice(0, 5).map(x => row(x.s, { k: x.k })) : [],
    worse: dn.length >= 2 ? L.map(s => ({ s, k: on(s, (v, w) => v < w) })).filter(x => x.k === dn.length && x.s.r < b.r).sort((a, c) => a.s.r - c.s.r).slice(0, 5).map(x => row(x.s, { k: x.k })) : [],
    lag: lag && { n: lag.length, days: b.h.length - 1, from: b.h[0][0], rows: pick.map(x => row(x.s, { q: r2(x.q), ty: r2(x.e.yr[3]), g: [x.e.good, x.e.of, x.e.bad || 0] })) } };
}

/* 6. 요일별 강한·약한 테마와 대표 종목 */
const days = I.brief.days.map(d => { const o = { d: d.d }; ['us', 'kr'].forEach(mk => { if (d[mk] === 'closed') return; const g = {}; S.filter(s => s.kr === (mk === 'kr') && !SKIP.has(s.c)).forEach(s => { const r = s.h.find(x => x[0] === d.d); if (r && ok(r[2])) (g[s.c] = g[s.c] || []).push([s, r[2] / s.x]); });
    const A = Object.entries(g).filter(([, L]) => L.length >= 2).map(([n, L]) => ({ n, r: L.reduce((a, x) => a + x[1], 0) / L.length, L: L.filter(x => x[0].x === 1 && !FUND.has(x[0].t)).sort((a, b) => b[1] - a[1]) })).sort((a, b) => b.r - a.r); if (!A.length) return;
    const z = (x, i) => ({ n: x.n, r: r2(x.r), t: x.L.length ? [(i ? x.L[x.L.length - 1] : x.L[0])[0].t, r2((i ? x.L[x.L.length - 1] : x.L[0])[1])] : null }); o[mk] = { hi: z(A[0], 0), lo: z(A[A.length - 1], 1) }; }); return o; });

/* 7. 로봇별 — 전진 기록에 저장된 그대로. 쉰 이유는 그날 저장된 신호값을 고정 규칙에 비춰 적는다 */
const RF = J('backtest/robot-forward.json', null); let robots = null;
if (RF && I.brief.robot && I.brief.robot.from) { const w = RF.days.filter(d => d.eq && d.d >= +mon.replace(/-/g, '') && d.d <= +end.replace(/-/g, '')), no = k => w.every(d => !(d.sig || {})[k] || (Array.isArray(d.sig[k]) && !d.sig[k].length));
  robots = I.brief.robot.robots.map(r => ({ no: r.no, held: ((RF.acc[r.no] || {}).held || []).length, idle: r.no === 2 ? 'cash' : 'QQQ', why: { 1: no('tq') && 'tq', 2: no('bu') && 'bu', 3: no('ai') && 'ai', 4: no('gold') && 'gold', 5: no('strong') && no('care') && no('ai') && 'rg' }[r.no] || null, g: (w[w.length - 1] || { sig: {} }).sig.g })); }

/* 나스닥100(QQQ)은 관심종목이 아니라 qqq_signal_hist에 종가가 있다 */
function qqq() {
  const H = (raw.qqq_signal_hist || []).filter(r => r.price > 0).map(r => [r.date, r.price]), at = d => { const L = H.filter(r => r[0] <= d); return L.length ? L[L.length - 1][1] : null; }, pv = d => at(new Date(Date.parse(d + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10)), back = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10);
  const a = at(end), b = pv(mon), c = pv(back(mon, 7)); return a && b && c ? { r: r2((a / b - 1) * 100), p: r2((b / c - 1) * 100) } : null;
}
const out = { v: 1, id: I.id, week: [mon, end], px: { us: lastOf(B.us)[0], kr: lastOf(B.kr)[0] }, bench: Object.fromEntries(['us', 'kr'].map(m => [m, { r: r2(B[m].r), p: r2(B[m].p) }])), qqq: qqq(), themes: { us: themes('us'), kr: themes('kr') }, stocks: { us: stocks('us'), kr: stocks('kr') }, days, robots, optn: [O0.length, O1.length] };
const txt = JSON.stringify(out); if (outPath) { fs.writeFileSync(outPath, txt); console.log(`${path.basename(outPath)} ${(txt.length / 1024).toFixed(1)}KB`); } else process.stdout.write(txt + '\n');
