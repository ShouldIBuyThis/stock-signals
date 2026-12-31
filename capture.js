/* 📷 캡처 분석 v2 — 2026-12-18 사용자 지시(원호스트 허락) · 설계·정확도 docs/2026-12-18-capture-reader-v2.md (v1: docs/2026-12-17-capture-analysis-review.md)
 * 증권사 앱 5분봉 차트 캡처를 이 기기 안에서만 픽셀로 읽는다. 보조지표를 끄거나 확대·축소를 맞추지 않아도 되게 한다.
 *  · 판독: 화면 배치(창 경계·가격 격자선·가격 축) → 봉 간격(격자) → 칸마다 가운데 띠를 세로로 훑어 몸통·꼬리를 읽는다.
 *    이동평균선·볼린저밴드·일목균형표 같은 선·구름이 겹쳐도 '가는 선 · 옅은 채움'은 몸통으로 세지 않는다(실제 토스증권 캡처로 맞춤).
 *  · 가격: 지연 시세(야후 · 기존 Worker · 같은 90초 캐시)와 겹치는 봉으로 '세로 픽셀 → 가격' 식을 맞춘다. 화면 가격축·가격 표시·헤더 현재가·시간축 숫자는 이 기기 안에서 글자 판독(§4-2 · 2026-12-21)해 맞춤을 검산하고, 못 맞추면 가격축 눈금으로 추정한다.
 *    캡처 앞쪽의 시간외(NXT)·다른 날 봉은 지연 시세와 안 맞으므로 '가장 길게 연속으로 맞는 구간'만 쓴다. 가격 격자선이 보이면 축을 둥근 값으로 다듬는다.
 *  · 단계: A(8봉+ 일치 → 수치 분석, 기존 산식 그대로 다시 계산) · B(4봉+ 또는 오차 큼 → 가격은 추정, 산식·연구 신호 없음) · C(못 맞춤 → 모양만 보는 정성 분석).
 *    정확한 OHLC를 복원할 수 없으면 숫자를 지어내지 않는다 — C단계는 가격을 '미확인'으로 두고 화면 위치(봉 크기 몇 개)로만 말한다.
 *  · 새 산식 없음 — 판정은 index.html의 idMtf·idStarEvents·idTrial*·idRender를 그대로 다시 부른다. 아래 RSI·스토캐스틱·MACD·지지·저항·흐름 해설은
 *    화면 설명용이고 신호등·점수·▲·⭐ 판정에 쓰지 않는다.
 *  · 연구 신호(과거 55%+ 적중률)는 A단계 ∧ 가격 판독 오차 1틱 이하 ∧ 새 봉 거래량 확인일 때만 보인다. 그 밖에는 '미확인'과 이유만(o.rsigGate).
 *  · 이미지는 fetch·localStorage·IndexedDB·Cache에 넣지 않는다. 읽은 뒤 비트맵을 닫고 캔버스를 비운다. 판독 숫자도 저장하지 않는다.
 */
