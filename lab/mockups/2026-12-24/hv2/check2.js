// 시안 검수(전 편) — node check2.js <스크린샷 폴더> [--only 2,4] [--geom 파일.json] [--real]
//   외부 요청 없음 · file:// 로 연다. 장면이 있는 편마다 재생 → 끝까지 가며 단계 수·오류·가로 넘침·강조 대상 선택자를 본다.
//   기본은 가짜 시계로 빨리 감는다(엔진의 진행 로직은 그대로 · 화면 전환 애니메이션만 끈다). --real 은 휴대폰 폭에서 실제 시간으로 한 번씩 끝까지 재생한다.
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const A = process.argv.slice(2), opt = k => { const i = A.indexOf(k); return i < 0 ? null : A[i + 1]; };
const OUT = A[0] && !A[0].startsWith('--') ? A[0] : '.', ONLY = opt('--only') ? opt('--only').split(',').map(Number) : null, GEOM = opt('--geom'), REAL = A.includes('--real');
const URL = 'file://' + path.join(__dirname, 'index.html');
const V = REAL ? [['phone', 390, 844, 0]] : [['fold', 344, 882, 0], ['phone', 390, 844, 0], ['phone', 390, 844, 1], ['foldopen', 690, 829, 0], ['pc', 1280, 800, 0], ['pc', 1280, 800, 1]];
const sleep = ms => new Promise(r => setTimeout(r, ms)), pad = n => ('0' + n).slice(-2), mmss = s => Math.floor(s / 60) + ':' + pad(s % 60);

// 지금 재생 화면의 상태를 잰다 — need = 있어야 하는 선택자들
const probe = (p, need) => p.evaluate(need => {
  const R = e => e.getBoundingClientRect(), $ = q => document.querySelector(q), pg = $('.hvp-page'), st = R($('.hvp-stage')), sp = $('.hvp-spot'), hd = $('.hvp-hand'), cap = $('.hvp-cap');
  const miss = need.filter(q => { const e = pg.querySelector(q); return !e || !e.offsetHeight; });
  const s = R(sp), h = R(hd), on = e => +getComputedStyle(e).opacity > .5, lh = parseFloat(getComputedStyle(cap).lineHeight);
  // 조각 안에서 페이지 폭을 넘는 요소(스크롤 상자 안쪽은 제외)
  const pr = R(pg), k = pr.width / pg.offsetWidth; let wide = 0, who = '';
  pg.querySelectorAll('*').forEach(e => { if (e.classList.contains('hvp-spot') || e.closest('svg') && e.localName !== 'svg') return; const r = R(e); if (!r.width || !r.height) return; let clip = false;
    for (let a = e.parentElement; a && a !== pg; a = a.parentElement) if (/auto|hidden|scroll|clip/.test(getComputedStyle(a).overflowX)) clip = true;
    const d = Math.max(r.right - pr.right, pr.left - r.left) / k; if (!clip && d > wide) { wide = d; who = e.localName + '.' + String(e.className.baseVal === undefined ? e.className : e.className.baseVal).slice(0, 24); } });
  return { ix: $('.hvp-ix').textContent, ck: $('.hvp-ck').textContent, miss, docOver: document.documentElement.scrollWidth - innerWidth, pageOver: Math.round(wide), who,
    spotBy: '[' + [st.left - s.left, s.right - st.right, st.top - s.top, s.bottom - st.bottom].map(Math.round).join(',') + '] 무대 ' + Math.round(st.height) + ' 대상 ' + Math.round(s.height), spotOn: on(sp), spotIn: s.left >= st.left - 1 && s.right <= st.right + 1 && s.top >= st.top - 1 && s.bottom <= st.bottom + 1, handBy: '[' + [st.left - h.left, h.right - st.right, st.top - h.top, h.bottom - st.bottom].map(Math.round).join(',') + ']', handOn: on(hd), handIn: h.left >= st.left - 14 && h.right <= st.right + 14 && h.top >= st.top - 2 && h.bottom <= st.bottom + 14,
    capLines: Math.round(cap.scrollHeight / lh), ctlOff: Math.round(R($('.hvp-ctl')).bottom - innerHeight), ended: !$('.hvp-end').hidden };
}, need);
const geomOf = p => p.evaluate(() => [...document.querySelectorAll('.hvp-page *')].filter(e => !e.classList.contains('hvp-spot')).map(e => { const r = e.getBoundingClientRect(), s = +(document.querySelector('.hvp-page').style.transform.match(/scale\(([\d.]+)\)/) || [0, 1])[1]; return [e.localName, Math.round(r.width / s), Math.round(r.height / s)]; }));

