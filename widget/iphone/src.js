// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: blue; icon-glyph: chart-line;
/* 지금이니? 아이폰 위젯 @@V@@ — 무료 앱 Scriptable에서 돌아간다.
   사이트를 읽기만 한다. 신호를 여기서 다시 계산하지 않고, 사이트 코드가 계산한 값을 그대로 옮긴다. 보내는 것은 없다.
   위젯의 Parameter 칸: 신호 / 경제 / 실적 / 종합(비워 두면 종합) / 브리핑 · 브리핑 2 · 브리핑 3(주간 브리핑) */
const VERSION = "@@V@@", HOUR = 36e5;
const SITE = "https://shouldibuythis.github.io/stock-signals/", RAW = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/";
const SMALL = RAW + "backtest/widget.json";   // 이 작은 파일이 있으면 이것만 받는다. 없으면 사이트를 숨은 창에서 연다
const UPDATE = "@@UPDATE@@";
const HEAD = @@HEAD@@;
const READ = @@READ@@;
const GO = @@GO@@;

// ── 저장과 받기
const fm = FileManager.local(), FILE = fm.joinPath(fm.documentsDirectory(), "jigeumini-widget.json");
function load() { try { return fm.fileExists(FILE) ? JSON.parse(fm.readString(FILE)) : {}; } catch (e) { return {}; } }
function save(s) { fm.writeString(FILE, JSON.stringify(s)); return s; }
const header = (r, k) => { const h = (r.response && r.response.headers) || {}; for (const x in h) if (x.toLowerCase() === k) return h[x]; return ""; };
/** 파일이 바뀌었는지 표시만 물어본다. 사이트 두 파일은 꼭 확인돼야 한다 */
async function ask() {
  const x = await Promise.all([SITE + "signals.json", SITE + "index.html", RAW + "backtest/econ_dash.json", RAW + "backtest/robot-forward.json", RAW + "backtest/market_banner.json", RAW + "backtest/fx.json"].map(async (u, i) => {
    try { const r = new Request(u); r.method = "HEAD"; r.timeoutInterval = 10; await r.load(); if (r.response.statusCode !== 200) throw new Error("HTTP " + r.response.statusCode); return header(r, "etag").replace(/^W\//, "") || header(r, "last-modified"); }
    catch (e) { if (i < 2) throw new Error("사이트에 연결하지 못함"); return "?"; }
  }));
  return VERSION + "|" + x.join("|");
}
/** 보이지 않는 창에서 사이트를 그대로 열고, 화면에 그려진 값을 옮겨 적는다. 사이트와 저장소 원본 말고는 연결을 막는다 */
async function read() {
  const q = new Request(SITE + "index.html"); q.timeoutInterval = 25; const html = await q.loadString();
  if (q.response.statusCode !== 200) throw new Error("HTTP " + q.response.statusCode);
  const from = "https://shouldibuythis.github.io https://raw.githubusercontent.com";
  const top = '<meta http-equiv="Content-Security-Policy" content="default-src ' + from + " 'unsafe-inline' 'unsafe-eval' data: blob:\"><script>window.__jgEco=1;" + HEAD + "</script><script>" + READ + "</script>";
  if (!/<head>/i.test(html)) throw new Error("사이트 화면이 열리지 않음");
  const wv = new WebView(); await wv.loadHTML(html.replace(/<head>/i, m => m + top), SITE);
  const out = await wv.evaluateJavaScript('(function(t){(function w(){if(window.__jg)completion(String(window.__jg));else if(Date.now()-t>' + (config.runsInWidget ? 22e3 : 58e3) + ')completion("");else setTimeout(w,200)})()})(Date.now())', true);
  if (!out) throw new Error("시간 안에 다 읽지 못함");
  const s = JSON.parse(out); if (!s.ok) throw new Error(s.e || "값을 읽지 못함"); return s;
}
async function small(st) {
  if (st.none && Date.now() - st.none < 24 * HOUR) return null;
  try { const r = new Request(SMALL); r.timeoutInterval = 12; const x = await r.loadString(); if (r.response.statusCode === 404) { st.none = Date.now(); return null; } const s = JSON.parse(x); return s.ok && s.v === 1 ? s : null; } catch (e) { return null; }
}
function keep(st, s, tags) {
  // 이번에 못 읽은 부분은 전에 받은 값을 '이전 자료'로 남긴다
  const p = st.snap; s.old = {}; if (p) for (const k of ["ai", "rb", "eco", "cal"]) if (!s[k] && p[k]) { s[k] = p[k]; s.old[k] = true; }
  st.snap = s; st.tags = tags; st.ok = st.full = Date.now(); delete st.fail; delete st.why; delete st.busy;
}
async function refresh(force) {
  const st = load();
  try {
    const s = await small(st);
    if (s) keep(st, s, "");
    else {
      const tags = await ask(), same = st.tags === tags;
      if (!force && st.snap && same && Date.now() - st.full < 24 * HOUR) { st.ok = Date.now(); delete st.fail; delete st.why; }
      else {
        // 위젯 안에서 같은 자료를 받다가 끝내지 못했으면(아이폰이 멈춤) 되풀이하지 않고 앱에서 받게 한다
        if (config.runsInWidget && st.busy && st.asked === tags && Date.now() - st.busy < 6 * HOUR) throw new Error("앱에서 받기");
        st.busy = Date.now(); st.asked = tags; save(st); keep(st, await read(), tags);
      }
    }
  } catch (e) { st.fail = Date.now(); st.why = String((e && e.message) || e); if (st.why !== "앱에서 받기" && !config.runsInWidget) delete st.busy; }
  const u = load(); for (const k of ["long", "type"]) if (u[k] === undefined) delete st[k]; else st[k] = u[k];   // 받는 사이에 앱에서 고른 설정을 지우지 않는다
  return save(st);
}
/** 사이트 자료가 바뀌는 때(한국시간) — 미국장 뒤 화~토 아침, 한국장 뒤 월~금 오후 */
function next(now) {
  const k = new Date(now + 9 * HOUR), mid = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate());
  for (let d = 0; d < 5; d++) { const day = new Date(mid + d * 24 * HOUR).getUTCDay(), t = (day > 1 ? [440, 470, 510] : []).concat(day > 0 && day < 6 ? [980, 1010, 1060] : []);
    for (const m of t) { const x = mid + d * 24 * HOUR + m * 6e4 - 9 * HOUR; if (x > now + 3 * 6e4) return x; } }
  return now + 12 * HOUR;
}

// ── 색과 글자: 갤럭시 위젯의 색표(values·values-night/colors.xml)를 그대로 쓴다. 앞 = 라이트, 뒤 = 다크
const PAL = { box: ["#E9EFF8", "#111823"], tile: ["#FFFFFF", "#1F2937"], well: ["#F3F6FB", "#273347"], ink: ["#191F28", "#F4F7FB"], sub: ["#6B7684", "#A3ADBE"], faint: ["#6E7885", "#95A1B4"], sub2: ["#434E5C", "#CBD3E0"], sub3: ["#525D6B", "#B7C1D1"], line: ["#E3E8F0", "#364357"], blue: ["#2F74E6", "#7FB2FF"],
  gold: ["#8A6A00", "#EBC02B"], strict: ["#7D52CB", "#B497F0"], multi: ["#2A68CB", "#7EB0F5"], strong: ["#13815D", "#50C69D"], gb: ["#EBC02B", "#EBC02B"], sb: ["#9067D8", "#9067D8"], mb: ["#397BDF", "#397BDF"], rb: ["#13815D", "#13815D"], ib: ["#5B9BF0", "#6F9EE8"],
  up: ["#E5484D", "#FF7A7A"], dn: ["#2F6FED", "#7FAAFF"], cau: ["#C9502F", "#F59A82"], pos: ["#1B7F55", "#5CCB98"], track: ["#E4E9F1", "#35425A"], cb: ["#E5825F", "#F08A74"], nb: ["#A9B4C4", "#6C7A90"], pb: ["#4FB388", "#4CC38A"], white: ["#FFFFFF", "#0F1622"] };
const HERO = ["#1D2B4B", "#2A4F94"], HC = { ink: "#FFFFFF", time: "#C3D3EE", side: "#D5E1F6", old: "#FFC3B0" };   // 머리 칸은 라이트·다크 같은 색
const C = k => HC[k.slice(2)] && k.startsWith("h_") ? new Color(HC[k.slice(2)]) : Color.dynamic(new Color(PAL[k][0]), new Color(PAL[k][1]));
const FONT = { 4: "regularSystemFont", 5: "mediumSystemFont", 6: "semiboldSystemFont", 7: "boldSystemFont" };
const G = [["gold", "황금", "황금신호", "gb"], ["strict", "기회", "기회신호", "sb"], ["multi", "정밀", "정밀신호", "mb"], ["strong", "매수", "매수신호", "rb"]];
const WD = ["일", "월", "화", "수", "목", "금", "토"];
/** 종합 위젯의 글씨 모양 세 가지(앱 메뉴에서 고르고 저장한다). txt 글 · name 종목명과 제목 · num 숫자의 크기 배율, b 굵기 단계, nb 종목명 굵기 단계, face 글꼴, deep 회색 글씨를 진하게, px 카드 안쪽 여백.
 *  다른 위젯을 그릴 때는 T가 비어 있어 예전 모양 그대로다 */
const TYPE = {
  base: { n: "기본형", s: "부드럽고 여유 있게", txt: .93, name: .93, num: 1, b: -1, nb: -1, px: 14 },
  clear: { n: "가독성형", s: "또렷한 글꼴 · 진한 글씨", txt: .97, name: .97, num: 1, b: 0, nb: 0, px: 14, face: "AppleSDGothicNeo-", deep: 1 },
  big: { n: "큰 글씨형", s: "종목명과 숫자를 크게", txt: .95, name: 1.12, num: 1.12, b: 0, nb: 1, px: 12, big: 1 } };
const DEEP = { sub: "sub2", faint: "sub3", h_time: "h_side" };
let T = null;
const isNum = (s, z) => /^[+−-]?[\d.,]+[%배]?$/.test(s) && (z >= 15 || String(s).length > 1);   // 순위 번호 1 · 2 · 3은 이름과 같은 크기
const isName = z => z >= 16 || (z >= 12 && z < 14.5);
const fz = (s, z) => { if (!T) return z; const k = isNum(s, z) ? (z < 12 ? 1 : T.num) : isName(z) ? T.name : T.txt; return Math.max(Math.min(z, 10.5), Math.round(z * k * 10) / 10); };
/** 글꼴: 가독성형만 아이폰에 들어 있는 애플 산돌고딕을 직접 쓴다 */
function face(w, z) { if (T && T.face) try { return new Font(T.face + { 4: "Regular", 5: "Medium", 6: "SemiBold", 7: "Bold" }[w], z); } catch (e) {} return Font[FONT[w]](z); }
/** 글자 폭 어림(실제 아이폰 화면에서 잰 폭보다 조금 넉넉하게) */
const len = (s, z) => { let n = 0; z = fz(s, z); for (const c of String(s)) n += /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7ff]/.test(c) ? .9 : /[A-Z%₩$+−&]/.test(c) ? .7 : /[0-9a-z–]/.test(c) ? .6 : .3; return n * z; };
const pct = (v, d = 2) => v == null ? "–" : Math.abs(v) < .5 * 10 ** -d ? (0).toFixed(d) + "%" : (v > 0 ? "+" : "−") + Math.abs(v).toFixed(d) + "%";
const dir = v => v == null || Math.abs(v) < .005 ? "sub" : v > 0 ? "up" : "dn";
const sign = p => p[0] === "+" ? "up" : /^[−-]/.test(p) ? "dn" : "sub";
const hi = z => Math.round(z * (T && T.big && z >= 12 ? 1.12 : 1) * 1.28);   // 글자 한 줄이 차지하는 높이
function text(box, s, z, k, w, min) { const t = box.addText(String(s)); w = w || 5; if (T && !isNum(s, z)) w = Math.max(4, Math.min(7, w + (w > 4 ? isName(z) ? T.nb : T.b : 0))); t.font = face(w, fz(s, z)); k = k || "ink"; t.textColor = C((T && T.deep && DEEP[k]) || k); t.lineLimit = 1; t.minimumScaleFactor = min || .75; return t; }
function link(go, tk) { const u = URLScheme.forRunningScript(); return u + (u.includes("?") ? "&" : "?") + "go=" + go + (tk ? "&tk=" + encodeURIComponent(tk) : ""); }
/* 폭은 정해 두지 않는다(0). 안에 늘어나는 여백이 하나 있으면 위젯의 실제 폭에 맞춰진다 — 그래서 기종을 잘못 짐작해도 가장자리가 잘리지 않는다 */
function row(box, h, w, go, tk) { const r = box.addStack(); r.layoutHorizontally(); r.centerAlignContent(); if (h || w) r.size = new Size(w || 0, h || 0); if (go) r.url = link(go, tk); return r; }
function col(box, w, h, go) { const r = box.addStack(); r.layoutVertically(); if (h || w) r.size = new Size(w || 0, h || 0); if (go) r.url = link(go); return r; }
function chip(box, w, h, k) { const b = box.addStack(); b.size = new Size(Math.max(w, 1), h); b.cornerRadius = Math.min(w, h) / 2; b.backgroundColor = C(k); b.addSpacer(); return b; }
/** 가로 막대. wide = 칸의 실제 폭에 맞춰 늘어난다(거의 가득 찬 막대는 늘어나는 여백이 밀어내므로 폭을 정한다) */
function meter(box, w, h, share, k, wide) { const b = box.addStack(), n = Math.round(w * Math.max(0, Math.min(1, share))), m = n > 0 ? Math.max(n, h) : 0, e = wide && w - m > 9; b.layoutHorizontally(); b.size = new Size(e ? 0 : w, h); b.cornerRadius = h / 2; b.backgroundColor = C("track"); if (m) chip(b, m, h, k); if (e) b.addSpacer(); else if (w > m) b.addSpacer(w - m); }
/** 둥근 카드 하나 */
function tile(box, h, go, x = T ? T.px : 13, y = 0, k = "tile") { const c = col(box, 0, h, go); c.backgroundColor = C(k); c.cornerRadius = k === "tile" ? (T ? 19 : 16) : T ? 14 : 11; c.setPadding(y, x, y, x); return c; }
/** 오른쪽 끝에 맞춘 글자 칸. 늘어나는 여백(8포인트부터)을 두면 숫자가 줄어들 만큼 좁은 칸은 남는 만큼만 고정 여백을 둔다 */
function end(box, h, w, s, z, k, b) { const c = row(box, h, w), n = len(s, z); n * .97 > w - 8 ? c.addSpacer(Math.max(0, w - n * 1.08)) : c.addSpacer(); text(c, s, z, k, b); return c; }
/** 좁은 자리: 이름 뒤의 괄호 설명을 뺀다(다른 종목과 헷갈리면 그대로) */
function nick(S, n, w, z) { const s = n.replace(/\([^)]{3,}\)$/, "").trim(); return len(n, z) <= w || !s || S.st.some(x => x.n !== n && x.n.startsWith(s)) ? n : s; }
/** 이름 줄에 쓰는 짧은 이름 — 갤럭시와 같이 미국은 티커, 한국은 이름 */
const brief = s => /^[A-Z-]+$/.test(s.t) ? s.t : s.n;
/** 이름을 폭에 맞춰 여러 줄로. 넘치면 마지막 줄에 '외 N' */
function pack(names, w, z, max) {
  const out = []; let i = 0;
  while (i < names.length && out.length < max) {
    const last = out.length === max - 1; let s = names[i++];
    while (i < names.length) { const t = s + " · " + names[i], left = names.length - i - 1; if (len(t + (last && left ? " 외 " + left : ""), z) > w) break; s = t; i++; }
    if (last && i < names.length) s += " 외 " + (names.length - i);
    out.push(s);
  }
  return out;
}
/** 등급별로 줄을 나눈다: 등급마다 한 줄은 두고, 남는 줄은 높은 등급부터 */
function grades(S, w, z, lines) {
  const g = G.map(x => ({ g: x, n: S.st.filter(s => s.k === x[0]).map(brief) })).filter(x => x.n.length); let free = Math.max(0, lines - g.length);
  return g.slice(0, lines).map(x => { const need = pack(x.n, w, z, 99).length, m = Math.min(need, 1 + free); free -= m - 1; return { g: x.g, rows: pack(x.n, w, z, m) }; });
}
const tagw = z => Math.ceil(len("황금", z)) + 8;
const lines = (S, w, z) => grades(S, w - tagw(z), z, 99).reduce((a, x) => a + x.rows.length, 0);
function names(box, S, w, z, n, high) {
  const k = tagw(z);
  for (const x of grades(S, w - k, z, n)) x.rows.forEach((s, i) => { const r = row(box, high, 0, "signals"), a = row(r, high, k); if (!i) text(a, x.g[1], z - .5, x.g[0], 7); a.addSpacer(); text(r, s, z, "ink", 5); r.addSpacer(); });
}
const two = n => String(n).padStart(2, "0");
/** 종합 위젯과 주간 브리핑(1 · 2 · 3)이 같이 쓰는 한 장의 규격. 위젯 크기가 같으면 늘 같다: P 바깥 여백 · gap 카드 사이 · head 머리 칸 높이 · hx 머리 칸 안여백 · tx 카드 안여백(모두 포인트) */
function frame(f, tall, y, H) { const s = f === "small", m = f === "medium"; return { P: 7, gap: s || m ? 5 : tall ? 6 : 4, head: s ? 56 : m ? (H < 138 ? 38 : 42) : (tall ? 70 : 56) + (y.big ? 7 : 0), hx: s ? 11 : y.px, tx: s ? 10 : m ? 11 : y.px }; }
/** 폭이 정해진 좁은 칸의 한가운데에 글자 하나(날짜 · 요일). 늘어나는 여백은 아이폰이 양쪽에 8포인트씩 먼저 떼어 두 자리 숫자가 잘리므로, 글자 자리를 먼저 두고 남는 만큼만 고정 여백으로 채운다 */
function spot(box, h, w, s, z, k, b) { const c = row(box, h, w), p = Math.max(0, Math.floor(w - len(s, z) * 1.12 - 1) / 2); if (p) c.addSpacer(p); const t = text(c, s, z, k, b); if (p) c.addSpacer(p); return [c, t]; }
/** 자료 시각과 확인 시각 */
function stamp(st, long) {
  const g = String(st.snap.gen || ""); if (g.length < 16) return st.fail ? "이전 자료" : "";
  const today = new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10), day = g.slice(5, 10).replace("-", "."), t = g.slice(11, 16), a = long ? day + " " + t : g.slice(0, 10) === today ? t : day;
  if (st.fail) return "이전 자료 " + a; const o = st.ok && new Date(st.ok + 9 * HOUR); return long ? a + " 자료" + (o ? " · " + two(o.getUTCHours()) + ":" + two(o.getUTCMinutes()) + " 확인" : "") : a;
}
const regime = S => "미국 " + ((S.rg && S.rg.us) || "–") + " · 한국 " + ((S.rg && S.rg.kr) || "–");
const count = S => S.n.all ? "신호 " + S.n.all + "종목" : "켜진 신호 없음";
/** 신호 종류별 비율 막대 한 장(투명 바탕). 놓이는 칸의 폭에 맞춰 늘고 준다 */
function ratio(S, w) {
  const on = G.filter(g => S.n[g[0]]), room = w - 3 * (on.length - 1), sum = on.reduce((a, g) => a + S.n[g[0]], 0), d = new DrawContext(); d.size = new Size(w, 6); d.opaque = false; d.respectScreenScale = true;
  const min = on.map(g => Math.max(8, room * S.n[g[0]] / sum)), over = min.reduce((a, b) => a + b, 0) / room; let x = 0;
  on.forEach((g, i) => { const k = min[i] / over, p = new Path(); p.addRoundedRect(new Rect(x, 0, k, 6), 3, 3); d.addPath(p); d.setFillColor(new Color(PAL[g[3]][0])); d.fillPath(); x += k + 3; }); return d.getImage();
}
/** 누르면 앱에서 새로 받는 동그란 버튼 */
function again(r, z) { const b = row(r, z, z, "get"); b.cornerRadius = z / 2; b.backgroundColor = new Color("#FFFFFF", .16); b.addSpacer(); const i = b.addImage(SFSymbol.named("arrow.clockwise").image); i.imageSize = new Size(z * .52, z * .52); i.tintColor = new Color("#FFFFFF"); b.addSpacer(); }
/** 파란 머리 칸. o = { h 높이, x 좌우 안여백, rows: [칸을 채우는 함수…], bar 비율 막대, W 안쪽 폭 } */
function hero(box, st, o) {
  const c = col(box, 0, o.h, o.go), g = new LinearGradient(); g.colors = HERO.map(x => new Color(x)); g.locations = [0, 1]; g.startPoint = new Point(0, 0); g.endPoint = new Point(1, 1);
  c.backgroundGradient = g; c.cornerRadius = T ? 19 : 16; const px = o.x || (T ? T.px : 13); c.setPadding(0, px, 0, px); c.addSpacer();
  o.rows.forEach((x, i) => { if (i) c.addSpacer(o.gap || 2); const r = row(c, x[0]); x[1](r); });
  if (o.bar && st.snap.n.all) { c.addSpacer(o.gap ? o.gap + 2 : 4); const r = row(c, 8); r.addImage(ratio(st.snap, o.W)); r.addSpacer(0); }
  c.addSpacer(); return c;
}
const title = (st, s, z, long, btn) => r => { text(r, s, z, "h_ink", 7); r.addSpacer(); text(r, stamp(st, long), z - 2, st.fail ? "h_old" : "h_time", 5); if (btn) { r.addSpacer(7); again(r, btn); } };
const tone = g => g.c === "l" ? ["sub", "nb"] : /^(f0|f1|g2|g3|g4)$/.test(g.c) ? ["cau", "cb"] : /^f[34]$/.test(g.c) ? ["pos", "pb"] : ["sub", "ib"];
const md = s => { const p = s.split("-"); return +p[1] + "." + +p[2]; };
const wd = s => WD[new Date(s + "T00:00:00Z").getUTCDay()];
const val = g => g.v == null ? "–" : String(g.v);
const phase = (E, old) => r => { if (old) text(r, "이전 자료", 11.5, "cau", 6); else if (E && E.rg) text(r, E.rg, 11.5, E.rt === "c" ? "cau" : E.rt === "p" ? "pos" : "blue", 6); };

