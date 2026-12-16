#!/usr/bin/env node
/**
 * 시장 국면 비교안별 기존 매수 신호 성적 — 사전 등록 docs/2026-12-16-regime-research.md §6 (결과 보기 전 고정)
 *
 * 소급 백테스트(backfill_backtest.py 원본)에서 미국 종목 행의 '그날 국면'만 비교안으로 바꿔 evaluate()를 다시 돌린다.
 * evaluate()는 index.html에서 추출(tools/_harness.js) — 재구현 없음. 국장은 운영처럼 중립 고정이라 바꾸지 않는다.
 * 원장 아님 · 생존 편향 있음(현재 관심종목을 과거에 소급).
 *
 * 사용: node tools/regime-signals.js backtest/raw.json labels.json out.json
 */
const fs = require('fs');
const H = require('./_harness');
const [rawPath, labPath, outPath] = process.argv.slice(2);
if (!rawPath || !labPath || !outPath) { console.error('사용: node tools/regime-signals.js raw.json labels.json out.json'); process.exit(1); }
const rawText = fs.readFileSync(rawPath, 'utf8');
const LB = JSON.parse(fs.readFileSync(labPath, 'utf8'));
const HS = [1, 3, 5, 10, 20];
const KINDS = ['strong', 'pull', 'rev', 'multi', 'bulb', 'base'];
const lab = {};
for (const s of ['C0', 'ICHI', 'R1', 'S1']) { lab[s] = new Map(); LB.dates.forEach((d, i) => lab[s].set(d, LB[s][i])); }
const S1T = LB.S1_trade;
const toTrade = { C0: l => l, ICHI: l => l, R1: l => l, S1: l => (S1T[l] || l) };

const ctx = H.buildContext({
  extra: ['competitionRank', 'strategyOrdinalRank', 'volumeOrdinalRank', 'rankMapsFor', 'rankOf', 'generalMultiGate', 'generalTierGate',
    'strictMultiGate', 'previousOverallGrade', 'multiSignalRank', 'earningsWindowsForValidation', 'validationWindowTouchesEarnings'],
  tail: `
this.collect = d => {
  state.data = normalize(d);
  const recs = [];
  const stockHist = new Map();
  allStocks().forEach(s => { const hs = histStocks(s); if (!hs || !hs.length) return; stockHist.set(s.ticker, { hs, ew: earningsWindowsForValidation(s, hs) }); });
  const byDate = new Map();
  stockHist.forEach(({ hs, ew }, tk) => {
    hs.forEach((r, i) => {
      if (!r.last_date || !r.price) return;
      r._prevOverallGrade = i > 0 ? evaluate(hs[i - 1]).grade : null;
      r.sig = evaluate(r);
      if (ew.blocked.has(r.last_date)) return;
      if (!byDate.has(r.last_date)) byDate.set(r.last_date, []);
      byDate.get(r.last_date).push({ r, i, tk });
    });
  });
  byDate.forEach((entries, date) => {
    const ranked = multiSignalRank(entries.map(x => x.r));
    const multi = new Map();
    ranked.forEach(sel => { const e = entries.find(x => x.tk === sel.ticker); if (e && e.r.sig.grade >= 4) multi.set(sel.ticker, sel._multiTier); });
    entries.forEach(({ r, i, tk }) => {
      const p = stockHist.get(tk), hs = p.hs;
      const ret = [${HS.join(',')}].map(h => (i + h < hs.length && hs[i + h].price && !validationWindowTouchesEarnings(p.ew.affected, hs, i, h)) ? (hs[i + h].price / r.price - 1) * 100 : null);
      const t = multi.get(tk);
      recs.push({ tk, date, kr: isKR(tk), lvl: r.market_level, strong: r.sig.grade === 5, pull: r.sig.pullGrade === 5, rev: r.sig.revGrade === 5,
                  multi: !!t, bulb: t === 1, ret });
    });
  });
  return recs;
};`
});

function setLevels(d, scheme) {
  const fl = d.hist_fields, iL = fl.indexOf('market_level'), iW = fl.indexOf('market_weak'), iD = fl.indexOf('date');
  if (iL < 0 || iW < 0 || iD < 0) throw new Error('hist_fields에 market_level/market_weak/date 없음');
  let changed = 0, miss = 0;
  for (const s of d.stocks) {
    const tk = s.ticker || '';
    if (/\.(KS|KQ|HK)$/i.test(tk) || /^\d{6}$/.test(tk)) continue;   // 국장(isKR와 같은 규칙)·홍콩은 운영처럼 그대로
    for (const h of (s.hist || [])) {
      const l0 = lab[scheme].get(String(h[iD]));
      if (l0 === undefined) { miss++; continue; }
      const lv = toTrade[scheme](l0);
      if (h[iL] !== lv) changed++;
      h[iL] = lv; h[iW] = (lv === 'weak' || lv === 'caution');
    }
  }
  return { changed, miss };
}

