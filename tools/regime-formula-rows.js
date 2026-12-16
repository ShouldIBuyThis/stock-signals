#!/usr/bin/env node
/**
 * 국면 재설계 · 주의장/국면별 산식 연구용 종목 행 — 사전 등록 docs/2026-12-16-regime-formula.md (결과 보기 전 고정)
 *
 * 소급 백테스트(backfill_backtest.py 원본, 운영 analyze() 그대로)의 미국 종목 행마다
 *   - 운영 evaluate() 판정(index.html에서 추출 — 재구현 없음): 등급·강한매수·매수관심 이상
 *   - 그날 종가까지 아는 지표(후보 22개의 재료)
 *   - 신호 당일 종가 진입 기준 5·10·20·60거래일 수익(%)과 보유 중 최대낙폭(%)
 * 을 CSV로 낸다. 국면안(CMP·OVL·WFL)마다 '그날 국면'만 바꿔 evaluate()를 다시 돌린 강한매수·매수관심 여부도 같은 행에 붙인다.
 * 국장은 운영처럼 국면이 중립 고정이라 빼고(미국만), 원장 아님 · 생존 편향 있음.
 *
 * 사용: node tools/regime-formula-rows.js raw.json labels.json rows.csv
 */
const fs = require('fs');
const H = require('./_harness');
const [rawPath, labPath, outPath] = process.argv.slice(2);
if (!rawPath || !labPath || !outPath) { console.error('사용: node tools/regime-formula-rows.js raw.json labels.json rows.csv'); process.exit(1); }
const LB = JSON.parse(fs.readFileSync(labPath, 'utf8'));
const ALT = (LB.schemes || []).filter(s => s !== 'C0');
const lab = {};
for (const s of ALT) { lab[s] = new Map(); LB.dates.forEach((d, i) => { if (LB[s][i]) lab[s].set(d, LB[s][i]); }); }
const HS = [5, 10, 20, 60];
const FEAT = ['rsi', 'bb_pos', 'stoch_k', 'vol_ratio', 'pct_from_high', 'pct_from_low', 'ma20_slope', 'ret20', 'rs20', 'atr_pct',
  'change_1d', 'run3_sum', 'range10', 'vol3_ratio', 'w_rsi', 'w_ma20_pos', 'm_ma6_pos', 'loww'];
const isKRtk = tk => /\.(KS|KQ|HK)$/i.test(tk) || /^\d{6}$/.test(tk);

const ctx = H.buildContext({
  extra: ['competitionRank', 'strategyOrdinalRank', 'volumeOrdinalRank', 'rankMapsFor', 'rankOf', 'generalMultiGate', 'generalTierGate',
    'strictMultiGate', 'previousOverallGrade', 'multiSignalRank'],
  tail: `
this.collect = (d, full) => {
  state.data = normalize(d);
  const out = [];
  allStocks().forEach(s => {
    const hs = histStocks(s); if (!hs || !hs.length) return;
    hs.forEach((r, i) => {
      if (!r.last_date || !r.price) return;
      r._prevOverallGrade = i > 0 ? evaluate(hs[i - 1]).grade : null;
      const g = evaluate(r).grade;
      const o = { tk: s.ticker, date: r.last_date, g };
      if (full) {
        o.r = r; o.lvl = r.market_level;
        o.fw = [${HS.join(',')}].map(h => {
          if (i + h >= hs.length || !hs[i + h].price) return [null, null];
          let mn = Infinity; for (let k = 1; k <= h; k++) { const p = hs[i + k].price; if (p && p < mn) mn = p; }
          return [(hs[i + h].price / r.price - 1) * 100, (mn / r.price - 1) * 100];
        });
      }
      out.push(o);
    });
  });
  return out;
};`
});

function usOnly(d) { d.stocks = (d.stocks || []).filter(s => !isKRtk(s.ticker || '')); return d; }
function setLevels(d, scheme) {
  const fl = d.hist_fields, iL = fl.indexOf('market_level'), iW = fl.indexOf('market_weak'), iD = fl.indexOf('date');
  let changed = 0, miss = 0;
  for (const s of d.stocks) for (const h of (s.hist || [])) {
    const l = lab[scheme].get(String(h[iD]));
    if (l === undefined) { miss++; continue; }
    if (h[iL] !== l) changed++;
    h[iL] = l; h[iW] = (l === 'weak' || l === 'caution');
  }
  return { changed, miss };
}
const t0 = Date.now();
const rawText = fs.readFileSync(rawPath, 'utf8');
const base = ctx.collect(usOnly(JSON.parse(rawText)), true);
const key = o => o.tk + '|' + o.date;
const idx = new Map(base.map((o, i) => [key(o), i]));
console.log(`[C0] 미국 행 ${base.length} · ${((Date.now() - t0) / 1000).toFixed(0)}s`);
const alt = {}, info = {};
for (const sc of ALT) {
  const d = usOnly(JSON.parse(rawText));
  info[sc] = setLevels(d, sc);
  const g = new Int8Array(base.length).fill(-1);
  for (const o of ctx.collect(d, false)) { const j = idx.get(key(o)); if (j !== undefined) g[j] = o.g; }
  alt[sc] = g;
  console.log(`[${sc}] 바뀐 국면 행 ${info[sc].changed} · 라벨 없는 행 ${info[sc].miss} · ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(+v)) ? '' : (+(+v).toFixed(4)).toString();
const head = ['tk', 'date', 'lvl', 'g', ...FEAT, 'dev20', 'dev60', 'dev200', 'macd_n',
  ...HS.flatMap(h => ['r' + h, 'dd' + h]), ...ALT.map(s => 'g_' + s)];
const ws = fs.createWriteStream(outPath);
ws.write(head.join(',') + '\n');
base.forEach((o, j) => {
  const r = o.r, p = r.price;
  const dv = m => (m && p) ? (p / m - 1) * 100 : null;
  const row = [o.tk, o.date, o.lvl || '', o.g, ...FEAT.map(f => num(r[f])), num(dv(r.ma20)), num(dv(r.ma60)), num(dv(r.ma200)),
    num(r.macd != null && p ? r.macd / p * 100 : null), ...o.fw.flatMap(x => [num(x[0]), num(x[1])]), ...ALT.map(s => alt[s][j] < 0 ? '' : alt[s][j])];
  ws.write(row.join(',') + '\n');
});
ws.end(() => console.log(`저장 ${outPath} · ${(fs.statSync(outPath).size / 1048576).toFixed(1)}MB · 바뀐 국면 ${JSON.stringify(info)} · ${((Date.now() - t0) / 1000).toFixed(0)}s`));
