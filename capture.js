/* 📷 캡처 분석(시험판) — 2026-12-17 사용자 지시(원호스트 허락) · 설계 docs/2026-12-17-capture-analysis-review.md
 * 증권사 앱 5분봉 차트 캡처를 이 기기 안에서만 픽셀로 읽는다.
 *  · 지연 시세(야후 · 기존 Worker · 같은 90초 캐시)와 겹치는 봉으로 '세로 픽셀 → 가격' 식을 최소제곱으로 맞춘다(축 숫자 OCR 없음).
 *    정렬(캡처의 몇 번째 봉이 몇 시 봉인지)도 맞춤 오차가 가장 작은 위치로 찾는다.
 *  · 겹치지 않는 최근 봉만 이어 붙인다. 진행 중인 마지막 봉은 확정봉이 아니라 뺀다(캡처 시각을 입력해 끝났다고 확인될 때만 넣는다).
 *  · 새 산식 없음 — index.html의 idMtf·idStarEvents·idRender를 그대로 다시 부른다.
 *  · 이미지는 fetch·localStorage·IndexedDB·Cache에 넣지 않는다. 읽은 뒤 비트맵을 닫고 캔버스를 비운다. 판독 숫자도 저장하지 않는다.
 *  · 못 읽거나 지연 시세와 맞지 않으면 숫자를 지어내지 않고 분석하지 않는다(이유만 보인다).
 *  · 거래량을 못 맞추면 새 봉 거래량은 '미확인'이다. 거래량에 따라 바뀌는 조건은 0과 '당일 최대의 3배' 두 경우로 계산해 같을 때만 충족/불충족으로 적는다.
 *  · 시험판: 실제 증권사 화면으로 보정하기 전이다. 합격 기준(최근 봉 오차 ≤ 1틱 등)은 실제 캡처로 다시 잰다.
 */
(function(){
"use strict";
const MAXSIDE = 2600;          // 긴 변 최대 픽셀(휴대폰 캡처는 그대로)
const MIN_PAIR = 8;            // 지연 시세와 겹쳐야 하는 최소 봉 수
const MAX_ERR = 0.2;           // 맞춤 오차 ÷ 겹친 봉의 고저폭 중앙값 — 이보다 크면 거부
const MIN_DIR = 0.85;          // 겹친 봉의 상승·하락 색 일치율 하한
const AMBIG = 1.5;             // 2등 정렬의 오차가 1등의 1.5배 미만이면 '정렬이 모호' → 거부
const isKRt = t => /\.(KS|KQ)$/i.test(t);
const tickOf = (t, p) => !isKRt(t) ? 0.01 : p < 2000 ? 1 : p < 5000 ? 5 : p < 20000 ? 10 : p < 50000 ? 50 : p < 200000 ? 100 : p < 500000 ? 500 : 1000;
const rTick = (t, p) => { const k = tickOf(t, p); return Math.round(p / k) * k; };
const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };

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

/* ── 2. 봉 색 가르기: 파랑이 보이면 국내 규칙(빨강 상승 · 파랑 하락), 아니면 초록 상승 · 빨강 하락 ── */
function colorMask(P){
  const { W, H, px } = P, n = W * H, cls = new Uint8Array(n); let nb = 0, ng = 0;
  for (let i = 0, j = 0; i < n; i++, j += 4){
    const r = px[j], g = px[j + 1], b = px[j + 2];
    if (r >= 150 && g <= 125 && r - g >= 80 && r - b >= 50) cls[i] = 1;
    else if (b >= 140 && b - r >= 60 && b - g >= 20){ cls[i] = 2; nb++; }
    else if (g >= 120 && g - r >= 50 && g - b >= 25){ cls[i] = 3; ng++; }
  }
  const kr = nb >= ng, UP = kr ? 1 : 3, DN = kr ? 2 : 1, m = new Uint8Array(n);
  for (let i = 0; i < n; i++) m[i] = cls[i] === UP ? 1 : cls[i] === DN ? 2 : 0;
  return { m, scheme: kr ? "빨강 상승 · 파랑 하락" : "초록 상승 · 빨강 하락" };
}

/* ── 3. 가로로 긴 선(이동평균선·현재가 점선·가격 표시 상자) 지우기: 봉 몸통 폭의 1.8배보다 긴 가로 줄 ── */
function dropLines(W, H, m){
  const hist = new Map();
  for (let y = 0; y < H; y++){ let x = 0; while (x < W){ const k = m[y * W + x]; if (!k){ x++; continue; } let e = x; while (e < W && m[y * W + e] === k) e++; const L = e - x; if (L >= 3) hist.set(L, (hist.get(L) || 0) + 1); x = e; } }
  let mode = 0, best = 0; for (const [L, c] of hist) if (c > best || (c === best && L < mode)){ best = c; mode = L; }
  const lim = Math.max(4, Math.round(mode * 1.8));
  for (let y = 0; y < H; y++){ let x = 0; while (x < W){ const k = m[y * W + x]; if (!k){ x++; continue; } let e = x; while (e < W && m[y * W + e] === k) e++; if (e - x > lim) m.fill(0, y * W + x, y * W + e); x = e; } }
  return { bodyW: mode, lim };
}

/* ── 4. 같은 색으로 이어진 덩어리 ── */
function components(W, H, m){
  const lab = new Int32Array(W * H), st = new Int32Array(W * H), C = []; let n = 0;
  for (let i = 0; i < W * H; i++){
    if (!m[i] || lab[i]) continue;
    const k = m[i], id = ++n; let sp = 0; st[sp++] = i; lab[i] = id; let x0 = W, x1 = -1, y0 = H, y1 = -1, a = 0;
    while (sp){ const p = st[--sp], x = p % W, y = (p - x) / W; a++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && m[p - 1] === k && !lab[p - 1]){ lab[p - 1] = id; st[sp++] = p - 1; }
      if (x < W - 1 && m[p + 1] === k && !lab[p + 1]){ lab[p + 1] = id; st[sp++] = p + 1; }
      if (y > 0 && m[p - W] === k && !lab[p - W]){ lab[p - W] = id; st[sp++] = p - W; }
      if (y < H - 1 && m[p + W] === k && !lab[p + W]){ lab[p + W] = id; st[sp++] = p + W; } }
    C.push({ k, x0, x1, y0, y1, a, ids: new Set([id]) });
  }
  return { lab, C };
}