function addDayMeans(recs) {
  const sum = new Map();
  for (const r of recs) r.ret.forEach((v, j) => { if (v === null) return; const k = r.date + '|' + j; const a = sum.get(k) || [0, 0]; a[0] += v; a[1]++; sum.set(k, a); });
  for (const r of recs) r.ex = r.ret.map((v, j) => { if (v === null) return null; const a = sum.get(r.date + '|' + j); return v - a[0] / a[1]; });
}
const stat = (arr, j) => {
  const v = arr.map(r => r.ret[j]).filter(x => x !== null), e = arr.map(r => r.ex[j]).filter(x => x !== null);
  const w = v.filter(x => x > 1).length, l = v.filter(x => x < -1).length;
  const m = a => a.length ? +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(3) : null;
  return { n: v.length, win: (w + l) ? +(w / (w + l) * 100).toFixed(1) : null, mean: m(v), ex: m(e) };
};
const table = arr => { const o = {}; for (const k of KINDS) { const a = k === 'base' ? arr : arr.filter(r => r[k]); o[k] = {}; HS.forEach((h, j) => { o[k][h] = stat(a, j); }); } return o; };

const t0 = Date.now();
const out = { meta: { prereg: 'docs/2026-12-16-regime-research.md §6', horizons: HS, win_rule: '보합(±1%) 제외 승률(사이트 규칙)', note: '소급 백테스트(원장 아님) · 생존 편향 · 미국 종목만 국면을 바꿈(국장은 운영처럼 중립 고정)' }, schemes: {} };
let first = null, last = null, keyC0 = null;
const runs = {};
for (const sc of ['C0', 'ICHI', 'R1', 'S1']) {
  const d = JSON.parse(rawText);
  let ch = { changed: 0, miss: 0 };
  if (sc !== 'C0') ch = setLevels(d, sc);
  else {   // 대조군은 원본(운영 market_state) 그대로 — 파이썬 재현 C0와 일치율만 잰다
    const fl = d.hist_fields, iL = fl.indexOf('market_level'), iD = fl.indexOf('date');
    let n = 0, same = 0;
    for (const s of d.stocks) { const tk = s.ticker || ''; if (/\.(KS|KQ|HK)$/i.test(tk) || /^\d{6}$/.test(tk)) continue;
      for (const h of (s.hist || [])) { const l = lab.C0.get(String(h[iD])); if (l === undefined || h[iL] == null) continue; n++; if (l === h[iL]) same++; } }
    out.meta.c0_replication = { rows: n, agree_pct: n ? +(same / n * 100).toFixed(2) : null };
  }
  const recs = ctx.collect(d);
  addDayMeans(recs);
  runs[sc] = recs;
  const us = recs.filter(r => !r.kr);
  const dates = [...new Set(us.map(r => r.date))].sort();
  first = dates[0]; last = dates[dates.length - 1];
  const mid = dates[Math.floor(dates.length / 2)];
  const labOf = r => (sc === 'C0' ? (r.lvl || 'none') : (lab[sc].get(r.date) || 'none'));
  const by = {};
  for (const r of us) { const L = labOf(r); (by[L] = by[L] || []).push(r); }
  const dayLab = {};
  dates.forEach(dt => { const L = sc === 'C0' ? null : lab[sc].get(dt); if (L) dayLab[L] = (dayLab[L] || 0) + 1; });
  out.schemes[sc] = { changed_rows: ch.changed, unlabeled_rows: ch.miss, days: dates.length, day_labels: dayLab,
    pooled_us: table(us), pooled_all: { strong: table(recs).strong },
    halves_us: [table(us.filter(r => r.date < mid)), table(us.filter(r => r.date >= mid))].map(t => ({ strong: t.strong, multi: t.multi, base: t.base })),
    by_label: Object.fromEntries(Object.entries(by).map(([L, a]) => [L, table(a)])) };
  console.log(`[${sc}] 행 ${recs.length} · 미국 ${us.length} · 바뀐 국면 행 ${ch.changed} · 강한매수(미국) ${us.filter(r => r.strong).length} · ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
// C0 신호를 S1 하위 유형으로 다시 나눈 표(신호 자체는 그대로 — 주의장 안에서 어디가 지는가)
{
  const us = runs.C0.filter(r => !r.kr && r.lvl === 'caution');
  const by = {};
  for (const r of us) { const L = lab.S1.get(r.date) || 'none'; (by[L] = by[L] || []).push(r); }
  out.c0_caution_by_s1 = Object.fromEntries(Object.entries(by).map(([L, a]) => [L, table(a)]));
}
// 비교안이 지우는/새로 넣는 강한매수(미국)
const key = r => r.tk + '|' + r.date;
const c0s = new Map(runs.C0.filter(r => !r.kr && r.strong).map(r => [key(r), r]));
for (const sc of ['ICHI', 'R1', 'S1']) {
  const ss = new Map(runs[sc].filter(r => !r.kr && r.strong).map(r => [key(r), r]));
  const removed = [...c0s.entries()].filter(([k]) => !ss.has(k)).map(([, r]) => r);
  const added = [...ss.entries()].filter(([k]) => !c0s.has(k)).map(([, r]) => r);
  const kept = [...c0s.entries()].filter(([k]) => ss.has(k)).map(([, r]) => r);
  const t = a => { const o = {}; HS.forEach((h, j) => { o[h] = stat(a, j); }); return o; };
  out.schemes[sc].vs_c0_strong = { removed: t(removed), added: t(added), kept: t(kept) };
}
out.meta.window = [first, last];
fs.writeFileSync(outPath, JSON.stringify(out));
console.log(`저장 ${outPath} · ${(fs.statSync(outPath).size / 1024).toFixed(0)}KB · ${((Date.now() - t0) / 1000).toFixed(0)}s`);