(function(){
"use strict";
const MAXSIDE = 2600;               // 긴 변 최대 픽셀(휴대폰 캡처는 그대로)
const A_MIN = 8, B_MIN = 4;         // 지연 시세와 연속으로 맞은 봉 수 — A(수치) · B(추정)
const A_ERR = 0.25, B_ERR = 0.45;   // 맞춤 오차 ÷ 겹친 봉 고저폭 중앙값
const A_DIR = 0.85, B_DIR = 0.8;    // 겹친 봉의 상승·하락 색 일치율
const NEAR = 0.1;                   // 캡처 마지막 봉 가격이 지연 시세 마지막 가격 ±10% 밖이면 엉뚱한 날·종목에 맞춘 것으로 본다
const AX_SLOPE = 0.06, AX_NEAR = 0.015;   // 지연 시세 맞춤 ↔ 화면 가격축 숫자(OCR): 1픽셀당 가격 ±6% · 마지막 봉 가격 ±1.5% 밖이면 엉뚱한 맞춤으로 본다(2026-12-21)
const AMBIG = 0.8;                  // 다른 정렬이 1등 일치 봉 수의 80% 이상이면 '정렬 모호' → A 대신 B
const RSIG_TICK = 1.0;              // 연구 신호 표시 조건: 가격 판독 오차 1틱 이하
const isKRt = t => /\.(KS|KQ)$/i.test(t);
const tickOf = (t, p) => !isKRt(t) ? 0.01 : p < 2000 ? 1 : p < 5000 ? 5 : p < 20000 ? 10 : p < 50000 ? 50 : p < 200000 ? 100 : p < 500000 ? 500 : 1000;
const rTick = (t, p) => { const k = tickOf(t, p); return Math.round(p / k) * k; };
const med = a => { const s = a.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
let WD = null;   // 캡처 거래일 — 원화는 그날 고시환율(모르면 가장 최근)
const px$ = (t, p) => p == null || !isFinite(p) ? "—" : isKRt(t) ? idPx(t, p) + "원" : "$" + idPxW(t, p, WD);   // 카드 글 속 가격(표 안 숫자는 단위 없이)
const clock = () => (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();

/* ── 1. 픽셀 읽기(기기 안) ── */
async function pixels(file){
  if (!file || !/^image\//.test(file.type || "")) throw new Error("이미지 파일이 아니에요");
  if (file.size > 25 * 1024 * 1024) throw new Error("이미지가 너무 커요(25MB 초과)");
  const bmp = await createImageBitmap(file);
  try {
    const sc = Math.min(1, MAXSIDE / Math.max(bmp.width, bmp.height)), W = Math.max(1, Math.round(bmp.width * sc)), H = Math.max(1, Math.round(bmp.height * sc));
    const cv = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H });
    const g = cv.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingEnabled = sc < 1; g.drawImage(bmp, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data;
    cv.width = 1; cv.height = 1;   // 캔버스 메모리 비우기
    return { W, H, px };
  } finally { if (bmp.close) bmp.close(); }
}

/* ── 2. 픽셀 분류 ──
   하위 2비트 = 1 빨강 · 2 파랑 · 3 초록(색상각), 4 = 진한 색(채도 90+ · 몸통급), 8 = 배경·구름·볼린저 채움·격자(색이 거의 없고 배경 밝기 ±28).
   볼린저밴드 선(하늘색)은 하락 봉과 색상각이 같다 — 색으로는 못 가르고 '모양'(가는 선 vs 몸통 직사각형)으로 가른다. */
function bgColor(P){
  const { W, H, px } = P, cnt = new Map(); let best = 0, key = 0;
  for (let i = 0; i < W * H; i += 61){ const j = i * 4, k = (px[j] >> 4) << 8 | (px[j + 1] >> 4) << 4 | (px[j + 2] >> 4), n = (cnt.get(k) || 0) + 1; cnt.set(k, n); if (n > best){ best = n; key = k; } }
  return [((key >> 8) & 15) * 16 + 8, ((key >> 4) & 15) * 16 + 8, (key & 15) * 16 + 8];
}
function classify(P){
  const { W, H, px } = P, n = W * H, cl = new Uint8Array(n), bg = bgColor(P), bgL = (bg[0] + bg[1] + bg[2]) / 3;
  const lut = new Uint8Array(1 << 21).fill(255);   // 7비트 색 → 분류(같은 색을 다시 계산하지 않는다 · 채널당 ±1 오차)
  for (let i = 0, j = 0; i < n; i++, j += 4){
    const key = (px[j] >> 1) << 14 | (px[j + 1] >> 1) << 7 | (px[j + 2] >> 1), hit = lut[key];
    if (hit !== 255){ cl[i] = hit; continue; }
    const r = px[j] | 1, g = px[j + 1] | 1, b = px[j + 2] | 1, mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b), ch = mx - mn;
    let v = 0;
    if (ch < 40){ if (ch < 30 && Math.abs((r + g + b) / 3 - bgL) < 28) v = 8; }
    else {
      let h = mx === r ? 60 * (g - b) / ch : mx === g ? 60 * ((b - r) / ch + 2) : 60 * ((r - g) / ch + 4); if (h < 0) h += 360;
      const k = (h >= 340 || h <= 20) ? 1 : (h >= 195 && h <= 250) ? 2 : (h >= 80 && h <= 180) ? 3 : 0;
      if (k) v = k | (ch >= 90 ? 4 : 0);
    }
    lut[key] = v; cl[i] = v;
  }
  return { cl, bg, bgL, dark: bgL < 128 };
}

/* ── 3. 화면 배치 ── */
/* 창 경계: 화면 전체 폭(가격 축 글자 칸 포함)으로 고른 가로줄. 가격 격자선은 축 글자 칸에서 끊겨 걸리지 않는다 */
function separators(P, bgL){
  const { W, H, px } = P, x0 = Math.floor(W * 0.01), x1 = Math.ceil(W * 0.99), rows = [];
  for (let y = 0; y < H; y++){
    let s = 0, s2 = 0, m = 0;
    for (let x = x0; x < x1; x += 2){ const j = (y * W + x) * 4, L = (px[j] + px[j + 1] + px[j + 2]) / 3; s += L; s2 += L * L; m++; }
    const mu = s / m, sd = Math.sqrt(Math.max(0, s2 / m - mu * mu));
    if (sd < 4 && Math.abs(mu - bgL) >= 5) rows.push(y);
  }
  const g = []; for (const y of rows){ const l = g[g.length - 1]; if (l && y - l[1] <= 2) l[1] = y; else g.push([y, y]); }
  return g;
}
function panesOf(seps, H){
  const out = []; let prev = 0;
  for (const [a, b] of seps){ if (a - prev >= H * 0.04) out.push([prev, a - 1]); prev = b + 1; }
  if (H - prev >= H * 0.04) out.push([prev, H - 1]);
  return out.length ? out : [[0, H - 1]];
}
/* 같은 색 가로 줄(좌우 끝이 같은 줄)을 위아래로 쌓은 직사각형 — 봉 간격을 재는 후보로만 쓴다 */
function stacks(P, C, k, maxW){
  const { W, H } = P, cl = C.cl, out = [], open = [];
  const G = Math.max(3, Math.round(H * 0.003)), BR = Math.max(3, Math.round(W * 0.002)) + 1;
  for (let y = 0; y < H; y++){
    const runs = []; let x = 0;
    while (x < W){
      if ((cl[y * W + x] & 3) !== k){ x++; continue; }
      let e = x, ns = 0, last = x;
      while (e < W){ const v = cl[y * W + e];
        if ((v & 3) === k){ if (v & 4) ns++; last = e; e++; continue; }
        if (v & 8) break;
        let f = e; while (f < W && f - e < BR && (cl[y * W + f] & 3) !== k && !(cl[y * W + f] & 8)) f++;
        if (f < W && f - e < BR && (cl[y * W + f] & 3) === k){ e = f; continue; }
        break; }
      runs.push([x, last, ns]); x = last + 1;
    }
    const used = new Uint8Array(runs.length);
    for (const S of open){
      if (S.dead) continue;
      let hit = -1;
      for (let i = 0; i < runs.length; i++){ const r = runs[i]; if (!used[i] && Math.abs(r[0] - S.x0) <= 1 && Math.abs(r[1] - S.x1) <= 1){ hit = i; break; } }
      if (hit >= 0){ used[hit] = 1; S.y1 = y; S.rows++; S.ns += runs[hit][2]; S.na += runs[hit][1] - runs[hit][0] + 1; S.gap = 0; }
      else if (++S.gap > G){ S.dead = true; out.push(S); }
    }
    for (let i = 0; i < runs.length; i++){ if (used[i]) continue; const r = runs[i], w = r[1] - r[0] + 1; if (w < 2 || w > maxW) continue;
      open.push({ x0: r[0], x1: r[1], y0: y, y1: y, rows: 1, ns: r[2], na: w, gap: 0 }); }
    if (open.length > 3000){ for (let i = open.length - 1; i >= 0; i--) if (open[i].dead) open.splice(i, 1); }
  }
  for (const S of open) if (!S.dead) out.push(S);
  return out.map(S => ({ k, x0: S.x0, x1: S.x1, y0: S.y0, y1: S.y1, w: S.x1 - S.x0 + 1, h: S.y1 - S.y0 + 1, fill: S.rows / (S.y1 - S.y0 + 1), strong: S.ns / Math.max(1, S.na), cx: (S.x0 + S.x1) / 2 }));
}
/* 봉 간격 s·위상 x0: 후보 중심들의 위상 일치도. s의 약수(s/2…)도 일치도가 높으므로 '최고의 85% 이상인 것 중 가장 큰 s' */
function gridFit(cands, W){
  if (cands.length < 8) return null;
  const xs = cands.map(c => c.cx), ws = cands.map(c => Math.min(3, c.h / 4) + 0.5), tw = ws.reduce((a, b) => a + b, 0);
  const R = s => { let cs = 0, sn = 0; for (let i = 0; i < xs.length; i++){ const a = 2 * Math.PI * xs[i] / s; cs += ws[i] * Math.cos(a); sn += ws[i] * Math.sin(a); } return [Math.hypot(cs, sn) / tw, Math.atan2(sn, cs)]; };
  /* s 간격은 s에 비례(0.2%) — 봉 100개 폭에서도 일치도 봉우리(폭 ≈ s/2N)를 건너뛰지 않는다 */
  const sc = []; let best = 0;
  for (let s = 3; s <= W / 10; s *= 1.002){ const [r, ph] = R(s); sc.push([s, r, ph]); if (r > best) best = r; }
  let pick = null; for (const z of sc) if (z[1] >= 0.85 * best && (!pick || z[0] > pick[0])) pick = z;
  for (const z of sc) if (Math.abs(z[0] / pick[0] - 1) <= 0.025 && z[1] > pick[1]) pick = z;
  for (let s = pick[0] * 0.997; s <= pick[0] * 1.003; s += pick[0] * 0.0002){ const [r, ph] = R(s); if (r > pick[1]) pick = [s, r, ph]; }
  let s = pick[0], x0 = ((pick[2] / (2 * Math.PI)) * s + s) % s;
  for (let it = 0; it < 3; it++){
    const Q = []; for (const x of xs){ const k = Math.round((x - x0) / s); if (Math.abs(x - (x0 + k * s)) <= 0.2 * s) Q.push([k, x]); }
    if (Q.length < 8) break;
    const mk = avg(Q.map(q => q[0])), mx = avg(Q.map(q => q[1])); let skk = 0, skx = 0;
    for (const [k, x] of Q){ skk += (k - mk) ** 2; skx += (k - mk) * (x - mx); }
    if (skk > 0){ s = skx / skk; x0 = mx - s * mk; }
  }
  x0 = ((x0 % s) + s) % s;
  return { s, x0, R: pick[1] };
}
const onGrid = (c, g, tol) => Math.abs(c.cx - (g.x0 + Math.round((c.cx - g.x0) / g.s) * g.s)) <= tol * g.s;

/* 꼬리: 몸통 가운데 세로줄(±1)에서 가는(몸통 폭 45% 이하) 같은 색만 따라간다. 다른 색 선은 G줄까지 건너뛰고 배경에서 멈춘다 */
function wick(P, C, xc, k, t, b, yLo, yHi, w){
  const { W } = P, cl = C.cl, G = Math.max(3, Math.round(P.H * 0.003)), lim = Math.max(2, Math.round(0.45 * w)), c = Math.round(xc);
  const thin = (x, y) => { if ((cl[y * W + x] & 3) !== k) return false; let l = x, r = x;
    while (l - 1 >= 0 && x - l < lim && (cl[y * W + l - 1] & 3) === k) l--; while (r + 1 < W && r - x < lim && (cl[y * W + r + 1] & 3) === k) r++; return r - l + 1 <= lim; };
  const scan = (y, dir, end) => { let last = y - dir, gap = 0;
    for (; dir < 0 ? y >= end : y <= end; y += dir){
      let hit = false; for (let x = c - 1; x <= c + 1; x++) if (thin(x, y)){ hit = true; break; }
      if (hit){ last = y; gap = 0; continue; }
      let bg = true; for (let x = c - 1; x <= c + 1; x++) if (!(cl[y * W + x] & 8)) bg = false;
      if (bg || ++gap > G) break; }
    return last; };
  return [Math.min(t, scan(t - 1, -1, yLo)), Math.max(b, scan(b + 1, 1, yHi))];
}
/* 칸 하나의 후보들: 가운데 띠(몸통 폭 60%)의 60% 이상이 진한 같은 색인 줄 묶음 = 몸통(얇아서 옅게 찍힌 도지 가로획은 3줄 이하 묶음만 따로).
   버림: 실측 폭이 기준 폭 절반 미만(글자 획) · 5줄 이하인데 같은 색이 기준 폭 3배 넘게 가로로 이어짐(지나가는 선).
   점수 = 몸통 줄 수 + 꼬리 길이 보너스(몸통 폭 6배까지 절반) */
function slotCands(P, C, xc, w, y0, y1, kinds){
  const { W } = P, cl = C.cl, G = Math.max(3, Math.round(P.H * 0.003));
  const c = Math.max(1, Math.floor(0.3 * w)), xi = Math.round(xc), xa = xi - c, xb = xi + c, cw = xb - xa + 1;
  if (xa < 0 || xb >= W) return [];
  const ext = (y, k, cap, st) => { const m = st ? 7 : 3, kk = st ? (k | 4) : k; if ((cl[y * W + xi] & m) !== kk) return [xi, xi - 1]; let l = xi, r = xi;
    while (l - 1 >= 0 && xi - (l - 1) <= cap && (cl[y * W + l - 1] & m) === kk) l--; while (r + 1 < W && (r + 1) - xi <= cap && (cl[y * W + r + 1] & m) === kk) r++; return [l, r]; };
  const runs = [];
  for (const k of kinds) for (const weak of [false, true]){
    let run = null, miss = 0;
    const close = () => { if (run && (!weak || run.rows <= 3)) runs.push(run); run = null; miss = 0; };
    for (let y = y0; y <= y1; y++){
      let n = 0, nbg = 0; for (let x = xa; x <= xb; x++){ const v = cl[y * W + x]; if ((v & 3) === k && (weak || (v & 4))) n++; else if (v & 8) nbg++; }
      if (n >= (weak ? 0.75 : 0.6) * cw){ if (!run) run = { k, t: y, b: y, rows: 0 }; run.b = y; run.rows++; miss = 0; }
      else if (run){ if (nbg >= 0.5 * cw || ++miss > G) close(); }
    }
    close();
  }
  const out = [];
  for (const r of runs){
    const cs = [], ws = [], step = Math.max(1, Math.floor((r.b - r.t + 1) / 12)); let longRows = 0, nr = 0;
    for (let y = r.t; y <= r.b; y += step){
      nr++;
      let [l, rr] = ext(y, r.k, w + 2, true);
      if (!(rr - l + 1 >= 0.5 * w && rr - l + 1 <= w + 2)) [l, rr] = ext(y, r.k, w + 2, false);
      if (rr >= l && rr - l + 1 <= w + 2){ cs.push((l + rr) / 2); ws.push(rr - l + 1); }
      if (r.rows <= 5){ const [L2, R2] = ext(y, r.k, 4 * w, false); if (R2 - L2 + 1 > 3 * w) longRows++; }
    }
    const bw = ws.length ? med(ws) : null; if (bw != null && bw < 0.5 * w) continue;
    if (r.rows <= 5 && longRows * 2 > nr) continue;
    const x = cs.length ? med(cs) : xc, [hi, lo] = wick(P, C, x, r.k, r.t, r.b, y0, y1, w);
    out.push({ k: r.k, t: r.t, b: r.b, rows: r.rows, x, bw, hi, lo, score: r.rows + 0.5 * Math.min((r.t - hi) + (lo - r.b), 6 * w) });
  }
  return out.sort((a, b) => b.score - a.score);
}
/* 거래량 창: 바닥이 창 아래 끝 8픽셀 안에 몰린 막대. 칸마다 바닥에서 위로 같은 색 줄을 센다.
   양옆 틈까지 칠해진 줄(거래량 평균선)은 높이에 넣지 않고 건너뛴다 */
function volRead(P, C, xs, w, s, pane, kinds){
  const { W } = P, cl = C.cl, G = Math.max(3, Math.round(P.H * 0.003)), c = Math.max(1, Math.floor(0.3 * w));
  const gap = s - w, fo = gap >= 1.5 ? Math.round(w / 2 + gap / 2) : 0;
  const bots = [];
  for (const xc of xs){ const xi = Math.round(xc); for (let y = pane[1]; y >= pane[0]; y--){ const v = cl[y * W + xi]; if (kinds.includes(v & 3) && (v & 4)){ bots.push(y); break; } } }
  const cnt = new Map(); for (const y of bots) cnt.set(y, (cnt.get(y) || 0) + 1);
  let base = null, bn = 0; for (const [y, n] of cnt){ const m = n + (cnt.get(y - 1) || 0) + (cnt.get(y + 1) || 0); if (m > bn){ bn = m; base = y; } }
  if (base == null || bn < Math.max(6, xs.length * 0.3) || pane[1] - base > 8) return null;
  const hs = xs.map(xc => {
    const xi = Math.round(xc), xa = xi - c, xb = xi + c, cw = xb - xa + 1; let top = null, miss = 0;
    for (let y = base + 1; y >= pane[0]; y--){
      let n = 0; for (let x = xa; x <= xb; x++){ const v = cl[y * W + x]; if (kinds.includes(v & 3)) n++; }
      const line = fo && xi - fo >= 0 && xi + fo < W && kinds.includes(cl[y * W + xi - fo] & 3) && kinds.includes(cl[y * W + xi + fo] & 3);
      if (n >= 0.6 * cw && !line){ top = y; miss = 0; } else if (top != null && ++miss > G) break; else if (top == null && y < base - 2) break;
    }
    return top == null ? 0 : base - top + 1;
  });
  const nzv = hs.filter(h => h > 0);
  if (nzv.length < xs.length * 0.4 || Math.max(...nzv) - Math.min(...nzv) < 3) return null;
  return { base, hs, pane };
}
/* 가격 격자선: 위아래 3줄보다 조금 밝고(어두운 화면)·어둡고(밝은 화면) 색이 거의 없는 픽셀이 줄의 30% 이상 → 같은 간격으로 3줄 이상 */
function gridRows(P, C, x0, x1, y0, y1){
  const { W, px } = P, L = (x, y) => { const j = (y * W + x) * 4; return (px[j] + px[j + 1] + px[j + 2]) / 3; }, sgn = C.dark ? 1 : -1, rows = [];
  for (let y = y0 + 3; y <= y1 - 3; y++){
    let n = 0, m = 0;
    for (let x = x0; x < x1; x += 3){ const j = (y * W + x) * 4, ch = Math.max(px[j], px[j + 1], px[j + 2]) - Math.min(px[j], px[j + 1], px[j + 2]);
      if (sgn * (L(x, y) - (L(x, y - 3) + L(x, y + 3)) / 2) > 4 && ch < 25) n++; m++; }
    if (m && n / m >= 0.3) rows.push(y);
  }
  const g = []; for (const y of rows){ const l = g[g.length - 1]; if (l && y - l[1] <= 2) l[1] = y; else g.push([y, y]); }
  const ys = g.map(([a, b]) => (a + b) / 2); if (ys.length < 3) return null;
  const d = []; for (let i = 1; i < ys.length; i++) d.push(ys[i] - ys[i - 1]);
  const sp = med(d.filter(v => v > 10)); if (!sp) return null;
  const keep = ys.filter((y, i) => ys.some((z, j) => { if (j === i) return false; const q = Math.abs(y - z) / sp; return Math.round(q) >= 1 && Math.abs(q - Math.round(q)) < 0.06; }));
  if (keep.length < 3) return null;
  const ks = keep.map(y => Math.round((y - keep[0]) / sp)), mk = avg(ks), my = avg(keep); let skk = 0, sky = 0;
  ks.forEach((k, i) => { skk += (k - mk) ** 2; sky += (k - mk) * (keep[i] - my); });
  const step = skk > 0 ? sky / skk : sp;
  return { ys: keep, step, y0: my - step * mk };
}
/* 그림 오른쪽 끝(가격 축 시작): 오른쪽 40% 안에서 '가격 창 높이의 80% 이상 이어진 세로선' 가운데 가장 오른쪽(화면 끝 30픽셀 제외) */
function plotRight(P, C, y0, y1){
  const { W, px } = P; let found = null;
  for (let x = Math.floor(W * 0.6); x < W - 30; x++){
    let n = 0, m = 0;
    for (let y = y0; y <= y1; y += 3){ const j = (y * W + x) * 4, jl = (y * W + x - 2) * 4, jr = (y * W + x + 2) * 4;
      const L = (px[j] + px[j + 1] + px[j + 2]) / 3, Ln = (px[jl] + px[jl + 1] + px[jl + 2] + px[jr] + px[jr + 1] + px[jr + 2]) / 6;
      if ((C.dark ? L - Ln : Ln - L) > 6) n++; m++; }
    if (m && n / m >= 0.8) found = x;
  }
  return found;
}
/* 가격 축 칸의 색 상자(현재가 표시): 폭 25픽셀 이상 진한 색 가로줄이 4줄 이상 */
function priceTags(P, C, xr, y0, y1){
  const { W } = P, cl = C.cl, out = [];
  for (const k of [1, 2, 3]){
    let run = null;
    for (let y = y0; y <= y1; y++){
      let n = 0; for (let x = xr + 2; x < W; x++){ const v = cl[y * W + x]; if ((v & 3) === k && (v & 4)) n++; }
      if (n >= 25){ if (!run) run = { k, t: y, b: y }; run.b = y; }
      else if (run){ if (run.b - run.t >= 3) out.push({ ...run, y: (run.t + run.b) / 2 }); run = null; }
    }
    if (run && run.b - run.t >= 3) out.push({ ...run, y: (run.t + run.b) / 2 });
  }
  return out;
}

/* ── 4. 차트 읽기 ── */
function readChart(P){
  const t0 = clock(), { W, H } = P, C = classify(P), seps = separators(P, C.bgL), panes = panesOf(seps, H), maxW = Math.max(8, W * 0.06);
  const ST = {}; for (const k of [1, 2, 3]) ST[k] = stacks(P, C, k, maxW);
  const candOf = ks => ks.flatMap(k => ST[k]).filter(c => c.h >= 3 && c.fill >= 0.6 && c.strong >= 0.4 && c.w >= 3);
  /* 색 규칙: 빨강 상승·파랑 하락(국내) vs 초록 상승·빨강 하락 — 봉 간격 격자에 더 많이 붙는 쪽 */
  const SC = [{ up: 1, dn: 2, name: "빨강 상승 · 파랑 하락" }, { up: 3, dn: 1, name: "초록 상승 · 빨강 하락" }].map(sc => {
    const cs = candOf([sc.up, sc.dn]), g = gridFit(cs, W); return { ...sc, cs, g, n: g ? cs.filter(c => c.h >= 4 && onGrid(c, g, 0.15)).length : 0 }; });
  const S = SC[0].n >= SC[1].n ? SC[0] : SC[1], g = S.g;
  if (!g || S.n < 8) return { fail: "차트에서 봉을 충분히 찾지 못했어요(같은 간격으로 늘어선 봉 8개 미만). 5분봉 차트 부분이 보이게 캡처해 주세요", ms: clock() - t0 };
  /* 가격 창 = 격자에 붙은 몸통 면적이 가장 큰 창 */
  const area = panes.map(([a, b]) => S.cs.filter(c => c.y0 >= a && c.y1 <= b && onGrid(c, g, 0.15)).reduce((s, c) => s + c.w * c.h, 0));
  const pane = panes[area.indexOf(Math.max(...area))], py0 = pane[0] + 2, py1 = pane[1] - 2;
  const onG = S.cs.filter(c => c.y0 >= pane[0] && c.y1 <= pane[1] && c.h >= 4 && onGrid(c, g, 0.15));
  if (onG.length < 6) return { fail: "가격 창에서 봉 몸통을 충분히 찾지 못했어요", ms: clock() - t0 };
  const w = med(onG.map(c => c.w));
  /* 칸 범위: 후보가 몰린 첫 칸 ~ 마지막 칸(동떨어진 글자 하나로 범위가 늘지 않게 — 앞뒤 10칸 안에 후보 3개 이상) */
  const ks = onG.map(c => Math.round((c.cx - g.x0) / g.s)).sort((a, b) => a - b), dense = k => ks.filter(z => Math.abs(z - k) <= 10).length >= 3;
  const kmin = ks.find(dense), kmax = ks.slice().reverse().find(dense);
  const slots = [];
  for (let k = kmin; k <= kmax; k++){ const xc = g.x0 + k * g.s; slots.push({ k, xc, cands: slotCands(P, C, xc, w, py0, py1, [S.up, S.dn]) }); }
  /* 1차: 점수 1등. 2차: 이웃(±6칸) 가운데값에서 멀리(봉 크기 중앙값의 6배+) 떨어진 1등은 이웃과 맞는 다른 후보로 바꾸거나 비운다(범례 글자·선 조각) */
  const pick = slots.map(z => z.cands[0] || null), mid = c => (c.hi + c.lo) / 2;
  const size = med(pick.filter(Boolean).map(c => c.lo - c.hi + 1)) || 10;
  const chosen = pick.map((c, i) => {
    if (!c) return null;
    const nb = []; for (let j = Math.max(0, i - 6); j <= Math.min(pick.length - 1, i + 6); j++) if (j !== i && pick[j]) nb.push(mid(pick[j]));
    const m0 = med(nb); if (m0 == null || Math.abs(mid(c) - m0) <= 6 * size) return c;
    return slots[i].cands.find(z => Math.abs(mid(z) - m0) <= 6 * size) || null;
  });
  const bars = chosen.map(c => c ? { up: c.k === S.up, yh: c.hi, yl: c.lo, yt: c.t, yb: c.b, x: c.x, bw: c.bw, sc: c.score, weak: c.score < 6 } : null);
  /* 거래량 창 */
  const xs = slots.map((z, i) => bars[i] ? bars[i].x : z.xc);
  let vol = null; for (const pn of panes){ if (pn === pane) continue; const V = volRead(P, C, xs, w, g.s, pn, [S.up, S.dn]); if (V && (!vol || V.hs.filter(Boolean).length > vol.hs.filter(Boolean).length)) vol = V; }
  if (vol) bars.forEach((b, i) => { if (b) b.vh = vol.hs[i] || 0; });
  const pr = plotRight(P, C, pane[0], pane[1]), lastX = Math.max(...bars.filter(Boolean).map(b => b.x));
  const grid = gridRows(P, C, Math.round(W * 0.02), pr && pr > lastX ? pr : Math.round(W * 0.98), pane[0], pane[1]);
  const tags = priceTags(P, C, Math.max(pr && pr > lastX ? pr : 0, Math.round(lastX + 2 * g.s)), pane[0], pane[1]);
  return { bars, scheme: S.name, spacing: g.s, bodyW: w, gridR: g.R, pane, panes: panes.length, seps: seps.length, vol: !!vol, volPane: vol ? vol.pane : null,
    grid, plotRight: pr, tags, W, H, dark: C.dark, nSlots: bars.length, nBars: bars.filter(Boolean).length, nWeak: bars.filter(b => b && b.weak).length, ms: clock() - t0 };
}

/* ── 4-2. 숫자 판독(OCR · 2026-12-21 원호스트 지시 ②) ──
   가격축 숫자 · 가격 축 색 상자(현재가 표시) · 헤더 현재가 · 시간축 글자를 이 기기 안에서 읽는다(외부 OCR·네트워크·파일 없음).
   숫자 견본은 이 브라우저 글꼴로 그 자리에서 그려 모양을 비교하고, 읽은 숫자는 스스로 검산한다 — 검산을 통과한 것만 '확인'으로 쓴다.
    · 가격축: 3개 이상 · 간격이 둥근 값(1·2·2.5·5×10ⁿ)의 정수배 · 세로 위치와 일직선(오차 간격의 8% 이하) · 위로 갈수록 큰 값
    · 시간축: HH:MM 2개 이상 · 봉 간격 1칸 = 5분(±12%)
    · 색 상자·헤더: 가격축이 확인되면 그 축 위치·범위와 맞아야 함. 헤더 = 색 상자와 같은 값이면 '두 곳 일치'
   읽지 못하거나 검산에 걸린 숫자는 만들지 않고 '미확인'으로 둔다. */
const OCR_FONTS = ["system-ui, -apple-system, sans-serif", "Roboto, 'Noto Sans', sans-serif", "'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif", "Arial, Helvetica, sans-serif", "'DejaVu Sans', Verdana, sans-serif"];
const OG = 16;   // 견본 칸 크기(16×16)
const OTPL = new Map();   // 글자 높이별 숫자 견본(작은 글자는 그 크기로 그려야 번진 모양까지 맞는다)
function mkCv(w, h){ return typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h }); }
function oNorm(ink, w, x0, y0, x1, y1){   // 글자 상자 → OG×OG (높이를 채우고 가로는 비율대로 가운데) 영역 평균 농도
  const gh = y1 - y0 + 1, gw = x1 - x0 + 1, sc = OG / gh, tw = Math.max(1, Math.min(OG, gw * sc)), ox = (OG - tw) / 2, v = new Float32Array(OG * OG);
  let mx = 0; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) mx = Math.max(mx, ink[y * w + x]);
  if (!mx) return v;
  for (let j = 0; j < OG; j++){
    const sy0 = y0 + j / sc, sy1 = y0 + (j + 1) / sc;
    for (let i = 0; i < OG; i++){
      const sx0 = x0 + (i - ox) / (tw / gw), sx1 = x0 + (i + 1 - ox) / (tw / gw);
      if (sx1 <= x0 || sx0 >= x1 + 1) continue;
      let s = 0, n = 0;
      for (let y = Math.floor(sy0); y < Math.ceil(sy1); y++) for (let x = Math.max(x0, Math.floor(sx0)); x < Math.min(x1 + 1, Math.ceil(sx1)); x++){ s += ink[y * w + x]; n++; }
      v[j * OG + i] = n ? s / n / mx : 0;
    }
  }
  return v;
}
/* 정규화 상관(평균 빼고 크기 나눔) — 글자 굵기·번짐·명암이 달라도 모양만 비교 */
function oZ(o){ const v = o.v, n = v.length; let m = 0; for (let i = 0; i < n; i++) m += v[i]; m /= n; let s = 0; for (let i = 0; i < n; i++){ const e = v[i] - m; s += e * e; } s = Math.sqrt(s) || 1; const z = new Float32Array(n); for (let i = 0; i < n; i++) z[i] = (v[i] - m) / s; o.z = z; return o; }
const O_MINC = 0.72;   // 받아들이는 최소 상관(0~1)
function oBox(ink, w, h, th){ let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink[y * w + x] >= th){ if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 < 0 ? null : { x0, y0, x1, y1 }; }
function oTpl(hpx){
  const key = hpx == null || hpx >= 24 ? 0 : Math.max(6, Math.round(hpx));
  if (OTPL.has(key)) return OTPL.get(key);
  const big = key === 0, fpx = big ? 52 : key / 0.72, S = big ? 72 : Math.ceil(fpx * 2) + 4, cv = mkCv(S, S), g = cv.getContext("2d", { willReadFrequently: true }), out = [];
  if (!g){ OTPL.set(key, out); return out; }
  for (const f of OCR_FONTS) for (const wt of [400, 700]) for (const dx of big ? [0] : [0, 0.5]) for (const ch of "0123456789"){
    g.fillStyle = "#000"; g.fillRect(0, 0, S, S); g.fillStyle = "#fff"; g.font = `${wt} ${fpx.toFixed(2)}px ${f}`; g.textBaseline = "alphabetic"; g.fillText(ch, (big ? 12 : 2) + dx, big ? 60 : Math.round(fpx) + 2);
    const d = g.getImageData(0, 0, S, S).data, ink = new Float32Array(S * S); for (let i = 0; i < S * S; i++) ink[i] = d[i * 4] / 255;
    const b = oBox(ink, S, S, 0.4); if (!b) continue;
    out.push(oZ({ ch, v: oNorm(ink, S, b.x0, b.y0, b.x1, b.y1), ar: (b.x1 - b.x0 + 1) / (b.y1 - b.y0 + 1) }));
  }
  OTPL.set(key, out); return out;
}
/* 사각 영역 → 글자 줄(배경 = 휘도 중앙값 · 글자 = 배경과 다른 소수 픽셀)
   두 번 나눈다: ① 낮은 문턱으로 줄 위치만 찾고 ② 줄마다 그 줄의 가장 진한 글자 기준 문턱으로 다시 나눈다
   — 밝은 가격표 글자와 흐린 회색 눈금 글자가 한 영역에 있어도 흐린 글자가 잘려 나가지 않게(작은 캡처 시험에서 발견) */