/* 배경색 = 가장 흔한 색(16단계로 묶어 센다, 64칸 간격 표본) */
function bgColor(P){
  const { W, H, px } = P, cnt = new Map(); let best = 0, key = 0;
  for (let i = 0; i < W * H; i += 64){ const j = i * 4, k = (px[j] >> 4) << 8 | (px[j + 1] >> 4) << 4 | (px[j + 2] >> 4), n = (cnt.get(k) || 0) + 1; cnt.set(k, n); if (n > best){ best = n; key = k; } }
  return [((key >> 8) & 15) * 16 + 8, ((key >> 4) & 15) * 16 + 8, (key & 15) * 16 + 8];
}

/* ── 5. 봉·거래량 막대 찾기 ── */
function readChart(P){
  const { W, H } = P, { m, scheme } = colorMask(P), ln = dropLines(W, H, m), { lab, C } = components(W, H, m);
  const maxW = Math.max(8, W * 0.05);
  let O = C.filter(c => c.a >= 3 && c.x1 - c.x0 + 1 <= maxW && c.y1 - c.y0 + 1 >= 2 && c.y1 - c.y0 + 1 <= H * 0.7);
  /* 다른 색 선이 가로질러 둘로 갈라진 같은 봉 합치기 */
  const gapY = Math.max(4, Math.round(H / 500));
  /* 이동평균선 여러 개가 같은 자리에서 꼬리를 가로지르면 틈이 10~20px까지 벌어진다(합성 캡처 시험: 꼬리 끝을 2틱 놓침).
     틈이 배경색 없이 다른 색 선으로만 채워져 있을 때만 잇는다 — 봉과 아래 거래량 막대처럼 배경이 끼어 있으면 잇지 않는다. */
  const bgc = bgColor(P), px = P.px, isBg = (x, y) => { const j = (y * W + x) * 4; return Math.abs(px[j] - bgc[0]) + Math.abs(px[j + 1] - bgc[1]) + Math.abs(px[j + 2] - bgc[2]) < 45; };
  const filled = (A, B) => { const x = Math.round((Math.max(A.x0, B.x0) + Math.min(A.x1, B.x1)) / 2), ya = Math.min(A.y1, B.y1) + 1, yb = Math.max(A.y0, B.y0) - 1;
    if (yb - ya + 1 > H * 0.04) return false; let nb = 0; for (let y = ya; y <= yb; y++) if (isBg(x, y)) nb++; return nb <= 1; };
  O.sort((a, b) => a.x0 - b.x0);
  for (let i = 0; i < O.length; i++){ if (!O[i]) continue; for (let j = i + 1; j < O.length; j++){
    const A = O[i], B = O[j]; if (!B) continue; if (B.x0 > A.x1) break; if (A.k !== B.k) continue;
    const ov = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0) + 1, wmin = Math.min(A.x1 - A.x0, B.x1 - B.x0) + 1;
    const gy = Math.max(A.y0, B.y0) - Math.min(A.y1, B.y1);
    if (ov >= 0.5 * wmin && (gy <= gapY || filled(A, B))){ A.x0 = Math.min(A.x0, B.x0); A.x1 = Math.max(A.x1, B.x1); A.y0 = Math.min(A.y0, B.y0); A.y1 = Math.max(A.y1, B.y1); A.a += B.a; B.ids.forEach(x => A.ids.add(x)); O[j] = null; }
  } }
  O = O.filter(Boolean);
  /* 거래량 막대 = 바닥선이 같은 막대 무리 */
  const cnt = new Map(); for (const c of O) for (let d = -1; d <= 1; d++) cnt.set(c.y1 + d, (cnt.get(c.y1 + d) || 0) + 1);
  let yb = null, ybN = 0; for (const [y, n] of cnt) if (n > ybN){ ybN = n; yb = y; }
  let V = [];
  if (ybN >= Math.max(8, O.length * 0.2)){ V = O.filter(c => Math.abs(c.y1 - yb) <= 2); const vTop = Math.min(...V.map(c => c.y0)); O = O.filter(c => Math.abs(c.y1 - yb) > 2 && c.y1 < vTop); }
  /* 글자(등락률·가격 숫자) 걸러내기: 키가 작고(화면 높이 2% 이하) 위·아래 끝이 같은 덩어리 3개 이상이 거의 붙어 있는 줄.
     호가 단위가 큰 종목은 고가·저가가 같은 봉이 흔해서, 키·간격 조건 없이 거르면 진짜 봉을 지운다(합성 캡처 시험에서 확인). */
  const txt = new Set(), hMax = Math.max(6, H * 0.02);
  for (const c of O){
    const h = c.y1 - c.y0 + 1; if (h > hMax || txt.has(c)) continue;
    const same = O.filter(d => Math.abs(d.y0 - c.y0) <= 2 && Math.abs(d.y1 - c.y1) <= 2).sort((a, b) => a.x0 - b.x0), gapMax = Math.max(3, 0.6 * h);
    let run = [same[0]];
    for (let i = 1; i <= same.length; i++){
      const d = same[i];
      if (d && d.x0 - run[run.length - 1].x1 <= gapMax){ run.push(d); continue; }
      if (run.length >= 3) run.forEach(x => txt.add(x));
      run = d ? [d] : [];
    }
  }
  O = O.filter(c => !txt.has(c));
  if (O.length < 10) return { fail: "차트에서 봉을 충분히 찾지 못했어요(10개 미만). 5분봉 차트가 크게 보이게 캡처해 주세요" };
  /* 같은 간격으로 늘어선 가장 긴 줄 = 봉 */
  O.sort((a, b) => (a.x0 + a.x1) - (b.x0 + b.x1));
  const cx = c => (c.x0 + c.x1) / 2, diffs = []; for (let i = 1; i < O.length; i++){ const d = cx(O[i]) - cx(O[i - 1]); if (d >= 2) diffs.push(d); }
  const s0 = med(diffs); if (!s0) return { fail: "봉 간격을 찾지 못했어요" };
  const chains = []; let cur = [O[0]];
  for (let i = 1; i < O.length; i++){
    const d = (cx(O[i]) - cx(cur[cur.length - 1] || O[i - 1])) / s0, last = cur[cur.length - 1];
    if (d < 0.5){ if (last && O[i].a > last.a) cur[cur.length - 1] = O[i]; continue; }
    if (d <= 1.5) cur.push(O[i]);
    else if (d <= 3.5){ for (let g = 1; g < Math.round(d); g++) cur.push(null); cur.push(O[i]); }
    else { chains.push(cur); cur = [O[i]]; }
  }
  chains.push(cur);
  const real = ch => ch.filter(Boolean).length, K = chains.sort((a, b) => real(b) - real(a))[0];
  if (real(K) < 10) return { fail: "고르게 늘어선 봉 10개 이상을 찾지 못했어요" };
  const kd = []; for (let i = 1; i < K.length; i++) if (K[i] && K[i - 1]) kd.push(cx(K[i]) - cx(K[i - 1]));
  const s = med(kd), regular = kd.filter(d => d >= 0.8 * s && d <= 1.2 * s).length / Math.max(1, kd.length);
  if (regular < 0.7) return { fail: "봉 간격이 고르지 않아 읽을 수 없어요(확대·축소 중 캡처는 피해 주세요)" };
  /* 봉마다 고가·저가(꼬리 끝)·몸통 위·아래 */
  const bars = K.map(c => {
    if (!c) return null;
    let mw = 0; const rows = [];
    for (let y = c.y0; y <= c.y1; y++){ let w = 0; for (let x = c.x0; x <= c.x1; x++) if (c.ids.has(lab[y * W + x])) w++; rows.push(w); if (w > mw) mw = w; }
    const thr = Math.max(2, 0.6 * mw); let bt = null, bb = null; rows.forEach((w, i) => { if (w >= thr){ if (bt == null) bt = c.y0 + i; bb = c.y0 + i; } });
    if (bt == null){ bt = bb = Math.round((c.y0 + c.y1) / 2); }
    const vb = V.find(v => Math.abs(cx(v) - cx(c)) <= 0.45 * s);
    return { up: c.k === 1, yh: c.y0, yl: c.y1, yt: bt, yb: bb, x: cx(c), vh: vb ? yb - vb.y0 + 1 : null };
  });
  return { bars, scheme, spacing: s, bodyW: ln.bodyW, vol: V.length > 0, W, H };
}