// ── 여러 위젯이 같이 쓰는 칸
/** 낱말 사이에서만 줄을 나눈다(아이폰에 맡기면 낱말 중간이 잘린다). 모자라면 마지막 줄이 남은 글을 갖고 줄여 쓴다 */
function wrap(s, z, w, n) { const a = String(s).split(" "), out = [""]; for (const x of a) { const i = out.length - 1, t = out[i] ? out[i] + " " + x : x; if (out[i] && out.length < n && len(t, z) > w) out.push(x); else out[i] = t; } return out; }
/** 공포·탐욕·긴장도 네 칸: 이름(날짜) / 숫자와 가로 막대 / 상태. n = 한 줄에 놓는 칸 수 */
function gauges(box, E, W, h, n, big = 16, tight) {
  const lo = tight ? 12.6 : hi(10.5), mid = tight ? Math.ceil(big * (T && T.big ? 1.12 : 1) * 12) / 10 : hi(big) - 1;   // tight = 낮은 칸: 줄 높이를 글자에 맞추고 위아래 여백을 카드에 남긴다
  const L = E.g.slice(0, 4), sp = n > 2 ? 9 : 12, cw = (W - sp * (n - 1)) / n;
  const days = L.filter(g => g.d && g.d !== E.d), up = days.every(g => len(g.n, 10.5) + len(g.d, 9.5) + 9 <= cw);
  for (let k = 0; k < L.length; k += n) {
    if (k) box.addSpacer(tight ? 3 : 5); const r = row(box, h, 0, "econ");
    L.slice(k, k + n).forEach((g, i) => { if (i) r.addSpacer(sp); const t = tone(g), old = g.c === "l", c = col(r, 0, h); if (!tight) c.addSpacer();
      const late = g.d && g.d !== E.d ? g.d : "", fits = late && up;
      const a = row(c, lo); text(a, g.n, 10.5, "sub", 5); a.addSpacer(); if (fits) text(a, late, 9.5, "faint", 5);
      const b = row(c, mid), m = cw - len(val(g), big) * 1.12 - 6; text(b, val(g), big, old ? "sub" : "ink", 7, .9); b.addSpacer(5); if (m > 8) meter(b, m, 5, (g.v || 0) / 100, t[1]);
      const s = row(c, lo); text(s, (g.s || "확인 필요") + (late && !fits ? " " + late : ""), 10.5, t[0], 6, .7); s.addSpacer(); if (!tight) c.addSpacer(); });
  }
}
/** 관찰 이름이 여럿이면 첫 이름과 나머지 수. 사이트 카드는 이름을 둘만 적고 나머지는 이유 글의 '외 N개'로 알려주므로 그 수도 더한다 */
function firstOf(o) { const a = o.n, r = a.length - 1 + +((/외 (\d+)개/.exec(o.w || "") || [])[1] || 0); return a[0] + (r > 0 ? " 외 " + r : ""); }
/** 긍정적·주의 관찰 카드 두 장. lines = 테마 이름 줄 수, why = 이유 줄 수 */
function watch(box, E, h, lines, why, k = "well", w = 120) {
  const r = row(box, h, 0, "econ");
  if (!lines) {   // 글 길이에 맞춰 두 칸의 폭을 나눈다
    const t = [E.up, E.dn].map(o => { const a = o && o.n || []; return a.length ? firstOf(o) : "지금은 없어요"; }), n = t.map(x => len(x, 12) + 46), all = 2 * w + 26, a = Math.round(Math.max(76, Math.min(all - 76, n[0] + (all - n[0] - n[1]) / 2)));
    [["긍정", "pos"], ["주의", "cau"]].forEach((o, i) => { if (i) r.addSpacer(6); const c = tile(r, h, null, 9, 0, k); if (!i) c.size = new Size(a, h); c.addSpacer(); const x = row(c, hi(12)); text(x, o[0], 11, o[1], 7); x.addSpacer(6); text(x, t[i], 12, "ink", 6, .7); x.addSpacer(); c.addSpacer(); }); return;
  }
  [["긍정적 관찰", E.up, "pos"], ["주의 관찰", E.dn, "cau"]].forEach((o, i) => { if (i) r.addSpacer(k === "well" ? 7 : 5); const c = tile(r, h, null, k === "well" ? (T ? T.px - 2 : 10) : 13, 0, k), a = o[1] && o[1].n || []; c.addSpacer();
    const x = row(c, hi(11)); text(x, o[0], 11, o[2], 7); x.addSpacer();
    if (!a.length) { const y = row(c, hi(12)); text(y, "지금은 없어요", 12, "sub"); y.addSpacer(); }
    else if (lines > 1) a.slice(0, 2).forEach(s => { const y = row(c, hi(12.5)); text(y, s, 12.5, "ink", 6, w < 110 ? .6 : 0); y.addSpacer(); });
    else { const y = row(c, hi(12.5)); text(y, firstOf(o[1]), 12.5, "ink", 6, w < 110 ? .6 : 0); y.addSpacer(); }
    if (why && o[1] && o[1].w) { c.addSpacer(1); wrap(o[1].w, 10.5, w, why).forEach(t => { const y = row(c, 13); text(y, t, 10.5, "faint", 4); y.addSpacer(); }); }
    c.addSpacer(); });
}
function news(E, n) { const N = E && E.nw; if (!N) return null; const g = N.g || [], m = (N.m || []).filter(x => !g.some(y => y[0] === x[0])); let a = 0, b = 0; while (a + b < n && (a < g.length || b < m.length)) if (a < g.length && (a <= b || b >= m.length)) a++; else b++; return g.slice(0, a).map((x, i) => [i ? "" : "세계", x]).concat(m.slice(0, b).map((x, i) => [i ? "" : "미국 증시", x])); }
/** 한 줄에 들어가는 만큼: '이란 전쟁 1.8배 · 관세 1.5배' */
function many(x, w, z) { const a = x.map(y => y[0] + " " + y[1].toFixed(1) + "배"); while (a.length > 1 && len(a.join(" · "), z) > w) a.pop(); return a.join(" · "); }

