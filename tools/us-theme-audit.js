/* 미국 테마 순위(앞설 테마) 혼입 검증 — 2026-12-15 (원호스트 허락 요청)
 *
 * 화면의 테마 순위 함수(themeRowsAt·themeMultiRank·themeLeadRank·themeProbRank)를 하네스로 그대로 돌리고,
 * 입력 종목만 바꿔 순위가 어떻게 달라지는지 본다. 산식은 건드리지 않는다(§0).
 *   수정 전         : 12/15 이전 화면 (국내 상장 미국테마 ETF 4개 포함)
 *   미국만          : 현재 화면 (국내 상장 ETF 제외)
 *   미국만-레버리지 : + 레버리지 ETF 제외 (현행은 수익률을 배수로 나눠 씀)
 *   미국만-ADR      : + ADR·외국 본사 종목 제외
 * 사용: node tools/us-theme-audit.js [--json out.json]
 */
const fs = require('fs'), path = require('path');
process.chdir(path.join(__dirname, '..'));
const H = require('./_harness');

const KR_ETF = ['0173Y0.KS', '0123G0.KS', '453650.KS', '0183J0.KS'];
const ADR = ['TSM', 'ASML', 'ARM', 'SKHY', 'PONY'];   // 예탁증서·NY 등록주
const FOREIGN = ['NBIS', 'IREN', 'AG'];               // 외국 본사 보통주(미국 상장)

/* 2026-12-15 화면 수정 뒤에는 '미국만'이 화면 그대로다. '수정 전'은 국내 상장 ETF를 다시 넣어 재현한다. */
const ROWS_NOW = 'CONGRESS_TICKERS.has(tk) || isKR(tk)) return;';
const ELIG_NOW = '    !isKR(s.ticker));';
function patches(v){
  if (v === '미국만') return [];
  if (v === '수정 전(국내 ETF 포함)') return [[ROWS_NOW, 'CONGRESS_TICKERS.has(tk) || (isKR(tk) && !THEME_ONLY_TICKERS.has(tk))) return;'],
                                       [ELIG_NOW, '    (!isKR(s.ticker) || THEME_ONLY_TICKERS.has(s.ticker)));']];
  let c = 'isKR(tk)';
  if (v === '미국만-레버리지') c += ' || LEVERAGED[tk]';
  if (v === '미국만-ADR') c += ` || ${JSON.stringify(ADR.concat(FOREIGN))}.includes(tk)`;
  return [[ROWS_NOW, `CONGRESS_TICKERS.has(tk) || ${c}) return;`]];
}

const raw = JSON.parse(fs.readFileSync('signals.json', 'utf8'));
const out = {};
for (const v of ['수정 전(국내 ETF 포함)', '미국만', '미국만-레버리지', '미국만-ADR']){
  const c = H.loadPage({ patch: patches(v) });
  c.raw = raw;
  out[v] = JSON.parse(c.runInPage(`(() => {
    state.data = normalize(raw);
    const F = themeProbFeats(), N = F.dates.length, i = N - 1;
    const day = F.daily[i];
    const multi = themeMultiRank(day.rows).map(r => ({ name: r.name, n: r.n, cnt: r.cnt, flags: r.flags, score: r.score,
      m20: +r.m20.toFixed(2), br: +r.br.toFixed(0), r5: +r.r5.toFixed(2) }));
    const all = day.rows.map(r => ({ name: r.name, n: r.n, score: r.score, m20: +r.m20.toFixed(2), br: +r.br.toFixed(0), r5: +r.r5.toFixed(2) }));
    const lead = themeLeadRank(F, i), prob = themeProbRank(F, i);
    const tf = themeForecast(), ck = tf.checks, hit = ck.filter(x => x.hit).length;
    const top3ByDate = {}; F.daily.forEach(d => { if (d.rows.length >= 5) top3ByDate[d.d] = themeMultiRank(d.rows).slice(0, 3).map(r => r.name); });
    return JSON.stringify({ date: F.dates[i], nDates: N, all, multi,
      lead: lead && lead.top.map(t => ({ name: t.name, ab200: Math.round(t.x.ab200 * 100) })),
      prob: prob && prob.top.map(t => ({ name: t.name, p5: Math.round(t.p[5] * 100) })),
      hit5: { days: ck.length, hit, pct: ck.length ? Math.round(hit / ck.length * 100) : null },
      top3ByDate });
  })()`));
}

const base = out['수정 전(국내 ETF 포함)'];
const fmt = a => (a || []).map(x => x.name).join(' > ');
console.log(`기준일 ${base.date} · 원장 날짜 ${base.nDates}개`);
for (const [v, o] of Object.entries(out)){
  const diffDays = Object.keys(base.top3ByDate).filter(d => JSON.stringify(base.top3ByDate[d]) !== JSON.stringify(o.top3ByDate[d] || null)).length;
  console.log(`\n[${v}] 테마 ${o.all.length}개 · TOP3 적중(5일) ${o.hit5.hit}/${o.hit5.days} (${o.hit5.pct}%) · 수정 전과 TOP3 다른 날 ${diffDays}/${Object.keys(base.top3ByDate).length}`);
  console.log('  앞설 테마(다중 기준):', fmt(o.multi.slice(0, 5)));
  console.log('  상승 주도 TOP5      :', (o.lead || []).map(x => `${x.name}(${x.ab200}%)`).join(' > '));
  console.log('  단기 반등 TOP5      :', (o.prob || []).map(x => `${x.name}(${x.p5}%)`).join(' > '));
}
const kd = (a, b) => a.map(r => { const q = b.all.find(x => x.name === r.name); return q && (q.m20 !== r.m20 || q.br !== r.br || q.r5 !== r.r5) ? `${r.name}: 20일 ${r.m20}→${q.m20}%, 20일선위 ${r.br}→${q.br}%, 5일 ${r.r5}→${q.r5}%` : null; }).filter(Boolean);
console.log('\n국내 상장 ETF 제외로 값이 바뀐 테마:\n  ' + kd(base.all, out['미국만']).join('\n  '));
const ji = process.argv.indexOf('--json');
if (ji > 0) fs.writeFileSync(process.argv[ji + 1], JSON.stringify(out, null, 1));
