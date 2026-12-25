/* nb-detail.js — 첫 화면 세계 긴장도 '자세히 보기' 창(전문가 모드에서만 · 관측용 지표). newsbanner.js가 펼칠 때만 받는다. 2026-12-25.
   자료: backtest/liquidity.json(전문가 탭 '국방부 현금 지출' 그래프와 같은 값 · 기존 파일) + backtest/dod_react.json(2026-12-24에 한 번 계산한 과거 검증 요약 · 약 11KB · 자동 갱신 아님 → 화면에 계산일을 적는다).
   점수·순위·신호 산식과 무관한 표시 전용. 검증을 통과한 조합이 없으면 '일관된 시장 반응 확인 안 됨'만 보여 준다(가짜 수치 없음). */
(function () {
  const CSS = `
.nbd{color:var(--ink);font-size:12.5px;line-height:1.5}
.nbd h4{margin:0;font-size:12px;font-weight:700;color:var(--muted)}
.nbd-w{margin:0 0 12px;padding:10px 11px;border:1px dashed var(--muted);border-radius:10px;background:var(--bg)}.nbd-wt{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 6px}.nbd-wb{display:inline-flex;align-items:center;gap:4px;padding:1px 8px;border:1px solid var(--ink);border-radius:999px;font-size:11px;font-weight:700;color:var(--ink)}.nbd-wb svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.5}.nbd-wb.pro{border-color:var(--line);color:var(--muted)}.nbd-ws{margin:0;font-size:12px}.nbd-wk{margin:8px 0 0;display:grid;gap:5px}.nbd-wk div{display:grid;grid-template-columns:104px minmax(0,1fr);gap:8px;font-size:11.5px}.nbd-wk dt{font-weight:700;color:var(--ink)}.nbd-wk dd{margin:0;color:var(--muted)}@media(max-width:380px){.nbd-wk div{grid-template-columns:minmax(0,1fr);gap:1px}}
.nbd-hd{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.nbd-hd small{font-size:11px;color:var(--muted);white-space:nowrap}
.nbd-big{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 8px;margin-top:2px}
.nbd-big b{font-size:23px;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.nbd-big span{font-size:11.5px;color:var(--muted)}
.nbd-say{margin:6px 0 0;padding:8px 10px;border-radius:9px;background:var(--bg);font-size:12.5px}
.nbd-sp{display:flex;flex-wrap:wrap;gap:2px 10px;margin:6px 0 0;font-size:11.5px;color:var(--muted)}
.nbd-sp b{color:var(--ink);font-weight:700;font-variant-numeric:tabular-nums}
.nbd-s{margin-top:14px}
.nbd-ch{margin-top:6px}
.nbd-ch svg{display:block;width:100%;max-width:500px;height:auto;overflow:visible}
.nbd-ch text{font-size:9.5px;fill:var(--muted);font-variant-numeric:tabular-nums;paint-order:stroke;stroke:var(--surface);stroke-width:3px;stroke-linejoin:round}
.nbd-ch .ln{fill:none;stroke:var(--ink);stroke-width:1.6;stroke-linejoin:round}
.nbd-ch .ax{stroke:var(--line);stroke-width:1}
.nbd-ch [data-ev]{cursor:pointer}
.nbd-ch [data-ev] path{fill:var(--surface);stroke:var(--sell);stroke-width:1.5;stroke-linejoin:round}
.nbd-ch [data-ev].on path{fill:var(--sell)}
.nbd-ch [data-ev] line{stroke:var(--sell);stroke-width:1;stroke-dasharray:2 2;opacity:0}
.nbd-ch [data-ev].on line{opacity:1}
.nbd-lg{display:flex;align-items:center;gap:5px;margin-top:4px;font-size:11px;color:var(--muted)}
.nbd-lg i{width:0;height:0;border:5px solid transparent;border-top:7px solid var(--sell);border-bottom:0}
.nbd-chips{display:flex;gap:6px;margin-top:7px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.nbd-chips::-webkit-scrollbar{display:none}
.nbd-chips button,.nbd-hz button{flex:none;min-height:28px;padding:0 10px;border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--muted);font:inherit;font-size:11.5px;font-variant-numeric:tabular-nums;cursor:pointer}
.nbd-chips button[aria-pressed=true],.nbd-hz button[aria-pressed=true]{border-color:var(--ink);background:var(--ink);color:var(--surface);font-weight:700}
.nbd-hz{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}
.nbd-hz button:disabled{opacity:.4;cursor:default}
.nbd-v{display:flex;align-items:flex-start;gap:8px;margin-top:6px;padding:9px 10px;border:1px solid var(--line);border-radius:9px}
.nbd-v svg{flex:none;width:16px;height:16px;margin-top:1px;fill:none;stroke:var(--muted);stroke-width:1.6;stroke-linecap:round}
.nbd-v b{display:block;font-size:13px}
.nbd-v span{display:block;font-size:11.5px;color:var(--muted)}
.nbd-hint{margin:8px 0 0;font-size:11.5px;color:var(--muted)}
.nbd-case{margin-top:8px}
.nbd-ct{font-size:12px;font-weight:700}
.nbd-ct small{font-weight:400;color:var(--muted);font-size:11px}
.nbd-rows{margin:6px 0 0;padding:0;list-style:none}
.nbd-rows li{display:grid;grid-template-columns:minmax(84px,1.3fr) 44px minmax(56px,1fr) 54px;align-items:center;gap:0 7px;min-height:25px;padding:3px 0;border-top:1px solid var(--line)}
.nbd-rows li.own{color:var(--muted)}
.nbd-nm{min-width:0;font-size:11.5px;line-height:1.25}
.nbd-nm small{display:block;font-size:10px;color:var(--muted);line-height:1.25}
.nbd-spk{width:44px;height:16px;overflow:visible}
.nbd-spk polyline{fill:none;stroke:var(--muted);stroke-width:1.2;stroke-linejoin:round}
.nbd-spk line{stroke:var(--line);stroke-width:1}
.nbd-spk circle{fill:var(--ink)}
.nbd-bar{position:relative;height:9px}
.nbd-bar::before{content:"";position:absolute;left:50%;top:-4px;bottom:-4px;width:1px;background:var(--line)}
.nbd-bar i{position:absolute;top:0;bottom:0;border-radius:2px}
.nbd-bar i.p{left:50%;background:var(--up)}
.nbd-bar i.n{right:50%;background:var(--down)}
.nbd-val{text-align:right;font-size:11.5px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.nbd-nt{margin:6px 0 0;font-size:10.5px;color:var(--muted);line-height:1.45}
.nbd-tb{margin:6px 0 0;padding:0;list-style:none}
.nbd-tb li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:1px 8px;padding:7px 0;border-top:1px solid var(--line)}
.nbd-tb b{font-size:12px;font-weight:600}
.nbd-tb span{grid-column:1;font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums}
.nbd-tb em{grid-row:1/3;grid-column:2;align-self:center;max-width:104px;padding:3px 7px;border:1px solid var(--line);border-radius:7px;font-style:normal;font-size:10.5px;color:var(--muted);text-align:center;line-height:1.3}
.nbd-first{display:flex;justify-content:space-between;gap:10px;margin-top:6px;padding:8px 10px;border-radius:9px;background:var(--bg);font-size:12px}
.nbd-first b{white-space:nowrap}
.nbd-more{margin-top:12px;border-top:1px solid var(--line)}
.nbd-more summary{padding:8px 0 2px;font-size:11.5px;color:var(--muted);cursor:pointer}
.nbd-more ul{margin:4px 0 0;padding-left:16px;font-size:11px;color:var(--muted)}
.nbd-more p{margin:6px 0 0;font-size:10.5px;color:var(--muted)}
.nbd-x{display:flex;align-items:center;justify-content:center;gap:4px;width:100%;min-height:32px;margin-top:10px;border:0;border-radius:8px;background:var(--bg);color:var(--muted);font:inherit;font-size:11.5px;cursor:pointer}.nbd-x svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
@container (min-width:620px){.nbd-g{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 24px;align-items:start}.nbd-g>.nbd-s{margin-top:0}.nbd-tb{display:grid;grid-template-columns:1fr 1fr;gap:0 24px}}
`;
  const RAW = 'https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/backtest/';
  const one = u => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); }), get = f => one(RAW + f).catch(() => one('backtest/' + f));
  const E = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const eok = b => Math.round(b * 10).toLocaleString() + '억 달러';      // 자료 단위 = 십억 달러
  const md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`, ymd = d => `${d.slice(2, 4)}.${d.slice(5, 7)}.${d.slice(8, 10)}`;
  const sg = (v, u) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}${u}`;
  const HL = ['3일', '5일', '10일', '1개월', '2개월', '3개월'];
  window.nbDetail = function (el) {
    if (!document.getElementById('nbd-css')) { const s = document.createElement('style'); s.id = 'nbd-css'; s.textContent = CSS; document.head.append(s); }
    return Promise.all([get('liquidity.json'), get('dod_react.json')]).then(([Lq, R]) => {
      const xs = [], ys = []; Lq.daily.d.forEach((d, i) => { const v = Lq.daily.dod20[i]; if (v != null) { xs.push(d); ys.push(v); } });
      if (xs.length < 30) throw new Error('자료 모자람');
      const m = xs.length, v = ys[m - 1], asof = xs[m - 1], mx = Math.max(...ys), mn = Math.min(...ys);
      const yd = (+asof.slice(0, 4) - 1) + asof.slice(4); let yi = -1; for (let i = 0; i < m; i++) if (xs[i] <= yd) yi = i;
      const ya = yi >= 0 ? ys[yi] : null, yoy = ya ? (v / ya - 1) * 100 : null, near = v / mx >= 0.9;
      const say = yoy == null ? '1년 전 값이 없어 비교하지 못했어요.'
        : yoy >= 10 ? `작년 이맘때(${eok(ya)})보다 뚜렷이 많아요(${sg(yoy, '%')}).`
          : near ? `최근 2년 고점권이지만 작년 이맘때(${eok(ya)})도 비슷했어요(${sg(yoy, '%')}). 이 시기에 늘어나는 흐름 범위로 보여요.`
            : `최근 2년 범위 안의 수준이에요(작년 이맘때 ${eok(ya)} 대비 ${sg(yoy, '%')}).`;
      /* ② 2년 그래프 + ③ 화살표 */
      const W = 340, H = 118, l = 4, r = 30, t = 16, b = 15, lo = mn - (mx - mn) * 0.06, hi = mx + (mx - mn) * 0.06;
      const X = i => l + i / (m - 1) * (W - l - r), Y = val => t + (hi - val) / (hi - lo) * (H - t - b);
      const at = d => { let i = xs.findIndex(x => x >= d); return i < 0 ? m - 1 : i; };
      const EV = R.events.filter(e => e.d >= xs[0] && e.d <= asof).map(e => ({ ...e, i: at(e.d) }));
      const pts = ys.map((val, i) => `${X(i).toFixed(1)},${Y(val).toFixed(1)}`).join(' ');
      const marks = EV.map((e, k) => { const x = X(e.i), y = Y(ys[e.i]) - 4; return `<g data-ev="${k}"><title>${E(ymd(e.d))}</title><rect x="${(x - 8).toFixed(1)}" y="${t - 14}" width="16" height="${H - b - t + 14}" fill="transparent"/><line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y.toFixed(1)}" y2="${H - b}"/><path d="M${(x - 4.5).toFixed(1)} ${(y - 8).toFixed(1)}h9l-4.5 7.5z"/></g>`; }).join('');
      const chart = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="국방부 현금지출 최근 2년 그래프. 최고 ${eok(mx)}, 최저 ${eok(mn)}, 최신 ${eok(v)}"><line class="ax" x1="${l}" x2="${W - r}" y1="${H - b}" y2="${H - b}"/><text x="${l}" y="${Y(mx) - 5}">최고 ${Math.round(mx * 10)}억</text><text x="${l}" y="${Y(mn) - 4}">최저 ${Math.round(mn * 10)}억</text><polyline class="ln" points="${pts}"/>${marks}<circle cx="${X(m - 1).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="3" fill="var(--ink)"/><text x="${(X(m - 1) + 5).toFixed(1)}" y="${(Y(v) + 3).toFixed(1)}">${Math.round(v * 10)}억</text><text x="${l}" y="${H - 3}">${xs[0].slice(2, 7).replace('-', '.')}</text><text x="${W - r}" y="${H - 3}" text-anchor="end">${asof.slice(2, 7).replace('-', '.')}</text></svg>`;
      const S = R.split, V = R.verdict, ok = V.pass > 0, pc = x => (x / S.total * 100).toFixed(1) + '%';
      el.innerHTML = `<div class="nbd"><div class="nbd-w" role="note"><p class="nbd-wt"><span class="nbd-wb"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="1.6"/></svg>관측용 지표</span><span class="nbd-wb pro">전문가 전용</span></p><p class="nbd-ws"><b>${ok ? `검증을 통과한 조합이 ${V.pass}개 있지만 참고용이에요.` : "예측 검증을 통과하지 못한 참고 자료예요."}</b> 매수·익절 신호, AI 종합 분석, 핵심 예측 순위 계산에 쓰지 않아요.</p><dl class="nbd-wk"><div><dt>관측용 지표</dt><dd>이 창의 자료 전부예요. 국방부 현금지출과 급증 뒤 시장 반응(조합 ${V.tested.toLocaleString()}개 중 통과 ${V.pass}개).</dd></div><div><dt>검증된 예측 지표</dt><dd>이 창에는 없어요. 옵션·경제 탭의 ‘핵심 예측 순위’에 검증 결과와 함께 있어요.</dd></div></dl></div><div class="nbd-g"><div>
  <div class="nbd-hd"><h4>미국 국방부 현금지출</h4><small>${md(asof)} 기준 · 미 재무부</small></div>
  <div class="nbd-big"><b>${eok(v)}</b><span>최근 20영업일 합계 · 2년 최고 ${eok(mx)}</span></div>
  <p class="nbd-say">${say}</p>
  <p class="nbd-sp"><span>구성(${md(S.d)})</span><span>급여·연금 <b>${pc(S.paypen)}</b></span><span>의료 <b>${pc(S.health)}</b></span><span>그 밖(물품·용역 등) <b>${pc(S.misc)}</b></span></p>
  <div class="nbd-s"><h4>최근 2년 흐름</h4><div class="nbd-ch">${chart}</div>
  <p class="nbd-lg"><i aria-hidden="true"></i>${E(R.arrow.label)} · ${EV.length}번(재무부 기록일 · ${md(R.asof)}까지)</p>
  <div class="nbd-chips" role="group" aria-label="과거 급증일 고르기">${EV.map((e, k) => `<button type="button" data-ev="${k}" aria-pressed="false">${ymd(e.d)}</button>`).join('')}</div></div>
</div><div class="nbd-s">
  <h4>급증 뒤 시장은 어땠나</h4>
  <div class="nbd-v"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/><path d="M5.2 8h5.6"/></svg><div><b>${ok ? '검증을 통과한 반응이 있어요' : E(V.text)}</b><span>과거 검증 ${V.tested.toLocaleString()}개 조합 중 기준(적중률 55% 이상 · 앞뒤 기간 모두 재현 등)을 통과한 것 ${V.pass}개</span></div></div>
  <div class="nbd-case" aria-live="polite"></div>
</div></div>
<div class="nbd-s"><h4>적중률 · 표본 수 · 검증 기간</h4><p class="nbd-nt">${E(R.table.target)} · ${md(R.made)} 계산</p>
  <ul class="nbd-tb">${R.table.rows.map(x => `<li><b>${E(x.label)}</b><span>${x.from}~${x.to} · ${x.n}번${x.hit != null ? ` · ${x.hit}%(기준선 ${x.base}%)` : ' · 15번 미만이라 적중률 표시 안 함'}</span><em>${E(x.verdict)}</em></li>`).join('')}</ul>
  <p class="nbd-nt">${E(R.table.note)}</p>
  <div class="nbd-first"><span>가장 먼저 반응한 섹터 · 지속 기간</span><b>${R.first ? E(R.first.target + ' · ' + R.first.dur) : '확인 안 됨'}</b></div></div>
<details class="nbd-more"><summary>읽을 때 주의할 점</summary><ul>${R.caveats.map(c => `<li>${E(c)}</li>`).join('')}</ul><p>${E(R.src)} · 구성 비율 ${md(S.d)} 기록분 · 검증 ${R.made}</p></details><button type="button" class="nbd-x" data-x>접기 <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 10l4-4 4 4"/></svg></button></div>`;
      /* ④⑤ 과거 사례 한 건의 실제 기록 */
      const box = el.querySelector('.nbd-case'); let ev = -1, hi2 = 3;
      const draw = () => {
        el.querySelectorAll('[data-ev]').forEach(n => { const on = +n.dataset.ev === ev; if (n.tagName === 'BUTTON') n.setAttribute('aria-pressed', on); else n.classList.toggle('on', on); });
        if (ev < 0) { box.innerHTML = `<p class="nbd-hint">위 날짜(▼)를 누르면 그날 뒤 실제 시장 움직임을 볼 수 있어요.</p>`; return; }
        const e = EV[ev], has = k => R.targets.some(([key]) => e.r[key] && e.r[key][k] != null);
        if (!has(hi2)) { for (let k = 5; k >= 0; k--) if (has(k)) { hi2 = k; break; } }
        const rows = R.targets.filter(([key]) => e.r[key]), sc = Math.max(5, ...rows.map(([key]) => Math.abs(e.r[key][hi2] || 0)));
        const spark = a => { const p = a.map((y, i) => y == null ? null : [3 + i * 7.6, y]).filter(Boolean), M = Math.max(1, ...p.map(q => Math.abs(q[1]))), yy = y => 8 - y / M * 6.5; return `<svg class="nbd-spk" viewBox="0 0 44 16" aria-hidden="true"><line x1="0" x2="44" y1="8" y2="8"/>${p.length > 1 ? `<polyline points="${p.map(q => q[0].toFixed(1) + ',' + yy(q[1]).toFixed(1)).join(' ')}"/>` : ''}${a[hi2] != null ? `<circle cx="${(3 + hi2 * 7.6).toFixed(1)}" cy="${yy(a[hi2]).toFixed(1)}" r="1.9"/>` : ''}</svg>`; };
        box.innerHTML = `<p class="nbd-ct">${ymd(e.d)} 급증 <small>· 진입 ${md(e.in)} 종가 · 이 한 번의 실제 기록</small></p>
<div class="nbd-hz" role="group" aria-label="며칠 뒤를 볼지 고르기">${HL.map((h, k) => `<button type="button" data-h="${k}" aria-pressed="${k === hi2}"${has(k) ? '' : ' disabled'}>${h} 뒤</button>`).join('')}</div>
<ul class="nbd-rows">${rows.map(([key, nm, src]) => { const a = e.r[key], val = a[hi2], own = src === '지수', nh = e.nh[key];
          return `<li${own ? ' class="own"' : ''}><span class="nbd-nm">${E(nm)}${nh ? `<small>신고가 ${Math.round(nh[0])}% · 신저가 ${Math.round(nh[1])}%</small>` : own ? '<small>자기 수익률</small>' : ''}</span>${spark(a)}<span class="nbd-bar">${val == null ? '' : `<i class="${val >= 0 ? 'p' : 'n'}" style="width:${(Math.abs(val) / sc * 50).toFixed(1)}%"></i>`}</span><span class="nbd-val">${val == null ? '—' : sg(val, own ? '%' : '%p')}</span></li>`; }).join('')}</ul>
<p class="nbd-nt">막대 = ${HL[hi2]} 뒤 시장(S&amp;P 500 · 한국은 코스피)보다 더 오르내린 폭(거래비용 뺀 값). 작은 선 = 3일~3개월 경로. 신고가·신저가 = 진입 뒤 20일 동안 구성 종목 중 52주 신고가·신저가권 비율 평균(종목 수가 적어 값이 거칠어요). 한 번의 기록일 뿐 되풀이된다는 뜻이 아니에요.</p>`;
      };
      el.addEventListener('click', x => { const a = x.target.closest('[data-ev]'), h = x.target.closest('[data-h]'); if (x.target.closest('[data-x]')) { const nb = el.closest('.nb'); nb.querySelector('.nb-more').click(); nb.scrollIntoView({ block: 'nearest' }); } else if (a) { const k = +a.dataset.ev; ev = ev === k ? -1 : k; draw(); } else if (h && !h.disabled) { hi2 = +h.dataset.h; draw(); } });
      draw();
    });
  };
})();