(async () => {
  const br = await chromium.launch(), rows = [], load = {}, geom = {};
  await Promise.all(V.map(async ([name, w, h, dark]) => {   // 화면 크기별로 한꺼번에 돌린다
    const tag = name + (dark ? '-dark' : ''), cx = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }), p = await cx.newPage();
    const reqs = [], errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 140))); p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 140)));
    await p.route('**/*', r => { const u = r.request().url(); if (!u.startsWith('file://')) { errs.push('외부 요청 ' + u.slice(0, 60)); return r.abort(); } let b = 0; try { b = fs.statSync(decodeURIComponent(u.slice(7).split('?')[0])).size; } catch (e) { } reqs.push([u.split('/').pop(), b]); r.continue(); });
    if (!REAL) await p.clock.install();
    await p.goto(URL); if (dark) await p.click('#th');
    if (!REAL) await p.addStyleTag({ content: '.hvp *{transition:none!important}' });
    const list = await p.evaluate(() => ({ steps: hvList.steps.map(s => ({ n: s.n, t: s.t || 0, ti: s.ti })), cards: document.querySelectorAll('.hvl-c').length, labels: [...document.querySelectorAll('.hvl-tm')].map(e => e.textContent), over: document.documentElement.scrollWidth - innerWidth }));
    if (!load.initial) load.initial = reqs.map(r => r[0] + ':' + r[1]);
    for (const st of list.steps) { const n = st.n; if (!st.t || (ONLY && !ONLY.includes(n))) continue;
      const k0 = reqs.length, e0 = errs.length; await p.click('[data-hv="' + n + '"]'); await p.waitForSelector('.hvp-ix'); if (!REAL) await p.clock.runFor(50);
      const got = reqs.slice(k0).map(r => r[0] + ':' + r[1]); (load[n] = load[n] || []).push(got.join(' + ') || '(없음 · 이미 받음)');
      const sc = await p.evaluate(n => { const s = hvScenes[n]; return { steps: s.steps.map(x => ({ t: x.t, d: x.d, f: x.f, hl: x.hl, tap: x.tap, f2: x.f2, hl2: x.hl2, at: x.at || .42 })), end: s.end, css: (s.css || '').length, styles: document.querySelectorAll('style[id^=hvp-css-]').length }; }, n);
      const R = { tag, n, steps: sc.steps.length, seen: 0, miss: [], docOver: 0, pageOver: 0, who: '', spotOut: 0, handOut: 0, capMax: 0, ctlOff: 0, end: false, dur: sc.steps.reduce((a, s) => a + s.d, 0) / 1000, t: st.t, errs: 0 };
      const note = (g, i, ph) => { if (g.ix.indexOf(pad(i + 1) + '/' + pad(sc.steps.length)) === 0) { if (ph === 'a') R.seen++; } else R.miss.push(i + ph + ' 단계 표시 ' + g.ix.slice(0, 5)); g.miss.forEach(q => R.miss.push(i + ph + ' ' + q)); R.docOver = Math.max(R.docOver, g.docOver); if (g.pageOver > R.pageOver) { R.pageOver = g.pageOver; R.who = i + ph + ' ' + g.who; }
        if (g.spotOn && !g.spotIn) { R.spotOut++; R.who += ' 강조밖 ' + i + ph + g.spotBy; } if (g.handOn && !g.handIn) { R.handOut++; R.who += ' 손밖 ' + i + ph + g.handBy; } R.capMax = Math.max(R.capMax, g.capLines); R.ctlOff = Math.max(R.ctlOff, Math.abs(g.ctlOff)); };
      if (REAL) { const t0 = Date.now(); await p.waitForSelector('.hvp-end:not([hidden])', { timeout: (R.dur + 4 * sc.steps.length + 8) * 1000 }); R.realSec = Math.round((Date.now() - t0) / 100) / 10; R.seen = sc.steps.length; const g = await probe(p, []); R.end = g.ended; R.ck = g.ck; }
      else { await p.click('[data-a=mu]');   // 읽어 주기 대기(최대 4초)를 빼고 정해진 길이대로 간다
        for (let i = 0; i < sc.steps.length; i++) { const s = sc.steps[i]; let used = i ? 0 : 50; await p.clock.runFor(120); used += 120;
          note(await probe(p, [s.f, s.hl, s.tap].filter(Boolean)), i, 'a'); if (GEOM && tag === 'phone') (geom[n] = geom[n] || {})[i + 'a'] = await geomOf(p);
          if (s.tap) { const dt = Math.ceil(s.d * s.at) + 400 - used; await p.clock.runFor(dt); used += dt; note(await probe(p, [s.f2, s.hl2].filter(Boolean)), i, 'b'); if (GEOM && tag === 'phone') geom[n][i + 'b'] = await geomOf(p); }
          if (tag === 'phone' && i === Math.min(sc.steps.length - 1, 2) || tag === 'pc-dark' && i === sc.steps.length - 2) await p.screenshot({ path: OUT + '/s' + pad(n) + '-' + tag + '.png' });
          await p.clock.runFor(s.d - used + (i === sc.steps.length - 1 ? 300 : 0)); }
        const g = await probe(p, []); R.end = g.ended; R.ck = g.ck; if (tag === 'phone' && n === 4) await p.screenshot({ path: OUT + '/end-phone.png' }); }
      R.durOk = R.dur === R.t && (REAL || R.ck === mmss(R.t) + ' / ' + mmss(R.t)); R.endTxt = (await p.textContent('.hvp-ec p')) === sc.end; R.css = sc.css; R.styles = sc.styles;
      await p.keyboard.press('Escape'); await sleep(60); R.closed = await p.evaluate(() => !document.querySelector('.hvp') && document.documentElement.style.overflow !== 'hidden'); R.errs = errs.slice(e0); rows.push(R); }
    // 준비 중인 편은 장면 파일을 받지 않고 안내만 나오는지
    const k1 = reqs.length; await p.click('[data-hv="3"]'); await p.waitForSelector('.hvp-ec'); load.pending = (await p.textContent('.hvp-ix')) + ' · 추가 요청 ' + (reqs.slice(k1).map(r => r[0]).join(',') || '없음'); await p.keyboard.press('Escape');
    load.list = list.cards + '장 · ' + list.labels.join(' ') + ' · 목록 넘침 ' + list.over; await cx.close();
  }));
  const ord = V.map(v => v[0] + (v[3] ? '-dark' : '')); rows.sort((x, y) => x.n - y.n || ord.indexOf(x.tag) - ord.indexOf(y.tag));
  await br.close(); if (GEOM) fs.writeFileSync(GEOM, JSON.stringify(geom));
  const bad = r => r.seen !== r.steps || r.miss.length || r.docOver > 0 || r.pageOver > 1 || r.spotOut || r.handOut || !r.end || !r.durOk || !r.endTxt || !r.closed || r.errs.length || r.ctlOff > 1;
  console.log('편  화면          단계   넘침(문서/조각) 강조밖 손밖 자막줄 끝 길이 오류');
  for (const r of rows) console.log('S' + pad(r.n), r.tag.padEnd(13), (r.seen + '/' + r.steps).padEnd(6), (r.docOver + '/' + r.pageOver).padEnd(14), String(r.spotOut).padEnd(6), String(r.handOut).padEnd(4), String(r.capMax).padEnd(6), r.end && r.endTxt && r.closed ? 'ok' : 'NG', (r.dur + 's' + (r.durOk ? '' : '≠' + r.t) + (r.realSec ? ' 실제 ' + r.realSec + 's' : '')).padEnd(5), r.errs.length || 0, bad(r) ? ' ← 확인: ' + JSON.stringify({ miss: r.miss.slice(0, 3), who: r.who, errs: r.errs.slice(0, 2), ctlOff: r.ctlOff, ck: r.ck }) : '');
  console.log('\n처음 받는 파일:', load.initial.join(' + '), '\n목록:', load.list, '\n준비 중(STEP 03):', load.pending);
  for (const k of Object.keys(load)) if (+k) console.log('STEP ' + pad(k) + ' 재생 때 추가로 받는 파일(화면 순서대로):', load[k].slice(0, 2).join(' | '));
  console.log(rows.some(bad) ? '\n결과: 확인 필요 ' + rows.filter(bad).length + '건' : '\n결과: 전부 통과 (' + rows.length + '회 재생)');
  process.exit(rows.some(bad) ? 1 : 0);
})().catch(e => { console.error(String(e.stack || e).slice(0, 700)); process.exit(1); });
