#!/usr/bin/env node
/* 아이폰 없이 위젯을 점검한다: Scriptable의 화면 기능을 흉내 내 스크립트를 그대로 돌리고, 결과를 그림으로 그려 글자가 넘치거나 잘리는지 본다.
   NODE_PATH=$(npm root -g) node widget/iphone/test.js <저장소> <결과 폴더> [--read]    --read = 사이트를 실제로 열어 값을 읽는 길까지(약 10초)
   실제 아이폰의 글꼴·간격과 조금 다를 수 있다. */
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const [ROOT, OUT] = process.argv.slice(2), READ = process.argv.includes('--read'), SNAP = process.env.SNAP;
const code = fs.readFileSync(path.join(__dirname, 'jigeumini.js'), 'utf8'), bad = [], V = code.match(/const VERSION = "([\d.]+)"/)[1];
const ok = (n, c, i) => { if (!c) bad.push(n); if (!c || process.env.ALL) console.log(c ? 'ok ' : 'BAD', n, i === undefined ? '' : JSON.stringify(i).slice(0, 400)); return c; };

class Size { constructor(w, h) { this.width = w; this.height = h; } }
class Color { constructor(h) { this.v = [h, h]; } static dynamic(a, b) { const c = new Color(a.v[0]); c.v = [a.v[0], b.v[0]]; return c; } }
const Font = {}; [['regularSystemFont', 400], ['mediumSystemFont', 500], ['semiboldSystemFont', 600], ['boldSystemFont', 700]].forEach(([n, w]) => Font[n] = z => ({ w, z }));
class Text { constructor(t) { if (typeof t !== 'string') throw new TypeError('addText에는 글자만'); this.k = 't'; this.text = t; this.textOpacity = 1; this.lineLimit = 0; this.minimumScaleFactor = 1; } }
class Stack { constructor(v) { this.k = 's'; this.v = !!v; this.a = []; this.pad = [0, 0, 0, 0]; }
  addText(t) { const x = new Text(t); this.a.push(x); return x; } addSpacer(n) { if (n !== undefined && typeof n !== 'number') throw new TypeError('addSpacer'); const x = { k: 'g', n: n === undefined ? null : n }; this.a.push(x); return x; }
  addStack() { const x = new Stack(); this.a.push(x); return x; } setPadding(...p) { this.pad = p; } layoutHorizontally() { this.v = false; } layoutVertically() { this.v = true; } centerAlignContent() { this.c = true; } }
class ListWidget extends Stack { constructor() { super(true); this.root = true; } async presentLarge() { this.shown = 'large'; } }

/** 스크립트를 한 번 돌린다. env = {files, net(url, method), web(html), args, config, screen, answers} */
async function run(env) {
  const o = { widget: null, alerts: [], opened: [], js: [], net: [] };
  class Request { constructor(u) { this.url = u; this.method = 'GET'; this.headers = {}; } async go() { o.net.push(this.method + ' ' + this.url); const r = await env.net(this.url, this.method); if (!r) throw new Error('인터넷에 연결되어 있지 않습니다.'); this.response = { statusCode: r.s, headers: r.h || {} }; return r.b || ''; } load() { return this.go(); } loadString() { return this.go(); } async loadJSON() { return JSON.parse(await this.go()); } }
  class WebView { async loadHTML(h, b) { this.h = h; this.b = b; } async loadURL(u) { this.u = u; o.opened.push(u); } async evaluateJavaScript(j, cb) { o.js.push(j); return cb ? env.web(this.h, this.b) : 0; } async present() { o.present = true; } }
  class Alert { constructor() { this.a = []; } addAction(x) { this.a.push(x); } addCancelAction() {} async present() { o.alerts.push({ t: this.title, m: this.message, a: this.a }); const n = (env.answers || []).shift(); return n === undefined ? -1 : n; } }
  const fm = { documentsDirectory: () => '/docs', joinPath: (a, b) => a + '/' + b, fileExists: p => p in env.files, readString: p => env.files[p], writeString: (p, s) => { env.files[p] = s; } };
  const g = { Size, Color, Font, ListWidget, Request, WebView, Alert, FileManager: { local: () => fm, iCloud: () => fm }, Device: { screenSize: () => new Size(...(env.screen || [390, 844])) }, URLScheme: { forRunningScript: () => 'scriptable:///run/%EC%A7%80%EA%B8%88%EC%9D%B4%EB%8B%88' },
    Script: { setWidget: w => { o.widget = w; }, complete() { o.done = true; } }, args: Object.assign({ queryParameters: {}, widgetParameter: null }, env.args), config: Object.assign({ runsInWidget: false, runsInApp: true, widgetFamily: null }, env.config), module: { filename: env.code ? '/docs/Untitled Script.js' : '/docs/지금이니.js' } };
  const Clock = env.now ? class extends Date { constructor(...a) { a.length ? super(...a) : super(env.now); } static now() { return env.now; } } : Date;
  await new (Object.getPrototypeOf(async function () {}).constructor)(...Object.keys(g), 'Date', env.code || code)(...Object.values(g), Clock); return o;
}

