/* 로봇 따라하기 사실 묶음을 진짜 Gemini가 어떻게 설명하는지 받아 본다(읽기 전용 · GitHub Actions에서만). 사용: node tools/rg-live.js [질문 파일]
   tools/rg-live.json = [[로봇, 질문, 사실 묶음]…]. 사이트 주소로 연 빈 화면에서 중계 서버로만 보낸다. 한도(1분 5번·하루 40번) 안에서 13초 간격. 답은 @@RG…@@로 찍는다. */
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { chromium } = require(process.env.PW || 'playwright-core'), SITE = 'https://shouldibuythis.github.io/stock-signals/', API = fs.readFileSync(path.join(__dirname, '..', 'ai-ui.js'), 'utf8').match(/https:\/\/stock-ai\.[a-z0-9-]+\.workers\.dev\//)[0], L = JSON.parse(fs.readFileSync(path.join(__dirname, process.argv[2] || 'rg-live.json'), 'utf8')), nap = t => new Promise(r => setTimeout(r, t));
(async () => {
  const b = await chromium.launch({ channel: process.env.CHROME || 'chrome', args: ['--no-sandbox'] }), p = await b.newPage(), out = [];
  await p.route('**/*', r => { const u = r.request().url(); return u.startsWith(API) ? r.continue() : u === SITE ? r.fulfill({ body: '<!DOCTYPE html><title>t</title>', contentType: 'text/html' }) : r.abort(); }); await p.goto(SITE);
  for (const [i, x] of L.entries()) {
    if (i) await nap(13000); const j = await p.evaluate(async ([u, q, f]) => { try { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q, facts: f, lang: 'ko' }) }); return { s: r.status, j: await r.json() }; } catch (e) { return { s: 0, j: { error: String(e) } }; } }, [API, x[1], x[2]]);
    out.push([x[0], x[1], j.s, j.j]); console.log(`${x[0]} ${j.s} ${j.j.model || j.j.error || ''} | ${x[1]} → ${(j.j.lead || '').slice(0, 160)}`);
  }
  console.log('@@RG' + zlib.gzipSync(JSON.stringify(out)).toString('base64') + '@@'); await b.close();
})();
