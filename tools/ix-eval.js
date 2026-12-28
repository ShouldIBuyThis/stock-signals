#!/usr/bin/env node
/**
 * 교집합 매매 로봇 연구 ② 하루하루의 네 재료를 화면 코드로 뽑는다(읽기 전용).
 * 산식은 다시 짜지 않는다: evaluate · multiSignalRank · sbItemsFor · patternWidgetRows · todayShape · validationWindowTouchesEarnings (전부 index.html).
 * 앞 연구 pf-eval.js와 다른 점: 강한매수와 상관없이 모든 날의 신호를 뽑고, 오늘의 신호와 캔들 신호의 코드를 따로 남긴다.
 * 한 줄 = [등급, 반등점수, 추세점수, 다중단계(강한매수인 날만 1·2·3), 캔들 '살 만함', 캔들 코드, 오늘의 신호 상승 코드들, 하락 수, 과열 수, 캔들 모양, 실적 막힘, 적중률용 실적 겹침(1·3·5·7일), 보유용 실적 겹침(3·5·7·10·20일), 황금 조건]
 * 사용: node tools/ix-eval.js context.json  (종목 한 줄씩)  ·  node tools/ix-eval.js signals.json --screen  (도구 시험용)
 */
const fs = require('fs'), H = require('./_harness'), rl = require('readline');
const page = H.loadPage();
page.runInPage(`
  var __HIT = [1, 3, 5, 7], __HOLD = [4, 6, 8, 11, 21];      /* 보유 N거래일 = 산 날(신호 다음 날) 빼고 N일 → 신호일부터 N+1일 */
  this.__init = j => { state.data = JSON.parse(j); };
  this.__one = j => {
    const s = JSON.parse(j); if (s.lev > 1 && !LEVERAGED[s.ticker]) LEVERAGED[s.ticker] = { base: '', x: s.lev };
    const hs = histStocks(s), ew = earningsWindowsForValidation(s, hs), out = [], off = s.bars.length - hs.length, any = ew.affected && ew.affected.size; let p = null;
    hs.forEach((r, i) => {
      r._prevOverallGrade = p ? p.grade : null; const e = evaluate(r); p = e; r.sig = e; r.earnings_hold = false; r.ext_pair = null; r.ext_root = null; r.category = s.category; r.ticker = s.ticker;
      let tier = 0, eh = 0, eb = 0;
      if (e.grade === 5) { const m = multiSignalRank([r])[0]; tier = m ? (m._multiTier === 1 ? 3 : 2) : 1; if (any) __HIT.forEach((h, q) => { if (validationWindowTouchesEarnings(ew.affected, hs, i, h)) eh += 1 << q; }); }
      if (any) __HOLD.forEach((h, q) => { if (validationWindowTouchesEarnings(ew.affected, hs, i, h)) eb += 1 << q; });
      const it = sbItemsFor(r, { main: true }).filter(x => !x.site), w = patternWidgetRows([r])[0], up = x => x.kind === 'green' || x.kind === 'blue', k = off + i;
      out.push([e.grade, e.revScore, e.pullScore, tier, w && w.p >= 3 ? 1 : 0, w ? w.code : '', [...new Set(it.filter(up).map(x => x.code))].join('|'), it.filter(x => x.kind === 'red').length + (w && w.p <= 1 ? 1 : 0), it.filter(x => x.kind === 'orange').length + (w && w.p === 2 ? 1 : 0),
        todayShape({ ohlc60: s.bars.slice(Math.max(0, k - 24), k + 1), bb_pos: r.bb_pos }) || '', ew.blocked.has(r.last_date) ? 1 : 0, eh, eb, it.some(x => !x.noGold && up(x)) ? 1 : 0]);
    });
    return JSON.stringify({ d: hs.map(r => r.last_date), g: out });
  };
`);
if (process.argv[3] !== '--screen') page.__init(fs.readFileSync(process.argv[2], 'utf8'));
else { page.__raw = fs.readFileSync(process.argv[2], 'utf8'); page.runInPage('state.data = normalize(JSON.parse(this.__raw));'); }
if (process.argv[3] === '--screen') {   // 도구 시험용: 실제 원장(signals.json)으로 오늘 화면이 보여 주는 값 — node tools/ix-eval.js signals.json --screen
  page.runInPage(`this.__screen = () => { const o = {}; allStocks().forEach(s => { try { const hs = histStocks(s); if (!hs || hs.length < 3) return; const a = hs[hs.length - 1], b = hs[hs.length - 2]; a._prevOverallGrade = evaluate(b).grade;
    const it = sbItemsFor(s, { main: true }).filter(x => !x.site), w = patternWidgetRows([s])[0]; o[s.ticker] = { d: +String(a.last_date).replace(/-/g, ''), grade: evaluate(a).grade, cdl: !!(w && w.p >= 3), up: it.some(x => (x.kind === 'green' || x.kind === 'blue') && x.code !== 'EXT_PAIR' && x.code !== 'EXT_ROOT') }; } catch (e) { o.__err = String(e).slice(0, 200); } }); return JSON.stringify(o); };`);
  process.stdout.write(page.__screen() + '\n', () => process.exit(0));
}
if (!process.argv[3]) rl.createInterface({ input: process.stdin }).on('line', L => {
  if (!L) return;
  let o; try { o = page.__one(L); } catch (e) { o = JSON.stringify({ err: String(e && e.stack || e).slice(0, 300) }); }
  process.stdout.write(o + '\n');
});