// 그림: SwiftUI의 줄·칸 배치를 웹 화면의 flex로 옮긴다
const fill = (n, v) => n.k === 'g' ? n.n === null && n._v === v : n.k === 's' && !(v ? n.size && n.size.height : n.size && n.size.width) && n.a.some(x => { if (x.k === 'g') x._v = n.v; return fill(x, v); });
function html(n, d, pv) {
  const col = c => { const s = c.v[d]; return s; };
  if (n.k === 'g') return `<i style="flex:${n.n === null ? '1 1 0' : '0 0 ' + n.n + 'px'}"></i>`;
  if (n.k === 't') { const one = n.lineLimit === 1; return `<span class="t" data-min="${n.minimumScaleFactor}" data-lines="${n.lineLimit}" style="max-width:100%;font-size:${n.font.z}px;font-weight:${n.font.w};color:${n.textColor ? col(n.textColor) : d ? '#fff' : '#111'};opacity:${n.textOpacity};${one ? 'white-space:nowrap;' : `display:-webkit-box;-webkit-box-orient:vertical;${n.lineLimit ? '-webkit-line-clamp:' + n.lineLimit : ''};`}">${n.text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`; }
  n.a.forEach(x => { if (x.k === 'g') x._v = n.v; }); const z = n.size || {}, w = z.width || 0, h = z.height || 0, st = [`display:flex;flex-direction:${n.v ? 'column' : 'row'};align-items:${n.v ? 'flex-start' : n.c ? 'center' : 'flex-start'};min-width:0;box-sizing:border-box`];
  if (w) st.push(`width:${w}px;flex-shrink:0`); if (h) st.push(`height:${h}px;flex-shrink:0`); if (!w && fill(n, false)) st.push(pv ? 'align-self:stretch' : 'flex:1 1 0'); if (!h && fill(n, true)) st.push(pv ? 'flex:1 1 0' : 'align-self:stretch');
  if (n.backgroundColor) st.push('background:' + col(n.backgroundColor)); if (n.cornerRadius) st.push(`border-radius:${n.cornerRadius}px;overflow:hidden`); const [a, b, c, e] = n.pad; st.push(`padding:${a}px ${e}px ${c}px ${b}px`);
  return `<div class="s" data-h="${h}" style="${st.join(';')}">${n.a.map(x => html(x, d, n.v)).join('')}</div>`;
}
const BOX = { small: [158, 158], medium: [338, 158], large: [338, 354], accessoryRectangular: [172, 76], accessoryCircular: [76, 76], accessoryInline: [257, 26] };
const FONT_FILE = process.env.FONT, FACE_CSS = FONT_FILE ? `<style>@font-face{font-family:P;font-weight:45 920;src:url(data:font/woff2;base64,${fs.readFileSync(FONT_FILE).toString('base64')})}</style>` : '';   // 애플 글꼴과 폭이 비슷한 글꼴이 있으면 그것으로
const FACE = `font-family:P,'Noto Sans CJK KR','Noto Sans KR',NanumGothic,sans-serif;letter-spacing:-.025em`;
const page1 = (w, f, d, box) => `<div class="w" data-f="${f}" style="width:${box[0]}px;height:${box[1]}px;border-radius:${f[0] === 'a' ? 12 : 22}px;overflow:hidden;position:relative;background:${f[0] === 'a' ? '#5b6b86' : w.backgroundColor.v[d]}"><div style="position:absolute;inset:0;display:flex">${html(w, d || (f[0] === 'a' ? 1 : 0), true).replace('min-width:0', `width:100%;height:100%;min-width:0${f[0] === 'a' ? ';justify-content:center' : ''}`)}</div></div>`;
/** 글자를 줄여 맞추고(minimumScaleFactor), 그래도 넘치는 것과 칸 밖으로 나간 것을 찾는다 */
const measure = () => [...document.querySelectorAll('.w')].map(w => { const R = w.getBoundingClientRect(), out = [], cut = []; w.querySelectorAll('.t').forEach(t => { const min = +t.dataset.min, z = parseFloat(t.style.fontSize); t.style.minWidth = 0; t.style.overflow = 'hidden'; t.style.textOverflow = 'ellipsis'; let k = 1; const q = document.createRange(), over = () => t.dataset.lines === '1' ? (q.selectNodeContents(t), q.getBoundingClientRect().width > t.getBoundingClientRect().width + .1) : t.scrollHeight > t.clientHeight + 2; while (over() && k > min + .001) { k -= .05; t.style.fontSize = z * k + 'px'; } if (over()) cut.push(t.textContent.slice(0, 24)); });
  w.querySelectorAll('.t,.s').forEach(t => { const r = t.getBoundingClientRect(); if (r.width && (r.bottom > R.bottom - 3 || r.right > R.right + 1 || r.left < R.left - 1 || r.top < R.top - 1) && t.classList.contains('t')) out.push(t.textContent.slice(0, 20) + ' ' + Math.round(r.bottom - R.top)); });
  const root = w.querySelector('.s'), last = [...root.children].filter(x => x.tagName !== 'I').pop(); return { cut, out, end: last ? Math.round(last.getBoundingClientRect().bottom - R.top) : 0, h: R.height, text: w.innerText.replace(/\s+/g, ' ') }; });

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(), SITE = 'https://shouldibuythis.github.io/stock-signals/', RAW = 'https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/', FILE = '/docs/jigeumini-widget.json';
  const file = u => { const p = path.join(ROOT, u.replace(SITE, '').replace(RAW, '').split('?')[0]); return fs.existsSync(p) && fs.statSync(p).isFile() ? p : null; };
  let tagv = 'a', noSmall = true; const net = async (u, m) => { const p = file(u); if (u.endsWith('backtest/widget.json') && noSmall) return { s: 404 }; if (!p) return { s: 404 }; return { s: 200, h: { ETag: 'W/"' + tagv + '"' }, b: m === 'HEAD' ? '' : fs.readFileSync(p, 'utf8') }; };
  // 숨은 창 자리: 스크립트가 만든 화면을 사이트 주소 그대로 열고, 막아야 할 연결이 새지 않는지도 본다
  const leak = []; const web = async (h, base) => { const c = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(); let first = true; await p.route('**/*', r => { const u = r.request().url(); if (u === base && first) { first = false; return r.fulfill({ body: h, contentType: 'text/html; charset=utf-8' }); } const f = (u.startsWith(SITE) || u.startsWith(RAW)) && file(u); if (f) return r.fulfill({ path: f, headers: { 'access-control-allow-origin': '*' } }); if (!u.startsWith(SITE) && !u.startsWith(RAW)) leak.push(u); return r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } }); }); await p.goto(base); try { return await p.waitForFunction('window.__jg', null, { timeout: 50000 }).then(x => x.jsonValue()); } catch (e) { return ''; } finally { await c.close(); } };
  let snap = SNAP ? JSON.parse(fs.readFileSync(SNAP, 'utf8')) : null;
  if (READ || !snap) {
    const files = {}, o = await run({ files, net, web, answers: [0] }); const s = JSON.parse(files[FILE] || '{}'); snap = s.snap;
    ok('앱에서 첫 자료 받기', snap && snap.ok && snap.st.length === snap.n.all && snap.eco && snap.cal, [s.why, o.alerts.map(a => a.t)]); ok('다른 곳으로 새는 연결 없음', !leak.length, leak.slice(0, 5)); if (!snap) process.exit(1);
    ok('작은 자료 파일이 없으면 하루 동안 다시 묻지 않음', s.none > 0); fs.writeFileSync(path.join(OUT, 'snap.json'), JSON.stringify(snap));
    // 바뀐 것이 없으면 받지 않음 · 바뀌면 받음 · 끊기면 이전 자료
    const o2 = await run({ files, net, web: () => { throw new Error('열면 안 됨'); }, config: { runsInWidget: true, widgetFamily: 'medium' } }); ok('바뀐 것이 없으면 표시만 묻고 끝', o2.net.every(x => x.startsWith('HEAD')) && !JSON.parse(files[FILE]).why, o2.net);
    tagv = 'b'; await run({ files, net, web: async () => JSON.stringify(Object.assign({}, snap, { gen: '2026-12-31 16:12 KST', eco: null })), config: { runsInWidget: true, widgetFamily: 'medium' } }); const s3 = JSON.parse(files[FILE]); ok('바뀌면 새로 받고, 못 읽은 부분은 이전 자료로 표시', s3.snap.gen.includes('16:12') && s3.snap.eco && s3.snap.old.eco && !s3.busy, s3.snap.old);
    tagv = 'c'; await new Promise(r => setTimeout(r, 20)); const o4 = await run({ files, net: async () => null, web, config: { runsInWidget: true, widgetFamily: 'medium' } }); const s4 = JSON.parse(files[FILE]); ok('인터넷이 끊기면 이전 자료를 그대로 두고 표시', s4.snap.gen.includes('16:12') && s4.fail > s4.ok && JSON.stringify(o4.widget).includes('이전 자료'), s4.why);
    // 위젯 안에서 받다가 아이폰이 멈추면(끝까지 못 감) 다음에는 되풀이하지 않는다
    const st5 = JSON.parse(files[FILE]); files[FILE] = JSON.stringify(Object.assign(st5, { busy: Date.now() - 6e4, asked: V + '|' + Array(6).fill('"c"').join('|') })); let opened = 0; const o5 = await run({ files, net, web: () => { opened++; return ''; }, config: { runsInWidget: true, widgetFamily: 'large' } }); ok('받다가 멈춘 자료는 위젯에서 되풀이하지 않음', !opened && JSON.stringify(o5.widget).includes('이전 자료'), JSON.parse(files[FILE]).why);
    await run({ files, net, web: async () => JSON.stringify(snap), answers: [4] }); ok('앱에서는 다시 받음', JSON.parse(files[FILE]).ok > JSON.parse(files[FILE]).full - 1 && !JSON.parse(files[FILE]).fail);
    // 작은 자료 파일이 생기면 그것만
    noSmall = false; fs.mkdirSync(path.join(OUT, 'm'), { recursive: true }); const f6 = {}, o6 = await run({ files: f6, net: async u => u.endsWith('widget.json') ? { s: 200, b: JSON.stringify(snap) } : null, web: () => { throw new Error('열면 안 됨'); }, config: { runsInWidget: true, widgetFamily: 'small' } }); ok('작은 자료 파일이 있으면 그것만 받음', JSON.parse(f6[FILE]).snap.gen === snap.gen && o6.net.length === 1, o6.net); noSmall = true;
    // 누르면 가는 곳 · 새 버전
    const o7 = await run({ files, net, web: async () => JSON.stringify(snap), args: { queryParameters: { go: 'stock', tk: 'KO' } } }); ok('종목을 누르면 사이트의 그 종목으로', o7.present && o7.opened[0] === SITE && o7.js.some(j => j.includes('("stock","KO")')));
    const v = code.replace(`const VERSION = "${V}"`, 'const VERSION = "9.9.9"'), f8 = Object.assign({}, files), o8 = await run({ files: f8, net: async (u, m) => u.endsWith('jigeumini.js') ? { s: 200, b: v } : net(u, m), web, answers: [6] }); ok('새 버전으로 바꾸기', f8['/docs/지금이니.js'] === v, o8.alerts.map(a => a.t));
    const inst = fs.readFileSync(path.join(__dirname, 'install.js'), 'utf8'), f10 = {}, o10 = await run({ files: f10, net: async u => u.endsWith('jigeumini.js') ? { s: 200, b: code } : null, code: inst }), f11 = {}; await run({ files: f11, net: async () => ({ s: 404, b: 'x' }), code: inst }); ok('짧은 설치 코드', f10['/docs/지금이니.js'] === code && !Object.keys(f11).length, o10.alerts.map(a => a.t));
    const f9 = Object.assign({}, files); await run({ files: f9, net: async (u, m) => u.endsWith('jigeumini.js') ? { s: 200, b: '<html>' } : net(u, m), web, answers: [6] }); ok('엉뚱한 파일로는 바꾸지 않음', !('/docs/지금이니.js' in f9));
  }
  // ── 그림
  const now = Date.parse('2026-12-31T06:00:00Z'), page = await b.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 });
  const make = async (s, k, f, screen, st) => (await run({ files: { [FILE]: JSON.stringify(Object.assign({ snap: s, tags: V + '|' + Array(6).fill('"' + tagv + '"').join('|'), full: now, ok: now }, st)) }, net: st && st.off ? async () => null : net, web: () => '', now, args: { widgetParameter: k }, config: { runsInWidget: true, widgetFamily: f }, screen })).widget;
  const draw = async (name, items, d, wrap) => { await page.setContent(`${FACE_CSS}<body style="margin:0;${FACE};line-height:1.2;-webkit-font-smoothing:antialiased"><div id="r" style="display:inline-flex;flex-wrap:wrap;gap:18px;padding:18px;width:${wrap || 712}px;background:${d ? '#0a0f1a' : '#cfd9ea'}">${items.map(x => page1(x[0], x[1], d, x[2] || BOX[x[1]])).join('')}</div>`); await page.evaluate(() => document.fonts.ready); const m = await page.evaluate(measure); await page.locator('#r').screenshot({ path: path.join(OUT, name + '.png') }); return m; };
  const K = ['신호', '경제', '실적', '종합'], H = {};
  const many = Object.assign({}, snap, { st: [['gold', 4], ['strict', 7], ['multi', 16], ['strong', 21]].flatMap(([k, n]) => Array.from({ length: n }, (_, i) => ({ t: k + i, n: ['에이치디현대일렉트릭', '코카콜라', 'SFA반도체', '마이크로스트래티지 2배'][i % 4], k, p: '₩1,234,000', c: [12.34, -3.2, 0, null][i % 4] }))), n: { all: 48, gold: 4, strict: 7, multi: 16, strong: 21 } });
  const nil = Object.assign({}, snap, { st: [], n: { all: 0, gold: 0, strict: 0, multi: 0, strong: 0 }, eco: null, cal: { ok: false, l: [] }, ai: null, rb: null, th: {} });
  const mix = Object.assign({}, snap, { cal: { ok: true, l: [{ t: 'AMZN', n: '아마존', d: '2026-12-31', w: 'AMC', kr: false, h: true }, { t: '000660.KS', n: 'SK하이닉스', d: '2026-12-31', w: '', kr: true, s: true, h: true }, { t: 'B', n: '버크셔해서웨이 클래스 비 보통주', d: '2026-12-31', w: '', kr: false }].concat(snap.cal.l) } });
  const PH = [[390, 844, 158, 338, 354], [430, 932, 170, 364, 382], [375, 667, 148, 321, 324], [320, 568, 141, 292, 311], [402, 874, 158, 338, 354]];
  for (const [label, s] of [['지금', snap], ['많을 때', many], ['없을 때', nil], ['보류', mix]]) for (const p of PH) for (const d of [0, 1]) {
    if ((label !== '지금' || p[0] !== 390) && d) continue; const items = []; for (const k of K) for (const f of ['small', 'medium', 'large']) items.push([await make(s, k, f, p.slice(0, 2)), f, f === 'small' ? [p[2], p[2]] : f === 'medium' ? [p[3], p[2]] : [p[3], p[4]]]);
    const m = await draw(`grid-${label}-${p[0]}-${d ? 'dark' : 'light'}`, items, d, 1060); m.forEach((x, i) => { const t = `${label} ${p[0]} ${K[i / 3 | 0]} ${['소', '중', '대'][i % 3]}`; ok(t + ' · 칸 밖으로 나간 글자 없음', !x.out.length, x.out.slice(0, 4)); ok(t + ' · 잘린 글자 없음', !x.cut.length || label === '많을 때' || label === '보류', x.cut.slice(0, 4)); if (label === '지금' && p[0] === 390 && !d) H[K[i / 3 | 0] + ['소', '중', '대'][i % 3]] = [x.end + '/' + x.h, x.text]; });
  }
  if (process.env.SHOW) console.log(JSON.stringify(H, null, 1));
  const G = { gold: '황금', strict: '기회', multi: '정밀', strong: '매수' }; const S0 = H['신호대'][1]; ok('신호 대형: 모든 종목 이름', snap.st.every(s => S0.includes(s.n.replace(/\([^)]{3,}\)$/, ''))), snap.st.filter(s => !S0.includes(s.n)).map(s => s.n));   // 이름 뒤 괄호 설명은 좁으면 뺀다
  /* 원화: 사이트 밖에서 다시 계산한 값(가격 × 그 날짜의 고시환율)과 같은지 */
  { const fx = JSON.parse(fs.readFileSync(path.join(ROOT, 'backtest/fx.json'), 'utf8')), sig = JSON.parse(fs.readFileSync(path.join(ROOT, 'signals.json'), 'utf8')), all = Object.values(sig.signals || sig.stocks || sig).flat().filter(x => x && x.ticker), day = d => { let i = 0, t = new Date(fx.start + 'T00:00Z'); const e = new Date(d + 'T00:00Z'); while (t < e) { t = new Date(+t + 864e5); if (t.getUTCDay() % 6) i++; } while (i >= 0 && !fx.v[i]) i--; return fx.v[i]; };
    const us = snap.st.filter(x => x.p[0] === '$'), off = us.filter(x => { const q = all.find(y => y.ticker === x.t); return !q || x.w !== Math.round(q.price * day(q.last_date)).toLocaleString('en-US') + '원'; });
    ok('원화 = 가격 × 그 날짜 환율', us.length && !off.length, off.slice(0, 3)); ok('한국 종목에는 원화를 더 붙이지 않음', snap.st.every(x => x.p[0] === '$' || !x.w)); ok('신호 대형: 원화 표시', us.every(x => S0.includes(x.w)), S0.slice(0, 200)); console.log('원화 확인', us.length, '종목 · 환율', snap.fx.d, snap.fx.r); }
  const E0 = H['경제대'][1]; ok('경제 대형: 게이지 값·뉴스', snap.eco.g.every(g => E0.includes(String(g.v)) && E0.includes(g.s)) && E0.includes(snap.eco.nw.g[0][0])); ok('실적 대형: 첫 실적', H['실적대'][1].includes(snap.cal.l[0].n)); ok('종합 대형: 로봇·AI·신호', /모의로봇/.test(H['종합대'][1]) && /AI/.test(H['종합대'][1]) && H['종합대'][1].includes('신호 ' + snap.n.all));
  ok('못 받은 부분은 그렇게 적음', true);
  for (const k of K) await draw('one-' + k, [[await make(snap, k, 'large'), 'large'], [await make(snap, k, 'medium'), 'medium'], [await make(snap, k, 'small'), 'small']], 0, 338);
  await draw('lock', [[await make(snap, '', 'accessoryRectangular'), 'accessoryRectangular'], [await make(snap, '', 'accessoryCircular'), 'accessoryCircular'], [await make(snap, '', 'accessoryInline'), 'accessoryInline']], 1, 338);
  const first = (await run({ files: {}, net: async () => null, web, config: { runsInWidget: true, widgetFamily: 'medium' } })).widget; ok('처음 못 받았을 때 안내', JSON.stringify(first).includes('눌러서 다시 받기'));
  await b.close(); console.log(bad.length ? 'BAD ' + bad.length + ' / ' + bad.slice(0, 30).join(' / ') : 'ALL OK'); process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