function oComps(M, w, h, bx0, by0, bx1, by1){
  const lab = new Int32Array(w * h), comps = [], st = [];
  for (let yy = by0; yy <= by1; yy++) for (let xx = bx0; xx <= bx1; xx++){
    const s = yy * w + xx; if (!M[s] || lab[s]) continue;
    const c = { x0: w, y0: h, x1: -1, y1: -1, n: 0 }; lab[s] = comps.length + 1; st.push(s);
    while (st.length){ const q = st.pop(), qx = q % w, qy = (q - qx) / w; c.n++; if (qx < c.x0) c.x0 = qx; if (qx > c.x1) c.x1 = qx; if (qy < c.y0) c.y0 = qy; if (qy > c.y1) c.y1 = qy;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++){ const nx = qx + dx, ny = qy + dy; if (nx < bx0 || ny < by0 || nx > bx1 || ny > by1) continue; const r = ny * w + nx; if (M[r] && !lab[r]){ lab[r] = lab[s]; st.push(r); } } }
    comps.push(c);
  }
  return comps;
}
function oGroup(cs){   // 세로 가운데가 가까운 성분끼리 한 줄(쉼표는 글자 아래쪽에 붙어 가운데가 0.5배보다 멀어 0.75배까지)
  cs.sort((a, b) => a.x0 - b.x0);
  const lines = [];
  for (const c of cs){ const ch = c.y1 - c.y0 + 1, cy = (c.y0 + c.y1) / 2;
    let L0 = null; for (const ln of lines){ if (Math.abs(cy - ln.cy) <= 0.75 * Math.max(ch, ln.h) && c.x0 - ln.x1 <= 3 * ln.h){ L0 = ln; break; } }
    if (!L0){ L0 = { cs: [], cy, h: ch, x1: c.x1 }; lines.push(L0); }
    L0.cs.push(c); L0.x1 = Math.max(L0.x1, c.x1); if (ch > L0.h){ L0.h = ch; L0.cy = cy; } }
  return lines;
}
function oLines(P, x0, y0, x1, y1){
  const { W, H, px } = P; x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0)); x1 = Math.min(W - 1, Math.round(x1)); y1 = Math.min(H - 1, Math.round(y1));
  const w = x1 - x0 + 1, h = y1 - y0 + 1; if (w < 6 || h < 6) return [];
  const L = new Float32Array(w * h), hist = new Uint32Array(256);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){ const j = ((y0 + y) * W + x0 + x) * 4, v = 0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2]; L[y * w + x] = v; hist[v | 0]++; }
  let acc = 0, bg = 0; for (let i = 0; i < 256; i++){ acc += hist[i]; if (acc >= L.length / 2){ bg = i; break; } }
  let mx = 0; const ink = new Float32Array(w * h); for (let i = 0; i < L.length; i++){ const c = Math.abs(L[i] - bg); ink[i] = c; if (c > mx) mx = c; }
  if (mx < 30) return [];
  const sizeOK = c => c.n >= 2 && (c.y1 - c.y0) < Math.max(12, h * 0.5) && (c.x1 - c.x0) < Math.max(12, w * 0.4) && (c.y1 - c.y0) <= 160;
  /* ① 줄 찾기 */
  const M1 = new Uint8Array(w * h), th1 = Math.max(16, 0.12 * mx); for (let i = 0; i < ink.length; i++) if (ink[i] >= th1) M1[i] = 1;
  const lines1 = oGroup(oComps(M1, w, h, 0, 0, w - 1, h - 1).filter(sizeOK));
  const out = [], M = new Uint8Array(w * h);
  for (const l1 of lines1){
    /* ② 그 줄만 다시: 문턱 = 줄 안 가장 진한 글자의 40% */
    const bx0 = Math.max(0, Math.min(...l1.cs.map(c => c.x0)) - 1), bx1 = Math.min(w - 1, Math.max(...l1.cs.map(c => c.x1)) + 1), by0 = Math.max(0, Math.min(...l1.cs.map(c => c.y0)) - 1), by1 = Math.min(h - 1, Math.max(...l1.cs.map(c => c.y1)) + 1);
    let lm = 0; for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) lm = Math.max(lm, ink[y * w + x]);
    const th = Math.max(16, 0.4 * lm); for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++){ const i = y * w + x; M[i] = ink[i] >= th ? 1 : 0; }
    for (const ln of oGroup(oComps(M, w, h, bx0, by0, bx1, by1).filter(c => c.n >= 2))){
      const r = oRead(ln, ink, w); if (r) out.push({ ...r, xs: r.xs.map(x => x + x0), y: y0 + r.y, x0: x0 + r.x0, x1: x0 + r.x1 });
    }
  }
  return out.sort((a, b) => a.y - b.y || a.x0 - b.x0);
}
/* 한 줄 → 글자열 */
function oRead(ln, ink, w){
  const gs = [];   // 글자 = 가로로 겹치는 성분 합치기(콜론의 두 점, 한글 자모 등)
  for (const c of ln.cs){ const g = gs[gs.length - 1];
    if (g && Math.min(g.x1, c.x1) - Math.max(g.x0, c.x0) >= 0.5 * Math.min(g.x1 - g.x0 + 1, c.x1 - c.x0 + 1)){ g.x0 = Math.min(g.x0, c.x0); g.x1 = Math.max(g.x1, c.x1); g.y0 = Math.min(g.y0, c.y0); g.y1 = Math.max(g.y1, c.y1); g.parts.push(c); }
    else gs.push({ x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1, parts: [c] }); }
  const tall = gs.filter(g => g.parts.length === 1 && g.y1 - g.y0 + 1 >= 0.6 * ln.h);
  if (!tall.length) return null;
  const Hl = med(tall.map(g => g.y1 - g.y0 + 1)), base = med(tall.map(g => g.y1)), top = med(tall.map(g => g.y0));
  if (Hl < 6) return null;
  const T = oTpl(Hl), yy0 = Math.round(top), yy1 = Math.round(base);
  /* 숫자 하나 판독(세로 범위는 줄의 글자 높이로 통일 — 작은 글자에서 흐린 가장자리가 잘려 모양이 달라지는 것을 막는다) */
  const cls = (gx0, gx1, gy0, gy1) => {
    const a0 = Math.min(gy0, yy0), a1 = Math.max(gy1, yy1), q = oZ({ v: oNorm(ink, w, gx0, a0, gx1, a1) }), ar = (gx1 - gx0 + 1) / (a1 - a0 + 1); let best = null;
    for (const t of T){ let c = 0; for (let k = 0; k < q.z.length; k++) c += q.z[k] * t.z[k]; c -= 0.5 * (ar - t.ar) * (ar - t.ar); if (!best || c > best.c) best = { ch: t.ch, c }; }
    return best && best.c >= O_MINC ? best : null;
  };
  let s = "", xs = [], prev = null;
  for (const g of gs){
    const gh = g.y1 - g.y0 + 1, gw = g.x1 - g.x0 + 1;
    if (prev && g.x0 - prev.x1 > 0.55 * Hl){ s += " "; xs.push((prev.x1 + g.x0) / 2); }
    let chs = null;
    if (g.parts.length === 2 && g.parts.every(p => p.y1 - p.y0 + 1 <= 0.4 * Hl) && g.y0 >= top - 2 && g.y1 <= base + 2) chs = [":"];
    else if (gh <= 0.45 * Hl && gw <= 0.5 * Hl && g.y1 >= base - 0.25 * Hl) chs = [g.y1 > base + 0.06 * Hl || gh > 1.4 * gw ? "," : "."];
    else if (gh <= 0.3 * Hl && gw >= 0.4 * Hl && Math.abs((g.y0 + g.y1) / 2 - (top + base) / 2) <= 0.25 * Hl) chs = ["-"];
    else if (gh >= 0.7 * Hl && g.parts.length === 1){
      const one = gw / gh <= 0.95 ? cls(g.x0, g.x1, g.y0, g.y1) : null;
      if (one) chs = [one.ch];
      else if (gw / Hl >= 0.9 && gw / Hl <= 3.2){
        /* 붙어 버린 숫자(작은 글자 '00' 등): 세로 잉크 합이 가장 얇은 곳에서 n등분해 각각 읽고, 모두 읽힐 때만 쓴다 */
        const n = Math.max(2, Math.min(4, Math.round(gw / (0.62 * Hl)))), col = []; for (let x = g.x0; x <= g.x1; x++){ let sm = 0; for (let y = g.y0; y <= g.y1; y++) sm += ink[y * w + x]; col.push(sm); }
        const cuts = [g.x0]; let okSplit = true;
        for (let k = 1; k < n; k++){ const c0 = g.x0 + Math.round(k * gw / n), r = Math.max(1, Math.round(0.25 * gw / n)); let bx = c0; for (let x = c0 - r; x <= c0 + r; x++) if (x > cuts[cuts.length - 1] + 1 && x < g.x1 - 1 && col[x - g.x0] < col[bx - g.x0]) bx = x; if (bx <= cuts[cuts.length - 1] + 1){ okSplit = false; break; } cuts.push(bx); }
        cuts.push(g.x1 + 1);
        const rd = okSplit ? cuts.slice(0, -1).map((cx, k) => cls(cx, cuts[k + 1] - 1, g.y0, g.y1)) : [];
        if (okSplit && rd.every(Boolean)) chs = rd.map(z => z.ch);
      }
    }
    if (!chs) chs = ["?"];
    chs.forEach((ch, k) => { s += ch; xs.push(g.x0 + (k + 0.5) * gw / chs.length); });
    prev = g;
  }
  return { s, xs, y: (top + base) / 2, h: Hl, x0: gs[0].x0, x1: gs[gs.length - 1].x1 };
}
/* 줄 → 숫자·시각 토큰 */
function oTokens(ln){
  const out = [], re = /\d{1,2}:\d{2}|\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g; let m;
  while ((m = re.exec(ln.s))){
    const a = m.index, b = a + m[0].length - 1, x = (ln.xs[a] + ln.xs[b]) / 2, nx = ln.s[b + 1];
    if (/:/.test(m[0])){ const [hh, mm] = m[0].split(":").map(Number); if (hh < 24 && mm < 60) out.push({ k: "time", m: hh * 60 + mm, txt: m[0], x, y: ln.y, h: ln.h }); }
    else out.push({ k: "num", v: +m[0].replace(/,/g, ""), txt: m[0], comma: m[0].includes(","), x, y: ln.y, h: ln.h, next: nx || "" });
  }
  return out;
}
const niceUnit = d => { if (!(d > 0)) return null; const e = Math.pow(10, Math.floor(Math.log10(d))); for (const k of [1, 2, 2.5, 5, 10]) if (Math.abs(d / (k * e) - 1) <= 0.001) return k * e; return null; };
function oAxis(lab){
  /* 같은 값은 하나만(가장 왼쪽 정렬 줄) · 3개 이상 · 간격 = 둥근 값의 정수배 · 직선 */
  const L = []; for (const z of lab) if (!L.some(q => q.v === z.v)) L.push(z);
  const tryFit = S => {
    if (S.length < 3) return null;
    const s = S.slice().sort((a, b) => a.y - b.y); if (s.some((z, i) => i && z.v >= s[i - 1].v)) return null;
    const diffs = s.slice(1).map((z, i) => s[i].v - z.v), unit = niceUnit(Math.min(...diffs)); if (!unit) return null;
    if (diffs.some(d => Math.abs(d / unit - Math.round(d / unit)) > 1e-6)) return null;
    const n = s.length, my = avg(s.map(z => z.y)), mv = avg(s.map(z => z.v));
    let sxy = 0, sxx = 0; for (const z of s){ sxy += (z.y - my) * (z.v - mv); sxx += (z.y - my) * (z.y - my); }
    const b = sxy / sxx, a = mv - b * my; if (!(b < 0)) return null;
    const res = Math.max(...s.map(z => Math.abs(a + b * z.y - z.v)));
    if (res > 0.08 * unit) return null;
    return { ok: true, a, b, unit, res, labels: s, lo: s[n - 1].v, hi: s[0].v, mid: (s[0].v + s[n - 1].v) / 2, px: Math.abs(b) };
  };
  let F = tryFit(L), drop = null;
  if (!F && L.length >= 4) for (let i = 0; i < L.length && !F; i++){ F = tryFit(L.filter((_, j) => j !== i)); if (F) drop = L[i]; }
  return F ? { ...F, drop } : { ok: false, labels: L, why: L.length < 3 ? `가격축 숫자 ${L.length}개만 읽음(3개 필요)` : "가격축 숫자 간격·위치가 맞지 않아 쓰지 않음" };
}
function ocrScene(P, R){
  const t0 = clock(), out = { ms: 0 };
  try {
    if (!oTpl().length) return { ...out, off: "글자 견본을 그릴 수 없는 브라우저" };
    const { W, H } = P, xr = R.plotRight && R.plotRight > Math.max(...R.bars.filter(Boolean).map(b => b.x)) ? R.plotRight : Math.round(Math.max(...R.bars.filter(Boolean).map(b => b.x)) + 2 * R.spacing);
    const [py0, py1] = R.pane;
    /* ① 가격축 — 색 상자 줄은 빼고 */
    const inTag = y => R.tags.some(g => y >= g.t - 4 && y <= g.b + 4);
    const axL = oLines(P, xr + 1, py0, W - 1, py1).filter(l => !inTag(l.y));
    const axT = axL.flatMap(oTokens).filter(z => z.k === "num" && (z.comma || z.v >= 1) && !/[%]/.test(z.next));
    out.axis = oAxis(axT); out.axRaw = axL.map(l => l.s).slice(0, 12);
    /* 격자선 보정: 눈금 글자 가운데는 선에서 1~2픽셀 어긋난다 → 가장 가까운 가격 격자선(±0.3칸)으로 옮겨 다시 맞춘다(실제 캡처 정답 대조: 평균 0.62→0.54틱) */
    if (out.axis.ok && R.grid && R.grid.ys && R.grid.ys.length >= 3){
      const st = R.grid.step || 50, sn = out.axis.labels.map(z => { const g = R.grid.ys.slice().sort((a, b) => Math.abs(a - z.y) - Math.abs(b - z.y))[0]; return { ...z, y: g, y0: z.y, ok: Math.abs(g - z.y) <= 0.3 * st }; });
      const G = sn.every(z => z.ok) ? oAxis(sn) : null;
      if (G && G.ok && G.labels.length === out.axis.labels.length) out.axis = { ...G, drop: out.axis.drop, snap: true };
    }
    const AX = out.axis.ok ? out.axis : null, pAt = y => AX.a + AX.b * y;
    /* ② 색 상자(현재가 등) */
    out.tags = R.tags.map(g => { const L2 = oLines(P, xr + 1, g.t - 3, W - 1, g.b + 3), z = L2.flatMap(oTokens).filter(q => q.k === "num").sort((a, b) => b.txt.length - a.txt.length)[0];
      if (!z) return { y: g.y, k: g.k, v: null, raw: L2.map(l => l.s).join("|") };
      const dv = AX ? Math.abs(z.v - pAt(g.y)) : null, tol = AX ? Math.max(AX.px * (g.b - g.t + 8), AX.unit * 0.05) : null;
      return { y: g.y, k: g.k, v: z.v, txt: z.txt, dv, ok: AX ? dv <= tol : null, raw: L2.map(l => l.s).join("|") }; });
    /* ③ 헤더 현재가: 가격 창 위쪽에서 쉼표가 있는 가장 큰 숫자 */
    const hdL = oLines(P, 0, 0, W - 1, py0 - 1), hdT = hdL.flatMap(oTokens);
    const inRange = v => !AX || (v >= AX.lo - 3 * AX.unit && v <= AX.hi + 3 * AX.unit);
    const hc = hdT.filter(z => z.k === "num" && z.comma && z.v >= 100 && inRange(z.v)).sort((a, b) => b.h - a.h);
    out.head = hc.length ? { v: hc[0].v, txt: hc[0].txt, h: hc[0].h, y: hc[0].y } : null;
    const ck = hdT.filter(z => z.k === "time" && z.y <= H * 0.05).sort((a, b) => a.x - b.x)[0];
    out.clock = ck ? { m: ck.m, txt: ck.txt } : null;
    /* ④ 시간축: 가격 창 아래에서 HH:MM이 가장 많은 줄 */
    /* 눈금 글자는 서로 멀어 줄이 따로 잡힌다 → 같은 높이(글자 높이 절반 이내)의 토큰을 한 줄로 모은다 */
    const rows = [];
    for (const z of oLines(P, 0, py1 + 1, W - 1, H - 1).flatMap(oTokens)){ const r = rows.find(q => Math.abs(q.y - z.y) <= 0.5 * Math.max(q.h, z.h)); if (r) r.T.push(z); else rows.push({ y: z.y, h: z.h, T: [z] }); }
    const nT = r => r.T.filter(q => q.k === "time").length, tmL = rows.filter(r => nT(r) >= 1).sort((a, b) => nT(b) - nT(a));
    if (tmL.length){
      const T = tmL[0].T.sort((a, b) => a.x - b.x), lastMark = T.map((z, i) => z.k === "num" && !z.comma && z.v >= 1 && z.v <= 31 ? i : -1).filter(i => i >= 0).pop();
      const seg = T.slice(lastMark == null ? 0 : lastMark + 1).filter(z => z.k === "time");
      const all = T.map(z => z.k === "time" ? z.txt : `[${z.txt}]`);
      if (seg.length >= 2 && seg.every((z, i) => !i || z.m > seg[i - 1].m)){
        const mx = avg(seg.map(z => z.x)), mm = avg(seg.map(z => z.m)); let sxy = 0, sxx = 0; for (const z of seg){ sxy += (z.x - mx) * (z.m - mm); sxx += (z.x - mx) * (z.x - mx); }
        const b = sxy / sxx, a = mm - b * mx, perBar = b * R.spacing;
        const lb = R.bars.filter(Boolean).slice(-1)[0], lastM = lb ? Math.round((a + b * lb.x) / 5) * 5 : null;
        out.time = { ok: Math.abs(perBar - 5) <= 0.6, labels: all, perBar, a, b, lastM, day: lastMark != null ? T[lastMark].v : null };
      } else out.time = { ok: false, labels: all, why: "시간 눈금이 2개 미만이거나 순서가 맞지 않아요" };
    } else out.time = { ok: false, labels: [], why: "시간축 글자를 찾지 못했어요" };
  } catch (e){ out.err = String(e && e.message || e).slice(0, 120); }
  out.ms = Math.round(clock() - t0);
  return out;
}

