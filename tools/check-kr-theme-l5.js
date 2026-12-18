#!/usr/bin/env node
/* 🇰🇷 국장 앞설 테마 TOP5(상승 주도 = L5) — 화면과 연구가 같은 계산인지 대조한다. 2026-12-18 원호스트 허락 "L5 적용 진행".
   ① 화면 국장 경로(themeProbFeats("kr") · themeLeadRankKR) = 연구 도구 경로(tools/kr-theme-lab.js의 KR_PATCH와 rsum 코드를 글자 그대로 가져옴) — 모든 날짜
   ② 국장·미장 분리 — 미장 가격만 흔들면 국장 계산이 그대로, 국장만 흔들면 미장 계산이 그대로(그리고 흔든 쪽은 실제로 바뀜)
   ③ 화면 상수 KR_THEME_L5_STATS = backtest/kr-theme-lab.json(kr.res.L5 · q · verdict)
   ④ --ref <커밋>: 그 커밋의 index.html과 🇺🇸 미장 결과(특징·순위·기록·카드 HTML)가 글자까지 같은지, 그 판에 KR_PATCH를 건 국장 결과와도 같은지
   사용: node tools/check-kr-theme-l5.js [--ref <커밋>] [signals.json]  (요약만 찍는다) */
const fs = require('fs'), cp = require('child_process'), H = require('./_harness');
const args = process.argv.slice(2), ri = args.indexOf('--ref'), ref = ri >= 0 ? args.splice(ri, 2)[1] : null;
const input = args[0] || 'signals.json', rawText = fs.readFileSync(input, 'utf8');
const lab = fs.readFileSync('tools/kr-theme-lab.js', 'utf8');
const pre = lab.slice(lab.indexOf('const KR_IDX'), lab.indexOf('const Q = '));               // KR_IDX·KR_OK·KR_PATCH 정의 그대로
const rsumSrc = lab.slice(lab.indexOf('  const base = i =>'), lab.indexOf('  const flagRank'));   // base·V·by·rsum 그대로
if (!pre.includes('KR_PATCH') || !rsumSrc.includes('const rsum')) H.die('연구 도구에서 KR_PATCH·rsum 코드를 못 찾음');
const KR_PATCH = new Function(pre + '\nreturn KR_PATCH;')();
let fail = 0; const ok = (c, m) => { if (!c){ fail++; console.log('  ✗', m); } return c; };
const page = opts => { const c = H.loadPage(opts); c.raw = JSON.parse(rawText); c.runInPage('state.data = normalize(raw);'); return c; };

/* 특징 묶음(F)을 비교용 JSON으로 — mem은 Map이라 테마별 구성종목 수와 날짜 수만 */
const PACK = `const pack = F => ({ dates: F.dates, daily: F.daily, TH: F.TH, W: F.W,
  mem: Object.fromEntries(Object.entries(F.mem).map(([k, ms]) => [k, ms.map(m => m.size)])) });`;
const REF_KR = `(() => { ${PACK} themeProbFeats._k = null; const F = themeProbFeats();
${rsumSrc}
  const L5 = rsum([['ab200', 1], ['m20', 1]]);
  return JSON.stringify({ F: pack(F), L5: F.dates.map((d, i) => L5(i)) }); })()`;
const NEW_KR = `(() => { ${PACK} themeProbFeats._kk = null; const F = themeProbFeats("kr");
  return JSON.stringify({ F: pack(F), L5: F.dates.map((d, i) => { const r = themeLeadRankKR(F, i); return r ? r.all.map(o => o.name) : null; }) }); })()`;
const US = `(() => { ${PACK} themeProbFeats._k = null; const F = themeProbFeats(), N = F.dates.length;
  const lead = F.dates.map((d, i) => { const r = themeLeadRank(F, i); return r && { short: r.short, all: r.all.map(o => [o.name, o.pos, o.tie]) }; });
  const prob = F.dates.map((d, i) => { const r = themeProbRank(F, i); return r && { short: r.short, all: r.all.map(o => [o.name, o.p]), top: r.top.map(o => [o.name, o.tie, o.conf]) }; });
  const rec = [themeLeadRecord(F, THEME_PROB_START), themeLeadRecord(F, F.dates[0], THEME_PROB_START), themeProbRecord(F, THEME_PROB_START)];
  state.market = "us"; const html = themeForecastHtml(); const line = marketThemeLine(); const fc = themeForecast();
  return JSON.stringify({ F: pack(F), lead, prob, rec, html, line, fc }); })()`;

/* ① 화면 국장 = 연구 국장(같은 index.html에 연구 도구의 KR_PATCH를 건 판) */
const cNew = page(), cRef = page({ patch: KR_PATCH });
const A = JSON.parse(cNew.runInPage(NEW_KR)), B = JSON.parse(cRef.runInPage(REF_KR));
const days = A.L5.filter(Boolean).length, five = A.L5.filter(x => x && x.length >= 5).length;
ok(JSON.stringify(A.F) === JSON.stringify(B.F), '국장 특징(날짜·테마 행·TH·W·구성) 화면 ≠ 연구');
let diff = 0; A.L5.forEach((x, i) => { if (JSON.stringify(x) !== JSON.stringify(B.L5[i])) diff++; });
ok(diff === 0, `국장 L5 순서가 ${diff}일 다름`);
const last = A.L5[A.L5.length - 1];
console.log(`[①] 국장 ${A.F.dates.length}일(${A.F.dates[0]}~${A.F.dates[A.F.dates.length - 1]}) · 순위 낸 날 ${days} · 5개↑ ${five} · 다른 날 ${diff} · 오늘 TOP5 ${last ? last.slice(0, 5).join('·') : '—'}`);

