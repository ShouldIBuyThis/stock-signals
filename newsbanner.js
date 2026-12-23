/* newsbanner.js — 첫 화면(테마랭킹) 맨 위 시장 뉴스 TOP3 배너. 2026-12-23 원호스트 허락.
   - 정보 표시 전용이다. evaluate()·점수·등급·순위·원장을 읽거나 바꾸지 않는다.
   - 자료는 backtest/market_banner.json 하나(약 2KB). 만드는 곳 = tools/market-banner.py(econ-daily.yml이 미장 갱신 뒤에 부름).
     main 자료를 먼저 읽고(재배포 없이 새 자료), 안 되면 배포본을 읽고, 둘 다 안 되면 배너 자리를 없앤다.
   - 배수는 기사 수 증가이지 주가가 아니다. 뉴스 줄을 누르면 대표 기사 원문이 열린다. 영어 화면(?lang=en)은 기사 원제목을 보여 준다. */
(function () {
"use strict";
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
.nb-pane[inert]{visibility:hidden}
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
@container (max-width:419px){.nb-g .nb-sub p span{display:none}}
@container (max-width:339px){.nb-tabs{gap:11px}.nb-tabs button{font-size:12.5px}.nb-list a{font-size:13.5px;gap:6px}.nb-stat{column-gap:9px}}
@container (max-width:325px){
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
  const A = Math.PI * (1 - p / 100), L = Math.PI * 25;
  const gauge = `<div class="nb-gauge" role="img" aria-label="${T.g} ${level}, ${p}/100" title="${T.gpr}"><svg viewBox="0 0 62 35"><path d="M6 31A25 25 0 0 1 56 31" fill="none" stroke="var(--line)" stroke-width="7" stroke-linecap="round"/><path d="M6 31A25 25 0 0 1 56 31" fill="none" stroke="${tone}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${L * p / 100} 99"/><circle cx="${31 + 25 * Math.cos(A)}" cy="${31 - 25 * Math.sin(A)}" r="4.6" fill="var(--surface)" stroke="${tone}" stroke-width="2.4"/><text x="31" y="32" text-anchor="middle" font-size="13" font-weight="800" fill="var(--ink)">${p}</text></svg><b>${level}</b></div>`;
  const ic = { prev: '<path d="M4 9l4-4 4 4"/>', next: '<path d="M4 7l4 4 4-4"/>', stop: '<path d="M6 4v8M10 4v8"/>', play: '<path d="M6 4l6 4-6 4z"/>' }, svg = k => `<svg viewBox="0 0 16 16" aria-hidden="true">${ic[k]}</svg>`;
  const pane = (k, side, stat) => {
    const N = D.news[k], li = (r, i, copy) => `<li${copy ? ' aria-hidden="true"' : ''}><a href="${/^https?:/.test(r.url) ? E(r.url) : '#'}" target="_blank" rel="noopener noreferrer"${copy ? ' tabindex="-1"' : ''} title="${E(T.tip(r))}"><i>${i + 1}</i><span>${E(en ? r.title : r.name)}</span><em>${r.x.toFixed(1)}${T.x}</em></a></li>`;
    return `<div class="nb-pane nb-${k}" role="tabpanel" aria-label="${T[k]}"><div class="nb-main">${side}<div><div class="nb-view">${N.length ? `<ul class="nb-list">${N.map((r, i) => li(r, i)).join('')}${N.length > 1 ? li(N[0], 0, 1) : ''}</ul>` : `<div class="nb-none">${T.none}</div>`}</div>
      <div class="nb-sub"><p></p>${N.length > 1 ? `<div class="nb-ctl"><span></span><button type="button" data-a="prev" aria-label="${T.prev}">${svg('prev')}</button><button type="button" data-a="stop" aria-label="${T.stop}">${svg('stop')}</button><button type="button" data-a="next" aria-label="${T.next}">${svg('next')}</button></div>` : ''}</div></div></div><div class="nb-stat">${stat}</div></div>`;
  };
  const S = D.spread, src = `<a href="https://www.gdeltproject.org/" target="_blank" rel="noopener noreferrer">${T.nd} GDELT</a>`;
  box.innerHTML = `<div class="nb-top"><div class="nb-tabs" role="tablist"><button type="button" role="tab" data-t="g">🌐 ${T.g}</button><button type="button" role="tab" data-t="m">📈 ${T.m}</button></div><div class="nb-as">${md(D.news.date)} · ${T.top}</div></div><div class="nb-body">${
    pane('g', gauge, `<span>${T.d20}</span>${D.px.rows.map(([n, v, d]) => `<span>${E(en ? T.px[n] || n : n)}${d && d !== D.px.date ? `(${md(d)})` : ''} <b>${sg(v)}</b></span>`).join('')}<span class="nb-at">${T.gd} ${md(D.gpr.date)} · ${T.pd} ${md(D.px.date)} · ${src}</span>`)}${
    pane('m', '', `<span>${T.su} <b>${S.sectors_up}/11</b></span><span>${T.up} <b>${Math.round(S.up)}%</b></span><span>${T.beat} <b>${Math.round(S.beat)}%</b></span><span>${T.best} <b>${E(S.best[en ? 2 : 0] || S.best[0])} ${sg(S.best[1])}</b></span><span class="nb-at">${T.pd} ${md(S.date)} · ${src}</span>`)}</div>`;
  const pos = { g: 0, m: 0 }, still = matchMedia('(prefers-reduced-motion:reduce)').matches; let tab = 'g', stopped = still, hold = false, seen = true, timer = 0;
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
  const run = () => { clearTimeout(timer); if (!stopped && !hold && seen && !document.hidden && len(tab) > 1) timer = setTimeout(() => go(1), 5000); };
  const show = k => { tab = k; for (const b of box.querySelectorAll('[role=tab]')) { b.setAttribute('aria-selected', b.dataset.t === k); b.tabIndex = b.dataset.t === k ? 0 : -1; } for (const x of ['g', 'm']) P(x).inert = x !== k; text(k); run(); };
  box.onclick = e => {
    const t = e.target.closest('[data-t]'), a = e.target.closest('[data-a]');
    if (t) show(t.dataset.t);
    if (a) { if (a.dataset.a === 'stop') { stopped = !stopped; text('g'); text('m'); run(); } else go(a.dataset.a === 'next' ? 1 : -1); }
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
  if (window.IntersectionObserver) { const io = new IntersectionObserver(v => { seen = v[0].isIntersecting; run(); }); io.observe(box); }
  show('g');
}

const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
const F = 'market_banner.json', RAW = 'https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/backtest/';
const get = (u, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(u, { signal: c.signal }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(D => { if (!(D.news && D.gpr && D.px && D.spread)) throw new Error('자료 모자람'); return D; }).finally(() => clearTimeout(t)); };
get(RAW + F, 6000).catch(() => get('backtest/' + F, 20000))      // 느린 휴대폰은 첫 화면 계산만 몇 초라서 두 번째는 넉넉히 기다린다
  .then(D => { newsBanner(box, D); box.classList.add('nb-on'); }).catch(() => box.remove());
})();
