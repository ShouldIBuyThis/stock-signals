  /* ── 위성: 산업권 대기 변화 대시보드 — 카테고리를 펼칠 때만 sat_zones.json 한 파일을 받는다. 점수·순위·산식과 무관한 관측 자료 ── */
  const SXS = { up: ["평년보다 높음", "▲"], in: ["평년 범위 안", "●"], dn: ["평년보다 낮음", "▼"], na: ["판정 불가", "–"] };
  const SXF = { high: ["NO₂로 잘 보임", "연료를 많이 태우는 업종이라 이 수치에 잘 드러나요."], mid: ["일부만 보임", "선박·차량·설비 배출이 섞여 있어요."], low: ["참고만", "공장 자체 배출이 적어서, 이 수치는 공장보다 주변 도시·교통 활동에 가까워요."] };
  const sxChip = s => `<span class="sx-chip ${s}">${SXS[s][1]} ${SXS[s][0]}</span>`, sxNm = z => z.name.split("(")[0];
  function sxMap(D, zk) {
    const G = D.map, Z = D.zones, X = l => (l - G.L0) / (G.L1 - G.L0) * G.W, Y = a => (G.A1 - a) / (G.A1 - G.A0) * G.H, inb = z => z.lon >= G.L0 && z.lon <= G.L1 && z.lat >= G.A0 && z.lat <= G.A1;
    const P = zk.filter(k => inb(Z[k])).map(k => ({ k, z: Z[k], x: X(Z[k].lon), y: Y(Z[k].lat) })).sort((a, b) => a.y - b.y), out = zk.filter(k => !inb(Z[k]));
    P.forEach((p, i) => { p.r = p.x <= 205; p.ly = p.y; P.slice(0, i).forEach(q => { if (q.r === p.r && Math.abs(q.x - p.x) < 84 && p.ly - q.ly < 11.5) p.ly = q.ly + 11.5; }); });
    const bg = Object.keys(Z).filter(k => !zk.includes(k) && inb(Z[k])).map(k => `<circle class="bg" cx="${X(Z[k].lon).toFixed(1)}" cy="${Y(Z[k].lat).toFixed(1)}" r="1.8"/>`).join("");
    return `<div class="sx-m"><svg viewBox="0 0 ${G.W} ${G.H}" role="img" aria-label="산업권 위치와 평년 대비 상태"><path class="land" d="${G.d}"/><text class="geo" x="${X(113)}" y="${Y(33.5)}">중국</text>${bg}
      ${P.map(p => `${Math.abs(p.ly - p.y) > 1 ? `<path class="ld" d="M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${(p.x + (p.r ? 8 : -8)).toFixed(1)} ${p.ly.toFixed(1)}"/>` : ""}<circle class="pt ${p.z.st}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.6"><title>${esc(p.z.name)} · ${SXS[p.z.st][0]}${ok(p.z.pct) ? " " + epP(p.z.pct, 0) : ""}</title></circle>`).join("")}
      ${P.map(p => `<text class="lb" x="${(p.x + (p.r ? 9 : -9)).toFixed(1)}" y="${(p.ly + 3.2).toFixed(1)}"${p.r ? "" : ' text-anchor="end"'}>${esc(sxNm(p.z))}${ok(p.z.pct) ? ` <tspan class="${p.z.st}">${epP(p.z.pct, 0)}</tspan>` : ""}</text>`).join("")}</svg>
      ${out.length ? `<p class="sx-out">지도 밖 ${out.map(k => `<span><i class="sx-d ${Z[k].st}"></i>${esc(sxNm(Z[k]))}${ok(Z[k].pct) ? " " + epP(Z[k].pct, 0) : ""}</span>`).join("")}</p>` : ""}
      <p class="sx-out sx-lg"><span><i class="sx-d up"></i>평년보다 높음</span><span><i class="sx-d in"></i>범위 안</span><span><i class="sx-d dn"></i>낮음</span><span><i class="sx-d na"></i>판정 불가</span></p></div>`;
  }
  function sxChart(z) {
    const byM = {}; z.mon.forEach(m => { if (m[1] != null) (byM[m[0].slice(5)] = byM[m[0].slice(5)] || []).push([+m[0].slice(0, 4), m[1]]); });
    const pts = z.mon.slice(-12).map(m => { const pr = (byM[m[0].slice(5)] || []).filter(p => p[0] < +m[0].slice(0, 4)).map(p => p[1]), has = pr.length >= 2; return { ym: m[0], v: m[1], n: m[3], lo: has ? Math.min(...pr) : null, hi: has ? Math.max(...pr) : null, mean: has ? pr.reduce((a, b) => a + b, 0) / pr.length : null }; });
    const all = pts.flatMap(p => [p.v, p.lo, p.hi]).filter(ok);
    if (all.length < 6) return `<div class="ec-note">월별로 그릴 만큼 유효한 관측이 없어요.</div>`;
    let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo || .1) * .14; lo -= pad; hi += pad;
    const W = 320, H = 156, L = 36, R = 30, T = 8, B = 22, n = pts.length, x = i => L + i * (W - L - R) / (n - 1), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const step = [.02, .05, .1, .2, .25, .5, 1, 2].find(s => (hi - lo) / s <= 4) || 2, ticks = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(+v.toFixed(2));
    const runs = (f) => { const o = []; let c = []; pts.forEach((p, i) => { if (f(p)) c.push(i); else if (c.length) { o.push(c); c = []; } }); if (c.length) o.push(c); return o; };
    const band = runs(p => ok(p.lo)).map(c => `<path class="bd" d="M${c.map(i => `${x(i).toFixed(1)} ${y(pts[i].hi).toFixed(1)}`).join("L")}L${c.slice().reverse().map(i => `${x(i).toFixed(1)} ${y(pts[i].lo).toFixed(1)}`).join("L")}Z"/><path class="mn" d="M${c.map(i => `${x(i).toFixed(1)} ${y(pts[i].mean).toFixed(1)}`).join("L")}"/>`).join("");
    const line = runs(p => ok(p.v)).map(c => c.length > 1 ? `<path class="ln" d="M${c.map(i => `${x(i).toFixed(1)} ${y(pts[i].v).toFixed(1)}`).join("L")}"/>` : "").join("");
    const lastI = pts.map((p, i) => ok(p.v) ? i : -1).filter(i => i >= 0).pop();
    return `<svg class="sx-g" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(z.name)} 월별 주변 대비 농도">${ticks.map(v => `<path class="gr" d="M${L} ${y(v).toFixed(1)}H${W - R}"/><text class="ax" x="${L - 5}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end">${v.toFixed(step < .1 ? 2 : 1)}배</text>`).join("")}
      ${band}${line}${pts.map((p, i) => ok(p.v) ? `<circle class="dt" cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="2.6"><title>${p.ym} · 주변의 ${p.v.toFixed(2)}배 · 유효 ${p.n}일${ok(p.mean) ? ` · 지난 해 평균 ${p.mean.toFixed(2)}배` : ""}</title></circle>` : "").join("")}
      ${lastI != null ? `<text class="vl" x="${(x(lastI) + 5).toFixed(1)}" y="${(y(pts[lastI].v) + 3.5).toFixed(1)}">${pts[lastI].v.toFixed(2)}</text>` : ""}
      ${pts.map((p, i) => i % 2 === (n - 1) % 2 ? `<text class="ax" x="${x(i).toFixed(1)}" y="${H - 7}" text-anchor="middle">${+p.ym.slice(5) === 1 || i < 2 ? `’${p.ym.slice(2, 4)}.` : ""}${+p.ym.slice(5)}월</text>` : "").join("")}</svg>
      <p class="ep-k sx-k"><span><i class="g"></i>지난 해들의 같은 달 범위와 평균(점선)</span><span><i></i>최근 12개월</span></p>`;
  }
  function sxDash(alt) {
    const D = need("sz"); if (!D) return wait("sz");
    const Z = D.zones, M = D.meta, cnt = ks => ks.reduce((o, k) => (o[Z[k].st]++, o), { up: 0, in: 0, dn: 0, na: 0 });
    const A = cnt(Object.keys(Z).filter(k => Z[k].grade !== "대조")), th = D.themes.find(t => t.key === S.sx) || D.themes[0], zk = th.zones, c = cnt(zk);
    const zs = zk.includes(S.sy) ? S.sy : (zk.find(k => Z[k].st !== "na") || zk[0]), X = 40, pos = p => Math.max(1.5, Math.min(98.5, 50 + p / X * 50)).toFixed(1);
    const card = t => { const q = cnt(t.zones); return `<button type="button" class="sx-c${t === th ? " on" : ""}" data-ec="sx:${t.key}"><b>${esc(t.name)}</b><span class="ds">${t.zones.map(k => `<i class="sx-d ${Z[k].st}"></i>`).join("")}</span>
      <span class="n">${t.zones.length}곳 · ${q.up ? `높음 ${q.up} ` : ""}${q.in ? `범위 안 ${q.in} ` : ""}${q.dn ? `낮음 ${q.dn} ` : ""}${q.na ? `불가 ${q.na}` : ""}</span><small class="f ${t.fit}">${SXF[t.fit][0]}</small></button>`; };
    const row = k => { const z = Z[k];
      const bar = z.st === "na" ? `<span class="sx-b na">유효 관측 ${z.n}일 · 비교할 지난 해 ${z.pri.length}개 — 판정하기엔 부족해요</span>`
        : `<span class="sx-b"><i class="t" style="left:${pos(-z.T / (1 + z.T / 100))}%;right:${(100 - pos(z.T)).toFixed(1)}%"></i><i class="c"></i>${z.pri.map(p => `<i class="y" style="left:${pos((p[1] / z.norm - 1) * 100)}%" title="${p[0]}년 같은 기간 ${p[1].toFixed(2)}배"></i>`).join("")}<i class="d ${z.st}" style="left:${pos(z.pct)}%"></i></span>`;
      return `<button type="button" class="sx-r${k === zs ? " on" : ""}" data-ec="sy:${k}"><span class="h"><b>${esc(z.name)}</b>${sxChip(z.st)}</span>
        <span class="v">${z.R == null ? "최근 90일 관측 없음" : `주변의 <b>${z.R.toFixed(2)}배</b>${ok(z.norm) ? ` · 평년 ${z.norm.toFixed(2)}배 · <em class="${z.st}">${epP(z.pct, 0)}</em>` : ""}`}</span>${bar}
        <small>${esc(z.ind)} · ${esc(z.reg)} · 유효 ${z.n}일/${M.win}일</small></button>`; };
    const cell = v => ok(v) ? epP(v, 0) : `<span class="x">부족</span>`;
    const read = `${esc(th.name)} ${zk.length}곳 가운데 평년보다 높음 ${c.up}곳, 범위 안 ${c.in}곳, 낮음 ${c.dn}곳${c.na ? `, 판정 불가 ${c.na}곳` : ""}이에요. ${SXF[th.fit][1]} 농도는 바람·기온·교통량에도 움직이니 공장 가동률이나 생산량으로 읽으면 안 돼요.`;
    const xr = (D.xc || {}).rows || [], f2 = v => ok(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(2) : "—", fr = D.fire;
    return `${epHead("산업권 대기 변화", `위성이 잰 이산화질소(NO₂, 연료를 태울 때 나오는 기체)가 <b>주변 권역보다 얼마나 짙은지</b>를 지난 해들의 같은 ${M.win}일과 비교했어요. 공장 가동률·생산량이 아니에요.`)}
      <div class="sx-st"><div><b>${A.up}</b><span>${SXS.up[1]} 높음</span></div><div><b>${A.in}</b><span>${SXS.in[1]} 범위 안</span></div><div><b>${A.dn}</b><span>${SXS.dn[1]} 낮음</span></div><div><b>${A.na}</b><span>판정 불가</span></div></div>
      <p class="oe-t sx-as">${esc(md(M.asof))}까지 ${M.win}일 · 산업권 ${Object.keys(Z).length - D.control.length}곳 · 해마다 흔들리는 폭(±${ok(Z[zs].T) ? Z[zs].T.toFixed(0) : "—"}%)을 넘어야 색을 칠해요</p>
      <div class="sx-cs">${D.themes.map(card).join("")}</div>
      ${epHead(`${esc(th.name)} — 변화 감지 지도와 지역별 수치`, read)}
      <div class="sx-2">${sxMap(D, zk)}<div class="sx-rs">${zk.map(row).join("")}<p class="sx-cap"><span class="sx-sc"><i>−${X}%</i><i>평년</i><i>+${X}%</i></span>가운데 선 = 평년 · 옅은 띠 = 해마다 흔들리는 폭 · 작은 눈금 = 지난 해들 · 큰 점 = 최근 ${M.win}일</p></div></div>
      ${th.link.length ? `<p class="sx-lk">이 사이트의 관련 테마 ${th.link.map(x => `<span>${esc(x)}</span>`).join("")} <small>연결만 해 둔 것이고 테마 점수·순위에는 쓰지 않아요</small></p>` : ""}
      ${epHead(`${esc(Z[zs].name)} — 월별 추세`, "달마다의 주변 대비 농도예요. 유효 관측이 4일 미만인 달은 비워 둬요. 지역 이름을 누르면 바뀌어요.")}${sxChart(Z[zs])}
      ${epHead("원자료 변화율(참고)", "지역 상공 농도 자체의 변화예요. 날씨·바람에 크게 흔들려서 색을 칠하지 않아요.")}
      <div class="sx-tw"><table class="sx-t"><thead><tr><th>지역</th><th>전주</th><th>전월</th><th>전년</th><th>평년(90일)</th></tr></thead><tbody>${zk.map(k => `<tr><th>${esc(sxNm(Z[k]))}</th><td>${cell(Z[k].w7.prev)}</td><td>${cell(Z[k].w30.prev)}</td><td>${cell(Z[k].w30.yoy)}</td><td>${cell(Z[k].rawpct)}</td></tr>`).join("")}</tbody></table></div>
      <p class="oe-t">전주 = 최근 7일 ÷ 그 앞 7일(유효 3일 이상), 전월·전년 = 최근 30일 ÷ 그 앞 30일·작년 같은 30일(유효 8일 이상). 구름 낀 날이 많으면 '부족'으로 둬요.</p>
      <button type="button" class="oe-more sx-mo" data-ec="more:sxm">${S.more.sxm ? "보정·교차검증·다른 위성 자료 접기" : "보정 방법 · 교차검증 결과 · 다른 위성 자료"}</button>
      ${S.more.sxm ? `${epHead("어떻게 보정했나요", "")}<ul class="ec-ul"><li><b>구름·눈</b> 품질값 75 이상인 화소만 써요. 그런 화소가 지역 상자의 30%·5개에 못 미치는 날은 버려요.</li><li><b>계절</b> 올해 90일을 지난 해들의 같은 달력 90일과만 비교해요.</li><li><b>날씨·처리 방식 변화</b> 지역 농도를 같은 날 주변 권역 농도로 나눠요. 바람·기온과 자료 처리 판 변경(${esc(Object.keys(M.versions).pop())} 판이 ${esc(md((M.versions[Object.keys(M.versions).pop()] || [])[0]))}부터)처럼 함께 움직이는 요인이 덜어져요.</li><li><b>결측</b> 최근 90일 유효일이 ${M.need}일 미만이거나 비교할 지난 해가 3개 미만이면 '판정 불가'예요.</li><li><b>관측각</b> 따로 보정하지 않았어요. 품질값 기준으로 걸러진 만큼만 반영돼요.</li><li><b>대조 지역</b> 공장이 적은 대조 ${D.control.length}곳: ${D.control.map(k => `${esc(sxNm(Z[k]))} ${epP(Z[k].pct, 0)}`).join(", ")}</li></ul>
        ${epHead("실제 산업 통계와 맞춰 본 결과", `${esc(String(M.first).slice(0, 7))}부터 월별로 비교했어요. 일관되게 앞서는 관계는 확인되지 않았어요 — 그래서 점수·순위에 넣지 않아요.`)}
        <div class="sx-tw"><table class="sx-t"><thead><tr><th>위성 값</th><th>비교 대상</th><th>같은 달</th><th>위성 1개월 먼저</th><th>표본</th></tr></thead><tbody>${xr.map(r => `<tr><th>${esc(r.a)}</th><td class="l">${esc(r.b)}</td><td>${f2(r.r0)}</td><td>${r.lead === undefined || r.lead === null ? "—" : f2(r.lead)}</td><td>${r.n}개월</td></tr>`).join("")}</tbody></table></div><p class="oe-t">${esc((D.xc || {}).note || "")} 세계은행 중국 산업생산·수출 자료는 ${esc(String((D.xc || {}).wb_last || "").replace("M", "년 "))}월까지예요.</p>
        ${epHead("다른 위성 자료", "")}<ul class="ec-ul"><li><b>야간 밝기(NASA Black Marble)</b> 숫자 미확보 — 무료 Earthdata 계정 토큰이 있어야 해요. 공개 지도 그림은 밝기 숫자가 아니고 도심이 하얗게 포화돼 비교에 쓸 수 없어요.</li>${fr ? `<li><b>열원(NASA FIRMS)</b> 최근 7일(${esc(fr.span)}) 열 감지: ${fr.rows.map(r => `${esc(sxNm({ name: r[0] }))} ${r[1]}건`).join(", ")}. ${esc(fr.zero)} 과거 자료는 무료 키가 필요해서 평년 비교는 아직 못 해요.</li>` : ""}<li><b>기상(NASA POWER)</b> 기온·풍속·강수는 받을 수 있어요. 아직 보정에는 쓰지 않았어요.</li></ul>${epSrc(esc(M.source))}` : ""}
      <button type="button" class="oe-more sx-mo" data-ec="more:sxp">${S.more.sxp ? "원본 위성 사진 접기" : "원본 위성 사진 보기(참고)"}</button>
      ${S.more.sxp ? `${safe(satMap)}<ul class="ec-ul">${((alt.satellite || {}).methods || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
      <p class="oe-t">위성으로 받은 선박 위치 신호(AIS)로 센 통과량은 ${btn("ept:ship", "항만·물류", false)}에서 이미 쓰고 있어요.</p>`;
  }