/* ② 분리 — 한쪽 시장 가격만 3배로 흔든다(이동평균은 그대로 → 200일선 비율·수익률이 바뀐다) */
const shake = (c, kr) => c.runInPage(`(() => { const f = histFields(), pi = f.indexOf('price'), ri = f.indexOf('ret20');
  state.data.stocks.forEach(s => { if (!s._hist || isKR(s.ticker) !== ${kr}) return; s._hist.forEach(r => { if (r[pi] != null) r[pi] *= 3; if (r[ri] != null) r[ri] += 50; }); }); })()`);
const usBase = JSON.parse(cNew.runInPage(US)).F;
const cU = page(); shake(cU, false);
const krAfterUS = JSON.parse(cU.runInPage(NEW_KR)), usAfterUS = JSON.parse(cU.runInPage(US)).F;
const cK = page(); shake(cK, true);
const krAfterKR = JSON.parse(cK.runInPage(NEW_KR)), usAfterKR = JSON.parse(cK.runInPage(US)).F;
ok(JSON.stringify(krAfterUS) === JSON.stringify(A), '미장 가격을 흔들었는데 국장 계산이 바뀜');
ok(JSON.stringify(usAfterUS) !== JSON.stringify(usBase), '(시험 장치) 미장을 흔들어도 미장 계산이 그대로 — 흔들기가 안 먹음');
ok(JSON.stringify(usAfterKR) === JSON.stringify(usBase), '국장 가격을 흔들었는데 미장 계산이 바뀜');
ok(JSON.stringify(krAfterKR) !== JSON.stringify(A), '(시험 장치) 국장을 흔들어도 국장 계산이 그대로 — 흔들기가 안 먹음');
const krThemes = Object.keys(A.F.mem), usThemes = Object.keys(usBase.mem);
console.log(`[②] 분리 · 국장 테마 ${krThemes.length}개(구성 ${Object.values(A.F.mem).reduce((s, a) => s + a.length, 0)}종목) · 미장 테마 ${usThemes.length}개`);

/* ③ 화면 상수 = 연구 JSON */
const J = JSON.parse(fs.readFileSync('backtest/kr-theme-lab.json', 'utf8')), L = J.kr.res.L5, want = { period: J.kr.first + '~' + J.kr.last, generated: J.meta.generated.slice(0, 10), h: {}, year: {}, top3: {} };
['3', '5', '10', '20'].forEach(h => { const r = L['5|' + h];
  want.h[h] = { n: r.nov.n, ex: r.nov.ex, t: r.nov.t, q: J.q['L5@5|' + h], h1: r.h1.ex, h2: r.h2.ex, up: r.up, upBase: r.upBase, touch: r.touch, touchBase: r.touchBase, idx: r.idxEx,
    pass: JSON.stringify(J.verdict.L5['5|' + h]) === '["통과"]' }; });
['3', '5', '10'].forEach(h => { want.year[h] = Object.fromEntries(Object.entries(L['5|' + h].year).map(([y, v]) => [y, v.ex])); want.top3[h] = { t: L['3|' + h].nov.t, q: J.q['L5@3|' + h] }; });
const have = JSON.parse(cNew.runInPage('JSON.stringify(KR_THEME_L5_STATS)'));
ok(JSON.stringify(have) === JSON.stringify(want), 'KR_THEME_L5_STATS가 backtest/kr-theme-lab.json과 다름');
ok(['3', '5', '10'].every(h => have.h[h].pass) && !have.h['20'].pass, '통과 칸(5|3·5|5·5|10)과 화면 설명이 어긋남');
ok(JSON.stringify(J.kr.today.L5) === JSON.stringify(last && last.slice(0, 5)) || J.kr.last !== A.F.dates[A.F.dates.length - 1], '연구 JSON의 마지막 날 TOP5와 화면 TOP5가 다름(같은 날짜인데)');
console.log(`[③] 상수 대조 · 5거래일 ${(have.h['5'].ex * 100).toFixed(2)}%p t${have.h['5'].t} · 연구 마지막 날 ${J.kr.last} TOP5 ${J.kr.today.L5.join('·')}`);

/* ④ 예전 커밋과 대조 */
if (ref){
  const old = cp.execFileSync('git', ['show', ref + ':index.html'], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const o = page({ source: old }), oKR = page({ source: old, patch: KR_PATCH });
  const U0 = o.runInPage(US), U1 = cNew.runInPage(US);
  const a = JSON.parse(U0), b = JSON.parse(U1), parts = Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  ok(U0 === U1, `🇺🇸 미장 결과가 ${ref}와 다름: ${parts.join(',')}`);
  const R0 = JSON.parse(oKR.runInPage(REF_KR));
  ok(JSON.stringify(R0) === JSON.stringify(B) && JSON.stringify(R0.L5) === JSON.stringify(A.L5) && JSON.stringify(R0.F) === JSON.stringify(A.F), `국장 연구 경로가 ${ref} 판과 다름`);
  console.log(`[④] ${ref} 대조 · 미장 ${U0 === U1 ? '같음' : '다름'}(특징·TOP5 두 모드·기록·카드 HTML ${b.html.length}자·시장 카드 줄·TOP3) · 국장 연구 경로 ${JSON.stringify(R0.L5) === JSON.stringify(A.L5) ? '같음' : '다름'}`);
}
console.log(fail ? `FAIL ${fail}` : 'PASS');
process.exit(fail ? 1 : 0);