/* ── 6. 지연 시세와 맞추기(정렬 + 가격 축) ── */
function fit(t, X, Y){
  const N = X.length, M = Y.length, cand = [];
  for (let s = -(N - 1); s <= M - 1; s++){
    const P = [], Q = [], pairs = [];
    for (let i = 0; i < N - 1; i++){ const j = i + s; if (j < 0 || j >= M || !X[i]) continue; pairs.push([i, j]);
      const r = X[i], b = Y[j]; P.push(b.h, b.l, Math.max(b.o, b.c), Math.min(b.o, b.c)); Q.push(r.yh, r.yl, r.yt, r.yb); }
    if (pairs.length < MIN_PAIR) continue;
    const n = P.length, mq = Q.reduce((a, b) => a + b, 0) / n, mp = P.reduce((a, b) => a + b, 0) / n;
    let sqq = 0, sqp = 0; for (let k = 0; k < n; k++){ sqq += (Q[k] - mq) ** 2; sqp += (Q[k] - mq) * (P[k] - mp); }
    if (!(sqq > 0)) continue; const b1 = sqp / sqq, a0 = mp - b1 * mq; if (!(b1 < 0)) continue;   // 화면 아래로 갈수록 가격이 낮아야 한다
    let se = 0; for (let k = 0; k < n; k++) se += (P[k] - (a0 + b1 * Q[k])) ** 2;
    const rms = Math.sqrt(se / n), rng = med(pairs.map(([, j]) => Y[j].h - Y[j].l)) || 0;
    let dn = 0, dk = 0; for (const [i, j] of pairs){ const b = Y[j]; if (Math.abs(b.c - b.o) < 2 * tickOf(t, b.c)) continue; dn++; if ((b.c > b.o) === X[i].up) dk++; }
    cand.push({ s, a: a0, b: b1, rms, err: rng > 0 ? rms / rng : Infinity, dir: dn >= 5 ? dk / dn : null, n: pairs.length, pairs });
  }
  cand.sort((x, y) => x.err - y.err);
  return cand;
}

