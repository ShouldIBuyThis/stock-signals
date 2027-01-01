// 시안용 그림 두 장: 손절 기준 비교(실제 사례 2건) · 한 계좌 비교(미국·한국)
// 사용: node charts.js <light|dark>
const fs = require('fs'), { chromium } = require('playwright');
const SP = process.env.SP, dark = process.argv[2] === 'dark';
const font = fs.readFileSync(SP + '/ios/lib/pf/package/dist/web/variable/woff2/PretendardVariable.woff2').toString('base64');
const C = dark ? { bg: '#151c28', card: '#1b2433', tx: '#f2f5f9', sub: '#a9b4c4', ln: '#2c3749', up: '#ff7b81', dn: '#6ea8ff', zone: '#8f6fe0', now: '#5b9bf5', low: '#cf7a2c', zn: '#9d7de0', g: '#35a97c', gray: '#8793a5' }
  : { bg: '#ffffff', card: '#f7f9fc', tx: '#191f28', sub: '#5b6675', ln: '#e3e8ef', up: '#dc3541', dn: '#2f6fd6', zone: '#9067d8', now: '#2f6fd6', low: '#d9730d', zn: '#9067d8', g: '#13815d', gray: '#7d8896' };
const cases = JSON.parse(fs.readFileSync(SP + '/mk3/cases.json')), xs = JSON.parse(fs.readFileSync(SP + '/xs/xs1.json', 'utf8').replace(/\bNaN\b/g, 'null'));
const won = v => Math.round(v).toLocaleString('en-US') + '원', usd = v => '$' + v.toFixed(2), md = d => +d.slice(5, 7) + '/' + +d.slice(8, 10);
const pct = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d) + '%';
const T = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.s || 12}" font-weight="${o.w || 400}" fill="${o.c || C.sub}" text-anchor="${o.a || 'start'}">${s}</text>`;

function caseCard(c) {
  const p = c.kr ? won : usd, W = 350, H = 190, R = 96, L = 2, top = 10, bot = 20, B = c.bars, n = B.length;
  const keep = ['지금(변동폭 1.5배)', '20일 저점 아래', '매물대 아래(추정)'], col = { [keep[0]]: C.now, [keep[1]]: C.low, [keep[2]]: C.zn };
  const rows = c.res.filter(r => keep.includes(r.n) || r.trig === null);
  const now = rows.find(r => r.n === keep[0]); now.r = Math.round(c.a.r * 10) / 10; now.px = c.a.px;   // 지금 기준은 저장된 시험 값 그대로
  const lines = rows.filter(r => r.trig), v = B.flatMap(b => [b[2], b[3]]).concat(lines.map(r => r.trig)), lo = Math.min(...v), hi = Math.max(...v);
  const Y = x => top + (hi - x) / (hi - lo) * (H - top - bot), st = (W - R - L) / n, X = i => L + st * (i + .5), ix = d => B.findIndex(b => b[0] === d);
  let s = '';
  const iB = ix(c.a.b), i20 = ix(rows.find(r => r.trig === null).d);
  s += `<rect x="${X(iB) - st / 2}" y="${top}" width="${X(i20) - X(iB) + st}" height="${H - top - bot}" rx="5" fill="${dark ? '#232e40' : '#eaeff6'}"/>`;
  B.forEach((b, i) => { const u = b[4] >= b[1], k = u ? C.up : C.dn, a = Y(Math.max(b[1], b[4])), z = Y(Math.min(b[1], b[4])); s += `<path d="M${X(i)} ${Y(b[2])}V${Y(b[3])}" stroke="${k}" stroke-width="1"/><rect x="${X(i) - st * .33}" y="${a}" width="${st * .66}" height="${Math.max(1, z - a)}" fill="${k}"/>`; });
  const lab = [{ y: Y(c.a.bp), t: '산 값', v: p(c.a.bp), c: C.tx }].concat(lines.map(r => ({ y: Y(r.trig), t: r.n.replace('(변동폭 1.5배)', ' 기준').replace('(추정)', ''), v: p(r.trig), c: col[r.n] }))).sort((a, b) => a.y - b.y);
  lab.forEach(l => s += `<path d="M${L} ${l.y}H${W - R}" stroke="${l.c}" stroke-width="1.6" stroke-dasharray="${l.c === C.tx ? '4 3' : '0'}"/>`);
  let y = 0; lab.forEach((l, i) => { l.ty = Math.max(l.y + 2, i ? y + 29 : 12); y = l.ty; }); const over = Math.max(0, y + 13 - (H - 4)); lab.forEach(l => l.ty -= over);
  for (let i = lab.length - 2; i >= 0; i--) lab[i].ty = Math.min(lab[i].ty, lab[i + 1].ty - 0);
  lab.forEach(l => s += `<path d="M${W - R} ${l.y}L${W - R + 7} ${l.ty - 2}" stroke="${l.c}" stroke-width="1.2" fill="none"/><circle cx="${W - R + 12}" cy="${l.ty - 4}" r="3.4" fill="${l.c}"/>` + T(W - R + 19, l.ty, l.t, { s: 11.5 }) + T(W - R + 19, l.ty + 13, l.v, { s: 12, w: 700, c: C.tx }));
  lines.forEach(r => { const i = ix(r.d); if (i >= 0) s += `<circle cx="${X(i)}" cy="${Y(r.trig)}" r="5" fill="${col[r.n]}" stroke="${C.card}" stroke-width="2"/>`; });
  s += T(L, H - 4, md(B[0][0]), { s: 11.5 }) + T(X(iB), H - 4, md(c.a.b) + ' 매수', { s: 11.5, a: 'middle' }) + T(W - R, H - 4, md(B[n - 1][0]), { s: 11.5, a: 'end' });
  const tr = rows.map(r => `<tr><td><i style="background:${col[r.n] || C.gray}"></i>${r.n === keep[0] ? '지금 기준 <em>변동폭 1.5배</em>' : r.trig === null ? '손절 없이 20거래일' : r.n.replace('(추정)', ' <em>추정</em>')}</td><td>${md(r.d)}</td><td class="${r.r > 0 ? 'u' : 'd'}">${pct(r.r)}</td></tr>`).join('');
  return `<section><h3>${c.a.n} <small>${c.a.t}</small></h3><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${s}</svg><table><tr><th>손절 기준</th><th>판 날</th><th>수익률</th></tr>${tr}</table>${c.kr ? '<p>새 저점이라 아래쪽에 매물대가 없었어요.</p>' : ''}</section>`;
}