/* ── 5. 지연 시세와 맞추기(정렬 + 가격 축) ──
   정렬 s마다(캡처 k번째 칸 = 지연 시세 k+s번째 봉) 연속 6쌍 창으로 축을 맞춰 보고, 그 축으로 '연속해서 맞는 쌍'이 가장 긴 구간을 찾는다.
   캡처 앞쪽의 시간외·다른 날 봉, 몇 칸의 판독 실수는 구간 밖으로 밀려난다. 쌍 하나의 오차 = 고가·저가·몸통 위·아래 4점 중 가장 큰 차이. */
function lsq(Pp, Q){
  const n = Q.length; if (n < 2) return null;
  const mq = avg(Q), mp = avg(Pp); let sqq = 0, sqp = 0;
  for (let i = 0; i < n; i++){ sqq += (Q[i] - mq) ** 2; sqp += (Q[i] - mq) * (Pp[i] - mp); }
  if (!(sqq > 0)) return null; const b = sqp / sqq; return { a: mp - b * mq, b };
}
const pts = (x, y) => [[y.h, x.yh], [y.l, x.yl], [Math.max(y.o, y.c), x.yt], [Math.min(y.o, y.c), x.yb]];
function fitPairs(X, Y, pairs){ const Pp = [], Q = []; for (const [k, j] of pairs) for (const [p, q] of pts(X[k], Y[j])){ Pp.push(p); Q.push(q); } return lsq(Pp, Q); }
function pairErr(F, x, y){
  const top = Math.max(y.o, y.c), bot = Math.min(y.o, y.c);
  return Math.max(Math.abs(y.h - F.a - F.b * x.yh), Math.abs(y.l - F.a - F.b * x.yl), Math.abs(top - F.a - F.b * x.yt), Math.abs(bot - F.a - F.b * x.yb));
}
function fit(t, X, Y){
  const N = X.length, M = Y.length, out = [];
  const tk = tickOf(t, med(Y.slice(-30).map(b => b.c)) || 1), rngAll = med(Y.slice(-80).map(b => b.h - b.l)) || tk;
  const thr = Math.max(1.5 * tk, 0.35 * rngAll), WIN = 6;
  for (let s = -(N - 1); s <= M - 1; s++){
    const pairs = []; for (let k = 0; k < N; k++){ const j = k + s; if (j >= 0 && j < M && X[k]) pairs.push([k, j]); }
    if (pairs.length < B_MIN) continue;
    let best = null;
    const nw = Math.max(1, pairs.length - WIN + 1), starts = [];
    for (let w0 = 0; w0 < nw; w0 += 2) starts.push(w0); if (starts[starts.length - 1] !== nw - 1) starts.push(nw - 1);   // 맨 끝 창은 꼭 본다(겹친 봉이 끝에만 몇 개일 때)
    for (const w0 of starts){
      const F = fitPairs(X, Y, pairs.slice(w0, w0 + WIN)); if (!F || !(F.b < 0)) continue;
      /* 연속 구간: 맞는 쌍은 잇고, 틀린 쌍 1개까지는 건너뛴다(2개 연속이면 끊김) */
      let cur = [], miss = 0, blk = [];
      for (const p of pairs){
        const yb = Y[p[1]], colorOK = Math.abs(yb.c - yb.o) < 2 * tk || (yb.c > yb.o) === X[p[0]].up;   // 2틱 이상 움직인 봉은 색도 맞아야 한다
        if (colorOK && pairErr(F, X[p[0]], yb) <= thr){ cur.push(p); miss = 0; }
        else if (cur.length && ++miss < 2) continue;
        else { if (cur.length > blk.length) blk = cur; cur = []; miss = 0; }
      }
      if (cur.length > blk.length) blk = cur;
      if (!best || blk.length > best.length) best = blk;
    }
    if (!best || best.length < B_MIN) continue;
    /* 구간 안 쌍으로 다시 맞추고 한 번 더 걸러 낸다 */
    let blk = best, F = fitPairs(X, Y, blk);
    if (!F || !(F.b < 0)) continue;
    const blk2 = blk.filter(p => pairErr(F, X[p[0]], Y[p[1]]) <= thr); if (blk2.length >= B_MIN && blk2.length < blk.length){ blk = blk2; F = fitPairs(X, Y, blk); }
    let se = 0, n = 0; for (const [k, j] of blk) for (const [p, q] of pts(X[k], Y[j])){ se += (p - (F.a + F.b * q)) ** 2; n++; }
    const rms = Math.sqrt(se / n), rng = med(blk.map(([, j]) => Y[j].h - Y[j].l)) || 0;
    let dn = 0, dk = 0; for (const [k, j] of blk){ const b = Y[j]; if (Math.abs(b.c - b.o) < 2 * tickOf(t, b.c)) continue; dn++; if ((b.c > b.o) === X[k].up) dk++; }
    out.push({ s, a: F.a, b: F.b, rms, err: rng > 0 ? rms / rng : Infinity, dir: dn >= 5 ? dk / dn : null, n: blk.length, pairs: blk, k0: blk[0][0], k1: blk[blk.length - 1][0], thr, tk });
  }
  out.sort((x, y) => y.n - x.n || x.err - y.err);
  return out;
}
/* 가격 격자선 간격 × 1픽셀 가격 ≈ 둥근 값(1·2·2.5·5 × 10ⁿ)이면 축을 그 값에 맞춘다. 맞춘 축의 오차가 15% 넘게 나빠지면 쓰지 않는다 */
function snapAxis(F, grid, X, Y){
  if (!grid || !F) return null;
  const stepP = grid.step * Math.abs(F.b), e = Math.pow(10, Math.floor(Math.log10(stepP)));
  let nice = null; for (const m of [1, 2, 2.5, 5, 10]) if (Math.abs(stepP / (m * e) - 1) <= 0.05) nice = m * e;
  if (!nice) return null;
  const b = -nice / grid.step, M0 = Math.round((F.a + F.b * grid.y0) / nice) * nice, a = M0 - b * grid.y0;
  let se = 0, n = 0; for (const [k, j] of F.pairs) for (const [p, q] of pts(X[k], Y[j])){ se += (p - (a + b * q)) ** 2; n++; }
  const rms = Math.sqrt(se / n);
  return rms <= F.rms * 1.15 ? { a, b, rms, nice, lines: grid.ys.length } : null;
}

/* ── 6. 화면 설명용 지표(판정에 쓰지 않음) ── 가격이 없는 C단계는 '세로 위치'(위가 큼)로 계산 — RSI·스토캐스틱은 축 배율과 무관 */
function emaArr(v, n){ const k = 2 / (n + 1), o = []; let e = null; for (const x of v){ e = e == null ? x : e + k * (x - e); o.push(e); } return o; }
function rsi14(c){ if (c.length < 15) return null; let g = 0, l = 0;
  for (let i = 1; i <= 14; i++){ const d = c[i] - c[i - 1]; if (d > 0) g += d; else l -= d; } g /= 14; l /= 14;
  for (let i = 15; i < c.length; i++){ const d = c[i] - c[i - 1]; g = (g * 13 + Math.max(0, d)) / 14; l = (l * 13 + Math.max(0, -d)) / 14; }
  return l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l); }
function stoch(B, n, dN){ if (B.length < n + dN) return null; const K = [];
  for (let i = n - 1; i < B.length; i++){ let hh = -Infinity, ll = Infinity; for (let j = i - n + 1; j <= i; j++){ hh = Math.max(hh, B[j].h); ll = Math.min(ll, B[j].l); } K.push(hh > ll ? (B[i].c - ll) / (hh - ll) * 100 : 50); }
  return { k: K[K.length - 1], d: avg(K.slice(-dN)) }; }
function macd(c){ if (c.length < 35) return null; const a = emaArr(c, 12), b = emaArr(c, 26), m = a.map((x, i) => x - b[i]), s = emaArr(m.slice(25), 9), L = m.length - 1;
  return { m: m[L], s: s[s.length - 1], h: m[L] - s[s.length - 1], hp: m[L - 1] - s[s.length - 2] }; }

