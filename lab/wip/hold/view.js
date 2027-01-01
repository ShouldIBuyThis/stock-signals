// 한 화면 캡처: node view.js <open|pc> <티커>  — 처음 / 방법 비교 / 미리 계산
const { open } = require(process.env.SP + '/all/lib.js'); const [k, T] = process.argv.slice(2), O = process.env.SP + '/hold/cap/';
const K = { open: { w: 768, h: 900 }, pc: { w: 1280, h: 800 } }[k];
const P = { NVDA: { a: 168.56, q: 30 }, '000660.KS': { a: 1560000, q: 5 }, SOXL: { a: 58, q: 100 } };
(async () => {
  const o = await open({ ...K, dpr: 2, ls: { 'ss-hold': JSON.stringify({ v: 1, p: P, s: [] }) } }), p = o.p; p.setDefaultTimeout(8000); await o.go(''); await p.waitForFunction(() => window.HOLD);
  await p.evaluate(t => { state.holdings = ['NVDA', '000660.KS', 'SOXL', 'AMAT']; HOLD.open(t); }, T); await p.waitForSelector('.hsw .hs-br'); await p.waitForTimeout(400);
  const go = async (q, d, n) => { await p.evaluate(([q, d]) => { const s = document.querySelector(q), B = document.querySelector('.hs-b'); B.scrollTop = q ? B.scrollTop + s.getBoundingClientRect().top - B.getBoundingClientRect().top - d : 0; }, [q, d]); await p.waitForTimeout(250); await p.screenshot({ path: `${O}v-${k}-${n}.png` }); };
  await p.screenshot({ path: `${O}v-${k}-1.png` }); await go('#hsWay', 14, 2); await go('#hsSim', 14, 3); console.log(k, T, JSON.stringify(p.errs)); await o.b.close();
})().catch(e => { console.error(String(e).slice(0, 400)); process.exit(1); });