function acctCard(m, name) {
  const a = xs.acct[m], cv = a.curve, d = cv.day, W = 350, H = 232, R = 92, L = 30, top = 8, bot = 20;
  const S = [['지수 단순 보유', C.tx, 3], ['장기 보유', C.now, 2], ['추세 추종', C.low, 2], ['현금 대기', C.g, 2], ['손절', C.zn, 2], ['분할 익절', C.gray, 2]];
  const all = S.flatMap(s => cv[s[0]]), lo = Math.min(...all), hi = Math.max(...all), l = Math.log, Y = v => top + (l(hi) - l(v)) / (l(hi) - l(lo)) * (H - top - bot), X = i => L + i / (d.length - 1) * (W - R - L);
  let s = ''; [.1, .3, 1, 3].filter(v => v > lo && v < hi).forEach(v => s += `<path d="M${L} ${Y(v)}H${W - R}" stroke="${v === 1 ? C.gray : C.ln}" stroke-width="1" ${v === 1 ? 'stroke-dasharray="3 3"' : ''}/>` + T(L - 4, Y(v) + 4, v * 100 + '만', { s: 10.5, a: 'end' }));
  [...S].reverse().forEach(x => s += `<path d="M${cv[x[0]].map((v, i) => X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('L')}" fill="none" stroke="${x[1]}" stroke-width="${x[2]}" stroke-linejoin="round"/>`);
  const E = S.map(x => ({ n: x[0], c: x[1], v: cv[x[0]].at(-1) })).sort((p, q) => q.v - p.v); let y = -99; E.forEach(e => { e.y = Y(e.v); e.ty = Math.max(e.y + 4, y + 15); y = e.ty; }); const ov = Math.max(0, y - (H - bot + 2)); if (ov) { let z = H - bot + 2; for (let i = E.length - 1; i >= 0; i--) { E[i].ty = Math.min(E[i].ty, z); z = E[i].ty - 15; } }
  E.forEach(e => s += `<path d="M${W - R} ${e.y}L${W - R + 8} ${e.ty - 4}" stroke="${e.c}" stroke-width="1.2"/>` + T(W - R + 11, e.ty, e.n.replace('지수 단순 보유', '지수 보유'), { s: 12, w: e.c === C.tx ? 700 : 500, c: C.tx }));
  s += T(L, H - 4, String(d[0]).slice(0, 4), { s: 11.5 }) + T(W - R, H - 4, String(d.at(-1)).slice(0, 4), { s: 11.5, a: 'end' });
  const row = R2[m].map(r => `<tr class="${r[0] === '지수 단순 보유' ? 'b' : ''}"><td><i style="background:${S.find(x => x[0] === r[0])[1]}"></i>${r[0]}</td><td class="${r[1] > 0 ? 'u' : 'd'}">${pct(r[1])}</td><td>−${r[2]}%</td></tr>`).join('');
  return `<section><h3>${name}</h3><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${s}</svg><table><tr><th>방식</th><th>한 해 평균</th><th>가장 크게 줄었을 때</th></tr>${row}</table></section>`;
}
const R2 = { US: [['지수 단순 보유', 9.0, 53], ['장기 보유', 6.9, 56], ['추세 추종', 5.1, 57], ['현금 대기', 4.5, 46], ['분할 익절', -2.0, 64], ['손절', -2.1, 70]], KR: [['지수 단순 보유', 9.4, 51], ['장기 보유', 5.4, 55], ['추세 추종', 2.0, 64], ['현금 대기', -5.8, 74], ['손절', -11.4, 93], ['분할 익절', -15.2, 96]] };

