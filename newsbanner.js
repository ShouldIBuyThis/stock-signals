/* newsbanner.js — 첫 화면(테마랭킹) 맨 위 시장 뉴스 TOP3 배너. 2026-12-23 원호스트 허락.
   - 정보 표시 전용이다. evaluate()·점수·등급·순위·원장을 읽거나 바꾸지 않는다.
   - 자료는 backtest/market_banner.json 하나(약 2KB). 만드는 곳 = tools/market-banner.py(econ-daily.yml이 미장 갱신 뒤에 부름).
     main 자료를 먼저 읽고(재배포 없이 새 자료), 안 되면 배포본을 읽고, 둘 다 안 되면 배너 자리를 없앤다.
   - 배수는 기사 수 증가이지 주가가 아니다. 뉴스 줄을 누르면 대표 기사 원문이 열린다. 영어 화면(?lang=en)은 기사 원제목을 보여 준다. */
(function () {
"use strict";
/* ── 공포·탐욕 게이지(정보 전용) — 비트코인 → CNN → 나스닥 → 세계 긴장도를 1초마다 부드럽게 바꿔 보여 준다.
   자료 backtest/fear_greed.json {made, items:{btc,cnn,ndx:{v,name,d,d1,w1,m1,ok}}}(tools/fear-greed.py) + 세계 긴장도(GPR)는 원래 쓰던 값.
   - 네 지수는 만드는 법이 서로 다르다. 섞거나 평균내지 않고, 이름·출처·날짜를 함께 적는다. 신호·등급·순위 계산에는 쓰지 않는다.
   - ok=false이거나 오래된 값이면 회색으로 바꾸고 마지막 날짜를 적는다. 값이 없는 지수는 빼고, 다른 지수로 채우지 않는다.
   - 등급 이름은 제공처가 준 이름을 먼저 쓴다. 구간 경계도 제공처 기준(Alternative.me 25·46·54·75, CNN 원값·FGScore 25·45·55·75). */
window.__FG = (function () {
  const en = window.__LANG === 'en', STEP = window.__FG_STEP || 2000, MOVE = 900, REST = 5000, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const NM = [['Extreme Fear', '극단적 공포'], ['Fear', '공포'], ['Neutral', '중립'], ['Greed', '탐욕'], ['Extreme Greed', '극단적 탐욕']], FC = [0, 1, 2, 3, 4].map(i => `var(--f${i})`);
  const TN = en ? ['Low', 'Normal', 'Caution', 'High', 'Very high'] : ['낮음', '보통', '주의', '높음', '매우 높음'], TC = ['var(--down)', 'var(--down)', 'var(--sell)', 'var(--sell)', 'var(--up)'];
  const A = (u, t) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`;
  const K = {
    btc: { n: en ? 'Bitcoin' : '비트코인', B: [0, 25.5, 46.5, 54.5, 75.5, 100], old: 3, s: A('https://alternative.me/crypto/fear-and-greed-index/', 'Alternative.me') },
    cnn: { n: en ? 'US stocks (CNN)' : '미국 증시(CNN)', m: en ? 'US (CNN)' : '미국(CNN)', b: 'CNN', B: [0, 25, 45, 55, 75, 100], old: 5, s: `CNN · ${A('https://feargreedflow.com/', 'FearGreedFlow')}` },
    ndx: { n: en ? 'Nasdaq' : '나스닥', B: [0, 25, 45, 55, 75, 100], old: 5, s: `${A('https://fgscore.com/en/markets/nasdaq', 'FGScore')} ${en ? 'estimate' : '추정'}` },
    gpr: { n: en ? 'World tension' : '세계 긴장도', b: en ? 'Tension' : '긴장도', B: [0, 20, 60, 80, 95, 100], s: A('https://www.matteoiacoviello.com/gpr.htm', 'GPR') } };
  const num = v => typeof v === 'number' && v >= 0 && v <= 100, md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
  const list = gpr => {
    const out = [];
    for (const k of ['btc', 'cnn', 'ndx', 'gpr']) {
      const x = k === 'gpr' ? gpr && { v: gpr.p, d: gpr.date } : ((me.data || {}).items || {})[k]; if (!x || !num(x.v) || !x.d) continue;
      const age = (Date.now() - Date.parse(x.d)) / 864e5; if (k !== 'gpr' && age > 30) continue;      // 한 달 넘은 값은 보여 주지 않는다
      let q = k === 'gpr' ? -1 : NM.findIndex(n => n[0].toLowerCase() === String(x.name || '').toLowerCase()); if (q < 0) { q = 4; while (q && x.v < K[k].B[q]) q--; }
      const late = k !== 'gpr' && (x.ok === false || age > K[k].old);
      out.push({ k, ...K[k], v: x.v, d: x.d, q, late, C: late ? FC.map(() => 'var(--f2)') : k === 'gpr' ? TC : FC, c: [x.d1, x.w1, x.m1],
        g: k === 'gpr' ? `<b>${TN[q]}</b>` : `<b>${NM[q][0]}</b>${en ? '' : ` <small>(${NM[q][1]})</small>`}`, t: late ? 'l' : k === 'gpr' ? 'g' + q : 'f' + q, say: `${K[k].n} ${Math.round(x.v)} ${k === 'gpr' ? TN[q] : NM[q][en ? 0 : 1]}` });
    }
    out.geo = gpr; return out;
  };
  /* 겹쳐 둔 글자(지금 것만 보인다)·점·단추 — 자료가 나중에 와도 같은 함수로 다시 채운다 */
  const CW = en ? ['1d', '1w', '1mo'] : ['전일', '1주', '1개월'], CL = { n: 'n', m: 'n', g: 'g', c: 'c', s: 'src' };
  const R = { n: x => x.n, m: x => x.m || x.n, g: x => `<span class="g4-${x.t}">${x.g}</span>`, s: x => `${x.late ? (en ? 'Last ' : '마지막 ') : ''}${x.s} ${md(x.d)}`,
    c: x => x.k === 'gpr' ? (en ? 'Higher = tenser · 10-yr percentile' : '높을수록 긴장 · 10년 백분위') : x.c.map((v, i) => num(v) ? `${CW[i]} ${Math.round(v)}` : '').filter(Boolean).join(' · ') };
  const paint = (L, k) => k === 'dots' ? L.map(x => `<i data-g4k="${x.k}"></i>`).join('') : k === 'tabs' ? L.map(x => `<button type="button" data-g4k="${x.k}">${x.b || x.n} <b class="g4-${x.t}">${Math.round(x.v)}</b></button>`).join('')
    : L.map((x, i) => `<span${i ? '' : ' class="on"'}>${R[k](x)}</span>`).join('');
  const stack = (L, k) => `<span class="g4-st g4-${CL[k]}" data-gs="${k}">${paint(L, k)}</span>`, src = L => stack(L, 's'), says = L => L.map(x => x.say).join(', ');
  const dial = (L, big) => { const [w, h] = big ? [200, 106] : [62, 35]; return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${FC.map(() => `<path stroke-width="${big ? 15 : 6.4}"/>`).join('')}<circle r="${big ? 5 : 4.4}" class="${big ? 'in' : ''}"/><text x="${w / 2}" y="${big ? 94 : 32}" text-anchor="middle"></text></svg>`; };
  const ico = p => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${p ? 'M6 4l6 4-6 4z' : 'M6 4v8M10 4v8'}"/></svg>`;
  /* 게이지 하나를 살린다. root 안의 눈금과 .g4-st 글자, [data-g4k] 단추가 한꺼번에 바뀐다. 2초마다 저절로, 손가락으로 옆으로 밀어도 넘어간다 */
  const live = (root, L, big) => {
    const sv = root.querySelector('.g4-dial>svg'), P = sv.querySelectorAll('path'), dot = sv.querySelector('circle'), tx = sv.querySelector('text'), [cx, cy, Ra, gap] = big ? [100, 96, 84, 1.6] : [31, 31, 25, 2.2];
    let cur = 0, S = null, raf = 0, timer = 0, rest = 0, hold = false, seen = true;
    const at = x => { const a = Math.PI * (1 - x / 100); return [(cx + Ra * Math.cos(a)).toFixed(2), (cy - Ra * Math.sin(a)).toFixed(2)]; };
    const draw = s => { S = s; P.forEach((p, i) => p.setAttribute('d', `M${at(s.B[i] + (i ? gap : 0)).join(' ')}A${Ra} ${Ra} 0 0 1 ${at(s.B[i + 1] - (i < 4 ? gap : 0)).join(' ')}`)); const [x, y] = at(s.v); dot.setAttribute('cx', x); dot.setAttribute('cy', y); };
    const num1 = (t, o) => { if (tx.textContent !== t) tx.textContent = t; tx.style.opacity = o; };
    const to = (i, cut, quick) => {
      cur = (i + L.length) % L.length; const x = L[cur], a = S, b = { v: x.v, B: x.B }, now = String(Math.round(x.v)); cancelAnimationFrame(raf); if (big) me.at = x.k;
      root.style.setProperty('--g4t', quick ? .55 : 1);
      P.forEach((p, j) => { p.style.stroke = x.C[j]; p.classList.toggle('on', j === x.q && !x.late); }); dot.style.color = x.C[x.q];
      for (const g of root.querySelectorAll('.g4-st')) [...g.children].forEach((c, j) => { c.classList.toggle('on', j === cur); c.inert = j !== cur; });
      for (const r of root.querySelectorAll('[data-g4k]')) { const on = r.dataset.g4k === x.k; r.classList.toggle('on', on); if (r.tagName === 'BUTTON') r.setAttribute('aria-pressed', on); }
      if (cut || still || !a) { draw(b); return num1(now, 1); }
      /* 숫자는 옅어졌다가 새 값으로 진해진다 — 중간 값(실제로 없는 숫자)을 보여 주지 않는다 */
      const was = tx.textContent, o0 = +(tx.style.opacity || 1), T = MOVE * (quick ? .55 : 1), t0 = performance.now(), f = t => { const u = Math.min(1, Math.max(0, (t - t0) / T)), e = .5 - Math.cos(Math.PI * u) / 2;
        draw({ v: a.v + (b.v - a.v) * e, B: a.B.map((n, j) => n + (b.B[j] - n) * e) }); if (u < .45) num1(was, o0 * (1 - u / .45)); else num1(now, (u - .45) / .55); if (u < 1) raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f);
    };
    const run = () => { clearTimeout(timer); if (!me.paused && !hold && seen && !document.hidden && root.isConnected && L.length > 1) timer = setTimeout(() => { rest = 0; to(cur + 1); run(); }, rest || me.step); };
    const hand = i => { to(i, 0, 1); rest = REST; run(); };      // 손으로 넘긴 뒤에는 5초 머물렀다가 다시 저절로 움직인다
    const api = { run, root, to: k => { hand(L.findIndex(x => x.k === k)); },
      sync: () => { const k = L[cur].k, N = list(L.geo); if (!N.length) return; L.splice(0, L.length, ...N); for (const e of root.querySelectorAll('[data-gs]')) e.innerHTML = paint(L, e.dataset.gs); const m = root.querySelector('.g4-mini'); if (m) m.setAttribute('aria-label', lab(L)); to(Math.max(0, L.findIndex(x => x.k === k)), 1); run(); } };
    const z = root.querySelector('[data-g4z]'); let x0 = null, y0 = 0, slid = false;
    const back = () => { x0 = null; hold = false; z.style.transition = 'transform .35s ease,opacity .35s ease'; z.style.transform = z.style.opacity = ''; };
    z.addEventListener('touchstart', e => { e.stopPropagation(); x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; slid = false; hold = true; run(); }, { passive: true });
    z.addEventListener('touchmove', e => { if (x0 === null) return; const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0; if (Math.abs(dx) < 8 || Math.abs(dx) < 1.2 * Math.abs(dy)) return; slid = true; if (still) return; z.style.transition = 'none'; z.style.transform = `translateX(${Math.max(-16, Math.min(16, dx * .3))}px)`; z.style.opacity = 1 - Math.min(.5, Math.abs(dx) / 160); }, { passive: true });
    z.addEventListener('touchend', e => { e.stopPropagation(); if (x0 === null) return; const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; back(); if (Math.abs(dx) > 28 && Math.abs(dx) > 1.2 * Math.abs(dy)) { slid = true; hand(cur + (dx < 0 ? 1 : -1)); } else run(); if (slid) setTimeout(() => { slid = false; }, 350); }, { passive: true });
    z.addEventListener('touchcancel', e => { e.stopPropagation(); back(); run(); }, { passive: true });
    root.addEventListener('click', e => {
      const r = e.target.closest('button[data-g4k]'); if (e.target.closest('a')) return;
      if (r) api.to(r.dataset.g4k); else if (e.target.closest('[data-g4p]') && !slid) { if (still) to(cur + 1); else me.pause(!me.paused); }
    });
    z.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { hold = true; run(); } }); z.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { hold = false; run(); } });
    if (window.IntersectionObserver) new IntersectionObserver(v => { seen = v[0].isIntersecting; run(); }).observe(root);
    for (const o of [...all]) if (!o.root.isConnected) all.delete(o); all.add(api); to(big ? Math.max(0, L.findIndex(x => x.k === me.at)) : 0, 1); run(); return api;
  };
  const lab = L => `${says(L)}. ${en ? 'Press to pause or resume, swipe sideways to switch' : '누르면 멈추거나 다시 움직이고, 옆으로 밀면 넘어가요'}`;
  const all = new Set();
  const me = { data: undefined, paused: still, step: STEP, list, src, live, all,
    pause: v => { me.paused = v; for (const b of document.querySelectorAll('.g4-p')) { b.innerHTML = ico(v); b.setAttribute('aria-label', v ? (en ? 'Resume rotation' : '자동 전환 시작') : (en ? 'Pause rotation' : '자동 전환 멈춤')); } document.documentElement.classList.toggle('g4-off', v); for (const o of all) o.run(); },
    /* 첫 화면 배너용 작은 게이지: 누르면 멈추고, 다시 누르면 이어진다 */
    mini: L => `<button type="button" class="g4 g4-dial g4-mini" data-g4p data-g4z aria-label="${lab(L)}">${stack(L, 'm')}${dial(L)}${stack(L, 'g')}<span class="g4-dots" data-gs="dots">${paint(L, 'dots')}</span></button>`,
    /* 옵션·경제 카드: 한 줄 높이로 작게(2026-12-24 — 핵심 예측 순위가 빨리 보이게) */
    html: L => `<div class="g4-b" data-g4z><div class="g4-dial">${dial(L, 1)}</div><div class="g4-x">${stack(L, 'n')}${stack(L, 'g')}${stack(L, 'c')}${stack(L, 's')}</div></div><button type="button" class="g4-p" data-g4p aria-label="${en ? 'Pause rotation' : '자동 전환 멈춤'}">${ico(me.paused)}</button><div class="g4-tabs" data-gs="tabs">${paint(L, 'tabs')}</div>` };
  let geo = null; const fill = el => { const L = list(geo); el.hidden = !L.length; if (L.length) { el.innerHTML = me.html(L); live(el, L, 1); } };
  me.card = g => { geo = g || geo; me.ready.then(() => setTimeout(() => { for (const x of document.querySelectorAll('[data-fg]:empty')) fill(x); })); return '<div class="fg g4" data-fg></div>'; };
  const F = 'backtest/fear_greed.json', get = (u, ms, o, how) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(u, { ...o, signal: c.signal }).then(r => { if (!r.ok) throw new Error(r.status); return r[how || 'json'](); }).finally(() => clearTimeout(t)); };
  /* 미국 증시(CNN)만 방문자 브라우저가 제공처의 공개 CSV(약 17KB)를 직접 읽는다 — 제공처가 GitHub 서버를 막아서다(우회하지 않음).
     제공처 안내: "CORS is open, so browser clients can call it directly". 1시간에 한 번만 받고, 실패하면 마지막 값을 회색으로 둔다. */
  const cnnRead = (csv, now) => {
    const A = csv.trim().split(/\r?\n/).slice(1).map(r => r.split(',')).filter(r => /^\d{4}-\d\d-\d\d$/.test(r[0]) && /^\d+(\.\d+)?$/.test(r[1]) && num(+r[1])); if (A.length < 30) throw new Error('자료 모양이 다름');
    /* 장이 열리기 전에는 어제 값이 오늘 날짜로 한 줄 더 온다 → 뉴욕 09:30 전이면 오늘 줄은 뺀다 */
    const et = now.toLocaleString('sv-SE', { timeZone: 'America/New_York' }), day = et.slice(0, 10), Q = A.filter(r => r[0] < day || (r[0] === day && et.slice(11, 16) >= '09:30')), z = Q[Q.length - 1], base = new Date(A[A.length - 1][0] + 'T00:00:00Z');
    const near = d => { const k = d.toISOString().slice(0, 10), r = A.filter(x => x[0] <= k).pop(); return r && d - Date.parse(r[0]) <= 7 * 864e5 ? +r[1] : null; };
    const y = base.getUTCFullYear(), m = base.getUTCMonth(), dd = Math.min(base.getUTCDate(), new Date(Date.UTC(y, m, 0)).getUTCDate());
    return { v: +z[1], name: z[2], d: z[0], d1: +Q[Q.length - 2][1], w1: near(new Date(+base - 7 * 864e5)), m1: near(new Date(Date.UTC(y, m - 1, dd))), ok: true };
  };
  const put = x => { const I = (me.data = me.data || { items: {} }).items, o = I.cnn; if (!x || (o && (o.d > x.d || (o.d === x.d && !x.ok)))) return false; I.cnn = x; return true; };
  let kept = null; try { kept = JSON.parse(localStorage.getItem('fg_cnn')); if (!(kept && kept.x && num(kept.x.v))) kept = null; } catch (e) { kept = null; }
  const fresh = kept && Date.now() - kept.t < 36e5 ? Promise.resolve(null)
    : get('https://feargreedflow.com/api/fear-greed/csv', 8000, { priority: 'low', credentials: 'omit', referrerPolicy: 'no-referrer' }, 'text').then(t => { const x = cnnRead(t, new Date()); try { localStorage.setItem('fg_cnn', JSON.stringify({ t: Date.now(), x })); } catch (e) { /* 저장소 막힘 — 이번 화면에서만 */ } return x; }).catch(() => kept && { ...kept.x, ok: false, failed: true });
  me.ready = get('https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/' + F, 6000).catch(() => get(F, 20000)).catch(() => null).then(D => { me.data = D; if (kept) put(kept.x); return D; });
  me.ready.then(() => fresh).then(x => { if (!x) return; if (x.failed) { const o = ((me.data || {}).items || {}).cnn; if (!o || o.d > x.d) return; me.data.items.cnn = x; } else if (!put(x)) return; for (const o of all) o.sync(); });
  document.addEventListener('visibilitychange', () => { for (const o of all) o.run(); });
  const st = document.createElement('style'); st.textContent = `
:root{--f0:#e16a52;--f1:#eb9a62;--f2:#8b95a1;--f3:#63b98f;--f4:#22a06b;--f0t:#c44a33;--f1t:#b5622a;--f2t:#5b6573;--f3t:#2f8560;--f4t:#17794f}
html[data-theme=dark]{--f0:#f08a74;--f1:#eeb07f;--f2:#9aa6b8;--f3:#7fcfa8;--f4:#4cc38a;--f0t:#f59d8a;--f1t:#f0ba8e;--f2t:#b4bfce;--f3t:#8fd9b5;--f4t:#62d09b}
${[0, 1, 2, 3, 4].map(i => `.g4-f${i}{color:var(--f${i}t)}`).join('')}.g4-g0,.g4-g1{color:var(--down)}.g4-g2,.g4-g3{color:var(--sell)}.g4-g4{color:var(--up)}.g4-l{color:var(--muted)}
.g4-dial>svg path{fill:none;opacity:.26;transition:stroke .9s ease-in-out,opacity .9s ease-in-out}.g4-dial>svg path.on{opacity:1}.g4-dial>svg circle{fill:currentColor;stroke:var(--surface);stroke-width:2;transition:color .9s ease-in-out}.g4-dial>svg circle.in{fill:var(--surface);stroke:none}.g4-dial>svg text{fill:var(--ink);font-variant-numeric:tabular-nums}
.g4-st{display:grid}.g4-st>span{--s:calc(var(--g4t,1)*.4s);grid-area:1/1;opacity:0;visibility:hidden;transition:opacity var(--s) ease-in-out,visibility 0s var(--s)}.g4-st>.on{opacity:1;visibility:visible;transition:opacity calc(var(--g4t,1)*.5s) ease-in-out var(--s),visibility 0s var(--s)}
.g4 small{font-weight:400;color:var(--muted);white-space:nowrap}[data-g4z]{touch-action:pan-y}
.g4-mini{display:block;width:78px;padding:0;color:inherit;font:inherit;line-height:1.2;text-align:center}.g4-mini>svg{display:block;width:62px;height:35px;margin:2px auto 1px}.g4-mini text{font-size:13px;font-weight:800}
.g4-mini .g4-n{font-size:11px;color:var(--ink);font-weight:600;white-space:nowrap}.g4-mini .g4-g{font-size:11.5px;min-height:27px}.g4-mini small{display:block;font-size:10.5px;line-height:1.15}
.g4-dots{display:flex;justify-content:center;gap:4px;margin-top:2px}.g4-dots i{width:4px;height:4px;border-radius:4px;background:var(--line);transition:width .5s,background .5s}.g4-dots i.on{width:11px;background:var(--muted)}.g4-off .g4-dots i.on{background:var(--ink)}
.fg{position:relative;overflow:hidden;background:var(--oe-surface);border-radius:14px;padding:9px 12px 8px;margin:0 0 16px;container-type:inline-size}.fg:empty{min-height:128px}
.g4-b{display:grid;grid-template-columns:104px minmax(0,1fr);gap:14px;align-items:center}.g4-b .g4-dial>svg{display:block;width:104px}.g4-b text{font-size:46px;font-weight:750;letter-spacing:-.03em}
.g4-x{min-width:0;font-size:12px;line-height:17px;color:var(--oe-text-secondary)}.g4-x .g4-st>span{white-space:nowrap}.g4-x .g4-n{font-size:12.5px;font-weight:600;color:var(--oe-text-primary)}.g4-x .g4-g{font-size:15px;line-height:20px}.g4-x .g4-g b{font-weight:700}.g4-x .g4-g small{font-size:12px}.g4-src a{color:inherit;text-underline-offset:2px}
.g4-p{position:absolute;top:0;right:0;display:grid;place-items:center;width:44px;height:40px;color:var(--oe-text-secondary)}.g4-p svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.g4-tabs{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:2px;margin-top:6px}.g4-tabs button{position:relative;min-width:0;height:30px;padding:0;border-radius:8px;font-size:11.5px;white-space:nowrap;color:var(--oe-text-secondary);transition:background .6s}.g4-tabs button::after{content:"";position:absolute;inset:-7px 0}.g4-tabs b{font-size:13.5px;font-weight:700;font-variant-numeric:tabular-nums}.g4-tabs .on{background:var(--navy-soft);color:var(--oe-text-primary)}
@container (max-width:290px){.g4-b{grid-template-columns:84px minmax(0,1fr);gap:9px}.g4-b .g4-dial>svg{width:84px}.g4-x .g4-g{font-size:13px}.g4-x,.g4-x .g4-g small{font-size:11px}.g4-tabs button{font-size:10.5px}.g4-tabs b{font-size:12.5px}}
@media (prefers-reduced-motion:reduce){.g4 *,.g4-st>span{transition:none!important}}`;
  document.head.append(st); return me;
})();
const box = document.getElementById('nb'); if (!box) return;
const en = window.__LANG === 'en';
const T = en ? { g: 'World tension', m: 'US market', top: 'top 3', x: '×', lv: ['Low', 'Normal', 'Caution', 'High', 'Very high'], none: 'No story is far above its usual coverage', cut: 'Cut: 30 stories, 20 outlets, 1.5× usual', sub: 'Story growth, not price', out: n => `${n} outlets`,
    prev: 'Previous story', next: 'Next story', stop: 'Pause', play: 'Resume', gpr: 'Geopolitical Risk index, percentile over the last 10 years', tip: r => `${r.title} · ${r.n} stories (usually ${Math.round(r.usual)})`,
    d20: '20 sessions', px: { WTI: 'WTI', 금: 'Gold', 달러지수: 'Dollar index' }, gd: 'Tension', pd: 'Prices', nd: 'News', su: 'Sectors up', up: 'Stocks up', beat: 'Beat the S&amp;P 500', best: 'Top sector' }
  : { g: '세계 긴장도', m: '미국 증시', top: '보도량 TOP3', x: '배', lv: ['낮음', '보통', '주의', '높음', '매우 높음'], none: '평소보다 크게 늘어난 뉴스가 없어요', cut: '기준: 기사 30건, 매체 20곳, 평소의 1.5배', sub: '기사 증가 배수(주가 아님)', out: n => `매체 ${n}곳`,
    prev: '이전 뉴스', next: '다음 뉴스', stop: '일시정지', play: '자동 넘김 시작', gpr: '지정학 위험 지수(GPR)의 최근 10년 백분위', tip: r => `대표 기사: ${r.title} · 기사 ${r.n}건(평소 ${Math.round(r.usual)}건)`,
    d20: '20거래일', gd: '긴장도', pd: '시세', nd: '뉴스', su: '오른 업종', up: '오른 종목', beat: 'S&amp;P500을 이긴 종목', best: '1위 업종' };
