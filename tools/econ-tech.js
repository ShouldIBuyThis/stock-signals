/* 옵션·경제 탭 — 기술(가격) 테마 순위 계산기 · 2026-12-15 (원호스트 허락 요청)
 *
 * 화면의 테마 순위 함수 themeRowsAt()을 하네스로 그대로 돌린다(재구현 없음, §0). 산식은 건드리지 않는다.
 *   site : 지금 사이트가 쓰는 미국 테마 순위(signals.json 원장 그대로) — 날짜별 전체 순서
 *   sets : tools/econ-daily.py가 야후 종가로 만든 행(가격·20일선·20일 수익률·5일 수익률)을
 *          43개 미국 테마(us43)·국장 업종(kr)으로 묶어 같은 함수로 순위를 낸다.
 *          한 종목이 여러 테마에 들 수 있어 키를 "티커#테마"로 준다(isKR·레버리지 판정에 걸리지 않는 형태).
 * 사용: node tools/econ-tech.js --in rows.json --out ranks.json
 *   rows.json = {"sets": {"us43": {"dates": [...], "rows": {"YYYY-MM-DD": [[key, cat, price, ma20, ret20, r5], ...]}}}}
 */
const fs = require('fs'), path = require('path');
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const inPath = arg('--in') && path.resolve(arg('--in')), outPath = arg('--out') && path.resolve(arg('--out'));
process.chdir(path.join(__dirname, '..'));
const H = require('./_harness');

const inp = inPath ? JSON.parse(fs.readFileSync(inPath, 'utf8')) : { sets: {} };
const c = H.loadPage({ patch: [] });
c.raw = JSON.parse(fs.readFileSync('signals.json', 'utf8'));
c.inp = inp;
const out = JSON.parse(c.runInPage(`(() => {
  const pack = rows => rows.map((r, i) => ({ name: r.name, rank: i + 1, n: r.n, score: r.score,
    m20: +r.m20.toFixed(2), br: Math.round(r.br), r5: +r.r5.toFixed(2) }));
  state.data = normalize(raw);
  const F = themeProbFeats();
  const site = {};
  F.daily.forEach(d => { if (d.rows.length) site[d.d] = pack(d.rows); });
  const sets = {};
  for (const [nm, S] of Object.entries(inp.sets || {})) {
    const o = {};
    for (const d of S.dates) {
      const m = new Map();
      for (const [key, cat, price, ma20, ret20, r5] of (S.rows[d] || [])) m.set(key, { s: { category: cat }, price, ma20, ret20, r5 });
      o[d] = pack(themeRowsAt(m));
    }
    sets[nm] = o;
  }
  return JSON.stringify({ site_dates: F.dates, site, sets });
})()`));
const txt = JSON.stringify(out);
if (outPath) fs.writeFileSync(outPath, txt);
const last = out.site_dates[out.site_dates.length - 1];
console.log(`econ-tech: 사이트 순위 ${Object.keys(out.site).length}일(마지막 ${last}, 테마 ${(out.site[last] || []).length}개)` +
  Object.entries(out.sets).map(([k, v]) => ` · ${k} ${Object.keys(v).length}일`).join(''));