/* ── 7. 분석 ── */
async function analyze(o){
  const t = o.t, c0 = o.c, d = c0.d, nowReal = Date.now() / 1000, kr = isKRt(t);
  const off = d.gmtoffset || 0;
  let P = await pixels(o.file); o.file = null;
  let R; try { R = readChart(P); } finally { P.px = null; P = null; }
  if (R.fail) return { ok: false, msg: R.fail };
  const A0 = idMtf(d, nowReal); if (!A0) return { ok: false, msg: "지연 시세로 장중 계산을 하지 못했어요" };
  const Y = A0.tf[5].filter(r => r.done);
  if (Y.length < MIN_PAIR) return { ok: false, msg: "지연 시세의 확정 5분봉이 너무 적어요" };
  const X = R.bars, cand = fit(t, X, Y);
  if (!cand.length) return { ok: false, msg: `캡처 봉 ${X.filter(Boolean).length}개를 지연 시세와 ${MIN_PAIR}봉 이상 겹치게 맞출 수 없었어요. 입력한 티커(${t})와 캡처 종목이 같은지 확인해 주세요` };
  const F = cand[0], F2 = cand.find(x => x.s !== F.s && Math.abs(x.s - F.s) > 1);
  const why = [];
  if (!(F.err <= MAX_ERR)) why.push(`가격 맞춤 오차가 커요(봉 폭의 ${Math.round(F.err * 100)}% · 기준 ${MAX_ERR * 100}% 이하)`);
  if (F.dir != null && F.dir < MIN_DIR) why.push(`겹친 봉의 상승·하락 색이 지연 시세와 ${Math.round(F.dir * 100)}%만 맞아요(기준 ${MIN_DIR * 100}%)`);
  if (F2 && F2.err < F.err * AMBIG && F.err > 0.02) why.push("캡처 봉이 몇 시 봉인지 하나로 정해지지 않아요(정렬 모호)");
  if (why.length) return { ok: false, msg: `캡처를 지연 시세와 맞추지 못해 분석하지 않았어요 — ${why.join(" · ")}. 입력한 티커(${t})와 캡처 종목이 같은지, 5분봉 차트인지 확인해 주세요` };
  /* 새 봉 = 지연 시세 확정봉 뒤의 캡처 봉 */
  const M = Y.length, lastY = Y[M - 1], firstI = M - F.s, N = X.length;
  const capEndBarTs = lastY.ts + 300 * (N - 1 + F.s - (M - 1));          // 캡처 마지막 봉(진행 중일 수 있음) 시작 시각
  const regEnd = kr ? (d.reg && d.reg.start ? d.reg.start + 21600 : null) : (d.reg && d.reg.end) || null;   // 국장 야후 5분봉은 15:00 전까지
  const L = ts => idLocal(ts, off);
  /* 캡처 시각: 입력값(시:분) → 캡처 마지막 봉과 같은 날로 */
  let hmTs = null, hmNote = "";
  if (o.hm && /^\d{1,2}:\d{2}$/.test(o.hm)){ const [h, mi] = o.hm.split(":").map(Number), Ld = L(capEndBarTs); hmTs = capEndBarTs - Ld.m * 60 + (h * 60 + mi) * 60;
    if (hmTs < capEndBarTs){ hmNote = `입력한 캡처 시각 ${o.hm}이 캡처 마지막 봉(${idHM(Ld.m)} 시작)보다 앞서 무시했어요`; hmTs = null; } }
  const lastDone = hmTs != null && hmTs >= capEndBarTs + 300;          // 입력 시각이 마지막 봉 끝을 지났을 때만 그 봉도 확정
  const NEW = [], miss = [];
  for (let i = Math.max(0, firstI); i < N; i++){
    if (i === N - 1 && !lastDone) break;
    const ts = lastY.ts + 300 * (i + F.s - (M - 1));
    if (L(ts).day !== lastY.day || (regEnd && ts + 300 > regEnd)) break;   // 다른 날·정규장 밖이면 이어 붙이지 않는다
    const r = X[i]; if (!r){ miss.push(ts); break; }                       // 못 읽은 봉에서 멈춘다(뒤를 지어내지 않음)
    const p = y => F.a + F.b * y, hi = rTick(t, p(r.yh)), lo = rTick(t, p(r.yl)), top = rTick(t, p(r.yt)), bot = rTick(t, p(r.yb));
    const op = r.up ? bot : top, cl = r.up ? top : bot;
    NEW.push({ ts, o: op, h: Math.max(hi, op, cl), l: Math.min(lo, op, cl), c: cl, vh: r.vh, i });
  }
  if (capEndBarTs <= lastY.ts) return { ok: false, msg: "캡처가 지연 시세보다 새롭지 않아요 — 지금 지연 시세 화면과 같은 구간이에요" };
  if (L(capEndBarTs).day !== lastY.day) return { ok: false, msg: `오늘 지연 시세가 아직 없어 캡처 봉의 시각을 맞출 수 없어요${kr ? "(국장은 09:20쯤부터 가능)" : ""}` };
  /* 거래량: 겹친 봉으로 비례식 맞춤 · 오차가 크면 미확인 */
  let vk = null, vErr = null;
  const vp = F.pairs.filter(([i, j]) => X[i].vh && Y[j].v > 0).map(([i, j]) => [X[i].vh, Y[j].v]);
  if (vp.length >= 6){ const k = vp.reduce((a, [h, v]) => a + h * v, 0) / vp.reduce((a, [h]) => a + h * h, 0); vErr = med(vp.map(([h, v]) => Math.abs(k * h - v) / v)); if (vErr <= 0.3) vk = k; }
  const volOK = vk != null && NEW.every(b => b.vh != null);
  const dayMaxV = Math.max(1, ...Y.filter(b => b.day === lastY.day).map(b => b.v));
  /* 이어 붙인 자료(지연 시세 확정봉 + 캡처 확정봉). 거래량 미확인이면 0(보수)과 당일 최대 3배 두 벌 */
  const firstNewTs = NEW.length ? NEW[0].ts : lastY.ts + 300;
  const base = d.bars.filter(b => b[0] < firstNewTs && b[0] <= lastY.ts);
  const mk = vf => base.concat(NEW.map(b => [b.ts, b.o, b.h, b.l, b.c, vf(b)]));
  const endTs = NEW.length ? NEW[NEW.length - 1].ts + 300 : lastY.ts + 300;
  const now = hmTs != null ? Math.max(hmTs, endTs) : endTs;
  const dd = bars => ({ ...d, bars, lastTrade: endTs, price: NEW.length ? NEW[NEW.length - 1].c : lastY.c, fetchedAt: now });
  const dLo = dd(mk(b => volOK ? Math.round(vk * b.vh) : 0)), dHi = volOK ? dLo : dd(mk(() => dayMaxV * 3));
  const A1 = idMtf(dLo, now), A1h = idMtf(dHi, now);
  if (!A1) return { ok: false, msg: "이어 붙인 자료로 장중 계산을 하지 못했어요" };
  const w52 = typeof idW52Lo === "function" ? idW52Lo(t) : null;
  /* 🧪 시험 적용(index.html ID_TRIAL · 원호스트 승인 2026-12-17): 시험 종목이면 ⭐ 횡보 별표 숨김 · ▲ = RB1 — 화면(idRender)과 같은 함수. 아니면 그대로 */
  const trS = (A, S) => { const r = typeof idTrialStars === "function" ? idTrialStars(t, A, S) : null; return r ? r.stars : S; };
  const trE = (dd0, A) => (typeof idTrialRb === "function" ? idTrialRb(t, dd0, A) : null) || A.E.bars || [];
  const S0 = trS(A0, idStarEvents({ ...d, w52lo: w52 }, nowReal)), S1 = trS(A1, idStarEvents({ ...dLo, w52lo: w52 }, now)), S1h = volOK ? S1 : trS(A1h, idStarEvents({ ...dHi, w52lo: w52 }, now));
  const tri = (a, b) => a === b ? (a ? "충족" : "불충족") : "미확인";
  const newSet = new Set(NEW.map(b => b.ts));
  const evKey = ev => ev.items.map(c => ev.ts + "|" + (c.id || c.pat) + "|" + c.dir);
  const k1 = new Set(S1.filter(ev => newSet.has(ev.ts)).flatMap(evKey)), k2 = new Set(S1h.filter(ev => newSet.has(ev.ts)).flatMap(evKey));
  const evAll = new Map(); for (const ev of S1.concat(S1h)) if (newSet.has(ev.ts)) for (const c of ev.items){ const k = ev.ts + "|" + (c.id || c.pat) + "|" + c.dir; if (!evAll.has(k)) evAll.set(k, { ts: ev.ts, m: ev.m, c, st: tri(k1.has(k), k2.has(k)) }); }
  const rb1 = new Set(trE(dLo, A1).map(z => z.ts)), rb2 = new Set(trE(dHi, A1h).map(z => z.ts));
  const lagMin = Math.round((nowReal - (lastY.ts + 300)) / 60);
  const info = { t, off, name: o.name || "", kr, F, X, R, NEW, miss, volOK, vErr, vk, hmTs, hmNote, lastDone, capEndBarTs, lastY, now, nowReal, lagMin, fileTs: o.fileTs || null,
    st0: A0.state, st1: A1.state, st1h: A1h.state, T1: A1.T ? A1.T.dir : null, held: tri(!!A1.P.held, !!A1h.P.held), down: tri(A1.state === "down", A1h.state === "down"),
    rb: NEW.map(b => ({ ts: b.ts, st: tri(rb1.has(b.ts), rb2.has(b.ts)) })), stars: [...evAll.values()],
    s0new: S0.filter(ev => ev.ts > lastY.ts - 3600).length, last3: (A1.E.last3 || []).map((z, i) => ({ ...z, vol2: ((A1h.E.last3 || [])[i] || {}).vol })) };
  const rO = { c: { at: now, d: dLo }, t, name: o.name || "", now, head: mode => head(info, mode), foot: foot(info) };
  return { ok: true, o: rO, info };
}