/* 흐름 해설: B = 시간순 봉 [{o,h,l,c,v?}] (가격 또는 '위로 갈수록 큰' 세로 위치) */
function qual(B, priced, Hist){   // Hist = 지표 계산용 더 긴 봉(없으면 B) — EMA·MACD는 앞 구간이 짧으면 값이 크게 달라진다
  const n = B.length; if (n < 8) return null;
  const u = med(B.slice(-40).map(b => b.h - b.l).filter(x => x > 0)) || 1, C = B.map(b => b.c), last = B[n - 1];
  /* 지금 상태: 최근 12봉 종가 기울기(봉 크기 기준) */
  const R = B.slice(-12), xm = (R.length - 1) / 2, ym = avg(R.map(b => b.c)); let sxx = 0, sxy = 0;
  R.forEach((b, i) => { sxx += (i - xm) ** 2; sxy += (i - xm) * (b.c - ym); });
  const z = sxx ? (sxy / sxx) * R.length / u : 0, trend = z > 1.2 ? "up" : z < -1.2 ? "down" : "flat";
  /* 큰 흐름: 최근 최대 60봉의 고점·저점 순서와 되돌림 */
  const Wn = B.slice(-60), off = n - Wn.length; let ip = 0, it = 0;
  Wn.forEach((b, i) => { if (b.h >= Wn[ip].h) ip = i; if (b.l <= Wn[it].l) it = i; });
  const Hh = Wn[ip].h, Ll = Wn[it].l, span = Hh - Ll; let phase = "range", pct = null, fast = false;
  if (span >= 4 * u){
    if (ip > it){ pct = (Hh - last.c) / span; fast = ip - it <= 12; phase = pct <= 0.2 ? "upHigh" : pct <= 0.7 ? "pullback" : "upGiveback"; }
    else { pct = (last.c - Ll) / span; fast = it - ip <= 12; phase = pct <= 0.2 ? "downLow" : pct <= 0.7 ? "rebound" : "downRecover"; }
  }
  /* 지지·저항: 최근 48봉의 꺾인 저점·고점(양옆 2봉보다 낮고/높고) + 범위 고·저 */
  const S = B.slice(-48), so = n - S.length, lows = [], highs = [];
  for (let i = 2; i < S.length - 2; i++){
    if (S[i].l <= Math.min(S[i - 1].l, S[i - 2].l, S[i + 1].l, S[i + 2].l)) lows.push({ p: S[i].l, i: so + i });
    if (S[i].h >= Math.max(S[i - 1].h, S[i - 2].h, S[i + 1].h, S[i + 2].h)) highs.push({ p: S[i].h, i: so + i });
  }
  lows.push({ p: Ll, i: off + it }); highs.push({ p: Hh, i: off + ip });
  const sup = lows.filter(x => x.p < last.c - 0.1 * u).sort((a, b) => b.p - a.p)[0] || null;
  const res = highs.filter(x => x.p > last.c + 0.1 * u).sort((a, b) => a.p - b.p)[0] || null;
  /* 거래량(있을 때만): 최근 3봉 평균 ÷ 그 앞 20봉 평균 · 최근 12봉 상승 봉과 하락 봉의 평균 거래량 */
  const V = B.map(b => b.v), hasV = n >= 23 && V.slice(-23).every(v => v != null);
  const vr = hasV ? avg(V.slice(-3)) / Math.max(1e-9, avg(V.slice(-23, -3))) : null;
  const up12 = B.slice(-12).filter(b => b.c > b.o), dn12 = B.slice(-12).filter(b => b.c < b.o);
  const vUpDn = hasV && up12.length && dn12.length ? avg(up12.map(b => b.v)) / Math.max(1e-9, avg(dn12.map(b => b.v))) : null;
  const HB = Hist && Hist.length > n ? Hist : B, HC = HB.map(b => b.c), hn = HC.length;
  const e9 = emaArr(HC, 9), e20 = emaArr(HC, 20), emaUp = e9[hn - 1] > e20[hn - 1];
  const ind = { rsi: rsi14(HC), st: stoch(HB, 14, 3), md: macd(HC), emaUp, e9: e9[hn - 1], e20: e20[hn - 1], hn };
  /* 재돌파 근거(점검표 — 확률 아님) */
  const chk = [];
  if (res) chk.push({ ok: res.p - last.c <= 1.0 * u, t: "저항 바로 아래(봉 크기 1개 이내)" });
  if (phase === "pullback" || phase === "upHigh") chk.push({ ok: pct != null && pct <= 0.5, t: "눌림이 얕음(오른 폭의 절반 이하 되돌림)" });
  if (vr != null) chk.push({ ok: vr >= 1.2, t: "최근 거래량 증가(평균의 1.2배 이상)" });
  if (vUpDn != null) chk.push({ ok: vUpDn >= 1, t: "오른 봉 거래량 ≥ 내린 봉 거래량" });
  chk.push({ ok: emaUp, t: "짧은 평균(EMA9)이 긴 평균(EMA20) 위" });
  return { n, u, z, trend, phase, pct, fast, Hh, Ll, sup, res, vr, vUpDn, ind, chk, last, priced };
}

