#!/usr/bin/env node
/* 📷 캡처 분석 v2 브라우저 시험 — 실제 캡처 이미지 파일(저장소에 두지 않는다)을 사이트의 파일 입력에 그대로 올린다.
 *   (python3 -m http.server 8765 를 저장소에서 띄운 뒤) node -r <외부 접속 차단 shim> tools/test-capture-browser.js --img <캡처.jpg> [--at 12:17] [--shots <저장 폴더>]
 * 지연 시세는 backtest/capture-fixtures의 정답 5분봉을 '캡처 시각 − 20분'까지 자른 것을 가짜 주소(fake.test)로 돌려준다(실제 Worker·야후에 접속하지 않음).
 * 본다: 단계·판독 시간·초보/전문가 화면·확인/추정/미확인 표시·연구 신호 문구, 그리고 이미지가 어디로도 전송되지 않는지(요청 본문·주소 감시).
 * 화면 크기: 갤럭시 폴드 내부(약 673×841)·외부(약 344×882) × 어두운/밝은 테마.
 */
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const img = arg('img');
if (!img || !fs.existsSync(img)){ console.log('실제 캡처(--img)가 없어 건너뜀 — 캡처 이미지는 저장소에 두지 않는다'); process.exit(0); }
const T = arg('t') || '053800.KQ', shots = arg('shots');
const fxDir = path.join(__dirname, '..', 'backtest', 'capture-fixtures');
const FX = JSON.parse(fs.readFileSync(arg('fixture') || path.join(fxDir, fs.readdirSync(fxDir).filter(f => f.startsWith(T + '_')).sort().pop()), 'utf8'))[T];
const OFF = FX.bars[0][6] || 32400, day = new Date((FX.bars[FX.bars.length - 1][0] + OFF) * 1000).toISOString().slice(0, 10);
const [hh, mm] = (arg('at') || '12:17').split(':').map(Number), delay = +(arg('delay') || 20);
const dayStart = Date.parse(day + 'T00:00:00Z') / 1000 - OFF, now = dayStart + (hh * 60 + mm) * 60, cutEnd = now - delay * 60;
const seen = FX.bars.filter(b => b[0] + 300 <= cutEnd).map(b => b.slice(0, 6));
const prevDay = Object.keys(FX.daily).filter(k => k < day).sort().pop();
const D = { t: T, tz: 'Asia/Seoul', gmtoffset: OFF, reg: { start: dayStart + 9 * 3600, end: dayStart + 15.5 * 3600 }, lastTrade: cutEnd,
  price: seen[seen.length - 1][4], prevClose: FX.daily[prevDay], fetchedAt: now - 30, bars: seen };
const imgBytes = fs.statSync(img).size;