// ── 신호 집중
function signals(w, st, B) {
  const S = st.snap, { W, H, f, R } = B, n = S.n;
  if (f === "small") { smallHero(w, st, B); w.addSpacer(5); const t = tile(w, 0, null, 10), h = H - 61, q = Math.floor((h - 8) / 14.5); t.addSpacer(); if (!n.all) { const r = row(t, 32), x = text(r, "지금 켜진 신호가 없어요", 11.5, "sub"); x.lineLimit = 2; r.addSpacer(); } else names(t, S, W - 20, 11.5, q, Math.min(14.5, (h - 16) / q)); t.addSpacer(); return; }
  const used = f === "medium" ? mediumHero(w, st, B) : bigHero(w, st, B, B.tall); w.addSpacer(B.gap);
  const t = tile(w, 0, "signals", 13); t.addSpacer(); const h = H - used - B.gap - 16;
  if (!n.all) { const r = row(t, 20); r.addSpacer(); text(r, "지금 켜진 신호가 없어요", 13, "sub"); r.addSpacer(); } else list(t, S, R, h, f === "medium"); t.addSpacer();
}
function list(w, S, W, H, mid) {
  const half = (W - 16) / 2, order = G.flatMap(g => S.st.filter(s => s.k === g[0]).map(s => ({ s, g })));
  const cell = (r, x, cw, price, h) => { const c = row(r, h, 0, "stock", x.s.t); chip(c, 3, 12, x.g[3]); c.addSpacer(6); text(c, price && !x.s.w ? x.s.n : nick(S, x.s.n, price ? cw - 129 - len(x.s.p, 11.5) : cw - 60, 12.5), 12.5, "ink", 6, cw < 125 ? .58 : 0); c.addSpacer(); if (price) { text(c, x.s.p, 11.5, "sub", 5); if (x.s.w) end(c, h, 60, x.s.w, 10.5, "faint", 5); c.addSpacer(6); } end(c, h, 50, pct(x.s.c), 12, dir(x.s.c), 6); };
  const more = (r, k, n, h) => { const c = row(r, h, 0, "signals"); text(c, "외 " + n + "종목", 11.5, k, 6); c.addSpacer(); };
  if (mid) {
    const rows = Math.max(1, Math.min(Math.ceil(order.length / 2), Math.floor(H / 16))), h = Math.min(21, Math.floor(H / rows)), fit = rows * 2, show = order.length > fit ? fit - 1 : order.length;
    for (let i = 0; i < rows; i++) { const r = row(w, h); [i, i + rows].forEach((k, j) => { if (j) r.addSpacer(16); if (k < show) cell(r, order[k], half, false, h); else if (k === show && order.length > show) more(r, "sub", order.length - show, h); else row(r, h).addSpacer(); }); }
    return;
  }
  /** 두 칸으로 나눌 때: 이름 아래에 가격과 원화를 작게 */
  const pair = (r, x, cw, h) => { const c = row(r, h, 0, "stock", x.s.t), d = cw - 9; chip(c, 3, h - 7, x.g[3]); c.addSpacer(6); const v = col(c, 0, h); v.addSpacer(); const a = row(v, 15); text(a, nick(S, x.s.n, d - 50, 12), 12, "ink", 6); a.addSpacer(); text(a, pct(x.s.c), 11.5, dir(x.s.c), 6); const b = row(v, 12); text(b, x.s.p + (x.s.w ? " · " + x.s.w : ""), 10, "sub", 5); b.addSpacer(); v.addSpacer(); };
  const both = (r, a, b, h) => { pair(r, a, half, h); r.addSpacer(16); if (b) pair(r, b, half, h); else row(r, h).addSpacer(); };
  const top = (x, h) => { const t = row(w, h, 0, "signals"); text(t, x.g[2], 11.5, x.g[0], 7); t.addSpacer(5); text(t, x.a.length, 11.5, "sub", 6); t.addSpacer(); };
  // 등급별로 묶어서. 자리가 되면 한 줄에 하나(가격까지), 모자라면 두 칸(이름 아래 가격), 더 모자라면 이름만, 그래도 모자라면 낮은 등급부터 '외 N'
  const g = G.map(x => ({ g: x, a: order.filter(o => o.g === x), m: 0 })).filter(x => x.a.length), low = H - 15, one = W < 270 || (order.length + g.length) * 20 <= low, wide = W >= 270, per = one ? 1 : 2;
  const hh = one ? Math.max(20, Math.min(27, Math.floor(low / (order.length + g.length)))) : 21, rows = Math.floor((low - g.length * hh) / hh);
  const n2 = g.reduce((a, x) => a + Math.ceil(x.a.length / 2), 0), h2 = Math.min(35, Math.floor((low - g.length * 17) / n2)), pairs = !one && wide && h2 >= 28;
  // 제목 줄까지는 못 넣을 때: 중형처럼 제목 없이 색 막대로만 나누고(위 머리 칸이 색 풀이) 가격·원화를 지킨다
  const n3 = Math.ceil(order.length / 2), h3 = Math.min(35, Math.floor(low / n3)), flat = !one && !pairs && wide && h3 >= 28;
  if (flat) for (let i = 0; i < n3; i++) both(row(w, h3), order[i], order[i + n3], h3);
  if (pairs) g.forEach(x => { top(x, 17); for (let i = 0; i < x.a.length; i += 2) both(row(w, h2), x.a[i], x.a[i + 1], h2); });
  let free = rows - g.length; g.forEach(x => { const need = Math.ceil(x.a.length / per); x.m = Math.min(need, 1 + Math.max(0, free)); free -= x.m - 1; });
  if (!pairs && !flat) g.forEach(x => { top(x, hh);
    const fit = x.m * per, show = x.a.length > fit ? fit - 1 : x.a.length;
    for (let i = 0; i < x.m; i++) { const r = row(w, hh); for (let j = 0; j < per; j++) { const k = i * per + j; if (j) r.addSpacer(16); if (k < show) cell(r, x.a[k], one ? W : half, one, hh); else if (k === show && x.a.length > show) more(r, x.g[0], x.a.length - show, hh); else row(r, hh).addSpacer(); } } });
  w.addSpacer(2); const b = S.base || {}, e = row(w, 13); text(e, "가격은 종가" + (b.us ? " · 미국 " + b.us : "") + (b.kr ? " · 한국 " + b.kr : "") + ((one || pairs || flat) && S.fx ? " · 환율 " + (S.fx.d ? S.fx.d.slice(5).replace("-", ".") : "미확인") : ""), 10, "faint"); e.addSpacer();
}

// ── 머리 칸 크기별. 돌려주는 값 = 쓴 높이
function smallHero(w, st, B, name) { hero(w, st, { h: 56, x: 11, W: B.W - 22, bar: !name, rows: name ? [[16, title(st, name, 12.5)]] : [[14, title(st, "지금이니?", 11.5)], [T && T.big ? 23 : 19, r => { text(r, st.snap.n.all ? count(st.snap) : "신호 없음", 16, "h_ink", 7); r.addSpacer(); }]] }); return 56; }
function mediumHero(w, st, B) {
  const S = st.snap, h = B.H < 138 ? 38 : 42; hero(w, st, { h, W: B.R, bar: true, go: "signals", rows: [[T && T.big ? 23 : 19, r => { text(r, count(S), 16, "h_ink", 7); if (!st.fail) { r.addSpacer(8); text(r, regime(S), 11, "h_side", 5); } r.addSpacer(); text(r, stamp(st), 11, st.fail ? "h_old" : "h_time", 5); r.addSpacer(7); again(r, 19); }]] }); return h;
}
function bigHero(w, st, B, rich, h = rich ? 74 : 60) {
  const S = st.snap; hero(w, st, { h, W: B.R, bar: true, go: "signals", gap: rich && h > 70 ? 3 : 0, rows: [[rich ? 23 : 19, title(st, "지금이니?", rich ? 13.5 : 13, true, rich ? 23 : 19)], [(rich ? 21 : 18) + (T && T.big ? 4 : 0), r => { text(r, count(S), rich ? 18 : 16, "h_ink", 7); r.addSpacer(); text(r, regime(S), rich ? 12.5 : 12, "h_side", 5); }]] }); return h;
}