/* ── 8. 화면(머리말) — 아래는 기존 장중 분석 화면(idRender) 그대로 ── */
function head(I, mode){
  const d0 = ID_STATE[I.st0] || {}, d1 = ID_STATE[I.st1] || {}, d1h = ID_STATE[I.st1h] || {};
  const t = I.t, P$ = p => idPx(t, p), T = ts => idHM(idLocal(ts, I.off).m);
  return headHTML(I, mode, { d0, d1, d1h, P$, T });
}
function headHTML(I, mode, z){
  const { d0, d1, d1h, P$, T } = z, pro = mode === "pro", L = I.lastY;
  const capRange = `${T(I.capEndBarTs)}~${T(I.capEndBarTs + 300)} 사이`;
  const capTxt = I.hmTs != null ? `<b>${T(I.hmTs)}</b> <span class="cap-s">입력값</span> · 차트로 확인된 범위 ${capRange}` : `<b>${capRange}</b> <span class="cap-s">차트 마지막 봉 위치로 확인 · 정확한 시각은 미확인</span>`;
  const fileTxt = I.fileTs ? ` · 파일 시각 ${new Date(I.fileTs).toTimeString().slice(0, 5)}(참고 — 기기마다 캡처 시각과 다를 수 있어요)` : "";
  const nowTxt = T(I.nowReal);   // 다른 시각들과 같은 시장 현지 시각으로
  const nNew = I.NEW.length, newTxt = nNew ? `${T(I.NEW[0].ts)}~${T(I.NEW[nNew - 1].ts + 300)} 확정봉 ${nNew}개` : "새 확정봉 없음";
  const stLine = I.st1 === I.st1h ? `<b>${d1.t || I.st1}</b>` : `<b>미확인</b> <span class="cap-s">(새 봉 거래량에 따라 ${d1.t || I.st1} 또는 ${d1h.t || I.st1h})</span>`;
  const starsNow = I.stars.filter(x => x.c.dir === "up"), warns = I.stars.filter(x => x.c.dir === "down");
  const evTxt = list => list.length ? list.map(x => `${idHM(x.m)} ${x.c.dir === "up" ? "⭐" : "⚠️"} ${x.c.name || x.c.pat || x.c.id} <b class="cap-${x.st === "충족" ? "ok" : x.st === "미확인" ? "unk" : "no"}">${x.st}</b>`).join(" · ") : "없음";
  const volTxt = I.volOK ? `거래량 맞춤 오차 ${Math.round(I.vErr * 100)}% — 새 봉 거래량은 캡처 판독값` : `<b>새 봉 거래량 미확인</b>${I.vErr != null ? `(맞춤 오차 ${Math.round(I.vErr * 100)}%)` : "(거래량 막대를 찾지 못함)"} — 아래 화면은 새 봉 거래량을 0으로 둔 보수 계산이고, 거래량에 따라 바뀌는 조건은 이 표의 '미확인'을 보세요`;
  const tickE = (I.F.rms / tickOf(I.t, L.c));
  const easy = `<div class="cap-sum"><b>${I.st0 === I.st1 && I.st1 === I.st1h ? "캡처를 반영해도 판정이 같아요" : "캡처를 반영하면 판정이 달라져요"}</b>
      <span>지연 시세만: <b>${d0.t || I.st0}</b> → 캡처 반영: ${stLine}</span>
      <span>새로 읽은 봉: ${newTxt}${I.lastDone ? "" : " · 진행 중인 마지막 봉은 확정 전이라 뺐어요"}</span>
      <span>새 봉의 ⭐ 연구 후보: ${evTxt(starsNow)} · ⚠️ 하락 주의: ${evTxt(warns)}</span></div>`;
  const rows = I.NEW.map(b => `<tr><td>${T(b.ts)}</td><td>${P$(b.o)}</td><td>${P$(b.h)}</td><td>${P$(b.l)}</td><td>${P$(b.c)}</td><td>${I.volOK ? Math.round(I.vk * b.vh).toLocaleString() : "미확인"}</td><td>${(I.rb.find(x => x.ts === b.ts) || {}).st || "—"}</td></tr>`).join("");
  const l3 = I.last3.map(x => `<tr><td>${idHM(x.m)} 봉</td><td>EMA9 재돌파 ${x.cross ? "충족" : "불충족"}</td><td>캔들 ${x.candle ? "충족" : "불충족"}</td><td>거래량 1.2배 ${I.volOK ? (x.vol ? "충족" : "불충족") : (x.vol === x.vol2 ? (x.vol ? "충족" : "불충족") : "미확인")}</td></tr>`).join("");
  const proBox = pro ? `<details class="cap-pro" open><summary>판독 세부(전문가)</summary>
      <div class="cap-s">캡처 봉 ${I.X.filter(Boolean).length}개 인식(봉 간격 ${I.R.spacing.toFixed(1)}px · ${I.R.scheme}) · 지연 시세와 겹친 봉 ${I.F.n}개 · 가격 맞춤 오차 ±${P$(I.F.rms)}(약 ${tickE.toFixed(1)}틱 · 봉 고저폭의 ${Math.round(I.F.err * 100)}%) · 1픽셀 ≈ ${P$(Math.abs(I.F.b))} · 상승·하락 색 일치 ${I.F.dir == null ? "판단 표본 부족" : Math.round(I.F.dir * 100) + "%"}</div>
      <div class="cap-s">${volTxt}</div>
      ${I.miss.length ? `<div class="cap-s">⚠️ ${T(I.miss[0])} 봉을 읽지 못해 그 뒤는 이어 붙이지 않았어요</div>` : ""}${I.hmNote ? `<div class="cap-s">⚠️ ${I.hmNote}</div>` : ""}
      ${rows ? `<table class="cap-t"><thead><tr><th>캡처 봉</th><th>시가</th><th>고가</th><th>저가</th><th>종가</th><th>거래량</th><th>${typeof idTrialOn === "function" && idTrialOn(I.t) ? "▲ 개선 재돌파(RB1 · 시험)" : "▲ 재돌파"}</th></tr></thead><tbody>${rows}</tbody></table>` : ""}
      ${l3 ? `<table class="cap-t"><thead><tr><th colspan="4">▲ 5분 재돌파 조건(최근 확정 3봉)${typeof idTrialOn === "function" && idTrialOn(I.t) ? " · 🧪 시험 종목은 여기에 30분 추세 위·직전 12봉 고가 돌파·VWAP 위가 더해져야 ▲(RB1)" : ""}</th></tr></thead><tbody>${l3}</tbody></table>` : ""}
      <div class="cap-s">30분 추세 ${I.T1 === "up" ? "위" : I.T1 === "down" ? "아래" : I.T1 === "flat" ? "옆" : "미확인"} · 15분 지지 확인 ${I.held} · 하락 주의 상태 ${I.down} · 읽은 가격은 가장 가까운 호가 단위로 반올림 · 캡처 판독값은 ±${P$(I.F.rms)} 오차가 있어요</div>
      <div class="cap-s">연구 항목(v3.1) — 판정에 쓰지 않아요. 검증을 통과한 산식이 생기면 여기에 충족/불충족/미확인으로 표시해요.</div>
    </details>` : `<div class="cap-s">${I.volOK ? "새 봉 거래량은 캡처에서 읽은 값이에요" : "새 봉 거래량은 읽지 못해 거래량 조건은 '미확인'이에요"} · 가격 판독 오차 약 ${tickE.toFixed(1)}틱 · 자세한 판독표는 🧑‍💼 전문가 보기에서 볼 수 있어요</div>`;
  return `<div class="cap-card">
    <div class="cap-h"><b>📷 캡처 분석 결과</b><span class="lv2">시험판</span><span class="cap-s">실제 증권사 화면으로 보정하기 전 — 판독 오차가 있을 수 있어요</span></div>
    <table class="cap-time"><tbody>
      <tr><th>분석 시각</th><td><b>${nowTxt}</b> <span class="cap-s">지금(${I.kr ? "한국" : "미국 동부"} 시각)</span></td></tr>
      <tr><th>지연 시세 기준</th><td><b>${T(L.ts)}~${T(L.ts + 300)}</b> 확정봉까지 <span class="cap-s">야후 · 지금보다 약 ${I.lagMin}분 늦음</span></td></tr>
      <tr><th>캡처 시각</th><td>${capTxt}${fileTxt}</td></tr>
      <tr><th>아래 분석 기준</th><td><b>${T(I.now)}</b> <span class="cap-s">캡처의 마지막 확정봉 끝(또는 입력한 캡처 시각) 기준으로 다시 계산</span></td></tr>
    </tbody></table>
    ${easy}${proBox}
  </div>`;
}
function foot(I){
  return `<div class="id-foot"><button type="button" class="id-re" data-capclose="1">✕ 캡처 분석 닫기</button><span>📷 이미지는 이 기기 안에서만 읽었고 저장·전송하지 않았어요 · 판독 숫자도 닫으면 사라져요</span></div>`;
}

window.CAPX = { analyze, _test: { readChart, fit, colorMask } };
})();
