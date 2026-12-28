#!/usr/bin/env node
/**
 * 종목 교체·복합 로봇 연구 ① 하루하루의 등급·다중 단계·오늘의 신호·캔들 신호·황금 조건(읽기 전용).
 * 산식은 다시 짜지 않는다: evaluate · multiSignalRank · sbItemsFor · patternWidgetRows · todayShape · qqqTierRule · breadthByDate (전부 index.html).
 * rb-eval.js(앞 연구)와 같은 방식이고, 보는 구간을 강한매수 뒤 23거래일로 늘리고 황금신호의 일봉 조건(sbGoldCands와 같은 거름)을 더했다.
 * 사용: node tools/pf-eval.js context.json            종목 한 줄씩
 *       node tools/pf-eval.js context.json --market   날짜별 나스닥 전용 등급 {날짜: [단계, 강한다중]}
 *       node tools/pf-eval.js context.json --light    캔들 모양 → 화면 색
 */
const fs = require('fs'), H = require('./_harness'), rl = require('readline');
const page = H.loadPage();
page.runInPage(`
  var __STRONG = 5, __WIN = 23;
  this.__init = j => { state.data = JSON.parse(j); };
  this.__one = j => {
    const s = JSON.parse(j); if (s.lev > 1 && !LEVERAGED[s.ticker]) LEVERAGED[s.ticker] = { base: '', x: s.lev };
    const hs = histStocks(s), ew = earningsWindowsForValidation(s, hs), out = [], off = s.bars.length - hs.length, HZ = [3, 5, 7, 10, 15, 20];
    let p = null, last = -99;
    hs.forEach((r, i) => {
      r._prevOverallGrade = p ? p.grade : null;
      const e = evaluate(r); p = e; if (e.grade === __STRONG) last = i;
      const row = [e.grade, e.revGrade, e.pullGrade, e.revScore, e.pullScore, 0, 0, 0, 0, 0, '', ew.blocked.has(r.last_date) ? 1 : 0, 0, 0];
      if (i - last <= __WIN) {
        r.sig = e; r.earnings_hold = false; r.ext_pair = null; r.ext_root = null; r.category = s.category; r.ticker = s.ticker;
        if (e.grade === __STRONG) { const m = multiSignalRank([r])[0]; row[5] = m ? (m._multiTier === 1 ? 3 : 2) : 1;
          HZ.forEach((h, q) => { if (validationWindowTouchesEarnings(ew.affected, hs, i, h)) row[12] += 1 << q; }); }          /* 3·5·7·10·15·20일 안 실적 */
        const all = sbItemsFor(r, { main: true }).filter(x => !x.site), w = patternWidgetRows([r])[0], c = w ? w.code : null, up = x => x.kind === 'green' || x.kind === 'blue';
        row[6] = new Set(all.filter(x => up(x) && x.code !== c).map(x => x.code)).size;
        row[7] = w && w.p >= 3 ? 1 : 0;
        row[8] = all.filter(x => x.kind === 'red').length + (w && w.p <= 1 ? 1 : 0);
        row[9] = all.filter(x => x.kind === 'orange').length + (w && w.p === 2 ? 1 : 0);
        const k = off + i; row[10] = todayShape({ ohlc60: s.bars.slice(Math.max(0, k - 24), k + 1), bb_pos: r.bb_pos }) || '';
        row[13] = all.some(x => !x.noGold && up(x)) ? 1 : 0;                                                                     /* 황금신호의 상승 캔들 조건 */
      }
      out.push(row);
    });
    return JSON.stringify({ d: hs.map(r => r.last_date), g: out });
  };
  this.__light = () => JSON.stringify(CANDLE_LIGHT);
  this.__market = () => { const hs = histStocks({ ...state.data.qqq_card, _hist: state.data.qqq_card.hist }) || [], br = breadthByDate(), vx = state.data.vxn_by_date, o = {}; let st = 0;
    hs.forEach((h, i) => { const p = hs[i - 1]; st = p && has(h.price) && has(p.price) && h.price < p.price ? st + 1 : 0;
      const g = qqqTierRule(st, num(vx[h.last_date]), p ? num(vx[p.last_date]) : null, br[h.last_date] ?? null); o[h.last_date] = [g.tier, g.bulb ? 1 : 0]; });
    return JSON.stringify(o); };
`);
page.__init(fs.readFileSync(process.argv[2], 'utf8'));
if (process.argv[3]) process.stdout.write((process.argv[3] === '--light' ? page.__light() : page.__market()) + '\n', () => process.exit(0));   // 다 쓴 뒤에 끝낸다(64KB에서 잘리던 문제)
else rl.createInterface({ input: process.stdin }).on('line', L => {
  if (!L) return;
  let o; try { o = page.__one(L); } catch (e) { o = JSON.stringify({ err: String(e && e.stack || e).slice(0, 300) }); }
  process.stdout.write(o + '\n');
});