// ── 옵션·경제 집중
function economy(w, st, B) {
  const S = st.snap, E = S.eco, { W, H, f, R } = B, old = S.old && S.old.eco;
  if (!E) { const h = f === "small" ? smallHero(w, st, B, "옵션·경제") : 42; if (f !== "small") hero(w, st, { h, W: R, rows: [[20, title(st, "옵션·경제", 14, false, 20)]] }); w.addSpacer(B.gap); const t = tile(w, 0), r = row(t, 34), x = text(r, "옵션·경제 요약을 아직 받지 못했어요", 12, "sub"); x.lineLimit = 2; r.addSpacer(); return; }
  if (f === "small") { hero(w, st, { h: 34, x: 11, W: W - 22, rows: [[16, title(st, "공포·탐욕", 12.5)]] }); w.addSpacer(5); const nar = W < 130, t = tile(w, 0, null, nar ? 8 : 11), h = (H - 39 - 16) / 4; t.addSpacer(); E.g.slice(0, 4).forEach(g => { const q = tone(g), r = row(t, h); text(r, g.n, 11.5, "sub", 5); r.addSpacer(); text(r, val(g), 15, g.c === "l" ? "sub" : "ink", 7); r.addSpacer(5); const k = row(r, h, nar ? 46 : 52); text(k, (g.s || "확인 필요") + (g.d && g.d !== E.d ? " " + g.d : ""), 10.5, q[0], 6, .6); k.addSpacer(); }); t.addSpacer(); return; }
  // 머리 칸에 한 줄 결론과 국면, 대형은 덧붙인 설명까지
  const say = E.h.join(" "), tag = old ? "이전 자료" : E.rg || "", m = f === "medium", z = Math.max(12, Math.min(m ? 14 : 15.5, (m ? 14 : 15.5) * (R - 2) / len(say, m ? 14 : 15.5))), sub = (E.d ? E.d + " 미국 마감 · " : "") + (E.p || ""), sub2 = m ? [] : wrap(sub, 11, R, 2), sl = sub2.length;
  const hh = m ? 46 : 22 + 3 + hi(z) + sl * 17 + 14;
  hero(w, st, { h: hh, W: R, gap: m ? 1 : 3, go: "econ", rows: [[m ? 17 : 22, r => { text(r, "옵션·경제", m ? 11.5 : 13, m ? "h_side" : "h_ink", 7); if (tag) { r.addSpacer(7); text(r, tag, m ? 11 : 12, old ? "h_old" : "h_side", 6); } r.addSpacer(); text(r, stamp(st, !m), 11, st.fail ? "h_old" : "h_time", 5); r.addSpacer(7); again(r, m ? 17 : 22); }], [hi(z), r => { text(r, say, z, "h_ink", 7); r.addSpacer(); }]].concat(sub2.map(t => [14, r => { text(r, t, 11, "h_side", 5); r.addSpacer(); }])) });
  w.addSpacer(B.gap); let left = H - hh - B.gap;
  if (m) { const r = row(w, left, 0, "econ"); E.g.slice(0, 4).forEach((g, i) => { if (i) r.addSpacer(5); card(r, g, E, (W - 15) / 4, left, 21, 8); }); return; }
  // 대형: 게이지 네 장(두 장씩) → 관찰 두 장 → 뉴스. 긴 위젯은 관찰 이유와 뉴스 줄을 더 쓴다
  const gh = Math.min(left > 400 ? 86 : 74, Math.max(56, Math.floor((left - 10 - 50 - 68 - 5) / 2))), on = [0, 2]; on.forEach((k, j) => { const r = row(w, gh, 0, "econ"); E.g.slice(k, k + 2).forEach((g, i) => { if (i) r.addSpacer(5); card(r, g, E, (W - 5) / 2, gh, gh > 80 ? 27 : gh > 64 ? 24 : 20, 13, true); }); w.addSpacer(5); });
  left -= gh * 2 + 10; const why = left > 190 ? 2 : 0, names = left > 150 ? 2 : 1, oh = 12 + hi(11) + names * hi(12.5) + (why ? 28 : 0) + (left > 190 ? 12 : 0);
  watch(w, E, oh, names, why, "tile", (W - 57) / 2); w.addSpacer(5); left -= oh + 5;
  const t = tile(w, 0, "econ", 13), n = Math.max(1, Math.floor((left - 12 - 17) / 19)), x = news(E, Math.min(6, n)), rh = x && x.length ? Math.min(34, Math.floor((left - 16 - 17) / x.length)) : 19; t.addSpacer();
  const r = row(t, 17); text(r, "평소보다 늘어난 뉴스", 11.5, "ink", 7); r.addSpacer(); if (E.nw) text(r, md(E.nw.d) + " · 평소 대비 보도량", 10, "faint");
  if (!x || !x.length) { const q = row(t, 19); text(q, x ? "크게 늘어난 뉴스가 없어요" : "뉴스 보도량을 아직 받지 못했어요", 11.5, "sub"); q.addSpacer(); }
  else { const top = Math.max(...x.map(q => q[1][1])); x.forEach(q => { const r = row(t, rh), k = row(r, rh, 50); text(k, q[0], 11, "sub", 5); k.addSpacer(); text(r, q[1][0], 12, "ink", 6); r.addSpacer(); meter(r, 52, 5, q[1][1] / top, "ib"); end(r, rh, 40, q[1][1].toFixed(1) + "배", 12, "ink", 6); }); }
  t.addSpacer();
}
/** 게이지 한 장짜리 카드 */
function card(r, g, E, cw, h, big, x, wide) {
  const t = tone(g), c = tile(r, h, null, x), old = g.c === "l", late = g.d && g.d !== E.d ? g.d : "", w = cw - 2 * x; c.addSpacer();
  const a = row(c, hi(11)); text(a, wide ? (g.n === "긴장도" ? "세계 긴장도" : g.n + " 공포·탐욕") : g.n, wide ? 11.5 : 10.5, "sub", 5, .7); a.addSpacer(); if (wide && late) text(a, late, 10, "cau", 5);
  const b = row(c, hi(big) - 2); text(b, val(g), big, old ? "sub" : "ink", 7, .9); b.addSpacer(); if (wide) text(b, g.s || "확인 필요", 12.5, t[0], 6);
  if (!wide) { const s = row(c, hi(10.5)); text(s, (g.s || "확인 필요"), 10.5, t[0], 6, .7); s.addSpacer(); if (E.g.some(q => q.d && q.d !== E.d)) { const d = row(c, 12); if (late) text(d, late + " 값", 9.5, "cau", 5); d.addSpacer(); } }
  c.addSpacer(4); const m = row(c, 5); meter(m, w - 1, 5, (g.v || 0) / 100, t[1], true); c.addSpacer();
}

// ── 실적 캘린더 집중
const kst = () => new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10);
const plus = (s, n) => new Date(Date.parse(s + "T00:00:00Z") + n * 24 * HOUR).toISOString().slice(0, 10);
/** 달력. 일곱 칸은 늘 같은 폭(cw)이고, 칸마다 숫자 자리를 먼저 둔다. fit = 칸 사이를 똑같이 벌려 카드 폭을 채운다 */
function month(box, L, weeks, cw, high, fit) {
  const today = kst(), from = plus(today, -new Date(today + "T00:00:00Z").getUTCDay()), line = (h, fn) => { const r = row(box, h, fit ? 0 : cw * 7, "cal"); for (let i = 0; i < 7; i++) { if (fit && i) r.addSpacer(); fn(r, i); } }, side = (r, n) => { if (cw > n) r.addSpacer((cw - n) / 2); };
  line(13, (r, i) => spot(r, 13, cw, WD[i], 10, "faint"));
  for (let k = 0; k < weeks; k++) line(high, (r, i) => {
    const d = plus(from, k * 7 + i), x = L.filter(e => e.d === d), us = x.some(e => !e.kr), kr = x.some(e => e.kr), now = d === today, v = (high - 23) / 2, first = +d.slice(5, 7) + "/1", s = d.slice(8) === "01" && len(first, 12) * 1.1 <= cw ? first : String(+d.slice(8)), bw = Math.min(cw, s === first ? 32 : 24), dots = us && kr ? 10 : 4, c = col(r, cw, high); if (v > 0) c.addSpacer(v);
    const a = row(c, 18, cw); side(a, bw); const [b, t] = spot(a, 18, bw, s, 12, now ? "white" : x.length ? "ink" : "faint", x.length || now ? 7 : 5); t.textOpacity = d < today ? .5 : 1; if (now) { b.backgroundColor = C("blue"); b.cornerRadius = 9; } side(a, bw);
    const q = row(c, 5, cw); side(q, dots); if (us) chip(q, 4, 4, "ib"); if (us && kr) q.addSpacer(2); if (kr) chip(q, 4, 4, "cb"); side(q, dots); if (v > 0) c.addSpacer(v); });
}
function events(box, L, n, high, tag) {
  let last = ""; const show = L.length > n ? n - 1 : L.length, dw = tag ? 50 : 32;
  L.slice(0, show).forEach(e => { const r = row(box, high, 0, "stock", e.t), a = row(r, high, dw); if (e.d !== last) text(a, md(e.d) + (tag ? " " + wd(e.d) : ""), 11.5, e.d === kst() ? "blue" : "sub", 6); last = e.d; a.addSpacer();
    chip(r, 5, 5, e.kr ? "cb" : "ib"); r.addSpacer(6); text(r, e.n, 12.5, "ink", 6, tag ? 0 : .66); r.addSpacer(); if (e.h) { r.addSpacer(4); text(r, "보류", 11, "cau", 6); } if (tag) { r.addSpacer(6); text(r, e.kr ? (e.s ? "확정일" : "예상일") : e.w === "BMO" ? "장 시작 전" : e.w === "AMC" ? "장 종료 후" : "시간 미확인", 11, "sub"); } });
  if (L.length > show) { const r = row(box, high, 0, "cal"); r.addSpacer(dw); text(r, "외 " + (L.length - show) + "종목", 11.5, "sub", 6); r.addSpacer(); }
}
function calendar(w, st, B) {
  const S = st.snap, K = S.cal, L = K ? K.l : [], { W, H, f } = B, big = f !== "small" && f !== "medium", hh = big ? 40 : 32, old = S.old && S.old.cal;
  const dot = r => [["미국", "ib"], ["한국", "cb"]].forEach(x => { r.addSpacer(8); chip(r, 5, 5, x[1]); r.addSpacer(3); text(r, x[0], 10.5, "h_side"); });
  hero(w, st, { h: hh, x: f === "small" ? 11 : 13, W: W - 26, go: "cal", rows: [[big ? 22 : 18, r => { text(r, f === "small" ? "실적 발표" : "실적 캘린더", big ? 14.5 : 12.5, "h_ink", 7); if (f !== "small") old ? (r.addSpacer(7), text(r, "이전 자료", 11, "h_old", 6)) : dot(r); r.addSpacer(); text(r, stamp(st, big && !dot), 11, st.fail ? "h_old" : "h_time", 5); if (f !== "small") { r.addSpacer(7); again(r, big ? 22 : 18); } }]] });
  w.addSpacer(B.gap); const left = H - hh - B.gap, none = !K ? "실적 날짜를 아직 받지 못했어요" : !K.ok && !L.length ? "실적 날짜를 조회하지 못했어요" : !L.length ? "날짜가 나온 관심종목 실적이 없어요" : "";
  const say = (t, z) => { const r = row(t, 32), x = text(r, none, z, "sub"); x.lineLimit = 2; r.addSpacer(); };
  if (!big) { const t = tile(w, 0, null, f === "small" || W < 300 ? 10 : 12), h = left - 16, n = Math.floor((left - 10) / 19), eh = Math.min(19, h / n); t.addSpacer(); if (f === "small") none ? say(t, 11.5) : events(t, L, n, eh);
    else { const r = row(t, h), cw = W < 300 ? 18 : 21, a = col(r, cw * 7, h); month(a, L, 3, cw, Math.floor((h - 13) / 3)); a.addSpacer(); r.addSpacer(W < 300 ? 8 : 12); const b = col(r, 0, h); b.addSpacer(); none ? say(b, 11.5) : events(b, L, n, eh); b.addSpacer(); } t.addSpacer(); return; }
  const wk = B.tall ? 5 : 4, day = B.tall ? 36 : 29, mh = 13 + wk * day + 14, t = tile(w, mh, "cal", 10); t.addSpacer(); month(t, L, wk, Math.min(32, Math.floor((W - 20 - 48) / 7) - 2), day, true); t.addSpacer(); w.addSpacer(5);
  const e = tile(w, 0), h = left - mh - 5 - 16, n = Math.floor((h + (B.tall ? 8 : 0)) / 20); e.addSpacer(); none ? say(e, 12) : events(e, L, n, Math.min(25, Math.floor(h / Math.min(L.length, n) * 10) / 10), true); e.addSpacer();
}

