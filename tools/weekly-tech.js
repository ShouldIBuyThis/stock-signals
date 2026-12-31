/* 주간 리포트 — 기술 순위(상승 주도·반등)를 날짜별로 꺼낸다(읽기 전용).
 *
 * 화면의 앞설 테마 함수 themeLeadRank()·themeProbRank()를 하네스로 그대로 돌린다(재구현 없음, §0). 산식은 건드리지 않는다.
 * 사용: node tools/weekly-tech.js --dates 2026-12-24,2026-12-30 [--out tech.json]
 *   dates[날짜] = { up: [이름…], reb: [이름…] }  (전체 순서 · 5개 미만이라 쉬는 날은 null)
 *   last        = 마지막 날짜의 상위 값(200일선 위 비율, 5거래일 +1% 도달 확률) · reps = 테마별 관찰 종목 3개
 */
const fs = require('fs'), path = require('path');
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const outPath = arg('--out') && path.resolve(arg('--out')), want = (arg('--dates') || '').split(',').filter(Boolean);
process.chdir(path.join(__dirname, '..'));
const H = require('./_harness');
const c = H.loadPage({ patch: [] });
c.raw = JSON.parse(fs.readFileSync('signals.json', 'utf8'));
c.want = want;
const out = JSON.parse(c.runInPage(`(() => {
  state.data = normalize(raw);
  const F = themeProbFeats(), o = { session: F.dates[F.dates.length - 1], have: F.dates.length, first: F.dates[0], dates: {}, last: null, reps: {} };
  const nm = r => r && !r.short ? r.all.map(x => x.name) : null;
  (want.length ? want : [o.session]).forEach(d => { const i = F.dates.indexOf(d); if (i < 0) return;
    const a = themeLeadRank(F, i), b = themeProbRank(F, i); o.dates[d] = { up: nm(a), reb: nm(b) };
    if (d === want[want.length - 1] || !want.length) o.last = { d,
      up: a && !a.short ? a.all.map(x => ({ n: x.name, v: Math.round(x.x.ab200 * 100), net: x.x.net5 == null ? null : Math.round(x.x.net5 * 100), k: x.x.nmem })) : null,
      reb: b && !b.short ? b.all.map(x => ({ n: x.name, v: Math.round(x.p[5] * 100), net: x.x.net5 == null ? null : Math.round(x.x.net5 * 100), k: x.x.nmem })) : null }; });
  themeStocks().forEach(s => { if (s._benchmark || CONGRESS_TICKERS.has(s.ticker) || isKR(s.ticker) || LEVERAGED[s.ticker]) return;
    const k = s.category || "기타"; (o.reps[k] = o.reps[k] || []).length < 3 && o.reps[k].push(s.ticker); });
  return JSON.stringify(o);
})()`));
const txt = JSON.stringify(out);
if (outPath) fs.writeFileSync(outPath, txt); else process.stdout.write(txt + '\n');
