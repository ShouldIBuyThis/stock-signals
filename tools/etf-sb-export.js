#!/usr/bin/env node
/* ETF 저점 연구용 — 날짜별 화면 등급 내보내기(evaluate() 그대로 · 읽기 전용). mtf-export.js와 같은 방식에서 등급만 뽑는다.
   사용: node tools/etf-sb-export.js <raw.json|signals.json> <out.json> [ledger]   출력 [[t, d, 국면, 강한매수, 반등형, 등급]...] */
const fs = require('fs'), H = require('./_harness');
const page = H.loadPage();
page.runInPage(`this.__run = (j, led) => { const RAW = JSON.parse(j); state.data = normalize(RAW); const out = [];
  allStocks().forEach(s => { if (s._benchmark || (led && /\\.(KS|KQ)$/.test(s.ticker))) return; const hs = histStocks(s); if (!hs) return;
    hs.forEach((h, i) => { if (!h.last_date || !has(h.price)) return;
      const row = Object.assign({}, s, h); if (i > 0) withPrev(row, hs[i-1]);
      if (!has(row.market_vxn)){ const v = num(((RAW.macro && RAW.macro.vxn) || {})[h.last_date]); if (has(v)) row.market_vxn = v; }
      const e = evaluate(row); out.push([s.ticker, h.last_date, row.market_level || 'none', e.grade === 5 ? 1 : 0, e.grade === 5 && e.revGrade === 5 ? 1 : 0, e.grade]); }); });
  return out; };`);
const rows = page.__run(fs.readFileSync(process.argv[2], 'utf8'), process.argv[4] === 'ledger');
fs.writeFileSync(process.argv[3], JSON.stringify(rows));
console.log(`내보냄 ${rows.length}행 · 종목 ${new Set(rows.map(r => r[0])).size} · 강한매수 ${rows.filter(r => r[3]).length}`);