// ── 종합 전체
const aiRest = a => !a || a.rest || !(a.picks || []).length;
function whole(w, st, B) {
  const S = st.snap, { W, H, f } = B, E = S.eco, b = S.rb, O = S.old || {};
  if (f === "small") {
    smallHero(w, st, B); w.addSpacer(5); const t = tile(w, 0, null, 10), R = W - 20, z = W < 130 ? 11.5 : 12, p0 = T.big ? 17.5 : 14.5, n = Math.floor((H - 61 - 8) / p0), p = Math.min(p0, (H - 61 - 16) / n), need = Math.min(lines(S, R, z), n), g = Math.max(G.filter(x => S.n[x[0]]).length, Math.min(need, n - 2)); t.addSpacer();
    if (!S.n.all) { const r = row(t, p); text(r, "지금 켜진 신호가 없어요", z, "sub"); r.addSpacer(); } else names(t, S, R, z, Math.min(g, need), p);
    // 남는 줄: 나스닥 공포·탐욕 → 대표 로봇 → 미국 주도 테마
    let left = n - (S.n.all ? Math.min(g, need) : 1); const line = (k, s, v, c) => { if (left-- <= 0) return; const r = row(t, p), a = row(r, p, tagw(z)); text(a, k, z - .5, "sub", 6); a.addSpacer(); text(r, s, z, "ink", 5); r.addSpacer(); text(r, v, z, c, 6); };
    const x = E && E.g.find(g => g.n === "나스닥"), q = b && b.list && b.list[0], u = S.th && S.th.us && S.th.us[0];
    if (x) line("공탐", "나스닥 " + val(x), x.s || "확인 필요", tone(x)[0]); if (q) line("로봇", len(q.n + pct(q.live), z) > R - tagw(z) - 4 ? q.n.replace(/ ETF$/, "") : q.n, pct(q.live), dir(q.live)); if (u) line("주도", u[0], u[1], sign(u[1])); t.addSpacer(); return;
  }
  if (f === "medium") {
    const hh = mediumHero(w, st, B); w.addSpacer(B.gap); const h = H - hh - B.gap, r = row(w, 0), G2 = E ? Math.round(W * .455) : 0, t0 = tile(r, 0, "signals", 11), R = W - G2 - (E ? 5 : 0) - 22, z = 12, p = T.big ? 17.5 : 15.5, lh = T.big ? 17 : 14.5; t0.addSpacer(); const t = col(t0, 0, h - 16);   // 카드는 위젯 바닥까지 늘어나고, 글은 정해진 높이 안에서 가운데
    const n = Math.floor((h - 8) / p), need = lines(S, R, z), g = Math.min(need, Math.max(n - 1, 1)); let left = h - 8 - (S.n.all ? g : 1) * p;
    if (!S.n.all) { const q = row(t, p); text(q, "켜진 신호 없음", z, "sub"); q.addSpacer(); } else names(t, S, R, z, g, p);
    const line = (k, s, v, c, go) => { if (left < lh) return; left -= lh; const r = row(t, lh, 0, go), a = row(r, lh, tagw(z)); text(a, k, z - .5, "sub", 6); a.addSpacer(); text(r, s, z, "ink", 5); r.addSpacer(4); r.addSpacer(); text(r, v, z, c, 6); };
    const q = b && b.list && b.list[0], u = S.th && S.th.us && S.th.us[0]; if (q) line("로봇", len(q.n + pct(q.live), z) * .78 > R - tagw(z) - 4 ? q.n.replace(/ ETF$/, "") : q.n, pct(q.live), dir(q.live), "robot"); if (u) line("주도", u[0], u[1], sign(u[1]), "theme"); t0.addSpacer();
    if (E) { r.addSpacer(5); const c0 = tile(r, 0, "econ", 11); c0.size = new Size(G2, 0); c0.addSpacer(); const c = col(c0, 0, h - 16);
      if (h >= 92) h < 105 ? gauges(c, E, G2 - 22, T.big ? 44.7 : 42.6, 2, 14.5, true) : gauges(c, E, G2 - 22, 43, 2, 15.5);
      else E.g.slice(0, 4).forEach(g => { const p = Math.floor((h - 8) / 4), q = row(c, p), s = g.s || "확인 필요", late = g.d && g.d !== E.d && len(s + g.d, 10) < G2 - 90 ? " " + g.d : ""; text(q, g.n, 10.5, "sub", 5); q.addSpacer(); text(q, val(g), 13, g.c === "l" ? "sub" : "ink", 7); q.addSpacer(4); text(q, s + late, 10, tone(g)[0], 6, .7); });
      c0.addSpacer(); } return;
  }
  full(w, st, B);
}
/** 대형·긴 위젯: 갤럭시 종합 위젯과 같은 순서. 모든 칸의 높이를 먼저 재고, 모자라면 덧붙인 설명부터 줄인다 */
function full(w, st, B) {
  const S = st.snap, { W, H, R } = B, E = S.eco, A = S.ai, b = S.rb, O = S.old || {}, fr = frame(B.f, B.tall, T, H);
  const need = S.n.all ? lines(S, R, B.tall || T.big ? 12.5 : 12) : 1, say = E ? E.h.join(" ") : "", nw = E && E.nw && ((E.nw.g || []).length || (E.nw.m || []).length) ? E.nw : null, th = S.th || {};
  const wl = E ? Math.max(1, ...[E.up, E.dn].map(o => o && o.n ? Math.min(2, o.n.length) : 1)) : 0, sl = E && E.p ? wrap(E.p, 11.5, R, 2).length : 0, short = E && E.p ? (E.p.match(/^[^.]+\./) || [E.p])[0] : "";
  // d = 촘촘한 정도(0·1·2) · sub 설명 줄 · why 관찰 이유 줄 · ob 관찰 이름 줄(0 = 이름표와 한 줄) · nw 뉴스 줄 · th 주도 테마(2 두 줄, 1 한 줄) · tw AI·로봇 줄
  const L = [{ d: 0, sub: sl, why: 2, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, sub: sl, why: 2, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, sub: sl, why: 1, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 0, sub: sl, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, sub: sl, ob: wl, nw: 2, th: 2, tw: 3 },
    { d: 1, sub: 1, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, ob: wl, nw: 2, th: 2, tw: 3 }, { d: 1, ob: wl, nw: 2, th: 1, tw: 3 }, { d: 1, ob: 1, nw: 2, th: 1, tw: 3 }, { d: 2, ob: wl, nw: 2, th: 1, tw: 3 }, { d: 2, ob: 1, nw: 1, th: 1, tw: 3 }, { d: 2, ob: 1, nw: 1, th: 1, tw: 2 }, { d: 2, ob: 0, nw: 1, th: 1, tw: 2 }, { d: 2, ob: 0, th: 1, tw: 2 }, { d: 2, th: 1, tw: 2 }, { d: 2, th: 1, tw: 1 }];
  const M = T.big ? [{ z: 12.5, p: 20, sp: 14, g: 49, hl: 19, top: 15, gap: 6, ep: 15, np: 13, nr: 18, th: 52, cp: 14, ct: 15, cr: 19 }, { z: 12.5, p: 18.5, sp: 11, g: 48, hl: 18, top: 14, gap: 5, ep: 11, np: 10, nr: 17, th: 49, cp: 10, ct: 14, cr: 18 }, { z: 12.5, p: 17.5, sp: 9, g: 47, hl: 17, top: 14, gap: 4, ep: 8, np: 8, nr: 17, th: 47, cp: 8, ct: 14, cr: 17 }]
    : [{ z: 12.5, p: 17.5, sp: 15, g: 44, hl: 19, top: 15, gap: 7, ep: 18, np: 15, nr: 17, th: 48, cp: 16, ct: 15, cr: 17.5 }, { z: 12.5, p: 16, sp: 10, g: 41, hl: 18, top: 14, gap: 6, ep: 12, np: 10, nr: 15.5, th: 43, cp: 11, ct: 14, cr: 15.5 }, { z: 12, p: 15, sp: 11, g: 40, hl: 16, top: 13, gap: 5, ep: 12, np: 10, nr: 14.5, th: 44, cp: 11, ct: 13, cr: 14.5 }];
  const one = E && [E.up, E.dn].every(o => !o || !o.w || len(o.w, 10.5) * .8 <= (R - 51) / 2);   // 이유 한 줄은 잘리지 않을 때만
  const size = p => { const m = M[p.d], x = Object.assign({}, m, { hero: fr.head, g0: fr.gap }); x.sig = n => n * m.p + Math.max(16, m.sp); x.ob = p.ob == null ? 0 : !p.ob ? 22 : 12 + hi(11) + p.ob * hi(12.5) + (p.why ? 1 + p.why * 13 : 0);
    x.eco = !E ? 42 : m.ep + m.top + m.hl + (p.sub ? p.sub * 14 + 2 : 0) + (x.ob ? x.ob + m.gap : 0) + m.g + m.gap;
    x.nw = !nw || !p.nw ? 0 : p.nw > 1 ? m.np + 15 + 2 * m.nr : 26; x.th = p.th > 1 ? m.th : 27; x.tw = m.cp + m.ct + p.tw * m.cr;
    x.fix = x.hero + x.eco + x.nw + x.th + x.tw + x.g0 * (4 + (x.nw ? 1 : 0)); return x; };
  const cap = Math.min(need, B.tall ? 7 : 5); let P, x, n = cap;
  for (n = cap; n > 0 && !P; n -= 1) P = L.find(p => { x = size(p); return x.fix + x.sig(n) <= H && (p.why !== 1 || one); }); n += 1; if (!P) { P = L[L.length - 1]; x = size(P); n = Math.max(1, Math.floor((H - x.fix - 8) / x.p)); }
  // 남는 자리는 칸마다 조금씩 나누고, 어림이 어긋난 만큼만 신호 칸이 늘어난다
  const spare = Math.max(0, H - x.fix - x.sig(n)), cards = 4 + (x.nw ? 1 : 0), more = Math.min(5, spare * .7 / cards), pitch = x.p + Math.min(2, (spare - more * cards) * .6 / n);
  const g0 = x.g0, tight = P.d > 1; bigHero(w, st, B, B.tall, x.hero); w.addSpacer(g0);
  const s = tile(w, 0, "signals"); s.addSpacer(); if (S.n.all) names(s, S, R, x.z, n, pitch); else { const r = row(s, 20); r.addSpacer(); text(r, "지금 켜진 신호가 없어요", 13, "sub"); r.addSpacer(); } s.addSpacer(); w.addSpacer(g0);
  // 옵션·경제
  const e = tile(w, x.eco + more, "econ"); e.addSpacer();
  if (!E) { const r = row(e, 20); text(r, "옵션·경제 요약을 아직 받지 못했어요", 12, "sub"); r.addSpacer(); }
  else {
    const a = row(e, x.top); text(a, "옵션·경제" + (E.d ? " · " + E.d + " 미국 마감" : ""), tight ? 11 : 11.5, "sub", 5); a.addSpacer(); phase(E, O.eco)(a);
    const z = [15, 14.5, 14, 13.5, 13, 12.5, 12].find(v => len(say, v) <= R - 1) || 12, q = row(e, x.hl); text(q, say, tight ? Math.min(z, 13.5) : z, "ink", 7, .8); q.addSpacer();
    if (P.sub) { e.addSpacer(2); wrap(P.sub < sl ? short : E.p, 11.5, R, P.sub).forEach(t => { const v = row(e, 14); text(v, t, 11.5, "sub", 5); v.addSpacer(); }); }
    if (x.ob) { e.addSpacer(x.gap); watch(e, E, x.ob, P.ob, P.why || 0, "well", (R - 51) / 2); } e.addSpacer(x.gap); gauges(e, E, R, x.g, 4, tight ? 15 : 16);
  }
  e.addSpacer(); w.addSpacer(g0);
  // 뉴스
  if (x.nw) { const t = tile(w, x.nw + more, "econ"); t.addSpacer();
    if (P.nw > 1) { const r = row(t, 15); text(r, "평소보다 늘어난 뉴스", 11.5, "sub", 5); r.addSpacer(); text(r, md(nw.d) + " · 숫자는 보도량", 10.5, "faint", 5); [["세계", nw.g], ["미국 증시", nw.m]].forEach(k => { const r = row(t, x.nr), a = row(r, 15, 54); text(a, k[0], 11.5, "sub", 5); a.addSpacer(); text(r, (k[1] || []).length ? many(k[1], R - 54, 12) : "크게 늘어난 뉴스가 없어요", 12, (k[1] || []).length ? "ink" : "sub", 5); r.addSpacer(); }); }
    else { const r = row(t, 16); text(r, "늘어난 뉴스", 11, "sub", 5); r.addSpacer(7); text(r, many((nw.g || []).concat((nw.m || []).filter(y => !(nw.g || []).some(v => v[0] === y[0]))), R - len("늘어난 뉴스", 11) - 42, 12), 12, "ink", 5); r.addSpacer(); text(r, md(nw.d), 10.5, "faint", 5); }
    t.addSpacer(); w.addSpacer(g0); }
  // 미국·한국 주도 테마 좌우
  const h = row(w, x.th + more, 0, "theme"), rw = (W - g0) / 2 - 24, fit = (z, t) => [th.us, th.kr].every(k => !k || !k[0] || (len("미국" + t, z - 1.5) + len(k[0][0], z) + len(k[0][1], z)) * .97 + 9 <= rw), zt = [12.5, 12, 11.5].find(z => fit(z, " 주도")) || [12.5, 12, 11.5, 11].find(z => fit(z, "")) || 11, long = fit(zt, " 주도");
  [["미국", th.us], ["한국", th.kr]].forEach((k, i) => { if (i) h.addSpacer(g0); const t = tile(h, x.th + more, null, P.th > 1 ? T.px : 12), y = k[1] && k[1][0]; t.addSpacer();
    if (P.th > 1) { const a = row(t, 15); text(a, k[0] + " 주도 테마", 11.5, "sub", 5); a.addSpacer(); const c = row(t, T.big ? 21 : 18); text(c, y ? y[0] : "자료 없음", 13.5, y ? "ink" : "sub", 6, .7); c.addSpacer(4); c.addSpacer(); if (y) text(c, y[1], 13.5, sign(y[1]), 7, .9); }
    else { const c = row(t, 17); text(c, k[0] + (long ? " 주도" : ""), zt - 1.5, "sub", 5); c.addSpacer(5); text(c, y ? y[0] : "자료 없음", zt, y ? "ink" : "sub", 6, .7); c.addSpacer(4); c.addSpacer(); if (y) text(c, y[1], zt, sign(y[1]), 7, .9); }
    t.addSpacer(); });
  w.addSpacer(g0);
  // AI 관찰 테마 | 모의 로봇(운영 · 백테스트)
  const c = tile(w, x.tw + more), cw = R < 270 ? 43 : T.big ? 51 : 46, zz = x.z, ph = x.cr, top = x.ct, lw = Math.round((R - 21) / (R < 270 ? 2.38 : 2.3)), rest = aiRest(A), pick = A ? (rest ? A.top : A.picks) || [] : []; c.addSpacer();
  const d = row(c, top + P.tw * ph), l = col(d, lw, top + P.tw * ph, "ai"); d.addSpacer(10); const bar = d.addStack(); bar.size = new Size(1, top + P.tw * ph); bar.backgroundColor = C("line"); bar.addSpacer(); d.addSpacer(10); const r = col(d, 0, top + P.tw * ph, "robot");
  const t1 = row(l, top); text(t1, rest ? "AI 관찰 테마" : "AI 이번 주 픽", 11.5, "sub", 5); t1.addSpacer(); text(t1, !A ? "자료 없음" : O.ai ? "이전 자료" : rest ? "관망" : pick.length + "개", 11, O.ai ? "cau" : rest ? "sub" : "blue", 6);
  for (let i = 0; i < P.tw; i++) { const q = row(l, ph); if (pick[i]) { const k = row(q, ph, 15); text(k, i + 1, zz, "blue", 7); k.addSpacer(5); text(q, pick[i], zz, "ink", 5, R < 270 ? .6 : .7); } q.addSpacer(); }
  const t2 = row(r, top); text(t2, O.rb ? "로봇 · 이전 자료" : "모의 로봇", 11.5, O.rb ? "cau" : "sub", 5); t2.addSpacer(); if (b) { end(t2, top, cw, "운영", 10.5, "faint", 5); end(t2, top, cw, "백테스트", 10.5, "faint", 5); } else text(t2, "자료 없음", 11, "sub", 6);
  const rb = b ? (b.list || []).slice(0, P.tw > 2 ? 2 : P.tw > 1 ? 1 : 1).map(q => [len(q.n, x.z) * .66 > R - 21 - lw - 2 * cw ? q.n.replace(/ ETF$/, "") : q.n, q.live, q.back]) : []; if (b && P.tw > 1) rb.push(["나스닥100", b.qlive, b.qback, 1]);
  for (let i = 0; i < P.tw; i++) { const q = row(r, ph), k = rb[i]; if (k) text(q, k[0], zz, k[3] ? "sub" : "ink", 5, .62); q.addSpacer(); if (k) { end(q, ph, cw, pct(k[1]), 12, dir(k[1]), 6); end(q, ph, cw, pct(k[2], 0), 12, dir(k[2]), 6); } }
  c.addSpacer();
}

