/* 아이폰(SwiftUI)의 줄·칸 배치를 그대로 따라 계산한다 — 웹 화면의 flex로 어림하던 것을 바꿨다(1.4.0 실적 달력의 두 자리 날짜가 실제 아이폰에서만 잘린 까닭).
   지키는 규칙: ① 늘어나는 여백은 8포인트 아래로 줄지 않고, 자리는 글자보다 먼저 가진다 ② 크기를 정한 칸은 줄지 않는다 — 안이 넘치면 가운데를 기준으로 양쪽으로 넘친다
   ③ 남는 자리는 덜 늘어나는 것부터 똑같이 나눠 갖는다 ④ 글자는 minimumScaleFactor까지 줄고, 그래도 모자라면 … 이 된다 */
const GAP = process.env.GAP === undefined ? 8 : +process.env.GAP;
module.exports = (width, lead) => {
  const fix = (n, v) => n.k === 's' && n.size && n.size[v ? 'height' : 'width'] || 0, H = n => n.font.z * 1.2;
  const flexible = x => x.k === 'g' && x.n === null, key = (a, b) => a + ',' + b, memo = new Map();
  function size(n, w, h) { let m = memo.get(n); if (!m) memo.set(n, m = {}); const k = key(w, h); return m[k] || (m[k] = calc(n, w, h)); }
  function calc(n, w, h) {
    if (n.k === 't') { const f = width(n.text, n.font); if (n.lineLimit === 1 || f <= w) return [Math.min(f, w), H(n)]; const c = Math.min(n.lineLimit || 99, Math.ceil(f * 1.06 / Math.max(w, 1))); return [Math.min(f, w), c * H(n)]; }
    if (n.k === 'i') { const z = n.imageSize; if (z) return [z.width, z.height]; const k = Math.min(w / n.m.w, h / n.m.h); return k === Infinity ? [Infinity, Infinity] : [n.m.w * k, n.m.h * k]; }
    const fw = fix(n, 0), fh = fix(n, 1), [a, b, c, d] = n.pad, r = lay(n, Math.max(0, (fw || w) - b - d), Math.max(0, (fh || h) - a - c)); return [fw || r.w + b + d, fh || r.h + a + c];
  }
  /** 칸 안의 것들을 나눠 놓는다. main = 늘어놓는 방향의 자리 */
  function lay(n, w, h) {
    const v = n.v ? 1 : 0, main = v ? h : w, cross = v ? w : h, ask = (x, m) => v ? size(x, cross, m) : size(x, m, cross), out = new Map(), F = n.a.filter(flexible), solid = n.a.filter(x => x.k !== 'g');
    let left = main - n.a.reduce((s, x) => s + (x.k === 'g' ? x.n === null ? GAP : x.n : 0), 0); const order = solid.map(x => [x, ask(x, Infinity)[v] - ask(x, 0)[v]]).sort((p, q) => p[1] - q[1] || 0);
    order.forEach(([x], i) => { const s = ask(x, Math.max(0, left === Infinity ? Infinity : left / (order.length - i))); out.set(x, s); left -= s[v]; });
    const g = F.length ? left === Infinity ? Infinity : GAP + Math.max(0, left) / F.length : 0; n.a.forEach(x => { if (x.k === 'g') { const s = [0, 0]; s[v] = x.n === null ? g : x.n; out.set(x, s); } });
    let m = 0, c = 0; n.a.forEach(x => { const s = out.get(x); m += s[v]; c = Math.max(c, s[1 - v]); }); return { w: v ? c : m, h: v ? m : c, out, v };
  }
  /** 그릴 것을 한 줄로 늘어놓는다: [무엇, x, y, 폭, 높이, 바로 위의 둥근 칸] */
  function place(n, x, y, w, h, L, clip) {
    if (n.k !== 's') { L.push({ n, x, y, w, h, clip }); return L; }
    const me = { n, x, y, w, h, clip }; L.push(me); if (n.cornerRadius) clip = me; const [a, b, c, d] = n.pad, iw = Math.max(0, w - b - d), ih = Math.max(0, h - a - c), r = lay(n, iw, ih), mid = (q, p) => lead && p < q ? 0 : (q - p) / 2, X = x + b + mid(iw, r.w), Y = y + a + mid(ih, r.h); let at = 0;
    for (const q of n.a) { const s = r.out.get(q); if (q.k !== 'g') place(q, r.v ? X : X + at, r.v ? Y + at : n.c ? Y + (r.h - s[1]) / 2 : Y, s[0], s[1], L, clip); at += s[r.v]; }
    return L;
  }
  return (root, w, h) => place(root, 0, 0, w, h, [], null);
};