/* ── 7. 분석 ── */
async function analyze(o){
  const t0 = clock();
  let P = await pixels(o.file); o.file = null;
  const t1 = clock();
  let R; try { R = readChart(P); if (!R.fail) R.ocr = ocrScene(P, R); } finally { P.px = null; P = null; }
  R.msDecode = t1 - t0;
  return run(o, R, t0);
}
function run(o, R, t0){
  if (t0 == null) t0 = clock();
  if (R.fail) return { ok: false, msg: `${R.fail} (판독 ${Math.round((R.msDecode || 0) + (R.ms || 0))}ms)` };
  const t = o.t, d = o.c && o.c.d, kr = isKRt(t), nowReal = o.nowReal || Date.now() / 1000, off = d ? d.gmtoffset || 0 : (kr ? 32400 : -18000);
  const A0 = d ? idMtf(d, nowReal) : null, Y = A0 ? A0.tf[5].filter(r => r.done) : [], X = R.bars, why = [];
  WD = Y.length ? Y[Y.length - 1].day : null;
  let F = null, F2 = null, tier = "C", snap = null;
  const OC = R.ocr || null, AX = OC && OC.axis && OC.axis.ok ? OC.axis : null, lbAll = X.filter(Boolean).slice(-1)[0], lbY = lbAll ? (lbAll.up ? lbAll.yt : lbAll.yb) : null;
  if (!d) why.push("지연 시세를 받지 못했어요");
  else if (Y.length < B_MIN) why.push("지연 시세의 확정 5분봉이 너무 적어요");
  else {
    /* 안전장치(12-18 실제 캡처 시험: 지연 시세가 오늘 4~12봉뿐일 때 전날 급등 봉에 잘못 맞춰 15~19% 틀린 추정가·정렬 모호가 나와 추가) — 후보마다 본다:
       ① 가격 격자선이 보이면 격자 한 칸의 가격이 둥근 값(1·2·2.5·5×10ⁿ ±4%) ② 캡처 마지막 봉 가격이 지연 시세 마지막 가격 ±10% 안
       ③ 캡처 마지막 칸이 지연 시세 마지막 봉과 같거나 뒤(캡처는 지금 화면이다) — 예외: 16봉 이상 연속으로 오차 작게 맞으면 예전 캡처로 인정 */
    const refP = Y[Y.length - 1].c, lb = X.filter(Boolean).slice(-1)[0];
    const sane = c => {
      const stepP = R.grid ? R.grid.step * Math.abs(c.b) : null, e10 = stepP ? Math.pow(10, Math.floor(Math.log10(stepP))) : 0;
      const gridOK = !R.grid || [1, 2, 2.5, 5, 10].some(m => Math.abs(stepP / (m * e10) - 1) <= 0.04);
      const lastP = lb ? c.a + c.b * (lb.up ? lb.yt : lb.yb) : null, nearOK = lastP != null && Math.abs(lastP / refP - 1) <= NEAR;
      const timeOK = X.length - 1 + c.s >= Y.length - 1 || (c.n >= 2 * A_MIN && c.err <= A_ERR);
      /* ④ 화면 가격축 숫자를 읽었으면(검산 통과) 맞춘 축이 그 눈금과 같아야 한다 */
      const axP = AX && lb ? AX.a + AX.b * (lb.up ? lb.yt : lb.yb) : null, axOK = !AX || (Math.abs(c.b / AX.b - 1) <= AX_SLOPE && lastP != null && Math.abs(lastP / axP - 1) <= AX_NEAR);
      return { gridOK, nearOK, timeOK, axOK, stepP, lastP, axP };
    };
    const cand = fit(t, X, Y), ok = cand.filter(c => { const z = sane(c); return z.gridOK && z.nearOK && z.timeOK && z.axOK; });
    F = ok[0] || null;
    F2 = F && ok.find(x => Math.abs(x.s - F.s) > 1 && x.n >= AMBIG * F.n) || null;
    if (!cand.length) why.push(`캡처 봉을 지연 시세와 ${B_MIN}봉 이상 연속으로 맞출 수 없었어요 — 입력한 티커(${t})와 캡처 종목이 같은지, 5분봉인지 확인해 주세요`);
    else if (!F){
      const z = sane(cand[0]);
      if (!z.timeOK) why.push("가장 잘 맞는 정렬이 캡처를 며칠 전 봉으로 놓아요");
      if (!z.gridOK) why.push(`맞춘 축으로는 가격 격자선 한 칸이 ${Math.round(z.stepP).toLocaleString()}원이라 둥근 값이 아니에요`);
      if (!z.nearOK && z.lastP != null) why.push(`맞춘 축으로 읽은 마지막 가격이 지연 시세(${px$(t, refP)})와 ${Math.round(Math.abs(z.lastP / refP - 1) * 100)}% 달라요`);
      if (z.nearOK && !z.axOK && z.lastP != null) why.push(`맞춘 축이 화면 가격축 숫자와 달라요(마지막 봉 ${px$(t, z.lastP)} ↔ 가격축 ${px$(t, z.axP)})`);
      why.push("다른 날 봉에 잘못 맞춘 것으로 보여 가격을 쓰지 않아요(장 시작 직후처럼 지연 시세와 겹치는 오늘 봉이 적으면 생겨요 — 20~30분 뒤 다시 해 보세요)");
    } else {
      snap = snapAxis(F, R.grid, X, Y); if (snap){ F.a0 = F.a; F.b0 = F.b; F.rms0 = F.rms; F.a = snap.a; F.b = snap.b; F.rms = snap.rms; }
      F.ticks = F.rms / tickOf(t, refP);
      const aOK = F.n >= A_MIN && F.err <= A_ERR && (F.dir == null || F.dir >= A_DIR) && !F2;
      const bOK = F.n >= B_MIN && F.err <= B_ERR && (F.dir == null || F.dir >= B_DIR) && !F2;
      tier = aOK ? "A" : bOK ? "B" : "C";
      if (tier !== "A"){
        if (F.n < A_MIN) why.push(`지연 시세와 연속으로 맞은 봉이 ${F.n}개(수치 분석 기준 ${A_MIN}개)`);
        if (F.err > A_ERR) why.push(`가격 맞춤 오차가 봉 고저폭의 ${Math.round(F.err * 100)}%(기준 ${A_ERR * 100}%)`);
        if (F.dir != null && F.dir < A_DIR) why.push(`상승·하락 색 일치 ${Math.round(F.dir * 100)}%(기준 ${A_DIR * 100}%)`);
        if (F2) why.push("캡처 봉이 몇 시 봉인지 하나로 정해지지 않아요(정렬 모호 — 가격을 쓰지 않아요)");
      }
      if (tier === "C") F = null;   // 못 믿을 맞춤은 가격 표시에 쓰지 않는다
      if (tier === "A"){
        const lastY = Y[Y.length - 1], capEnd = lastY.ts + 300 * (X.length - 1 + F.s - (Y.length - 1)); WD = idLocal(capEnd, off).day;
        if (idLocal(capEnd, off).day !== lastY.day && capEnd > lastY.ts){ tier = "B"; why.push(`오늘 지연 시세가 아직 없어 캡처 봉의 시각을 맞출 수 없어요${kr ? "(국장은 09:20쯤부터)" : ""}`); }
      }
    }
  }
  /* 화면 가격축 숫자(OCR · 검산 통과)가 있으면: B는 그 눈금으로 가격을 환산하고, 지연 시세와 못 맞춘 C도 가격축 기준 추정(B)으로 올린다 — 봉 시각·기존 판정은 그대로 미확인 */
  const axRms = AX ? Math.max(AX.px, AX.res, tickOf(t, AX.mid)) : null;
  if (AX && tier === "B" && F){ Object.assign(F, { fa: F.a, fb: F.b, frms: F.rms, a: AX.a, b: AX.b, rms: axRms, ticks: axRms / tickOf(t, AX.mid), src: "axis" }); }
  if (AX && tier === "C"){
    F = { a: AX.a, b: AX.b, rms: axRms, ticks: axRms / tickOf(t, AX.mid), n: 0, err: 0, dir: null, k0: 0, src: "axis", axisOnly: true }; F2 = null; tier = "B";
    why.push("대신 가격은 화면 가격축 숫자로 직접 환산했어요(추정 · 지연 시세 맞춤 가격은 쓰지 않음) — 봉 시각과 기존 판정은 지연 시세 기준 그대로예요");
  }
  /* 현재가: 가격 축 색 상자 글자(OCR) · 헤더 글자 — 검산(가격축 위치 · 맞춘 축 위치 · 두 곳 일치)을 통과하면 '확인', 한 곳에서만 읽고 어긋남이 없으면 '추정',
     가격축·맞춘 축·지연 시세(±15%)·다른 곳과 어긋나면 버린다(작은 캡처 시험: 301,000을 391,000으로 읽은 사례) */
  const lastC = Y.length ? Y[Y.length - 1].c : null, nearQ = v => lastC == null ? null : Math.abs(v / lastC - 1) <= 1.5 * NEAR;
  const fitOK = (v, y) => !F ? null : Math.abs(v - (F.a + F.b * y)) <= Math.max(3 * F.rms, 6 * Math.abs(F.b)), ocrDrop = [];
  const tagRows = (OC && OC.tags || []).map(g => { if (g.v == null) return { ...g, st: "미확인", note: "숫자를 읽지 못함" };
    if (g.ok === false) return { ...g, st: "미확인", note: `가격축 위치와 ${px$(t, Math.round(g.dv))} 차이 — 쓰지 않음` };
    const f = fitOK(g.v, g.y), q = nearQ(g.v);
    if (f === false) return { ...g, st: "미확인", note: "맞춘 축 위치와 달라 쓰지 않음" };
    if (q === false) return { ...g, st: "미확인", note: `지연 시세(${px$(t, lastC)})와 ${Math.round(Math.abs(g.v / lastC - 1) * 100)}% 달라 쓰지 않음` };
    return { ...g, st: g.ok || f ? "확인" : "추정", note: g.ok ? `가격축 위치와 ${px$(t, Math.round(g.dv))} 차이(상자 높이 안)` : f ? "맞춘 축 위치와 같음" : "가격축이 없어 위치로 검산 못 함" }; });
  let tagO = tagRows.filter(g => g.st !== "미확인" && lbY != null && Math.abs(g.y - lbY) <= 8 * (R.bodyW || 10)).sort((a, b) => Math.abs(a.y - lbY) - Math.abs(b.y - lbY))[0] || null;
  let hd = OC && OC.head ? OC.head : null;
  const headOK = hd && AX ? hd.v >= AX.lo - 3 * AX.unit && hd.v <= AX.hi + 3 * AX.unit : null;
  if (hd && (headOK === false || nearQ(hd.v) === false)){ ocrDrop.push(`헤더(${px$(t, hd.v)})는 ${headOK === false ? "가격축 범위" : "지연 시세"}와 맞지 않아 쓰지 않음`); hd = null; }
  if (tagO && hd && tagO.v !== hd.v){
    if (tagO.st === "확인"){ ocrDrop.push(`헤더(${px$(t, hd.v)})는 검산된 가격 표시(${px$(t, tagO.v)})와 달라 쓰지 않음`); hd = null; }
    else if (headOK){ ocrDrop.push(`가격 표시(${px$(t, tagO.v)})는 헤더(${px$(t, hd.v)})와 달라 쓰지 않음`); tagO.st = "미확인"; tagO.note = "헤더와 달라 쓰지 않음"; tagO = null; }
    else { ocrDrop.push(`가격 표시(${px$(t, tagO.v)})와 헤더(${px$(t, hd.v)})가 서로 달라 둘 다 쓰지 않음`); tagO.st = "미확인"; tagO.note = "헤더와 달라 쓰지 않음"; tagO = null; hd = null; }
  }
  const headSame = !!(tagO && hd && tagO.v === hd.v);
  if (tagO && headSame) tagO.st = "확인";
  const axChk = AX && F && tier === "A" && lbY != null ? { dB: F.b / AX.b - 1, dP: (F.a + F.b * lbY) - (AX.a + AX.b * lbY) } : null;
  const TM = OC && OC.time && OC.time.ok ? OC.time : null, labOf = k => TM && X[k] ? idHM(Math.round((TM.a + TM.b * X[k].x) / 5) * 5) : null;
  const base = { t, off, name: o.name || "", kr, R, F, F2, snap, tier, why, nowReal, fileTs: o.fileTs || null, msRead: Math.round((R.msDecode || 0) + R.ms),
    ocr: OC, tagRows, ocrDrop, head: hd, tagSrc: tagO ? tagO.st : null, headSame, headSrc: hd ? (headSame || headOK ? "확인" : "추정") : null, axChk };
  const px2 = F ? (y => F.a + F.b * y) : null;
  /* 캡처 칸 → 가격(A·B) 또는 세로 위치(C · 위로 갈수록 큰 값) 봉 */
  const capBars = (k0, priced) => X.slice(k0).map((x, i) => x && (priced
    ? { k: k0 + i, o: rTick(t, px2(x.up ? x.yb : x.yt)), h: rTick(t, px2(x.yh)), l: rTick(t, px2(x.yl)), c: rTick(t, px2(x.up ? x.yt : x.yb)), vh: x.vh == null ? null : x.vh, weak: x.weak }
    : { k: k0 + i, o: -(x.up ? x.yb : x.yt), h: -x.yh, l: -x.yl, c: -(x.up ? x.yt : x.yb), vh: x.vh == null ? null : x.vh, weak: x.weak })).filter(Boolean);
  /* 화면 현재가 표시(가격 축 색 상자) — 마지막 봉 종가 높이에 가장 가까운 상자 */
  const tagPrice = tagO ? tagO.v : F && R.tags.length ? (() => { const lb = X.filter(Boolean).slice(-1)[0], yc = lb ? (lb.up ? lb.yt : lb.yb) : null;
    const tg = R.tags.slice().sort((a, b) => Math.abs(a.y - yc) - Math.abs(b.y - yc))[0]; return tg && Math.abs(tg.y - yc) <= 8 * (R.bodyW || 10) ? rTick(t, px2(tg.y)) : null; })() : null;
  if (!tagO && tagPrice != null) base.tagSrc = "추정";
  if (tier === "A") return runA(o, R, F, Y, A0, d, base, capBars, tagPrice, t0);
  /* B·C: 지연 시세 화면은 그대로(캡처 봉을 이어 붙이지 않는다) + 캡처 해설 */
  let Qsrc, cb;
  if (tier === "B"){
    if (F.axisOnly){
      cb = capBars(0, true).filter(b => !b.weak); base.estNew = cb.slice(-6);
      Qsrc = `캡처 봉 ${cb.length}개(가격은 화면 가격축 숫자로 환산한 추정값 · 봉 시각 미확인)`;
    } else {
      cb = capBars(Math.max(0, F.k0), true); base.estNew = cb.filter(b => b.k >= Y.length - F.s);
      Qsrc = `캡처 봉 ${cb.length}개(지연 시세와 맞은 구간부터 · 가격은 ${F.src === "axis" ? "화면 가격축 숫자로 환산한 " : ""}추정)`;
    }
    base.estNew.forEach(b => { b.lab = labOf(b.k); });
  } else {
    cb = capBars(0, false).filter(b => !b.weak);
    Qsrc = `캡처 봉 ${cb.length}개(가격 미확인 · 화면 위치로만)`;
  }
  const Q = qual(cb.map(b => ({ ...b, v: R.vol ? b.vh : null })), tier === "B");
  const info = { ...base, Q, Qsrc, tagPrice, prevClose: d && d.prevClose, lastY: Y[Y.length - 1] || null, msTotal: Math.round(clock() - t0) };
  const rO = { c: d ? { at: o.c.at, d } : null, t, name: o.name || "", now: nowReal, head: mode => headBC(info, mode), foot: foot(info),
    rsigGate: tier === "B" ? "캡처 가격이 추정값이라 연구 신호 조건을 확인할 수 없어요(아래는 지연 시세 기준 화면)" : "캡처를 지연 시세와 맞추지 못해 연구 신호 조건을 확인할 수 없어요(아래는 지연 시세 기준 화면)" };
  return { ok: true, tier, o: rO, info };
}
function runA(o, R, F, Y, A0, d, base, capBars, tagPrice, t0){
  const t = base.t, kr = base.kr, nowReal = base.nowReal, X = R.bars, M = Y.length, lastY = Y[M - 1], N = X.length, firstI = M - F.s;
  const L = ts => idLocal(ts, base.off);
  const capEndBarTs = lastY.ts + 300 * (N - 1 + F.s - (M - 1)), stale = capEndBarTs <= lastY.ts;
  const regEnd = kr ? (d.reg && d.reg.start ? d.reg.start + 21600 : null) : (d.reg && d.reg.end) || null;   // 국장 야후 5분봉은 15:00 전까지
  let hmTs = null, hmNote = "";
  if (!stale && o.hm && /^\d{1,2}:\d{2}$/.test(o.hm)){ const [h, mi] = o.hm.split(":").map(Number), Ld = L(capEndBarTs); hmTs = capEndBarTs - Ld.m * 60 + (h * 60 + mi) * 60;
    if (hmTs < capEndBarTs){ hmNote = `입력한 캡처 시각 ${o.hm}이 캡처 마지막 봉(${idHM(Ld.m)} 시작)보다 앞서 무시했어요`; hmTs = null; } }
  const lastDone = hmTs != null && hmTs >= capEndBarTs + 300;
  const NEW = [], miss = []; let outReg = 0;
  for (let i = Math.max(0, firstI); i < N && !stale; i++){
    if (i === N - 1 && !lastDone) break;
    const ts = lastY.ts + 300 * (i + F.s - (M - 1));
    if (L(ts).day !== lastY.day) break;
    if (regEnd && ts + 300 > regEnd){ outReg = N - i - (lastDone ? 0 : 1); break; }   // 정규장 밖(국장 15:00 뒤 · 시간외)은 이어 붙이지 않는다
    const r = X[i]; if (!r){ miss.push(ts); break; }
    const p = y => F.a + F.b * y, hi = rTick(t, p(r.yh)), lo = rTick(t, p(r.yl)), top = rTick(t, p(r.yt)), bot = rTick(t, p(r.yb));
    const op = r.up ? bot : top, cl = r.up ? top : bot;
    NEW.push({ ts, o: op, h: Math.max(hi, op, cl), l: Math.min(lo, op, cl), c: cl, vh: r.vh, i, weak: r.weak });
  }
  /* 거래량: 맞은 구간의 쌍으로 비례식 · 막대 4픽셀 이상만 · 오차 35% 넘으면 미확인 */
  let vk = null, vErr = null;
  const vp = F.pairs.filter(([i, j]) => X[i].vh >= 4 && Y[j].v > 0).map(([i, j]) => [X[i].vh, Y[j].v]);
  if (vp.length >= 6){ const k = vp.reduce((a, [h, v]) => a + h * v, 0) / vp.reduce((a, [h]) => a + h * h, 0); vErr = med(vp.map(([h, v]) => Math.abs(k * h - v) / v)); if (vErr <= 0.35) vk = k; }
  const volOK = vk != null && NEW.every(b => b.vh != null && b.vh > 0);
  const dayMaxV = Math.max(1, ...Y.filter(b => b.day === lastY.day).map(b => b.v));
  const firstNewTs = NEW.length ? NEW[0].ts : lastY.ts + 300;
  const baseB = d.bars.filter(b => b[0] < firstNewTs && b[0] <= lastY.ts);
  const mk = vf => baseB.concat(NEW.map(b => [b.ts, b.o, b.h, b.l, b.c, vf(b)]));
  const endTs = NEW.length ? NEW[NEW.length - 1].ts + 300 : lastY.ts + 300;
  const now = stale ? nowReal : hmTs != null ? Math.max(hmTs, endTs) : endTs;
  const dd = bars => ({ ...d, bars, lastTrade: endTs, price: NEW.length ? NEW[NEW.length - 1].c : lastY.c, fetchedAt: now });
  /* 새 봉 거래량: 읽었으면 판독 오차 범위의 양끝(×(1∓오차)), 못 읽었으면 0과 오늘 최대의 3배 — 두 경우 판정이 다르면 '미확인' */
  const dLo = NEW.length ? dd(mk(b => volOK ? Math.round(vk * b.vh * (1 - vErr)) : 0)) : d, dHi = !NEW.length ? dLo : dd(mk(b => volOK ? Math.round(vk * b.vh * (1 + vErr)) : dayMaxV * 3));
  const A1 = idMtf(dLo, now), A1h = idMtf(dHi, now);
  if (!A1 || !A1h) return { ok: false, msg: "이어 붙인 자료로 장중 계산을 하지 못했어요" };
  const w52 = typeof idW52Lo === "function" ? idW52Lo(t) : null;
  /* CHOP·RB1(index.html ID_TRIAL · 원호스트 승인 2026-12-17 시험 → 2026-12-18 전체 관심종목): ⭐ 횡보 별표 숨김 · ▲ = RB1 — 화면(idRender)과 같은 함수 */
  const trS = (A, S) => { const r = typeof idTrialStars === "function" ? idTrialStars(t, A, S) : null; return r ? r : { stars: S, hid: [] }; };
  const trE = (dd0, A) => (typeof idTrialRb === "function" ? idTrialRb(t, dd0, A) : null) || A.E.bars || [];
  const T1 = trS(A1, idStarEvents({ ...dLo, w52lo: w52 }, now)), T1h = dHi === dLo ? T1 : trS(A1h, idStarEvents({ ...dHi, w52lo: w52 }, now));
  const S1 = T1.stars, S1h = T1h.stars;
  const tri = (a, b) => a === b ? (a ? "충족" : "불충족") : "미확인";
  const newSet = new Set(NEW.map(b => b.ts));
  const evKey = (ev, c) => ev.ts + "|" + (c.id || c.pat) + "|" + c.dir;
  const k1 = new Set(S1.filter(ev => newSet.has(ev.ts)).flatMap(ev => ev.items.map(c => evKey(ev, c)))), k2 = new Set(S1h.filter(ev => newSet.has(ev.ts)).flatMap(ev => ev.items.map(c => evKey(ev, c))));
  const evAll = new Map(); for (const ev of S1.concat(S1h)) if (newSet.has(ev.ts)) for (const c of ev.items){ const k = evKey(ev, c); if (!evAll.has(k)) evAll.set(k, { ts: ev.ts, m: ev.m, c, st: tri(k1.has(k), k2.has(k)) }); }
  const rb1 = new Set(trE(dLo, A1).map(z => z.ts)), rb2 = new Set(trE(dHi, A1h).map(z => z.ts));
  /* 흐름 해설: 오늘 정규장 확정봉(지연 시세 + 캡처 새 봉) */
  const today = dLo.bars.filter(b => L(b[0]).day === lastY.day && (!regEnd || b[0] + 300 <= regEnd))
    .map(b => { const nb = newSet.has(b[0]) ? NEW.find(z => z.ts === b[0]) : null; return { o: b[1], h: b[2], l: b[3], c: b[4], v: !nb ? b[5] : volOK ? Math.round(vk * nb.vh) : null }; });
  const hist = A1.tf[5].filter(r => r.done).slice(-300).map(r => ({ o: r.o, h: r.h, l: r.l, c: r.c }));   // 지표용: 며칠치 정규장 확정봉(지연 시세 + 캡처 새 봉)
  const Q = qual(today.length >= 8 ? today : dLo.bars.slice(-60).map(b => ({ o: b[1], h: b[2], l: b[3], c: b[4], v: b[5] })), true, hist);
  if (Q && Q.vr == null && R.vol){   /* 새 봉 거래량을 못 맞췄으면 캡처 막대 높이 비율로 대신(추정) */
    const hv = X.slice(Math.max(0, F.k0)).filter(Boolean).map(b => b.vh).filter(v => v != null);
    if (hv.length >= 23){ Q.vr = avg(hv.slice(-3)) / Math.max(1e-9, avg(hv.slice(-23, -3))); Q.vrEst = true; Q.chk.splice(Q.chk.length - 1, 0, { ok: Q.vr >= 1.2, t: "최근 거래량 증가(막대 높이 · 평균의 1.2배 이상)" }); }
  }
  const rbT = NEW.map(b => ({ ts: b.ts, st: tri(rb1.has(b.ts), rb2.has(b.ts)) })), held = tri(!!A1.P.held, !!A1h.P.held), down = tri(A1.state === "down", A1h.state === "down");
  /* 연구 신호(55%) 표시 조건: 가격 판독 오차 1틱 이하 ∧ 새 봉 거래량을 읽음 ∧ 거래량 오차 범위 양끝에서 판정·⭐·▲가 모두 같음(또는 새 봉 없음) */
  const unsure = I0 => I0.st1 !== I0.st1h || [...evAll.values()].some(x => x.st === "미확인") || rbT.some(x => x.st === "미확인") || held === "미확인" || down === "미확인";
  const rsigGate = F.ticks > RSIG_TICK ? `캡처 가격 판독 오차가 약 ${F.ticks.toFixed(1)}틱이라(기준 ${RSIG_TICK}틱 이하) 연구 신호 조건을 확인할 수 없어요`
    : !NEW.length ? null
    : !volOK ? "새 봉 거래량을 읽지 못해 연구 신호 조건(거래량 포함)을 확인할 수 없어요"
    : unsure({ st1: A1.state, st1h: A1h.state }) ? `새 봉 거래량 판독 오차(±${Math.round(vErr * 100)}%) 안에서 조건 충족 여부가 바뀌어 연구 신호를 확인할 수 없어요` : null;
  const info = { ...base, F, NEW, miss, outReg, volOK, vErr, vk, hmTs, hmNote, lastDone, capEndBarTs, stale, lastY, now, prefix: F.k0,
    st0: A0.state, st1: A1.state, st1h: A1h.state, T1: A1.T ? A1.T.dir : null, held, down, rb: rbT, stars: [...evAll.values()], hid: T1.hid.filter(e => newSet.has(e.ts)).length,
    last3: (A1.E.last3 || []).map((z, i) => ({ ...z, vol2: ((A1h.E.last3 || [])[i] || {}).vol })), vw: (A1.tf[5].filter(r => r.done).slice(-1)[0] || {}).vw,
    Q, tagPrice, prevClose: d.prevClose, rsigGate, msTotal: Math.round(clock() - t0) };
  const rO = { c: { at: now, d: dLo }, t, name: o.name || "", now, head: (mode, G) => headA(info, mode, G), foot: foot(info), rsigGate };
  return { ok: true, tier: "A", o: rO, info };
}