// ── 위젯 만들기
const KINDS = { "신호": [signals, "신호 집중", "signals"], "경제": [economy, "옵션·경제 집중", "econ"], "실적": [calendar, "실적 캘린더 집중", "cal"], "종합": [whole, "종합 전체", "home"], "브리핑": [null, "주간 브리핑", "weekly"] };
function kind(p) { p = String(p || ""); return /브리핑|주간/.test(p) ? "브리핑" : /신호/.test(p) ? "신호" : /경제|옵션|공포|공탐|뉴스/.test(p) ? "경제" : /실적|캘린더|달력/.test(p) ? "실적" : "종합"; }
/** 브리핑 2 · 브리핑 3: 세로로 긴 위젯의 둘째 · 셋째 장 */
const leaf = p => +((/브리핑\s*([123])/.exec(String(p || "")) || [])[1] || 1);
/** 기종마다 다른 위젯 크기(어림). 폭은 실제 위젯에 맞춰 늘고 주니 글을 나눌 때만 쓴다. 모르는 기종은 조금 작게 잡는다.
 *  크기 이름이 소·중·대가 아니면 세로로 긴 새 크기(가로 4칸 × 세로 6칸)로 본다 */
function size(f, st) {
  const s = Device.screenSize(), a = Math.min(s.width, s.height), b = Math.max(s.width, s.height), pad = Device.isPad();
  const t = pad ? [141, 305, 305] : a >= 428 ? (b / a < 1.9 ? [158, 338, 354] : [170, 364, 382]) : a >= 414 ? (b >= 890 ? [169, 360, 379] : [159, 348, 357]) : a >= 390 ? [158, 338, 354] : a >= 360 ? (b >= 770 ? [155, 329, 345] : [148, 321, 324]) : [141, 292, 311];
  const tall = !pad && f !== "small" && f !== "medium" && (st.long != null ? st.long : f !== "large");
  return { tall, w: f === "small" ? t[0] : t[1], h: f === "small" || f === "medium" ? t[0] : tall ? 2 * t[2] - t[0] - 5 : t[2] };
}
function widget(st, k, f) {
  const w = new ListWidget(), S = st.snap; w.url = link(KINDS[k][2]);
  if (/^accessory/.test(f || "")) return lock(w, st, f);
  const z = size(f, st), P = 7, W = z.w - 2 * P; w.backgroundColor = C("box"); w.setPadding(P, P, P, P);
  if (!S) { w.url = link("get"); hero(w, st, { h: 40, rows: [[20, r => { text(r, "지금이니?", 14, "h_ink", 7); r.addSpacer(); }]] }); w.addSpacer(5); const c = tile(w, 0), r = row(c, 50), t = text(r, st.why && st.why !== "앱에서 받기" ? "자료를 받지 못했어요. 눌러서 다시 받기" : "눌러서 첫 자료 받기", 12.5, "sub"); t.lineLimit = 3; r.addSpacer(); }
  else { T = k === "종합" ? TYPE[st.type] || TYPE.base : null; KINDS[k][0](w, st, { W, H: z.h - 2 * P, R: W - 2 * (T ? T.px : 13), f, tall: z.tall, gap: z.tall ? 6 : f === "small" || f === "medium" ? 5 : 4 }); T = null; }
  w.refreshAfterDate = new Date(st.fail ? Date.now() + 20 * 6e4 : Math.min(next(Date.now()), Date.now() + 3 * HOUR));
  return w;
}
/** 잠금화면: 한 줄 · 동그라미 · 네모 */
function lock(w, st, f) {
  const S = st.snap, n = S && S.n, plain = (box, s, z, b) => { const t = box.addText(String(s)); t.font = Font[FONT[b]](z); t.lineLimit = 1; t.minimumScaleFactor = .7; return t; }, on = n ? G.filter(g => n[g[0]]) : [];
  if (!S) { plain(w, "지금이니? 눌러서 받기", 12, 6); return w; }
  if (f === "accessoryInline") plain(w, "신호 " + n.all + on.slice(0, 2).map(g => " · " + g[1] + " " + n[g[0]]).join(""), 12, 6);
  else if (f === "accessoryCircular") { w.addAccessoryWidgetBackground = true; const a = row(w); a.addSpacer(); plain(a, n.all, 20, 7); a.addSpacer(); const b = row(w); b.addSpacer(); plain(b, "신호", 10, 6); b.addSpacer(); }
  else { plain(w, "지금이니? 신호 " + n.all + "종목", 13, 7); on.slice(0, 2).forEach(g => plain(w, g[1] + " " + pack(S.st.filter(s => s.k === g[0]).map(s => s.n), 118, 12, 1)[0], 12, 5)); if (!on.length) plain(w, "켜진 신호 없음", 12, 5); }
  return w;
}

// ── 주간 브리핑: 글과 그림은 갤럭시와 같은 코드(widget/brief)가 만들고, 여기서는 받아서 그리기만 한다. 사이트 본문은 읽지 않는다
const [BC, BV] = (function (module, globalThis) {
@@BRIEF@@
return [globalThis.BRIEF, globalThis.BVIEW]; })(undefined, {});
const BFILE = fm.joinPath(fm.documentsDirectory(), "jigeumini-brief.json"), WK = RAW + "backtest/weekly/";
/** 새 호가 나왔는지 작은 목록(1KB 안팎)만 먼저 보고, 나왔을 때만 본문을 받는다. 못 받으면 가지고 있던 호를 그대로 둔다 */
async function issue() {
  let x = {}; try { if (fm.fileExists(BFILE)) x = JSON.parse(fm.readString(BFILE)); } catch (e) {}
  const now = Date.now(), get = async u => { const r = new Request(u); r.timeoutInterval = 12; const s = await r.loadString(); if (r.response.statusCode !== 200) throw new Error("HTTP " + r.response.statusCode); return JSON.parse(s); }, part = u => get(u).catch(() => null);
  try {
    const ix = await get(WK + "index.json"), it = ix.issues.reduce((a, b) => b.id > a.id ? b : a), d = it.id.slice(3), sig = [it.id, it.sha, VERSION].join("|"); if (!/^wr-\d{4}-\d\d-\d\d$/.test(it.id)) throw new Error("주간 브리핑 번호가 다름");
    if (!x.o || x.sig !== sig || now - x.at > (x.whole ? 24 : 1) * HOUR) {
      const [wr, wx, wv, ra, cnn] = await Promise.all([get(WK + it.id + ".json"), get(WK + "wx-" + d + ".json"), get(WK + "wv-" + d + ".json"), part(WK + "ra-" + d + ".json"), part(RAW + "backtest/fear_greed.json")]), whole = !!(ra && cnn);
      if (whole || !x.o || x.sig !== sig) { x.o = BC.brief(wr, wx, wv, ra, cnn && cnn.cnn_days); x.sig = sig; x.whole = whole; } x.at = now;
    }
    x.next = Date.parse((ix.next || {}).at) || 0; x.ok = now; delete x.fail; delete x.why;
  } catch (e) { x.fail = now; x.why = String((e && e.message) || e); }
  fm.writeString(BFILE, JSON.stringify(x)); return x;
}
/** 지난 호를 보고 있는지: 다음 호가 나올 시각을 6시간 넘겼거나, 이틀 넘게 확인하지 못했을 때 */
const late = x => x.next > 0 && Date.now() > x.next + 6 * HOUR || Date.now() - (x.ok || 0) > 48 * HOUR;
const wake = x => { const n = Date.now(), t = x.next ? [12, 45, 120].map(m => x.next + m * 6e4).find(v => v > n + 3 * 6e4) : 0; return new Date(Math.min(n + (x.fail ? .5 : 6) * HOUR, t || Infinity)); };
/* 그림은 두 겹이다: 색이 있는 모양은 밝은 화면과 어두운 화면에서 모두 읽히는 중간 색으로 바탕에 깔고, 글자와 회색 선은 투명도만 그린 뒤 화면 모드에 맞는 색을 입힌다.
   그래서 아이폰의 라이트·다크가 바뀌어도 다시 받지 않고 바로 바뀐다 */