const css = `@font-face{font-family:P;src:url(data:font/woff2;base64,${font});font-weight:45 920}*{box-sizing:border-box;margin:0}body{font-family:P;background:${C.bg};color:${C.tx};width:390px;padding:20px 8px 18px;font-size:14px;line-height:1.45;word-break:keep-all}
h1{font-size:19px;font-weight:800;padding:0 12px}.ld{color:${C.sub};font-size:13.5px;padding:4px 12px 14px}section{background:${C.card};border-radius:18px;padding:14px 12px 10px;margin-bottom:10px}h3{font-size:15.5px;font-weight:700;margin-bottom:8px}h3 small{font-weight:400;color:${C.sub};font-size:12.5px}svg{display:block;font-family:P;overflow:visible}
table{width:100%;border-collapse:collapse;margin-top:8px;font-variant-numeric:tabular-nums}th{font-size:12px;font-weight:500;color:${C.sub};text-align:right;padding:5px 0}th:first-child,td:first-child{text-align:left}td{border-top:1px solid ${C.ln};padding:7px 0;text-align:right;font-weight:600}td:first-child{font-weight:500}td i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px}td em{font-style:normal;color:${C.sub};font-size:12px}.u{color:${C.up}}.d{color:${C.dn}}tr.b td{font-weight:800}section p,.ft{color:${C.sub};font-size:12.5px;margin-top:6px}.ft{padding:2px 12px 0}`;
const page1 = `<h1>손절 기준별 판 날과 수익률</h1><div class="ld">실제 신호 2건에 같은 규칙을 적용했어요. 동그라미는 팔린 날, 옅은 칸은 산 뒤 20거래일이에요.</div>${cases.map(caseCard).join('')}<div class="ft">손절선은 사기 전 자료로만 그었어요. 매물대는 하루 거래량을 그날 저가~고가에 나눈 추정치예요. 수익률은 비용을 뺀 값이에요. 2건은 예시이고, 전체 시험에서 합격한 기준은 없어요.</div>`;
const page2 = `<h1>100만 원으로 시작한 계좌 비교</h1><div class="ld">같은 신호 · 비용 · 기간으로 방식마다 50번 시험한 중간 결과예요.</div>${acctCard('US', '미국 · 지수는 S&amp;P 500 ETF(SPY)')}${acctCard('KR', '한국 · 지수는 KODEX 200')}<div class="ft">세로 간격은 오르내린 비율 기준이에요. 배당은 양쪽 모두 빠졌어요. 지금 상장된 종목만 써서 실제보다 좋게 나왔을 수 있어요.</div>`;
(async () => {
  const b = await chromium.launch(), th = dark ? 'dark' : 'light';
  for (const [n, h] of [['stop', page1], ['acct', page2]]) {
    const p = await b.newPage({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2 });
    await p.setContent(`<html lang="ko"><style>${css}</style><body>${h}</body></html>`); await p.evaluate(() => document.fonts.ready);
    console.log(n, th, await p.evaluate(() => [document.documentElement.scrollWidth, document.body.offsetHeight, [...document.querySelectorAll('svg text')].filter(t => t.getBoundingClientRect().right > 384).map(t => t.textContent)]));
    await p.screenshot({ path: `${SP}/mk3/${n}_${th}.png`, fullPage: true });
  }
  await b.close();
})();
