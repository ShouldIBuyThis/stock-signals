#!/usr/bin/env node
/**
 * 스윙 모의투자 로봇 연구 ① 화면 코드를 그대로 불러 하루하루의 등급·다중 단계·오늘의 신호·캔들 신호를 돌려준다(읽기 전용).
 * 산식은 여기서 다시 짜지 않는다: evaluate · multiSignalRank · sbItemsFor · patternWidgetRows · todayShape (전부 index.html).
 * 한 줄(JSON) = 종목 하나. 입력 _hist는 main.analyze()의 하루 한 줄, bars는 같은 날짜의 [날짜, 시, 고, 저, 종](앞쪽 여유 봉 포함).
 * 사용: node tools/rb-eval.js context.json
 */
const fs = require('fs'), H = require('./_harness'), rl = require('readline');
const page = H.loadPage();
page.runInPage(`
  var __STRONG = 5, __WIN = 12;
  this.__init = j => { state.data = JSON.parse(j); };
  this.__one = j => {
    const s = JSON.parse(j); if (s.lev > 1 && !LEVERAGED[s.ticker]) LEVERAGED[s.ticker] = { base: '', x: s.lev };
    const hs = histStocks(s), ew = earningsWindowsForValidation(s, hs), out = [], off = s.bars.length - hs.length;
    let p = null, last = -99;
    hs.forEach((r, i) => {
      r._prevOverallGrade = p ? p.grade : null;
      const e = evaluate(r); p = e; if (e.grade === __STRONG) last = i;
      const row = [e.grade, e.revGrade, e.pullGrade, e.revScore, e.pullScore, 0, 0, 0, 0, 0, '', ew.blocked.has(r.last_date) ? 1 : 0, 0];
      if (i - last <= __WIN) {   /* 강한매수 뒤 12거래일까지만 — 로봇이 보는 구간 */
        r.sig = e; r.earnings_hold = false; r.ext_pair = null; r.ext_root = null; r.category = s.category; r.ticker = s.ticker;
        if (e.grade === __STRONG) { const m = multiSignalRank([r])[0]; row[5] = m ? (m._multiTier === 1 ? 3 : 2) : 1; row[12] = (validationWindowTouchesEarnings(ew.affected, hs, i, 7) ? 1 : 0) + (validationWindowTouchesEarnings(ew.affected, hs, i, 5) ? 2 : 0); }
        const it = sbItemsFor(r, { main: true }).filter(x => !x.site), w = patternWidgetRows([r])[0], c = w ? w.code : null;
        row[6] = new Set(it.filter(x => (x.kind === 'green' || x.kind === 'blue') && x.code !== c).map(x => x.code)).size;   /* 오늘의 신호(상승 쪽) — 캔들 신호와 같은 코드는 한 번만 */
        row[7] = w && w.p >= 3 ? 1 : 0;                                                                                       /* 캔들·패턴 신호 '살 만함' */
        row[8] = it.filter(x => x.kind === 'red').length + (w && w.p <= 1 ? 1 : 0);                                              /* 하락·고점 위험 */
        row[9] = it.filter(x => x.kind === 'orange').length + (w && w.p === 2 ? 1 : 0);                                          /* 단기 과열 */
        const k = off + i; row[10] = todayShape({ ohlc60: s.bars.slice(Math.max(0, k - 24), k + 1), bb_pos: r.bb_pos }) || '';
      }
      out.push(row);
    });
    return JSON.stringify({ d: hs.map(r => r.last_date), g: out });
  };
  this.__light = () => JSON.stringify(CANDLE_LIGHT);
`);
page.__init(fs.readFileSync(process.argv[2], 'utf8'));
if (process.argv[3] === '--light') { process.stdout.write(page.__light() + '\n'); process.exit(0); }
rl.createInterface({ input: process.stdin }).on('line', L => {
  if (!L) return;
  let o; try { o = page.__one(L); } catch (e) { o = JSON.stringify({ err: String(e && e.stack || e).slice(0, 300) }); }
  process.stdout.write(o + '\n');
});
