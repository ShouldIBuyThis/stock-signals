#!/usr/bin/env node
/**
 * 강한매수 실패 연구 ② 화면 evaluate()를 그대로 돌려 강한매수가 켜진 날만 돌려준다(읽기 전용).
 * sf-build.py가 종목 한 개를 한 줄(JSON)로 넣으면 같은 순서로 한 줄씩 답한다. 산식은 여기서 다시 짜지 않는다.
 * 사용: node tools/sf-eval.js context.json   (context = {hist_fields, stocks:[시장폭용 관심종목], qqq_card})
 */
const fs = require('fs'), H = require('./_harness'), rl = require('readline');
const ctx = H.buildContext({
  extra: ['earningsWindowsForValidation', 'validationWindowTouchesEarnings'],
  tail: `
  this.init = d => { state.data = d; };
  this.setLev = (t, x) => { if (!LEVERAGED[t]) LEVERAGED[t] = { base: '', x }; };
  this.one = (s, all) => {
    const hs = histStocks(s), ew = earningsWindowsForValidation(s, hs), out = [], g = [];
    let p = null;
    hs.forEach((r, i) => {
      r._prevOverallGrade = p ? p.grade : null;
      const e = evaluate(r);
      if (e.grade === 5) {
        const t = [1, 3, 5, 10, 20].map(h => validationWindowTouchesEarnings(ew.affected, hs, i, h) ? 1 : 0);
        out.push([i, e.revGrade === 5 ? 1 : 0, e.pullGrade === 5 ? 1 : 0, e.revScore, e.pullScore, p ? p.grade : null, p ? p.revScore : null, p ? p.pullScore : null, ew.blocked.has(r.last_date) ? 1 : 0, t]);
      }
      if (all) g.push([r.last_date, e.grade, e.revGrade, e.pullGrade, e.revScore, e.pullScore]);
      p = e;
    });
    return { ev: out, g };
  };`
});
ctx.init(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
rl.createInterface({ input: process.stdin }).on('line', L => {
  if (!L) return;
  let o; try { const s = JSON.parse(L); if (s.lev > 1) ctx.setLev(s.ticker, s.lev); o = ctx.one(s, s.all); } catch (e) { o = { err: String(e && e.message || e) }; }
  process.stdout.write(JSON.stringify(o) + '\n');
});