const MID = { up: ["#EB5A5C"], dn: ["#4A84F5"], flat: ["#8E9BAD"], pos: ["#2F9E6E"], cau: ["#DB6A48"], blue: ["#4B7FD0"], tile: ["#FFFFFF"], well: ["#8696AF", .13], track: ["#8696AF", .24], posbg: ["#2F9E6E", .15], caubg: ["#DB6A48", .15] };
const INK = { ink: 1, ink2: .84, sub: .66, sub2: .84, faint: .55, faint2: .34, line: .13 };
const BT = { base: { k: 1, w: 0 }, clear: { k: 1, w: 100, deep: 1, face: TYPE.clear.face }, big: { k: 1.1, w: 50 } }, BP = BV.PAL;
let F = BT.base, K = 1;   // F = 글씨 모양, K = 기종 폭에 맞춘 배율(시안의 폭 364 기준)
const bc = k => k === "h2" ? new Color("#E3EBF9") : k.startsWith("h_") ? C(k) : Color.dynamic(new Color(BP.light[k]), new Color(BP.dark[k]));
const isN = s => /^[+−▲▼-]?[\d.,]+%?$/.test(s), bz = (s, z, w) => z * (F.k > 1 ? (isN(s) || w >= 700 ? F.k : 1 + (F.k - 1) / 2) : 1), plain = s => String(s).replace(/\*\*/g, "");
function bf(z, w) { const n = Math.max(4, Math.min(7, Math.round((w + F.w) / 100 - .01))); if (F.face) try { return new Font(F.face + { 4: "Regular", 5: "Medium", 6: "SemiBold", 7: "Bold" }[n], z); } catch (e) {} return Font[FONT[n]](z); }
const bl = (s, z, w) => { let n = 0; for (const c of String(s)) n += /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7ff]/.test(c) ? .9 : /[A-Z%₩$+−&]/.test(c) ? .7 : /[0-9a-z–]/.test(c) ? .6 : .3; return n * bz(s, z, w || 500); };
/** 그림 목록(점·선·네모·글자) 한 겹. over = 글자와 회색 선 */
function paint(g, over) {
  const d = new DrawContext(), c0 = x => over ? new Color("#000000", INK[F.deep && x === "sub" ? "sub2" : x]) : new Color(...MID[x]); d.size = new Size(g.w * K, g.h * K); d.opaque = false; d.respectScreenScale = true; let n = 0;
  const holes = g.ops.filter(q => q[0] === "c" && q[1] === "tile"), P = (x, y) => new Point(x * K, y * K), mine = x => (x in INK) === over, dot = (c, x, y, r) => { d.setFillColor(c0(c)); d.fillEllipse(new Rect((x - r) * K, (y - r) * K, 2 * r * K, 2 * r * K)); };
  for (const q of g.ops) {
    const t = q[0], c = q[1];
    if (t === "c") { const [, , x, y, r, s, sw] = q; if (mine(c)) { dot(c, x, y, r); n++; } if (s && !over) { const m = s in MID ? s : "flat"; d.setStrokeColor(c0(m)); d.setLineWidth(sw * K); d.strokeEllipse(new Rect((x - r) * K, (y - r) * K, 2 * r * K, 2 * r * K)); n++; } continue; }
    if (!mine(c) || (t === "r" && c === "tile")) continue; n++;   // 카드와 같은 색 네모는 그리지 않아도 같다
    if (t === "r") { const w = Math.max(.1, q[4]) * K, h = Math.max(.1, q[5]) * K, r = Math.min((q[6] || 0) * K, w / 2, h / 2), p = new Path(); p.addRoundedRect(new Rect(q[2] * K, q[3] * K, w, h), r, r); d.addPath(p); d.setFillColor(c0(c)); d.fillPath(); }
    else if (t === "l") {   // 꺾이는 곳이 뾰족해지지 않게 마디마다 나눠 긋고 둥근 점을 얹는다. 회색 선은 빈 동그라미 안으로 들어가지 않게 줄인다
      const a = q[3].slice(), p = new Path(), m = a.length; if (over) for (const o of holes) for (const [i, j] of [[0, 2], [m - 2, m - 4]]) if (Math.hypot(a[i] - o[2], a[i + 1] - o[3]) < .6) { const v = Math.hypot(a[j] - a[i], a[j + 1] - a[i + 1]), u = Math.min(1, (o[4] + .8) / (v || 1)); a[i] += (a[j] - a[i]) * u; a[i + 1] += (a[j + 1] - a[i + 1]) * u; }
      for (let i = 0; i + 3 < m; i += 2) { p.move(P(a[i], a[i + 1])); p.addLine(P(a[i + 2], a[i + 3])); } d.addPath(p); d.setStrokeColor(c0(c)); d.setLineWidth(q[2] * K); d.strokePath();
      if (!over && q[2] >= 1.5) for (let i = 0; i < m; i += 2) dot(c, a[i], a[i + 1], q[2] / 2);
    } else if (t === "b") { const a = q[3], p = new Path(); p.move(P(a[0], a[1])); p.addCurve(P(a[6], a[7]), P(a[2], a[3]), P(a[4], a[5])); d.addPath(p); d.setStrokeColor(c0(c)); d.setLineWidth(q[2] * K); d.strokePath(); }
    else if (t === "p") { const a = q[3], p = new Path(); p.move(P(a[0], a[1])); for (let i = 2; i < a.length; i += 2) p.addLine(P(a[i], a[i + 1])); p.closeSubpath(); d.addPath(p); d.setFillColor(new Color(MID[c][0], q[2])); d.fillPath(); }
    else if (t === "t") { const z = bz(q[2], q[5], q[6]) * K, x = q[3] * K, W = 400, al = q[7] || 0, y = q[4] * K + z * .36 - z * (F.face ? .9 : .952); d.setFont(bf(z, q[6])); d.setTextColor(c0(c)); d[["setTextAlignedLeft", "setTextAlignedCenter", "setTextAlignedRight"][al]](); d.drawTextInRect(String(q[2]), new Rect(x - W * al / 2, y, W, z * 1.6)); }
  }
  return n ? d.getImage() : null;
}
function pic(box, g) {
  const s = box.addStack(), a = paint(g, false), b = paint(g, true); s.size = new Size(g.w * K, g.h * K); if (a) s.backgroundImage = a;
  if (b) { const i = s.addImage(b); i.imageSize = new Size(g.w * K, g.h * K); i.tintColor = bc("ink"); } else s.addSpacer();
}
/** 낱말 사이에서만 줄을 나눈다. 첫 줄은 이름표만큼 짧다 */
function cut(s, z, w, first, n) { const out = [""]; for (const x of plain(s).split(" ")) { const i = out.length - 1, t = out[i] ? out[i] + " " + x : x; if (out[i] && out.length < n && bl(t, z) > w - (i ? 0 : first)) out.push(x); else out[i] = t; } return out; }
const lab = b => b.l ? bl(b.l, 11.5, 600) + 6 : 0, LT = 13 * 1.42, two2 = (b, w) => (w - (b.q || 18)) / 2;
/** 칸 하나의 높이. 그림(g)은 늘고 줄 수 있어 따로 센다 */
function tallOf(b, w) { return b.k === "g" ? 0 : b.k === "t" ? 4 + LT * (b.one ? 1 : cut(b.s, 13, w, lab(b), 9).length) : b.k === "u" ? 2 + (b.z || 11.5) * 1.42 : b.k === "p" ? (b.z || 13) * 1.42 : b.k === "d" ? b.h || 21 : b.k === "v" ? b.h : Math.max(...[b.a, b.b].map(L => L.reduce((a, x) => a + tallOf(x, two2(b, w)), 0))); }
const flex = L => L.filter(Boolean).flatMap(b => b.k === "g" ? [b] : b.k === "w" ? [b.a.find(x => x.k === "g") || b.b.find(x => x.k === "g")].filter(Boolean) : []);
function word(r, s, z, k, w, min) { const t = r.addText(plain(s)); t.font = bf(bz(plain(s), z, w || 500) * K, w || 500); t.textColor = bc(F.deep && k === "sub" ? "sub2" : k); t.lineLimit = 1; t.minimumScaleFactor = min || .75; return t; }
const bar = (box, h) => { const r = box.addStack(); r.layoutHorizontally(); r.centerAlignContent(); r.size = new Size(0, h * K); return r; };
function block(box, b, w, high) {
  const sp = h => box.addSpacer(h * K);
  if (b.k === "g") return pic(box, b.f(high(b)));
  if (b.k === "v") return sp(b.h);
  if (b.k === "d") { sp((b.h || 21) / 2 - .5); const r = bar(box, 1); r.backgroundColor = bc("line"); r.addSpacer(); return sp((b.h || 21) / 2 - .5); }
  if (b.k === "t") { sp(4); (b.one ? [plain(b.s)] : cut(b.s, 13, w, lab(b), 9)).forEach((s, i) => { const r = bar(box, LT); if (!i && b.l) { const e = bar(r, LT); e.size = new Size(lab(b) * K, LT * K); word(e, b.l, 11.5, b.lc || "sub", 600, .9); e.addSpacer(); } word(r, s, 13, "ink", b.one && /^\*\*/.test(b.s) ? 700 : 500, b.one ? .7 : .8); r.addSpacer(); }); return; }
  if (b.k === "u") { sp(2); const r = bar(box, (b.z || 11.5) * 1.42); word(r, b.s, b.z || 11.5, b.c || "sub", 500, .7); return r.addSpacer(); }
  if (b.k === "p") { const r = bar(box, (b.z || 13) * 1.42); word(r, b.n, b.z || 13, b.nc || "ink", 700, .7); r.addSpacer(); if (b.v) word(r, b.v, b.vz || b.z || 13, b.c || "sub", b.vz ? 500 : 700, .9); return; }
  if (b.k === "w") { const r = box.addStack(), c = two2(b, w); r.layoutHorizontally(); [b.a, b.b].forEach((L, i) => { if (i) r.addSpacer(w * K - 2 * c * K); const o = r.addStack(); o.layoutVertically(); o.size = new Size(c * K, 0); L.forEach(x => block(o, x, c, high)); }); }
}
/** 머리 칸: 종합 위젯과 같은 칸에 작은 이름 한 줄과 제목 한 줄. 중형은 제목 한 줄만 */
function crown(w, st, V, f, W, l, r, h, old) {
  const right = (q, z) => { q.addSpacer(); text(q, old ? "이전 자료" : r, z, old ? "h_old" : "h_time", old ? 6 : 5, .9); }, k = f === "small" ? [14, 11, 20, 14.5] : f === "large" ? [16, 12, 24, 18.5] : [19, 13, 27, 20.5];
  T = TYPE[st.type] || TYPE.base;
  hero(w, st, { h: V.head, x: V.hx, W: W - 2 * V.hx, gap: f === "long" ? 3 : 1, rows: f === "medium" ? [[24, q => { text(q, h, 16, "h_ink", 7, .7); right(q, 11.5); }]] : [[k[0], q => { text(q, l, k[1], "h_time", 5); right(q, k[1]); }], [k[2], q => { text(q, h, k[3], "h_ink", 7, .7); q.addSpacer(); }]] });
  T = null;
}
/** 브리핑 위젯 하나. n = 세로로 긴 위젯의 장 번호(1·2·3) */
function weekly(st, x, f, n) {
  const w = new ListWidget(), o = x.o; w.url = link("weekly", o ? o.id : ""); w.refreshAfterDate = wake(x);
  if (/^accessory/.test(f || "")) {
    const t = (b, s, z, k) => { const e = b.addText(String(s)); e.font = Font[FONT[k]](z); e.lineLimit = 1; e.minimumScaleFactor = .7; };
    if (!o) t(w, "주간 브리핑 눌러서 받기", 12, 6); else if (f === "accessoryInline") t(w, "주간 " + o.title, 12, 6); else if (f === "accessoryCircular") { w.addAccessoryWidgetBackground = true; for (const [s, z] of [["주간", 13], ["브리핑", 10]]) { const r = row(w); r.addSpacer(); t(r, s, z, 7); r.addSpacer(); } }
    else { t(w, "주간 브리핑 " + BV.span(o), 12, 6); t(w, o.title, 13, 7); if (o.t.watch) t(w, o.t.watch.h, 12, 5); } return w;
  }
  const z = size(f, st), y = TYPE[st.type] || TYPE.base, W = z.w - 14; F = BT[st.type] || BT.base; f = f === "small" || f === "medium" ? f : z.tall || n > 1 ? "long" : "large";
  // 바깥 여백 · 머리 칸 · 카드 폭 · 모서리 · 카드 사이는 종합 위젯과 같은 값(frame). K는 카드 안의 글과 그림에만 쓴다
  const V = frame(f, f === "long", y, z.h - 14), py = f === "long" ? 10 : f === "large" ? 9 : 8; K = Math.max(.88, Math.min(1, z.w / (f === "small" ? 170 : 364))); const iw = (W - 2 * V.tx) / K, H = (z.h - 14 - V.head) / K, gap = V.gap / K, pad = 2 * py / K;
  w.backgroundColor = bc("box"); w.setPadding(V.P, V.P, V.P, V.P);
  const sheet = h => { w.addSpacer(V.gap); const t = w.addStack(); t.layoutVertically(); t.size = new Size(0, h); t.backgroundColor = bc("tile"); t.cornerRadius = 19; t.setPadding(0, V.tx - 10, 0, V.tx - 10); t.addSpacer(); return t; };
  /** 폭이 정해진 글·그림을 카드 가운데에 놓고, 카드는 위젯 폭만큼 늘인다. 양쪽의 늘어나는 여백(8포인트부터)과 카드 안여백을 더해 V.tx가 된다 */
  const line = (t, fn) => { const r = t.addStack(); r.layoutHorizontally(); r.addSpacer(); const e = r.addStack(); e.layoutVertically(); e.size = new Size(iw * K, 0); fn(e); r.addSpacer(); };
  if (!o) { crown(w, st, V, f, W, "지금이니?", "", "주간 브리핑"); const t = sheet(0); line(t, e => { const m = e.addText("자료를 받지 못했어요. 눌러서 이번 주 브리핑 열기"); m.font = bf(12.5, 500); m.textColor = bc("sub"); m.lineLimit = 3; }); t.addSpacer(); return w; }
  const A = f === "long" ? BV.page(o, n, iw) : f === "large" ? BV.big(o, iw) : f === "medium" ? BV.medium(o, iw, 84) : BV.small(o, iw, 80), top = A[0], more1 = (s, c) => s ? [{ k: "t", s, one: c }] : [];
  let L = A.slice(1).map(c => Object.assign({}, c, { b: c.b.filter(Boolean) })).filter(c => c.b.length);
  // 머리 칸에 있던 해설은 바로 아래 카드로: 긴 위젯은 해설 카드 한 장, 대형·중형은 첫 카드의 첫 줄
  if (f === "long" && top.p) L.unshift({ b: more1(top.p) }); else if (f === "large") L[0].b = more1(top.p, 1).concat(L[0].b); else if (f === "medium") L[0].b = [{ k: "u", s: top.p, z: 12.5, c: "ink2" }].concat(L[0].b);
  crown(w, st, V, f, W, f === "small" ? "주간 브리핑" : "지금이니? 주간 브리핑", top.r, top.h || (n === 2 ? "테마와 종목" : "긍정 · 주의와 다음 주"), late(x));
  const fixed = c => pad + c.b.reduce((a, b) => a + tallOf(b, iw), 0), sum = () => L.reduce((a, c) => a + gap + fixed(c) + flex(c.b).reduce((p, b) => p + b.lo, 0), 0);
  while (sum() > H && L.some(c => c.drop)) { const m = Math.max(...L.map(c => c.drop || 0)); L.splice(L.findIndex(c => c.drop === m), 1); }   // 자리가 모자라면 뒤쪽 카드부터 뺀다
  const G0 = L.flatMap(c => flex(c.b)), size0 = new Map(G0.map(b => [b, b.lo])); let left = H - sum();
  if (left < 0 && G0.length) { const all = G0.reduce((a, b) => a + b.lo, 0); G0.forEach(b => size0.set(b, b.lo * Math.max(.7, 1 + left / all))); left = 0; }
  for (let r = 0; r < 6 && left > .5; r++) { const open = G0.filter(b => size0.get(b) < b.hi - .1); if (!open.length) break; const e = left, all = open.reduce((p, b) => p + b.hi - b.lo, 0); for (const b of open) { const v = Math.min(e * (b.hi - b.lo) / all, b.hi - size0.get(b)); size0.set(b, size0.get(b) + v); left -= v; } }
  const near = b => size0.has(b) ? size0.get(b) : null, more = Math.max(0, left) / (L.length || 1);
  L.forEach((c, i) => {   // 마지막 카드는 높이를 정하지 않아 위젯 바닥까지 늘어난다 → 아래 여백도 종합과 같다
    const t = sheet(i === L.length - 1 ? 0 : (fixed(c) + flex(c.b).reduce((a, b) => a + near(b), 0) + more) * K);
    c.b.forEach(b => { const v = flex([b])[0]; line(t, e => block(e, b, iw, g => near(g) || near(v))); }); t.addSpacer();
  });
  return w;
}