const CSS = `
.nb{--h:26px;word-break:keep-all;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow);margin:12px 0;padding:4px 12px 9px;container-type:inline-size;font-size:12px;color:var(--muted);line-height:1.4}
.nb-top{display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid var(--line)}
.nb-tabs{display:flex;gap:14px}
.nb-tabs button{position:relative;padding:8px 0 7px;font-size:13px;font-weight:700;color:var(--muted);white-space:nowrap}
.nb-tabs button::before{content:"";position:absolute;inset:-6px -7px -4px}
.nb-tabs button[aria-selected=true]{color:var(--ink)}
.nb-tabs button[aria-selected=true]::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:2px;border-radius:2px;background:var(--ink)}
.nb-as{font-size:11px;white-space:nowrap}
.nb-body{display:grid;padding-top:7px}
.nb-pane{grid-area:1/1;display:grid;grid-template-columns:minmax(0,1fr);gap:5px;align-content:space-between}
.nb-pane[inert]{visibility:hidden;opacity:0}
.nb-g .nb-main{display:grid;grid-template-columns:62px minmax(0,1fr);gap:11px;align-items:center}
.nb-gauge{text-align:center;line-height:1.15}
.nb-gauge svg{display:block;width:62px;height:35px}
.nb-gauge b{display:block;margin-top:1px;font-size:12px;color:var(--ink);white-space:nowrap}
.nb-view{height:var(--h);overflow:hidden;touch-action:pan-y}
.nb-list{list-style:none;transition:transform .45s cubic-bezier(.4,0,.2,1)}
.nb-list.nb-cut{transition:none}
.nb-list a,.nb-none{display:flex;align-items:center;gap:7px;height:var(--h);color:var(--ink);text-decoration:none;font-size:14.5px;font-weight:700;letter-spacing:-.2px}
.nb-none{color:var(--muted);font-size:13px;font-weight:600}
.nb-list i{flex:none;width:17px;height:17px;border-radius:50%;background:var(--navy-soft);color:var(--ink);font:700 11px/17px var(--font);text-align:center}
.nb-list span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nb-list em{flex:none;font-style:normal;font-weight:800;font-variant-numeric:tabular-nums}
.nb-sub{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:24px;font-size:11.5px}
.nb-sub p{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nb-ctl{flex:none;display:flex;align-items:center;gap:1px}
.nb-ctl span{margin-right:5px;font-variant-numeric:tabular-nums}
.nb-ctl button{position:relative;display:grid;place-items:center;width:26px;height:24px;border-radius:7px;color:var(--muted)}
.nb-ctl button::before{content:"";position:absolute;inset:-9px -1px}
.nb-ctl button:hover{background:var(--navy-soft);color:var(--ink)}
.nb-ctl svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.nb-stat{display:flex;flex-wrap:wrap;gap:1px 12px;border-top:1px solid var(--line);padding-top:6px;font-size:11.5px}
.nb-stat b{color:var(--ink);font-variant-numeric:tabular-nums}
.nb-stat>*{white-space:nowrap}
.nb-stat a{color:inherit;text-underline-offset:2px}
.nb-stat .nb-at{margin-left:auto;font-size:11px}
.nb-more{display:flex;align-items:center;gap:6px;width:100%;min-height:26px;padding:0 8px;border:0;border-radius:8px;background:var(--bg);font:inherit;font-size:11.5px;color:var(--muted);text-align:left;cursor:pointer}.nb-more i{flex:none;font-style:normal;font-size:10px;font-weight:700;line-height:1.5;padding:0 5px;border:1px solid var(--line);border-radius:5px}.nb-more span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.nb-more b{font-weight:700;color:var(--ink);white-space:nowrap}.nb-more svg{flex:none;width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;transition:transform .2s}.nb-more[aria-expanded=true] svg{transform:rotate(180deg)}.nb-dt{border-top:1px solid var(--line);margin-top:9px;padding:11px 0 3px}.nb-dw{margin:0;padding:16px 0;text-align:center}
.nb-main:has(.g4-mini){grid-template-columns:78px minmax(0,1fr)!important;column-gap:9px!important}.nb-stat .g4-src{font-size:11.5px}
@container (max-width:419px){.nb-g .nb-sub p span{display:none}}
@container (min-width:332px) and (max-width:419px){.nb-g .nb-sub{gap:4px}.nb-g .nb-ctl span{margin-right:2px}}
@container (max-width:339px){.nb-tabs{gap:11px}.nb-tabs button{font-size:12.5px}.nb-list a{font-size:13.5px;gap:6px}.nb-stat{column-gap:9px}}
@container (max-width:331px){
.nb-m .nb-sub p span{display:none}.nb-view{--h:38px}.nb-list span{white-space:normal;line-height:1.32;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.nb-g .nb-main{gap:0 9px;align-items:end}.nb-g .nb-main>div:last-child{display:contents}.nb-g .nb-view{align-self:center}.nb-g .nb-sub{grid-column:1/-1}}
@container (min-width:620px){.nb-list a{font-size:15.5px}}
@container (min-width:760px){.nb-stat{column-gap:18px}}
@media (prefers-reduced-motion:reduce){.nb-list{transition:none}}
`;
function newsBanner(box, D) {
  const E = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`, sg = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;
  const p = D.gpr.p, level = T.lv[p < 20 ? 0 : p < 60 ? 1 : p < 80 ? 2 : p < 95 ? 3 : 4], tone = p < 60 ? 'var(--down)' : p < 95 ? 'var(--sell)' : 'var(--up)';
  const A = Math.PI * (1 - p / 100), len25 = Math.PI * 25;
  const gauge = `<div class="nb-gauge" role="img" aria-label="${T.g} ${level}, ${p}/100" title="${T.gpr}"><svg viewBox="0 0 62 35"><path d="M6 31A25 25 0 0 1 56 31" fill="none" stroke="var(--line)" stroke-width="7" stroke-linecap="round"/><path d="M6 31A25 25 0 0 1 56 31" fill="none" stroke="${tone}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${len25 * p / 100} 99"/><circle cx="${31 + 25 * Math.cos(A)}" cy="${31 - 25 * Math.sin(A)}" r="4.6" fill="var(--surface)" stroke="${tone}" stroke-width="2.4"/><text x="31" y="32" text-anchor="middle" font-size="13" font-weight="800" fill="var(--ink)">${p}</text></svg><b>${level}</b></div>`;
  const FG = window.__FG, L = FG.list(D.gpr), two = L.length > 1, face = two ? FG.mini(L) : gauge;
  const ic = { prev: '<path d="M4 9l4-4 4 4"/>', next: '<path d="M4 7l4 4 4-4"/>', stop: '<path d="M6 4v8M10 4v8"/>', play: '<path d="M6 4l6 4-6 4z"/>' }, svg = k => `<svg viewBox="0 0 16 16" aria-hidden="true">${ic[k]}</svg>`;
  const pane = (k, side, stat) => {
    const N = D.news[k], li = (r, i, copy) => `<li${copy ? ' aria-hidden="true"' : ''}><a href="${/^https?:/.test(r.url) ? E(r.url) : '#'}" target="_blank" rel="noopener noreferrer"${copy ? ' tabindex="-1"' : ''} title="${E(T.tip(r))}"><i>${i + 1}</i><span>${E(en ? r.title : r.name)}</span><em>${r.x.toFixed(1)}${T.x}</em></a></li>`;
    return `<div class="nb-pane nb-${k}" role="tabpanel" aria-label="${T[k]}"><div class="nb-main">${side}<div><div class="nb-view">${N.length ? `<ul class="nb-list">${N.map((r, i) => li(r, i)).join('')}${N.length > 1 ? li(N[0], 0, 1) : ''}</ul>` : `<div class="nb-none">${T.none}</div>`}</div>
      <div class="nb-sub"><p></p>${N.length > 1 ? `<div class="nb-ctl"><span></span><button type="button" data-a="prev" aria-label="${T.prev}">${svg('prev')}</button><button type="button" data-a="stop" aria-label="${T.stop}">${svg('stop')}</button><button type="button" data-a="next" aria-label="${T.next}">${svg('next')}</button></div>` : ''}</div></div></div><div class="nb-stat">${stat}</div></div>`;
  };
  const S = D.spread, src = `<a href="https://www.gdeltproject.org/" target="_blank" rel="noopener noreferrer">${T.nd} GDELT</a>`;
  box.innerHTML = `<div class="nb-top"><div class="nb-tabs" role="tablist"><button type="button" role="tab" data-t="g">🌐 ${T.g}</button><button type="button" role="tab" data-t="m">📈 ${T.m}</button></div><div class="nb-as">${md(D.news.date)} · ${T.top}</div></div><div class="nb-body">${
    pane('g', face, `${two ? FG.src(L) : ''}<span>${T.d20}</span>${D.px.rows.map(([n, v, d]) => `<span>${E(en ? T.px[n] || n : n)}${d && d !== D.px.date ? `(${md(d)})` : ''} <b>${sg(v)}</b></span>`).join('')}<span class="nb-at">${two ? '' : `<span class="nb-gd">${T.gd} ${md(D.gpr.date)} · </span>`}${T.pd} ${md(D.px.date)} · ${src}</span>`)}${
    pane('m', '', `<span>${T.su} <b>${S.sectors_up}/11</b></span><span>${T.up} <b>${Math.round(S.up)}%</b></span><span>${T.beat} <b>${Math.round(S.beat)}%</b></span><span>${T.best} <b>${E(S.best[en ? 2 : 0] || S.best[0])} ${sg(S.best[1])}</b></span><span class="nb-at">${T.pd} ${md(S.date)} · ${src}</span>`)}</div>`;
  const pos = { g: 0, m: 0 }, still = matchMedia('(prefers-reduced-motion:reduce)').matches; let tab = 'g', stopped = still, hold = false, seen = true, timer = 0, dt = false, g4 = null, was = false;
  const P = k => box.querySelector(`.nb-pane.nb-${k}`), len = k => D.news[k].length;
  const text = k => {
    const n = len(k), r = D.news[k][pos[k] % (n || 1)], q = P(k);
    q.querySelector('.nb-sub p').innerHTML = r ? `${T.sub}<span> · ${T.out(r.outlets.toLocaleString())}</span>` : T.cut;
    const c = q.querySelector('.nb-ctl'); if (!c) return;
    c.firstChild.textContent = `${pos[k] % n + 1}/${n}`;
    const b = c.querySelector('[data-a=stop]'); b.innerHTML = svg(stopped ? 'play' : 'stop'); b.setAttribute('aria-label', stopped ? T.play : T.stop);
  };
  const place = (k, cut) => { const u = P(k).querySelector('.nb-list'); if (!u) return; u.classList.toggle('nb-cut', !!cut); u.style.transform = `translateY(calc(var(--h) * ${-pos[k]}))`; if (cut) u.offsetHeight; };
  const go = d => {      // 1→2→3→1: 끝에 붙인 첫 줄 복사본까지 올라간 뒤 처음으로 몰래 되돌린다
    const n = len(tab); if (n < 2) return;
    if (d > 0 && pos[tab] >= n) { pos[tab] = 0; place(tab, 1); }
    if (d < 0 && pos[tab] % n === 0) { pos[tab] = n; place(tab, 1); }
    pos[tab] += d; place(tab); text(tab); run();
  };
  const run = () => { clearTimeout(timer); if (!stopped && !dt && !hold && seen && !document.hidden && len(tab) > 1) timer = setTimeout(() => go(1), 5000); };
  const show = k => { if (k !== 'g' && dt) setDt(false); tab = k; for (const b of box.querySelectorAll('[role=tab]')) { b.setAttribute('aria-selected', b.dataset.t === k); b.tabIndex = b.dataset.t === k ? 0 : -1; } for (const x of ['g', 'm']) P(x).inert = x !== k; text(k); run(); };
  /* 관측용 창(국방부 현금지출 · 과거 시장 반응) — 전문가 모드(localStorage id_mode = pro)에서만 줄과 창을 만든다.
     초보자 모드에서는 아무것도 덧붙이지 않는다(화면 높이·요청 그대로). 모드를 바꾸면 그 자리에서 생기거나 사라진다.
     기본 접힘. 펼칠 때만 상세 모듈과 자료를 받고, 펼친 동안은 뉴스 줄·게이지 자동 넘김을 멈췄다가 접으면 원래대로 돌린다.
     예측 검증을 통과하지 못한 관측 자료다 — 매수·익절·AI 종합 분석·핵심 예측 순위 계산과 이어져 있지 않다. */
  const isPro = () => { if (en) return false; try { return localStorage.getItem('id_mode') === 'pro'; } catch (e) { return false; } };
  let DT = null, MB = null;
  const setDt = v => {
    if (!MB) return;
    dt = v; MB.setAttribute('aria-expanded', v); MB.querySelector('b').textContent = v ? '접기' : '자세히 보기'; DT.hidden = !v;
    if (v) {
      was = FG.paused; FG.pause(true); if (g4) g4.to('gpr');
      if (!DT.dataset.on) {
        DT.dataset.on = '1'; DT.innerHTML = '<p class="nb-dw" role="status">불러오는 중…</p>';
        const D0 = DT, fail = () => { delete D0.dataset.on; D0.innerHTML = '<p class="nb-dw">자료를 불러오지 못했어요. 접었다가 다시 펼쳐 주세요.</p>'; }, go = () => window.nbDetail(D0).catch(fail);
        if (window.nbDetail) go(); else { const sc = document.createElement('script'); sc.src = 'nb-detail.js?v=1'; sc.onload = go; sc.onerror = fail; document.head.append(sc); }
      }
    } else FG.pause(was);
    run();
  };
  const proSync = () => {
    const on = isPro(); if (on === !!MB) return;
    if (on) {
      P('g').insertAdjacentHTML('beforeend', '<button type="button" class="nb-more" aria-expanded="false" aria-controls="nbDt"><i>전문가</i><span>관측용 · 국방부 현금지출</span><b>자세히 보기</b><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg></button>');
      box.insertAdjacentHTML('beforeend', '<div class="nb-dt" id="nbDt" hidden></div>');
      DT = box.querySelector('.nb-dt'); MB = box.querySelector('.nb-more');
    } else { if (dt) setDt(false); MB.remove(); DT.remove(); MB = DT = null; }
  };
  proSync();
  const proEv = e => { if (!box.isConnected) return document.removeEventListener('click', proEv, true); const t = e.target; if (t && t.closest && t.closest('[data-mode],[data-ec^="lqm:"]')) setTimeout(proSync); };
  document.addEventListener('click', proEv, true);
  addEventListener('storage', e => { if (e.key === 'id_mode' && box.isConnected) proSync(); });
  box.onclick = e => {
    if (e.target.closest('.nb-more')) return setDt(!dt);
    const t = e.target.closest('[data-t]'), a = e.target.closest('[data-a]');
    if (t) show(t.dataset.t);
    if (a) { if (a.dataset.a === 'stop') { stopped = !stopped; FG.pause(stopped); text('g'); text('m'); run(); } else go(a.dataset.a === 'next' ? 1 : -1); }
    if (moved && e.target.closest('.nb-list')) e.preventDefault();
  };
  box.querySelector('.nb-tabs').onkeydown = e => { if (/^Arrow(Left|Right)$/.test(e.key)) { show(tab === 'g' ? 'm' : 'g'); box.querySelector('[aria-selected=true]').focus(); } };
  let x0 = null, y0 = 0, moved = false;      // 뉴스 줄을 왼쪽으로 밀면 다음, 오른쪽으로 밀면 이전
  const body = box.querySelector('.nb-body');
  body.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; moved = false; hold = true; run(); }, { passive: true });
  body.addEventListener('touchend', e => { hold = false; if (x0 === null) return; const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null; if (Math.abs(dx) > 36 && Math.abs(dx) > 1.5 * Math.abs(dy)) { moved = true; go(dx < 0 ? 1 : -1); setTimeout(() => { moved = false; }, 350); } else run(); }, { passive: true });
  body.addEventListener('touchcancel', () => { x0 = null; hold = false; run(); }, { passive: true });
  box.onpointerenter = e => { if (e.pointerType === 'mouse') { hold = true; run(); } }; box.onpointerleave = e => { if (e.pointerType === 'mouse') { hold = false; run(); } };
  const vis = () => box.isConnected ? run() : document.removeEventListener('visibilitychange', vis); document.addEventListener('visibilitychange', vis);
  if (window.IntersectionObserver) { const io = new IntersectionObserver(v => { seen = v[0].isIntersecting; if (seen) proSync(); run(); }); io.observe(box); }
  if (two) g4 = FG.live(P('g'), L);
  else {      // 통신이 느려 배너가 먼저 그려졌으면, 자료가 온 뒤 게이지만 바꿔 끼운다(자리는 미리 잡아 둬서 아래 화면이 안 밀린다)
    box.style.minHeight = getComputedStyle(box).minHeight;
    FG.ready.then(() => { box.style.minHeight = ''; const N = FG.list(D.gpr), q = P('g'); if (N.length < 2 || !box.isConnected) return; q.querySelector('.nb-gauge').outerHTML = FG.mini(N); q.querySelector('.nb-gd').remove(); q.querySelector('.nb-stat').insertAdjacentHTML('afterbegin', FG.src(N)); g4 = FG.live(q, N); });
  }
  show('g');
}

const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
const F = 'market_banner.json', RAW = 'https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/backtest/';
const get = (u, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(u, { signal: c.signal }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(D => { if (!(D.news && D.gpr && D.px && D.spread)) throw new Error('자료 모자람'); return D; }).finally(() => clearTimeout(t)); };
get(RAW + F, 6000).catch(() => get('backtest/' + F, 20000))      // 느린 휴대폰은 첫 화면 계산만 몇 초라서 두 번째는 넉넉히 기다린다
  .then(async D => { await Promise.race([window.__FG.ready, new Promise(r => setTimeout(r, 2500))]); newsBanner(box, D); box.classList.add('nb-on'); }).catch(() => box.remove());
})();