(async () => {
  const b = await chromium.launch(); let fail = 0;
  const cases = [['폴드 내부·어두운', 673, 841, 'dark', 'easy'], ['폴드 내부·밝은', 673, 841, 'light', 'pro'], ['폴드 외부·어두운', 344, 882, 'dark', 'pro'], ['폴드 외부·밝은', 344, 882, 'light', 'easy']];
  for (const [lab, w, h, scheme, mode] of cases){
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1 });
    await ctx.addInitScript(([fakeNow, m]) => { window.__INTRADAY_API = 'https://fake.test/'; try { localStorage.setItem('id_mode', m); localStorage.setItem('cap_mode', m); } catch(e){}
      const RD = Date; const F = function(...a){ return a.length ? new RD(...a) : new RD(fakeNow * 1000); }; F.now = () => fakeNow * 1000; F.UTC = RD.UTC; F.parse = RD.parse; F.prototype = RD.prototype; window.Date = F; }, [now, mode]);
    await ctx.route('https://fake.test/**', x => process.argv.includes('--nodata') ? x.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"시험: 지연 시세 없음"}' }) : x.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(D) }));   // --nodata = 지연 시세 실패(C단계)
    const pg = await ctx.newPage(), errs = [], leaks = [];
    pg.on('pageerror', e => errs.push(e.message));
    let armed = false;   // 캡처 버튼을 누른 뒤의 요청만 본다(사이트가 원래 읽는 연구 자료·꼬리말 용량 파일(capacity.json, 본문 없는 GET) 요청은 이미지와 무관)
    pg.on('request', r => { const u = r.url(), body = r.postDataBuffer();
      if (body && body.length > 10000) leaks.push(`${r.method()} ${u.slice(0, 80)} 본문 ${body.length}B`);
      if (armed && !/^https:\/\/fake\.test\//.test(u) && !/^http:\/\/localhost:8765\/(capture\.js|capacity\.json)/.test(u)) leaks.push('캡처 뒤 요청 ' + r.method() + ' ' + u.slice(0, 80)); });
    await pg.goto('http://localhost:8765/index.html'); await pg.waitForTimeout(1200);
    await pg.click('#idToggle'); await pg.waitForTimeout(300);
    await pg.click('#capOpen'); await pg.fill('#capTk', T);
    await pg.setInputFiles('#capFile', img);
    armed = true; const t0 = Date.now(); await pg.click('#capGo');
    await pg.waitForSelector('.cap-card, .id-msg.err, .id-msg .warn', { timeout: 20000 }).catch(() => {});
    const ms = Date.now() - t0;
    const r = await pg.evaluate(() => { const c = document.querySelector('.cap-card'), m = document.getElementById('idMsg');
      const rs = document.querySelector('.id-rsig');
      return { tier: c ? c.dataset.captier : null, msg: m ? m.textContent.trim() : '', text: c ? c.innerText : '', foot: (document.querySelector('.id-foot span') || {}).textContent || '',
        rsig: rs ? rs.innerText.slice(0, 160) : '(연구 신호 줄 없음)', ks: document.querySelectorAll('[data-ks5]').length, ksTbl: document.querySelectorAll('[data-ks5r]').length, ksSt: [...document.querySelectorAll('[data-ks5r]')].reduce((a, e) => (a[e.dataset.st] = (a[e.dataset.st] || 0) + 1, a), {}), est: document.querySelectorAll('.cap-card .cap-est').length, unk: document.querySelectorAll('.cap-card .cap-unk').length,
        over: document.documentElement.scrollWidth > window.innerWidth + 1, res: !!document.querySelector('.id-res') }; });
    const ok = r.tier && !errs.length && !leaks.length && !r.over && !/undefined|NaN/.test(r.text);
    if (!ok) fail++;
    console.log(`${ok ? '✅' : '❌'} ${lab}(${w}×${h} · ${mode}) 단계 ${r.tier || '-'} · 클릭→결과 ${ms}ms · ${(r.foot.match(/판독 \d+ms · 전체 \d+ms/) || [''])[0]} · 추정 표시 ${r.est} · 미확인 표시 ${r.unk} · 장중 화면 ${r.res ? '있음' : '없음'} · 가로 넘침 ${r.over ? '있음' : '없음'}${errs.length ? ' · 오류 ' + errs[0] : ''}${leaks.length ? ' · 전송 의심 ' + leaks[0] : ''}${r.tier ? '' : ' · ' + r.msg.slice(0, 120)}`);
    console.log(`   국장 단타 교집합: 신호 ${r.ks} · 규칙 표 ${r.ksTbl}줄 ${JSON.stringify(r.ksSt)}(전문가만 16줄)`); if ((mode === 'pro' && r.rsig.includes('발생')) !== (r.ksTbl === 16) && r.ksTbl) fail++;
    console.log(`   연구 신호 줄: ${r.rsig.replace(/\s+/g, ' ')}`);
    if (lab === '폴드 내부·어두운') console.log('   첫 줄들: ' + r.text.split('\n').filter(Boolean).slice(0, 9).join(' ⏐ ').slice(0, 700));
    if (shots){ const card = await pg.$('.cap-card'); if (card) await card.screenshot({ path: path.join(shots, `cap-${arg('at') || '12:17'}${process.argv.includes('--nodata') ? '-nodata' : ''}-${w}-${scheme}-${mode}.png`.replace(':', '')) }); }
    await ctx.close();
  }
  console.log(`이미지 ${Math.round(imgBytes / 1024)}KB — 요청 본문 10KB 초과·외부 주소 요청을 감시했어요(있으면 ❌)`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