// ── 앱에서 열었을 때
async function site(go, tk) { const wv = new WebView(); await wv.loadURL(SITE); await wv.evaluateJavaScript(GO.replace("(GO, TK)", () => "(" + JSON.stringify(go) + "," + JSON.stringify(tk || "") + ")") + ";0"); await wv.present(true); }
async function say(title, msg, buttons) { const a = new Alert(); a.title = title; if (msg) a.message = msg; buttons.forEach(b => a.addAction(b)); a.addCancelAction("닫기"); return a.present(); }
async function get(force) { const st = await refresh(force), bad = !!st.fail; await say(bad ? "받지 못했어요" : "받았어요", bad ? st.why : "자료 기준 " + st.snap.gen + "\n홈 화면 위젯은 아이폰이 정한 때에 바뀌어요(보통 몇 분~몇십 분).", []); return st; }
/** 새 버전: 저장소의 이 파일을 내려받아 자기 자신을 바꾼다. 누를 때만 한다 */
async function update() {
  const r = new Request(UPDATE), s = await r.loadString(), v = (/const VERSION = "([\d.]+)"/.exec(s) || [])[1];
  if (r.response.statusCode !== 200 || !v || !s.startsWith("// Variables used by Scriptable.")) return say("새 버전을 확인하지 못했어요", "", []);
  if (v === VERSION) return say("지금이 최신이에요", "버전 " + VERSION, []);
  const f = /Mobile Documents/.test(module.filename) ? FileManager.iCloud() : fm; f.writeString(module.filename, s); return say("새 버전 " + v + "으로 바꿨어요", "Scriptable을 닫았다 열면 적용돼요.", []);
}
const BIG = ["자동", "일반 대형(정사각형)", "세로로 긴 특대형"];
/** 세로로 긴 위젯을 아이폰이 그냥 '대형'이라고 알려 줄 때만 쓴다. 위젯을 다시 붙이지 않고 모양만 바꾼다 */
async function fit(st) {
  const e = st.seen, c = st.long == null ? 0 : st.long ? 2 : 1, i = await say("큰 위젯 크기 고르기", "지금: " + BIG[c] + (e ? "\n아이폰이 알려 준 크기: " + e : ""), BIG);
  if (i < 0) return; const s = load(); if (i) s.long = i === 2; else delete s.long; save(s); await say("저장했어요", "위젯은 아이폰이 정한 때에 바뀌어요(보통 몇 분).", []);
}
/** 종합 · 주간 브리핑 위젯의 글씨를 고른다. 위젯을 다시 붙이지 않고 글씨만 바뀐다 */
async function letters(st) {
  const k = Object.keys(TYPE), c = TYPE[st.type] ? st.type : "base", i = await say("종합 · 브리핑 글씨 고르기", "지금: " + TYPE[c].n + "\n종합 위젯과 주간 브리핑 위젯에 적용돼요.", k.map(x => TYPE[x].n + " · " + TYPE[x].s));
  if (i < 0) return; const s = load(); if (i) s.type = k[i]; else delete s.type; save(s);
  if (await say("저장했어요", "홈 화면 위젯은 아이폰이 정한 때에 바뀌어요(보통 몇 분).", ["미리 보기"]) === 0) await show(s, "종합");
}
/** 앱 안의 미리보기는 늘 정사각형이라 모양도 일반 대형으로 맞춘다 */
const show = async (st, k) => (k === "브리핑" ? weekly(Object.assign({}, st, { long: false }), await issue(), "large", 1) : widget(Object.assign({}, st, { long: false }), k, "large")).presentLarge();
async function shape(st) {
  if (st.long != null || st.sized || !/^large/.test(st.seen || "")) return;
  const i = await say("큰 위젯 크기를 골라 주세요", "아이폰이 정확한 크기를 알려 주지 않아요. 한 번만 물어봐요.", BIG.slice(1));
  if (i < 0) return; const s = load(); s.long = i === 1; save(s);
}
async function app() {
  const q = args.queryParameters || {}; if (!q.go || q.go === "get") await shape(load()); const st = load();
  if (q.go === "get" || (!q.go && !st.snap)) { if (!st.snap && !q.go && await say("지금이니? 위젯", "처음 한 번 자료를 받아요. 10초쯤 걸려요.", ["자료 받기"]) < 0) return; return void await get(true); }
  if (q.go) { await Promise.all([site(q.go, q.tk), q.go === "weekly" ? issue() : refresh(false)]); return; }
  const k = Object.keys(KINDS), i = await say("지금이니? 위젯 " + VERSION, "홈 화면에 붙인 뒤 Parameter 칸에 신호 · 경제 · 실적 · 종합 · 브리핑 가운데 하나를 적으세요.\n세로로 긴 위젯은 브리핑 2 · 브리핑 3도 있어요.", k.map(x => KINDS[x][1] + " 미리보기").concat(["자료 새로 받기", "사이트 열기", "새 버전 확인", "큰 위젯 크기 고르기", "종합 · 브리핑 글씨 고르기"]));
  if (i >= 0 && i < k.length) await show(k[i] === "브리핑" ? st : await refresh(false), k[i]); else if (i === k.length) await get(true); else if (i === k.length + 1) await site("home"); else if (i === k.length + 2) await update(); else if (i === k.length + 3) await fit(st); else if (i === k.length + 4) await letters(st);
}
if (config.runsInWidget) {
  const p = args.widgetParameter, wk = kind(p) === "브리핑", x = wk && await issue(), st = wk ? load() : await refresh(false), f = config.widgetFamily || "long", z = Device.screenSize(), seen = (config.widgetFamily || "이름 없음") + " · " + Math.round(z.width) + "×" + Math.round(z.height);
  if (!/^(small|medium|accessory)/.test(f) && st.seen !== seen) { st.seen = seen; save(st); }
  Script.setWidget(wk ? weekly(st, x, f, leaf(p)) : widget(st, kind(p), f));
} else await app();
Script.complete();
