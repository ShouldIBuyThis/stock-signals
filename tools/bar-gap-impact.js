#!/usr/bin/env node
/* 빠진 봉이 신호에 준 영향(읽기 전용) — 화면 함수(evaluate·sbItemsFor·themeRowsAt)를 그대로 써서 두 판의 마지막 날 미장 신호를 비교한다.
   사용: node tools/bar-gap-impact.js <저장본 signals.json> <다시 계산한 signals.json> */
const fs = require('fs'), H = require('./_harness'), page = H.loadPage();
const J = f => { try { return fs.readFileSync(f, 'utf8'); } catch(e){ return 'null'; } };
page.runInPage(`this.__run = (j, a, v) => { SIGNAL_BT = JSON.parse(a); VALID_BT = JSON.parse(v); if (typeof _sbSite !== 'undefined') { try { _sbSite = null; } catch(e){} }
  state.data = normalize(JSON.parse(j)); const out = {}, by = new Map();
  allStocks().forEach(s => { if (s._benchmark || isKR(s.ticker)) return; const hs = histStocks(s) || []; if (!hs.length) return;
    if (!s.sig) s.sig = evaluate(s); let it = []; try { it = sbItemsFor(s, {main:true}); } catch(e){ out._err = String(e); }
    out[s.ticker] = { n: s.name, g: s.sig.grade, sc: s.sig.score, ch: s.change_1d, r20: s.ret20, items: it.map(x => x.kind + ':' + x.name) };
    by.set(s.ticker, { s, price: s.price, ma20: s.ma20, ret20: s.ret20, r5: hs.length > 5 ? (s.price / hs[hs.length-6].price - 1) * 100 : null }); });
  return { o: out, th: themeRowsAt(by).map(t => t.name) }; };`);
const run = f => page.__run(J(f), J('backtest/signal-stats.json'), J('backtest/validation-3y.json'));
const A = run(process.argv[2]), B = run(process.argv[3]), tk = Object.keys(A.o).filter(t => A.o[t].items && B.o[t]);
console.log('비교', tk.length, '종목', A.o._err || '', B.o._err || '');
const G = tk.filter(t => A.o[t].g !== B.o[t].g); console.log('등급이 달라진 종목', G.length); G.forEach(t => console.log('  ', t, A.o[t].n, A.o[t].g, '→', B.o[t].g, '점수', A.o[t].sc, '→', B.o[t].sc));
const n5 = X => tk.filter(t => X.o[t].g === 5); console.log('강한매수', n5(A).join(','), '→', n5(B).join(','));
let c = 0; tk.forEach(t => { const a = A.o[t].items, b = B.o[t].items, off = a.filter(x => !b.includes(x)), on = b.filter(x => !a.includes(x)); if (off.length || on.length) { c++; console.log('  신호판', t, A.o[t].n, '| 잘못 떠 있음', off.join(' · ') || '-', '| 빠져 있음', on.join(' · ') || '-'); } });
console.log('신호판이 달라진 종목', c); console.log('테마 순위', A.th.join(' > ')); console.log('       →', B.th.join(' > '));