/* ── 8. 화면 ── */
const PH = { upHigh: "상승 지속(고점 부근)", pullback: "급등 후 눌림", upGiveback: "오른 폭 대부분 반납", downLow: "하락 지속(저점 부근)", rebound: "하락 후 반등", downRecover: "내린 폭 대부분 회복", range: "좁은 범위 횡보" };
const TR = { up: "상승", down: "하락", flat: "횡보" };
const badge = s => `<b class="cap-${s === "확인" ? "ok" : s === "추정" ? "est" : "unk"}">${s}</b>`;
const tw = h => `<div class="cap-tw">${h}</div>`;
function phaseName(Q){ let p = PH[Q.phase]; if (Q.phase === "pullback" && !Q.fast) p = "상승 후 눌림"; if (Q.phase === "rebound" && !Q.fast) p = "내린 뒤 반등"; return p; }
/* 가격 표시: A = 판독값 · B = 추정 · C = 미확인(현재가에서 '봉 크기 n개' 위·아래) */
function lvTxt(I, Q, p){
  if (p == null) return "—";
  if (I.tier === "C"){ const dv = (p - Q.last.c) / Q.u; return `현재 위치보다 봉 ${Math.abs(dv).toFixed(1)}개 크기 ${dv > 0 ? "위" : "아래"} <span class="cap-s">(가격 미확인)</span>`; }
  return `<b>${px$(I.t, p)}</b>${I.tier === "B" ? " <span class=\"cap-s\">(추정)</span>" : ""}`;
}
function easyBlock(I, Q){
  if (!Q) return `<div class="cap-sum"><span>읽은 봉이 8개보다 적어 흐름 해설을 만들지 않았어요.</span></div>`;
  const ph = phaseName(Q), pctTxt = Q.pct != null ? ` · 되돌림 ${Math.round(Q.pct * 100)}%` : "";
  const sup = Q.sup ? lvTxt(I, Q, Q.sup.p) : "가까운 지지 없음(최근 저점 아래)", res = Q.res ? lvTxt(I, Q, Q.res.p) : "가까운 저항 없음(최근 고점 위)";
  const est = I.tier !== "A" || Q.vrEst || (I.NEW && I.NEW.length > 0);
  const volTxt = Q.vr == null ? "거래량은 읽지 못했어요(미확인)" : `최근 3봉 거래량이 그 앞 20봉 평균의 <b>${Q.vr.toFixed(1)}배</b>${Q.vr >= 1.5 ? " — 크게 늘었어요" : Q.vr >= 1.2 ? " — 늘었어요" : Q.vr <= 0.7 ? " — 줄었어요" : " — 보통이에요"}${est ? " <span class=\"cap-s\">(캡처 막대 높이 포함 · 추정)</span>" : ""}`;
  const ok = Q.chk.filter(c => c.ok).length, P$ = p => I.tier === "C" ? "" : ` ${px$(I.t, p)}`;
  const watch = [];
  if (Q.res) watch.push(`저항${P$(Q.res.p)} ${I.tier === "C" ? "(최근 고점) " : ""}위에서 5분봉이 <b>마감</b>하는지`);
  watch.push("그 봉 거래량이 최근 20봉 평균의 1.5배 이상인지");
  if (Q.sup) watch.push(`지지${P$(Q.sup.p)} ${I.tier === "C" ? "(최근 저점) " : ""}아래로 마감하면 눌림이 아니라 하락 전환일 수 있어요`);
  return `<div class="cap-sum">
    <span>📈 지금 5분봉: <b>${TR[Q.trend]}</b> · 큰 흐름: <b>${ph}</b>${pctTxt}</span>
    <span>🧱 지지 ${sup} · 저항 ${res}</span>
    <span>📊 ${volTxt}</span>
    <span>🔁 재돌파 근거 <b>${ok}/${Q.chk.length}</b>: ${Q.chk.map(c => `${c.ok ? "✅" : "⬜"} ${c.t}`).join(" · ")} <span class="cap-s">(점검표일 뿐 상승 확률이 아니에요)</span></span>
    <span>👀 앞으로 볼 것: ${watch.join(" · ")}</span>
  </div>`;
}
function indTable(I, Q){
  if (!Q) return "";
  const f1 = x => x == null ? "—" : x.toFixed(1), Z = Q.ind;
  const rows = [
    ["RSI(14)", f1(Z.rsi), Z.rsi == null ? "봉 부족" : Z.rsi >= 70 ? "과열권(70+)" : Z.rsi <= 30 ? "침체권(30-)" : "중간", Z.rsi == null ? "미확인" : "추정"],
    ["스토캐스틱(14,1,3) %K · %D", Z.st ? `${f1(Z.st.k)} · ${f1(Z.st.d)}` : "—", Z.st ? (Z.st.k > Z.st.d ? "%K가 %D 위" : "%K가 %D 아래") : "봉 부족", Z.st ? "추정" : "미확인"],
    ["MACD(12,26,9)", Z.md ? (Q.priced ? `${Z.md.m.toFixed(I.kr ? 0 : 2)} · 시그널 ${Z.md.s.toFixed(I.kr ? 0 : 2)}` : (Z.md.m > 0 ? "0 위" : "0 아래")) : "—", Z.md ? `${Z.md.h > 0 ? "시그널 위" : "시그널 아래"}${Z.md.h > Z.md.hp ? " · 막대 커짐" : " · 막대 작아짐"}` : "봉 부족", Z.md ? "추정" : "미확인"],
    ["EMA9 · EMA20", Q.priced ? `${px$(I.t, Z.e9)} · ${px$(I.t, Z.e20)}` : "—", Z.emaUp ? "EMA9가 위(단기 강세)" : "EMA9가 아래(단기 약세)", "추정"],
    ["최근 3봉 거래량 ÷ 앞 20봉 평균", Q.vr == null ? "—" : Q.vr.toFixed(2) + "배", Q.vUpDn == null ? "" : `오른 봉/내린 봉 거래량 ${Q.vUpDn.toFixed(2)}배`, Q.vr == null ? "미확인" : I.tier === "A" && !Q.vrEst && !(I.NEW && I.NEW.length) ? "확인" : "추정"],
  ];
  return tw(`<table class="cap-t"><thead><tr><th>지표(화면 설명용 · 판정에 안 씀 · 5분봉 ${Q.ind.hn}개로 계산)</th><th>값</th><th>읽는 법</th><th>상태</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${badge(r[3])}</td></tr>`).join("")}</tbody></table>`);
}
function readTxt(I){
  const R = I.R, g = R.grid ? `가격 격자선 ${R.grid.ys.length}줄(간격 ${R.grid.step.toFixed(1)}px)` : "가격 격자선 못 찾음";
  return `봉 ${R.nBars}/${R.nSlots}칸 인식(흐린 후보 ${R.nWeak}) · 봉 간격 ${R.spacing.toFixed(2)}px · 몸통 폭 ${R.bodyW}px · ${R.scheme} · ${R.dark ? "어두운" : "밝은"} 화면 · 창 ${R.panes}개 · ${R.vol ? "거래량 막대 읽음" : "거래량 막대 못 찾음"} · ${g}${R.tags.length ? ` · 가격 축 색 상자 ${R.tags.length}개` : ""} · 판독 ${I.msRead}ms`;
}
function timeRows(I){
  const T = ts => idHM(idLocal(ts, I.off).m);
  const fileTxt = I.fileTs ? ` · 파일 시각 ${T(I.fileTs / 1000)}(참고 — 기기마다 캡처 시각과 다를 수 있어요)` : "";
  let r = `<tr><th>분석 시각</th><td><b>${T(I.nowReal)}</b> <span class="cap-s">지금(${I.kr ? "한국" : "미국 동부"} 시각)</span></td></tr>`;
  if (I.lastY) r += `<tr><th>지연 시세 기준</th><td><b>${T(I.lastY.ts)}~${T(I.lastY.ts + 300)}</b> 확정봉까지 <span class="cap-s">야후 · 지금보다 약 ${Math.max(0, Math.round((I.nowReal - (I.lastY.ts + 300)) / 60))}분 늦음</span></td></tr>`;
  if (I.tier === "A" && !I.stale){
    const capRange = `${T(I.capEndBarTs)}~${T(I.capEndBarTs + 300)} 사이`;
    r += `<tr><th>캡처 시각</th><td>${I.hmTs != null ? `<b>${T(I.hmTs)}</b> <span class="cap-s">입력값</span> · 차트로 확인된 범위 ${capRange}` : `<b>${capRange}</b> <span class="cap-s">차트 마지막 봉 위치로 확인 · 정확한 시각은 미확인</span>`}${fileTxt}</td></tr>`;
    r += `<tr><th>아래 분석 기준</th><td><b>${T(I.now)}</b> <span class="cap-s">캡처의 마지막 확정봉 끝(또는 입력한 캡처 시각) 기준으로 다시 계산</span></td></tr>`;
  } else if (I.tier === "A") r += `<tr><th>캡처 시각</th><td><b>지연 시세보다 앞선 구간</b> <span class="cap-s">캡처 봉이 이미 지연 시세에 다 들어 있어요 — 새로 더할 봉이 없어요</span>${fileTxt}</td></tr>`;
  else { const TM = I.ocr && I.ocr.time && I.ocr.time.ok ? I.ocr.time : null, ck = I.ocr && I.ocr.clock;
    r += `<tr><th>캡처 시각</th><td><b>미확인</b> <span class="cap-s">캡처 봉의 시각을 지연 시세로 확정하지 못했어요</span>${TM && TM.lastM != null ? ` · 차트 시간축 눈금으로 본 마지막 봉 ≈ <b>${idHM(TM.lastM)}</b> ${badge("추정")}` : ""}${ck ? ` · 화면 상태바 ${ck.txt} <span class="cap-s">(글자 판독 · 참고)</span>` : ""}${fileTxt}</td></tr>`; }
  return r;
}
const TIER = { A: ["A · 수치 분석", "지연 시세와 맞춘 가격으로 기존 판정을 다시 계산했어요"], B: ["B · 추정 분석", "가격은 추정값이에요 — 기존 판정·연구 신호는 지연 시세 그대로예요"], C: ["C · 모양 분석", "가격을 확인하지 못해 차트 모양만 해설해요 — 가격 숫자는 만들지 않았어요"] };
function wrap(I, body){
  const [a, b] = TIER[I.tier];
  return `<div class="cap-card" data-captier="${I.tier}"><div class="cap-h">📷 캡처 분석 결과 <span class="cap-tier cap-tier-${I.tier}">${a}</span><span class="cap-s">${b}</span></div><table class="cap-time"><tbody>${timeRows(I)}</tbody></table>${body}</div>`;
}
/* 📌 캡처에서 직접 읽은 값(글자 판독 · 2026-12-21) — 검산을 통과한 값만 '확인', 한 곳에서만 읽고 검산 못 한 값은 '추정', 못 읽은 값은 '미확인' */
function ocrLine(I){
  const O = I.ocr; if (!O) return "";
  if (O.off || O.err) return `<span>📌 글자 판독: ${badge("미확인")} <span class="cap-s">${esc(O.off || "판독 중 오류")}</span></span>`;
  const t = I.t, P$ = p => px$(t, p), AX = O.axis && O.axis.ok ? O.axis : null, TM = O.time && O.time.ok ? O.time : null, hd = I.head;
  const cur = I.tagSrc && I.tagSrc !== "미확인" && I.tagPrice != null && (I.tagRows || []).some(g => g.v === I.tagPrice && g.st !== "미확인") ? `현재가 표시 <b>${P$(I.tagPrice)}</b> ${badge(I.tagSrc)}${I.headSame ? ` <span class="cap-s">(헤더와 두 곳 일치)</span>` : ""}`
    : hd ? `헤더 현재가 <b>${P$(hd.v)}</b> ${badge(I.headSrc)}` : `현재가 ${badge("미확인")}`;
  const ax = AX ? `가격축 <b>${P$(AX.lo)}~${P$(AX.hi)}</b> <span class="cap-s">(눈금 ${AX.labels.length}개 · ${P$(AX.unit)} 간격)</span> ${badge("확인")}` : `가격축 ${badge("미확인")}`;
  const tm = TM ? `시간축 <b>${TM.labels.filter(s => s[0] !== "[").join("·")}</b> ${badge("확인")}` : `시간축 ${badge("미확인")}`;
  return `<span>📌 직접 읽은 값: ${cur} · ${ax} · ${tm}${O.clock ? ` · 상태바 시각 ${O.clock.txt} <span class="cap-s">(참고)</span>` : ""}</span>`;
}
function ocrTable(I){
  const O = I.ocr; if (!O || O.off || O.err) return O ? `<div class="cap-s">글자 판독: ${esc(O.off || O.err)}</div>` : "";
  const t = I.t, P$ = p => px$(t, p), AX = O.axis && O.axis.ok ? O.axis : null, TM = O.time, hd = I.head, rows = [], T = ts => idHM(idLocal(ts, I.off).m);
  rows.push(["가격축 눈금", AX ? AX.labels.map(z => P$(z.v)).join(" · ") : (O.axRaw || []).slice(0, 6).map(esc).join(" · ") || "—",
    AX ? `간격 ${P$(AX.unit)} · 일직선 오차 ${P$(AX.res)}(${(AX.res / AX.px).toFixed(1)}px) · 1픽셀 ≈ ${P$(AX.px)}${AX.snap ? " · 격자선 위치로 보정" : ""}${AX.drop ? ` · 어긋난 숫자 ${P$(AX.drop.v)} 1개 뺌` : ""}` : esc(O.axis ? O.axis.why : "—"), AX ? "확인" : "미확인"]);
  (I.tagRows || []).forEach(g => rows.push(["가격 축 색 상자", g.v != null ? P$(g.v) : `<span class="cap-s">${esc(g.raw || "")}</span>`, g.note + (I.headSame && g.v === (hd && hd.v) ? " · 헤더와 같음" : ""), g.st]));
  rows.push(["헤더 현재가", hd ? P$(hd.v) : O.head ? `<s>${P$(O.head.v)}</s>` : "—", !hd ? (O.head ? "아래 '버린 값' 참고" : "가격 창 위에서 가격 숫자를 찾지 못함") : I.headSame ? "가격 축 색 상자와 같음" : AX ? (I.headSrc === "확인" ? "가격축 범위 안" : "가격축 범위 밖") : "한 곳에서만 읽음", I.headSrc || "미확인"]);
  rows.push(["시간축 눈금", TM ? TM.labels.join(" · ") || "—" : "—", TM && TM.ok ? `봉 1칸 = ${TM.perBar.toFixed(1)}분(5분봉 확인)${TM.day ? ` · 날짜 표시 ${TM.day}일 뒤 눈금만 씀` : ""}` : esc(TM ? TM.why || `봉 1칸 = ${TM.perBar ? TM.perBar.toFixed(1) : "?"}분 — 5분봉이 아니거나 눈금 판독 오류` : "—"), TM && TM.ok ? "확인" : "미확인"]);
  if (TM && TM.ok && TM.lastM != null){
    const capM = I.tier === "A" && I.capEndBarTs != null ? idLocal(I.capEndBarTs, I.off).m : null, dM = capM != null ? TM.lastM - capM : null;
    rows.push(["마지막 봉 눈금 위치", `≈ ${idHM(TM.lastM)}`, `${O.clock ? `상태바 ${O.clock.txt}` : "상태바 시각 없음"}${capM != null ? ` · 지연 시세 맞춤으로 정한 마지막 봉 ${T(I.capEndBarTs)} 시작 → ${dM === 0 || dM === 5 ? "일치" : `${dM}분 차이`}` : ""} <span class="cap-s">(앱마다 봉을 시작·끝 시각 중 하나로 적어 5분 차이는 같은 봉)</span>`,
      capM != null && (dM === 0 || dM === 5) ? "확인" : "추정"]);
  }
  if (I.axChk) rows.push(["지연 시세 맞춤 ↔ 가격축", `1픽셀 가격 차 ${(I.axChk.dB * 100).toFixed(1)}% · 마지막 봉 ${P$(Math.round(Math.abs(I.axChk.dP)))} 차이`, `기준: ±${AX_SLOPE * 100}% · ±${AX_NEAR * 100}% 안이어야 수치 분석`, "확인"]);
  rows.push(["봉 시가·고가·저가·종가", I.tier === "A" ? "지연 시세와 맞춘 축으로 환산" : I.tier === "B" ? (I.F && I.F.src === "axis" ? "화면 가격축 숫자로 환산" : "지연 시세 맞춤 축으로 환산") : "가격 없음(화면 위치만)", I.F ? `오차 ±${P$(I.F.rms)} · 호가 단위 반올림` : "—", I.tier === "C" ? "미확인" : "추정"]);
  rows.push(["지표 숫자·등락률·거래량 숫자", "읽지 않음", "MACD·RSI·스토캐스틱 값은 봉에서 직접 계산", "미확인"]);
  if (I.ocrDrop && I.ocrDrop.length) rows.push(["버린 값(검산 실패)", I.ocrDrop.map(esc).join("<br>"), "잘못 읽었을 수 있는 숫자는 화면 값으로 쓰지 않아요", "미확인"]);
  return tw(`<table class="cap-t"><thead><tr><th>판독 신뢰도(글자 판독 ${O.ms}ms)</th><th>읽은 값</th><th>검산</th><th>상태</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${badge(r[3])}</td></tr>`).join("")}</tbody></table>`);
}
function headA(I, mode, G){
  const d0 = ID_STATE[I.st0] || {}, d1 = ID_STATE[I.st1] || {}, d1h = ID_STATE[I.st1h] || {};
  const t = I.t, P$ = p => px$(t, p), T = ts => idHM(idLocal(ts, I.off).m), pro = mode === "pro", F = I.F;
  const nNew = I.NEW.length, newTxt = nNew ? `${T(I.NEW[0].ts)}~${T(I.NEW[nNew - 1].ts + 300)} 확정봉 ${nNew}개` : "새로 더한 확정봉 없음";
  const stLine = I.st1 === I.st1h ? `<b>${d1.t || I.st1}</b>` : `<b>미확인</b> <span class="cap-s">(새 봉 거래량에 따라 ${d1.t || I.st1} 또는 ${d1h.t || I.st1h})</span>`;
  /* 📏 55% 표시 기준(원호스트 승인 2026-12-18) — 화면(idSig55)과 같은 idStarGate · 캡처는 5분 이내 진입이라 kr5, 미장은 us0 */
  const gTrk = /\.(KS|KQ)$/.test(t) ? "kr5" : "us0", gOk = x => typeof idStarGate !== "function" || idStarGate(t, [x.c], gTrk).pass;
  const upAll = I.stars.filter(x => x.c.dir === "up"), starsNow = upAll.filter(gOk), starsLow = upAll.filter(x => !gOk(x)), warns = I.stars.filter(x => x.c.dir === "down");
  /* 같은 화면 아래 장중 결과(idSig55 · kr5)의 55%↑ 연구 신호 중 새 봉에서 난 것 — 요약 줄이 ⭐만 세서 '신호 없음'이라 하고 아래엔 🔬·⤴️가 뜨던 어긋남 수정(2026-12-18) */
  const nb = new Set(I.NEW.map(b => b.ts)), rsNew = G && G.rs ? G.rs.filter(r => nb.has(r.ts)) : [], rsOld = G && G.rs ? G.rs.length - rsNew.length : 0;
  const s55 = [starsNow.length ? `⭐ ${evTxt(starsNow)}` : "", rsNew.length ? `${rsNew.map(r => `${r.at} ${r.vw ? "⤴️" : "🔬"} ${esc(r.nm)} ${r.hit}%`).join(" · ")} <span class="cap-s">(근거·통계 검증·비용 뒤 손익은 아래 장중 화면)</span>` : ""].filter(Boolean).join(" · ");
  const evTxt = list => list.length ? list.map(x => `${idHM(x.m)} ${x.c.dir === "up" ? "⭐" : "⚠️"} ${x.c.name || x.c.pat || x.c.id} <b class="cap-${x.st === "충족" ? "ok" : x.st === "미확인" ? "unk" : "no"}">${x.st}</b>`).join(" · ") : "없음";
  const last = nNew ? I.NEW[nNew - 1].c : I.lastY.c, chg = I.prevClose ? (last / I.prevClose - 1) * 100 : null;
  const sess = `정규장 봉만 이어 붙였어요${I.prefix ? ` · 앞쪽 ${I.prefix}칸은 지연 시세와 안 맞아(시간외·다른 날로 보임) 뺐어요` : ""}${I.outReg > 0 ? ` · 정규장 5분봉 뒤(15:00~ · 시간외) ${I.outReg}칸은 이어 붙이지 않았어요` : ""}`;
  const easy = `<div class="cap-sum">
      <span>💰 캡처 기준 마지막 확정봉 종가 <b>${P$(last)}</b>${chg != null ? ` (전일 대비 ${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%)` : ""} <span class="cap-s">판독 오차 ±${P$(F.rms)}</span>${I.tagPrice != null ? ` · 화면 현재가 표시 ${I.tagSrc === "확인" ? "" : "≈ "}${P$(I.tagPrice)} ${badge(I.tagSrc || "추정")}` : ""}</span>
      ${ocrLine(I)}
      <span><b>${I.st0 === I.st1 && I.st1 === I.st1h ? "캡처를 반영해도 판정이 같아요" : "캡처를 반영하면 판정이 달라져요"}</b> — 지연 시세만: <b>${d0.t || I.st0}</b> → 캡처 반영: ${stLine}</span>
      <span>새로 읽은 봉: ${newTxt}${I.lastDone || I.stale ? "" : " · 진행 중인 마지막 봉은 확정 전이라 뺐어요"} · ${sess}</span>
      <span>새 봉의 55% 이상 신호: ${s55 || "55% 이상 연구 신호 없음"}${rsOld ? ` <span class="cap-s">(캡처 앞 지연 시세 구간의 55% 이상 연구 신호 ${rsOld}건은 아래 장중 화면)</span>` : ""} · ⚠️ 하락 주의: ${evTxt(warns)}${starsLow.length ? ` · <span class="cap-s">55% 미만 ⭐ ${starsLow.length}개는 기본 목록에서 뺐어요${pro ? "(아래 판독 세부)" : ""}</span>` : ""}${I.hid ? ` · 횡보 필터로 숨긴 ⭐ ${I.hid}개` : ""}</span>
    </div>${easyBlock(I, I.Q)}`;
  if (!pro) return wrap(I, easy + `<div class="cap-s">${!I.NEW.length ? "새로 더한 봉이 없어요" : I.volOK ? `새 봉 거래량은 캡처 막대 높이로 추정했어요(오차 ±${Math.round(I.vErr * 100)}% — 이 범위에서 바뀌는 조건은 '미확인')` : "새 봉 거래량은 읽지 못해 거래량 조건은 '미확인'이에요"} · 가격 판독 오차 약 ${F.ticks.toFixed(1)}틱 · 연구 신호(과거 55%+ 적중률): ${I.rsigGate ? "<b>미확인</b>" : "아래 장중 화면에 표시"} · 자세한 판독표는 🧑‍💼 전문가 보기에서 볼 수 있어요</div>`);
  const volTxt = I.volOK ? `거래량 맞춤 오차 ±${Math.round(I.vErr * 100)}%(겹친 봉의 막대 높이 ↔ 실제 거래량) — 새 봉 거래량은 막대 높이로 추정했고, 아래 장중 화면은 오차 범위의 <b>낮은 쪽</b>으로 계산 · 범위 양끝에서 달라지는 조건은 '미확인'` : `<b>새 봉 거래량 미확인</b>${I.vErr != null ? `(맞춤 오차 ${Math.round(I.vErr * 100)}%)` : "(거래량 막대를 못 찾았거나 맞출 쌍 부족)"} — 아래 화면은 새 봉 거래량을 0으로 둔 보수 계산이고, 거래량에 따라 바뀌는 조건은 '미확인'으로 적어요`;
  const trialOn = typeof idTrialOn === "function" && idTrialOn(t);
  const rows = I.NEW.map(b => `<tr><td>${T(b.ts)}</td><td>${idPx(t, b.o)}</td><td>${idPx(t, b.h)}</td><td>${idPx(t, b.l)}</td><td>${idPx(t, b.c)}</td><td>${I.volOK ? `≈${Math.round(I.vk * b.vh).toLocaleString()}` : "미확인"}</td><td>${(I.rb.find(x => x.ts === b.ts) || {}).st || "—"}</td></tr>`).join("");
  const l3 = I.last3.map(x => `<tr><td>${idHM(x.m)} 봉</td><td>EMA9 재돌파 ${x.cross ? "충족" : "불충족"}</td><td>캔들 ${x.candle ? "충족" : "불충족"}</td><td>거래량 1.2배 ${x.vol === x.vol2 ? (x.vol ? "충족" : "불충족") : "미확인"}</td></tr>`).join("");
  const ax = I.snap ? `가격 격자선 ${I.snap.lines}줄로 축 보정(한 칸 ${P$(I.snap.nice)} · 보정 전 오차 ±${P$(F.rms0)})` : "격자선 축 보정 없음";
  const proBox = `<details class="cap-pro" open><summary>판독 세부(전문가)</summary>
      <div class="cap-s">${readTxt(I)}</div>
      <div class="cap-s">지연 시세와 연속으로 맞은 봉 <b>${F.n}개</b>(캡처 ${F.k0 + 1}~${F.k1 + 1}번째 칸) · 가격 맞춤 오차 ±${P$(F.rms)}(약 ${F.ticks.toFixed(1)}틱 · 봉 고저폭의 ${Math.round(F.err * 100)}%) · 1픽셀 ≈ ${P$(Math.abs(F.b))} · 상승·하락 색 일치 ${F.dir == null ? "판단 표본 부족" : Math.round(F.dir * 100) + "%"} · ${ax}</div>
      <div class="cap-s">${volTxt}</div>
      ${I.miss.length ? `<div class="cap-s">⚠️ ${T(I.miss[0])} 봉을 읽지 못해 그 뒤는 이어 붙이지 않았어요</div>` : ""}${I.hmNote ? `<div class="cap-s">⚠️ ${I.hmNote}</div>` : ""}
      ${rows ? tw(`<table class="cap-t"><thead><tr><th>캡처 봉 ${badge("추정")}</th><th>시가</th><th>고가</th><th>저가</th><th>종가</th><th>거래량</th><th>${trialOn ? "▲ 개선 재돌파(RB1)" : "▲ 재돌파"}</th></tr></thead><tbody>${rows}</tbody></table>`) : ""}
      ${l3 ? tw(`<table class="cap-t"><thead><tr><th colspan="4">▲ 5분 재돌파 조건(최근 확정 3봉)${trialOn ? " · 관심종목은 여기에 30분 추세 위·직전 12봉 고가 돌파·VWAP 위가 더해져야 ▲(RB1)" : ""}</th></tr></thead><tbody>${l3}</tbody></table>`) : ""}
      <div class="cap-s">30분 추세 ${I.T1 === "up" ? "위" : I.T1 === "down" ? "아래" : I.T1 === "flat" ? "옆" : "미확인"} · 15분 지지 확인 ${I.held} · 하락 주의 상태 ${I.down}${I.vw != null ? ` · VWAP ${P$(I.vw)}` : ""} · 읽은 가격은 가장 가까운 호가 단위로 반올림</div>
      ${indTable(I, I.Q)}
      ${starsLow.length ? `<details class="id-ref55"><summary>📁 55% 미만 참고 ⭐ ${starsLow.length}개(새 봉)</summary><div class="cap-s">${starsLow.map(x => { const r = idStarGate(t, [x.c], gTrk).rows[0] || {}; return `${evTxt([x])} — ${r.hit != null ? `과거 ${r.hz}분 후 상승 적중률 ${r.hit}%(${r.n}건)` : r.why || "측정 없음"}`; }).join("<br>")}</div></details>` : ""}
      <div class="cap-s">🔬 연구 신호(과거 55%+ 적중률): ${I.rsigGate ? `<b>미확인</b> — ${I.rsigGate}` : "가격 오차 1틱 이하·새 봉 거래량 확인 → 아래 장중 화면의 연구 신호 줄에 캡처 반영 값으로 표시돼요(과거 적중률이지 앞으로의 상승 확률이 아니에요)"}</div>
      ${ocrTable(I)}
      <div class="cap-s">글자 판독은 가격축·가격 표시·헤더 현재가·시간축 숫자만 해요(이 기기 안에서) — 지표 숫자(RSI·스토캐스틱·MACD 값)·등락률은 읽지 않고 같은 지표를 봉에서 직접 계산했어요(증권사는 시간외 봉도 넣어 계산해 값이 조금 다를 수 있어요).</div>
    </details>`;
  return wrap(I, easy + proBox);
}
function headBC(I, mode){
  const pro = mode === "pro", Q = I.Q, F = I.F;
  const whyTxt = I.why.length ? `<div class="cap-why">ⓘ ${I.tier === "B" ? "수치 분석 대신 추정 분석인 이유" : "가격을 확인하지 못한 이유"}: ${I.why.join(" · ")}</div>` : "";
  const lastEst = I.tier === "B" && I.estNew && I.estNew.length ? I.estNew[I.estNew.length - 1] : null;
  const tagTxt = I.tagPrice != null ? `화면 현재가 표시 ${I.tagSrc === "확인" ? "" : "≈ "}${px$(I.t, I.tagPrice)} ${badge(I.tagSrc || "추정")}` : "";
  const est = lastEst ? `<span>💰 캡처 마지막 봉 종가 <b>${px$(I.t, lastEst.c)}</b> <span class="cap-s">(추정 · ${F.src === "axis" ? "가격축 환산 " : ""}±${px$(I.t, F.rms)})</span>${tagTxt ? " · " + tagTxt : ""}</span>` : tagTxt ? `<span>💰 ${tagTxt}</span>` : "";
  const top = `<div class="cap-sum">${est}${ocrLine(I)}<span>${I.lastY ? "아래 장중 화면은 <b>지연 시세만</b>으로 계산한 기존 판정이에요(캡처 값을 섞지 않았어요)." : "지연 시세를 받지 못해 장중 화면은 없어요."}</span><span class="cap-s">해설 자료: ${I.Qsrc}</span></div>`;
  if (!pro) return wrap(I, whyTxt + top + easyBlock(I, Q) + `<div class="cap-s">연구 신호(과거 55%+ 적중률): <b>미확인</b> — 캡처 가격을 확인하지 못해 조건을 볼 수 없어요 · 자세한 판독표는 🧑‍💼 전문가 보기에서 볼 수 있어요</div>`);
  const fitTxt = F && F.axisOnly ? "맞추지 못함 — 가격은 화면 가격축 숫자로 환산" : F ? `가장 길게 맞은 구간 ${F.n}봉 · 오차 ±${px$(I.t, F.rms)}(약 ${(F.ticks || 0).toFixed(1)}틱 · 봉 고저폭의 ${Math.round(F.err * 100)}%) · 색 일치 ${F.dir == null ? "표본 부족" : Math.round(F.dir * 100) + "%"}${I.F2 ? ` · 다른 정렬도 ${I.F2.n}봉 맞음(모호)` : ""}` : "믿을 만한 맞춤 구간 없음";
  const lastK = I.R.bars.length - 1;
  const estRows = I.tier === "B" && I.estNew ? I.estNew.map(b => `<tr><td>${b.lab ? `${b.lab} 눈금 봉` : `${b.k + 1}번째 칸`}${b.k === lastK ? ` <span class="cap-s">(마지막 칸 · 진행 중일 수 있어요)</span>` : ""}</td><td>${idPx(I.t, b.o)}</td><td>${idPx(I.t, b.h)}</td><td>${idPx(I.t, b.l)}</td><td>${idPx(I.t, b.c)}</td></tr>`).join("") : "";
  const proBox = `<details class="cap-pro" open><summary>판독 세부(전문가)</summary>
      <div class="cap-s">${readTxt(I)}</div>
      <div class="cap-s">지연 시세 맞춤: ${fitTxt}</div>
      ${estRows ? tw(`<table class="cap-t"><thead><tr><th>${F && F.axisOnly ? "캡처 마지막 봉들" : "지연 시세 뒤 캡처 봉"} ${badge("추정")}</th><th>시가</th><th>고가</th><th>저가</th><th>종가</th></tr></thead><tbody>${estRows}</tbody></table>`) : ""}
      ${ocrTable(I)}
      ${indTable(I, Q)}
      <div class="cap-s">기존 산식(▲ 재돌파·⭐ 별표·횡보 필터·주의장 연구)은 캡처 값으로 다시 계산하지 않았어요 — 가격이 ${I.tier === "B" ? "추정값" : "미확인"}이라 조건을 확인할 수 없어요. 아래 장중 화면이 있으면 지연 시세 기준 그대로예요.</div>
      <div class="cap-s">${I.tier === "C" ? "C단계 지표는 가격 대신 화면 세로 위치로 계산했어요 — RSI·스토캐스틱·EMA 위아래는 축 배율과 무관해 의미가 있고, MACD는 부호·방향만 봐요. " : ""}글자 판독은 가격축·가격 표시·헤더 현재가·시간축 숫자만 해요 — 화면에 적힌 지표 숫자·등락률은 읽지 않았어요.</div>
    </details>`;
  return wrap(I, whyTxt + top + easyBlock(I, Q) + proBox);
}
function foot(I){
  return `<div class="id-foot"><button type="button" class="id-re" data-capclose="1">✕ 캡처 분석 닫기</button><span>📷 이미지는 이 기기 안에서만 읽었고 저장·전송하지 않았어요 · 판독 숫자도 닫으면 사라져요 · 판독 ${I.msRead}ms · 전체 ${I.msTotal}ms</span></div>`;
}

window.CAPX = { analyze, _test: { readChart, run, fit, classify, gridFit, qual, snapAxis, pixels, ocrScene, oTpl, oLines } };
})();
