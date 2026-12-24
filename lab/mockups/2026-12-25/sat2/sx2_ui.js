  /* ── 위성: 산업활동 조기경보판(시안 2026-12-25 · 승인 전 — 사이트에는 반영하지 않았다) ──
     철강 · 석유화학 · 해운·항만 · 원유 생산 4개 산업만 보인다. 반도체·배터리·자동차·조선·전자 조립은
     자료 파일(sat_zones.json)과 수집에는 그대로 있고 화면에서만 뺐다.
     판정은 자료 파일의 st(범위 안·높음·낮음·불가)를 그대로 읽는다 — 여기서 새 문턱·새 점수를 만들지 않는다.
     초록 = 평년 범위 안(호재 아님) · 주황 = 범위 밖(▲ 증가 / ▼ 감소 — 호재·악재 아님). 색만으로 구분하지 않고 기호와 글자를 같이 쓴다. */
  const SWV = ["steel", "chem", "port", "oil"], SWX = 40;
  const SWN = { ph: "한국", ysg: "한국", us: "한국", bsn: "한국", rt: "네덜란드", pm: "미국" };      // 나머지 지역은 중국
  const swPos = p => Math.max(2, Math.min(98, 50 + p / SWX * 50)).toFixed(1);
  const swMed = a => { const v = a.slice().sort((x, y) => x - y), n = v.length; return !n ? null : n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2; };
  const swRng = T => ok(T) ? `−${(T / (1 + T / 100)).toFixed(1)} ~ +${T.toFixed(1)}%` : "—";
  const swD = s => { const t = String(s || ""); return t.length === 7 ? `${+t.slice(5)}월` : md(t); };
  const swHot = z => z.st === "up" || z.st === "dn";
  /* 화면에서 뺀 업종 이름은 지역 설명에서도 보이지 않게 한다(자료는 그대로) — 섞여 있다는 사실은 '외 다른 업종 혼재'로 남긴다 */
  const SWH = /반도체|배터리|2차전지|자동차|조선|전자|디스플레이/;
  const swZ = z => { if (!SWH.test(z.name + z.ind)) return z; const a = String(z.ind).split("·"), b = a.filter(x => !SWH.test(x)); return { ...z, name: SWH.test(z.name) ? sxNm(z) : z.name, ind: b.join("·") + (b.length < a.length ? " 외 다른 업종 혼재" : "") }; };
  /* 이상일 때만 보이는 해석 — [② 가능한 원인, ③ 함께 확인되면]. 가능성일 뿐이고 단정하지 않는다. chk = ④ 확인할 지표 */
  const SWW = {
    steel: { th: "철강·금속", chk: "조강 생산량 · 철강 가격 · 수출량 · 재고 · 철광석·구리 가격",
      up: ["가동 확대, 주변 교통·난방 증가, 바람이 약한 날씨일 가능성", "생산·가격 상승에 재고 감소가 함께 확인되면 수요 회복형, 생산 증가에 가격 하락·재고 증가가 겹치면 공급 과잉형이에요"],
      dn: ["감산, 정기 보수, 환경 규제, 날씨 영향일 가능성", "중국 감산과 철강 가격 상승이 함께 확인될 경우 한국 철강 기업에 유리할 수 있어요"] },
    chem: { th: "석유화학", chk: "중국 생산량 · 제품 가격 · 마진 · 원유·나프타 가격 · 한국 수출 단가",
      up: ["가동 확대, 신규 설비 가동, 날씨 영향일 가능성", "생산 증가에 제품 가격 하락과 마진 축소가 겹치면 공급 과잉형이에요"],
      dn: ["감산, 정기 보수, 날씨 영향일 가능성", "중국 공급 감소와 제품 가격 상승, 한국 수출 단가 상승이 함께 확인될 경우 한국 석유화학 기업의 반사이익 가능성이 있어요"] },
    port: { th: "해운", chk: "PortWatch 물동량 · 항만 입출항 · 운임 · 주요 해협 통과량",
      up: ["입출항 선박과 하역 장비, 배후 교통 증가일 가능성", "물동량 증가가 함께 확인되면 수요 확대형, 물동량은 그대로인데 운임만 오르면 항로 차질형이에요"],
      dn: ["물동량 감소, 항로 우회, 날씨 영향일 가능성", "물동량 감소가 함께 확인되면 수요 둔화 쪽, 운임 상승이 겹치면 항로 차질 쪽이에요"] },
    oil: { th: "석유·가스", chk: "EIA 원유 생산량 · 원유 재고 · WTI·브렌트 가격 · FIRMS 열 관측",
      up: ["시추와 운송 증가, 가스 연소(플레어링) 증가일 가능성", "생산량 증가가 함께 확인되면 생산 확대형이에요. 열 관측은 화재·플레어링 등 원인이 여러 가지라 생산량이나 사고로 단정할 수 없어요"],
      dn: ["시추 감소, 설비 중단, 한파 같은 날씨 영향일 가능성", "생산량과 재고 감소가 함께 확인되면 공급 차질형이에요"] } };
  /* ⑤ 교차 확인 — 이미 수집 중인 값만 그대로 옮긴다([이름, 값, 관측 시점]). 수집하지 않는 것은 값이 null → '자료 없음' */
  function swX(k, alt) {
    const I = (alt && alt.indicators) || {}, st = ((alt && alt.geo) || {}).state || {}, px = st.prices || {}, cps = (st.chokepoints || []).filter(c => ok(c.yoy)), g = st.gscpi || {};
    const ind = (id, nm) => { const x = I[id]; return [nm, x && ok(x.yoy) ? `작년 대비 ${epP(x.yoy)}` : null, x && x.obs]; };
    const pr = (t, nm) => { const x = px[t]; return [nm, x && ok(x.d60) ? `60거래일 ${epP(x.d60)}` : null, x && x.last]; }, no = nm => [nm, null, null];
    if (k === "steel") return [pr("HG=F", "구리 선물"), ind("us_ip_copper", "미국 구리·니켈·아연 광산 생산"), ind("kr_x_72", "한국 철강 수출"), no("조강 생산량"), no("철강 가격"), no("철강 재고"), no("철광석 가격")];
    if (k === "chem") return [pr("CL=F", "WTI 선물"), pr("BZ=F", "브렌트 선물"), ind("kr_x_2710", "한국 석유제품 수출"), no("중국 석유화학 생산량"), no("제품 가격·마진"), no("나프타 가격")];
    if (k === "port") return [["주요 해협 통과 선박", cps.length ? `${cps.length}곳 중 ${cps.filter(c => c.yoy < 0).length}곳이 작년보다 감소` : null, cps.length ? cps[0].last : null], pr("BDRY", "건화물 운임 ETF"),
      ["공급망 압력(GSCPI)", ok(g.v) ? `${epP(g.v, 2, "")} · 0이 평균` : null, g.last], no("항만별 입출항 집계"), no("컨테이너 운임 지수")];
    return [ind("us_crude_prod", "미국 원유 생산(EIA)"), ind("us_crude_stk", "미국 원유 재고"), pr("CL=F", "WTI 선물"), pr("BZ=F", "브렌트 선물"), no("퍼미안 열 관측(FIRMS)")];
  }
  function sxDash(alt) {
    const D = need("sz"); if (!D) return wait("sz");
    const Z = Object.fromEntries(Object.entries(D.zones).map(([k, z]) => [k, swZ(z)])), M = D.meta, TH = SWV.map(k => D.themes.find(t => t.key === k)).filter(Boolean), U = [...new Set(TH.flatMap(t => t.zones))];      // U = 겹치는 산업권을 한 번만 센 지역
    const cnt = ks => ks.reduce((o, k) => (o[Z[k].st]++, o), { up: 0, in: 0, dn: 0, na: 0 }), A = cnt(U);
    const hot = TH.filter(t => t.zones.some(k => swHot(Z[k]))), hz = U.filter(k => swHot(Z[k])), Tn = U.map(k => Z[k].T).find(ok), th = TH.find(t => t.key === S.sx) || null;
    const age = M.run ? Math.floor((Date.now() - Date.parse(M.run + "T00:00:00Z")) / 864e5) : null, late = age != null && age > 10;      // 주 1회 갱신 — 열흘 넘게 안 바뀌면 멈춘 것
    const nm = k => esc(sxNm(Z[k])), sg = z => `${SXS[z.st][1]} ${epP(z.pct, 0)}`;
    const hl = hz.length ? `<b>이상 변화 감지 — ${hot.map(t => esc(t.name)).join(" · ")}</b><span>${hz.map(k => `${nm(k)} ${sg(Z[k])}`).join(", ")}</span>`
      : A.in ? `<b>뚜렷한 이상 변화 없음</b><span>${A.in}곳이 평년 범위 안이에요${A.na ? `. 판정 불가 ${A.na}곳은 자료가 부족한 것이고, 이상이 없다는 뜻이 아니에요` : ""}</span>`
        : `<b>판정할 자료가 부족해요</b><span>최근 ${M.win}일 유효 관측이 모자라요. 이상이 없다는 뜻이 아니에요</span>`;
    const card = t => { const c = cnt(t.zones), v = t.zones.map(k => Z[k].pct).filter(ok), m = swMed(v), n = t.zones.length, on = th === t, Tt = t.zones.map(k => Z[k].T).find(ok);
      const hs = t.zones.filter(k => swHot(Z[k])), st = c.up && c.dn ? "mx" : c.up ? "up" : c.dn ? "dn" : c.in ? "in" : "na", al = st !== "in" && st !== "na";
      const chip = st === "mx" ? `<span class="sx-chip up">▲▼ 이상 변화</span>` : `<span class="sx-chip ${st}">${SXS[st][1]} ${SXS[st][0]}</span>`, top = hs.slice().sort((a, b) => Math.abs(Z[b].pct) - Math.abs(Z[a].pct))[0];
      const say = st === "na" ? "유효 관측이 부족해 판정하지 않았어요" : al ? (n > 1 ? `${n}곳 중 ${hs.length}곳이 평년 범위 밖${st === "mx" ? `(▲${c.up} ▼${c.dn})` : ""} · 중앙값 ${epP(m, 1)}` : "평년 범위를 벗어났어요")
        : `${c.na ? `${c.in}곳은 범위 안, ${c.na}곳은 판정 불가예요` : `${n > 1 ? `${c.in}곳 모두 ` : ""}범위 안이에요`}`;
      const g = st === "na" ? `<span class="sw-g na">최근 ${M.win}일 유효 관측 부족</span>`
        : `<span class="sw-g"><i class="t" style="left:${swPos(-Tt / (1 + Tt / 100))}%;right:${(100 - swPos(Tt)).toFixed(1)}%"></i><i class="c"></i>${t.zones.filter(k => ok(Z[k].pct)).map(k => `<i class="z ${Z[k].st}" style="left:${swPos(Z[k].pct)}%"></i>`).join("")}${n > 1 && ok(m) ? `<i class="m" style="left:${swPos(m)}%"></i>` : ""}</span><span class="sw-ax"><i>◀ 감소</i><i>평년</i><i>증가 ▶</i></span>`;
      return `<button type="button" class="sw-c${on ? " on" : ""}${al ? " al" : ""}${st === "na" ? " na" : ""}" data-ec="sx:${t.key}" aria-expanded="${on}"><span class="h"><b>${esc(t.name)}</b>${chip}</span>
        <span class="v">${top ? `<b class="num">${SXS[Z[top].st][1]} ${epP(Z[top].pct, 1)}</b><small>${nm(top)}</small>` : ok(m) ? `<b class="num">${epP(m, 1)}</b><small>${n > 1 ? `${v.length}곳 중앙값` : nm(t.zones[0])}</small>` : `<b class="x">—</b><small>값 없음</small>`}</span>${g}
        ${st === "na" ? "" : `<span class="r">평년 변동 범위 <b>${swRng(Tt)}</b></span>`}<span class="s">${say}</span><span class="go">${on ? "지역별 상세 접기" : "지역별 상세 보기"}</span></button>`; };
    const warn = t => { const W = SWW[t.key], X = swX(t.key, alt);
      return `<div class="sw-al"><h5>${esc(t.name)} <small>이상 변화 해석 · 가능성이고 단정이 아니에요</small></h5>${t.zones.filter(k => swHot(Z[k])).map(k => { const z = Z[k], up = z.st === "up", nat = SWN[k] || "중국";
        const eff = !up && SWN[k] && (t.key === "steel" || t.key === "chem") ? "이 지역 설비의 감산·보수라면 해당 기업의 출하가 줄 수 있어요" : W[z.st][1];
        return `<dl class="sw-dl"><div><dt>① 무엇이 달라졌나</dt><dd>${nat} ${nm(k)}의 주변 대비 NO₂가 평년보다 <em>${SXS[z.st][1]} ${Math.abs(z.pct).toFixed(1)}% ${up ? "높아요" : "낮아요"}</em> <small>변동 범위 ${swRng(z.T)} · 유효 ${z.n}일</small></dd></div>
          <div><dt>② 가능한 원인</dt><dd>${W[z.st][0]} — 위성만으로는 구분할 수 없어요${TH.filter(x => x.zones.includes(k)).length > 1 ? `<small>이 지역은 ${TH.filter(x => x.zones.includes(k)).map(x => esc(x.name)).join("과 ")} 산업권이 겹쳐 있어 어느 쪽 변화인지도 구분할 수 없어요</small>` : ""}</dd></div><div><dt>③ 영향 범위</dt><dd>${nat} · ${esc(W.th)} 테마 — ${eff}</dd></div></dl>`; }).join("")}
        <dl class="sw-dl"><div><dt>④ 확인할 지표</dt><dd>${W.chk}</dd></div>
        <div><dt>⑤ 교차 확인</dt><dd><span class="sw-x">${X.map(r => `<i${r[1] ? "" : ' class="no"'}>${esc(r[0])} <b>${r[1] || "자료 없음"}</b>${r[1] && r[2] ? ` <small>${esc(swD(r[2]))}</small>` : ""}</i>`).join("")}</span>
        <small>수집 중인 값을 그대로 옮긴 거예요. 위 가능성과 같은 방향인지는 <b>확인 필요</b> — 자동 판정은 검증 전이에요.</small></dd></div></dl></div>`; };
    const detail = t => { const zk = t.zones, zs = zk.includes(S.sy) ? S.sy : (zk.find(k => Z[k].st !== "na") || zk[0]), Dv = Object.assign({}, D, { zones: Object.fromEntries(U.map(k => [k, Z[k]])) }), X = SWX, pos = p => Math.max(1.5, Math.min(98.5, 50 + p / X * 50)).toFixed(1), mp = sxMap(Dv, zk);
      const row = k => { const z = Z[k];
        const bar = z.st === "na" ? `<span class="sx-b na">유효 관측 ${z.n}일 · 비교할 지난 해 ${z.pri.length}개 — 판정하기엔 부족해요</span>`
          : `<span class="sx-b"><i class="t" style="left:${pos(-z.T / (1 + z.T / 100))}%;right:${(100 - pos(z.T)).toFixed(1)}%"></i><i class="c"></i>${z.pri.map(p => `<i class="y" style="left:${pos((p[1] / z.norm - 1) * 100)}%" title="${p[0]}년 같은 기간 ${p[1].toFixed(2)}배"></i>`).join("")}<i class="d ${z.st}" style="left:${pos(z.pct)}%"></i></span>`;
        return `<button type="button" class="sx-r${k === zs ? " on" : ""}" data-ec="sy:${k}"><span class="h"><b>${esc(z.name)}</b>${sxChip(z.st)}</span>
          <span class="v">${z.R == null ? "최근 90일 관측 없음" : `주변의 <b>${z.R.toFixed(2)}배</b>${ok(z.norm) ? ` · 평년 ${z.norm.toFixed(2)}배 · <em class="${z.st}">${epP(z.pct, 0)}</em>` : ""}`}</span>${bar}
          <small>${esc(z.ind)} · ${esc(z.reg)} · 유효 ${z.n}일/${M.win}일</small></button>`; };
      const cell = v => ok(v) ? epP(v, 0) : `<span class="x">부족</span>`;
      return `<div class="sw-dt">${epHead(`${esc(t.name)} — 지역별 상세 관측`, `${SXF[t.fit][1]} 농도는 바람·기온·교통량에도 움직이니 공장 가동률이나 생산량으로 읽으면 안 돼요.`)}
        <div class="${mp.includes('class="pt ') ? "sx-2" : "sw-1"}">${mp.includes('class="pt ') ? mp : `<p class="oe-t">이 산업권은 동아시아 지도 밖이라 지도를 생략했어요.</p>`}<div class="sx-rs">${zk.map(row).join("")}<p class="sx-cap"><span class="sx-sc"><i>−${X}%</i><i>평년</i><i>+${X}%</i></span>가운데 선 = 평년 · 옅은 띠 = 평년 변동 범위 · 작은 눈금 = 지난 해들 · 큰 점 = 최근 ${M.win}일</p></div></div>
        <div class="sx-3"><div>${epHead(`${esc(Z[zs].name)} — 월별 추세`, "달마다의 주변 대비 농도예요. 유효 관측이 4일 미만인 달은 비워 둬요. 지역 이름을 누르면 바뀌어요.")}${sxChart(Z[zs])}</div>
        <div>${epHead("원자료 변화율(참고)", "지역 상공 농도 자체의 변화예요. 날씨·바람에 크게 흔들려서 판정에 쓰지 않아요.")}
        <div class="sx-tw"><table class="sx-t"><thead><tr><th>지역</th><th>전주</th><th>전월</th><th>전년</th><th>평년(90일)</th></tr></thead><tbody>${zk.map(k => `<tr><th>${nm(k)}</th><td>${cell(Z[k].w7.prev)}</td><td>${cell(Z[k].w30.prev)}</td><td>${cell(Z[k].w30.yoy)}</td><td>${cell(Z[k].rawpct)}</td></tr>`).join("")}</tbody></table></div></div></div>
        <p class="oe-t">전주 = 최근 7일 ÷ 그 앞 7일(유효 3일 이상), 전월·전년 = 최근 30일 ÷ 그 앞 30일·작년 같은 30일(유효 8일 이상). 구름 낀 날이 많으면 '부족'으로 둬요.</p></div>`; };
    const xr = ((D.xc || {}).rows || []).filter(r => !/반도체|2차전지|배터리/.test(r.b)), f2 = v => ok(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(2) : "—";
    const fr = D.fire && { ...D.fire, rows: (D.fire.rows || []).filter(r => U.some(k => D.zones[k].name === r[0])) }, C = M.chk;
    return `${epHead("산업활동 조기경보판", `위성이 잰 이산화질소(NO₂, 연료를 태울 때 나오는 기체)가 <b>주변보다 얼마나 짙은지</b>를 지난 해들의 같은 ${M.win}일과 비교해요. 공장 가동률·생산량이 아니에요.`)}
      <div class="sw-hl${hz.length ? " al" : A.in ? "" : " na"}">${hl}</div>
      ${late ? `<p class="ec-warn">⚠ 자동 갱신이 ${age}일째 멈춰 있어요. 아래는 ${esc(md(M.asof))}까지의 값이에요.</p>` : ""}
      <dl class="sw-mt"><div><dt>관측 기준일</dt><dd class="num">${esc(md(M.asof))}</dd></div><div><dt>갱신일</dt><dd class="num">${M.run ? esc(md(M.run)) : "—"}</dd></div><div><dt>관측 산업권</dt><dd>${U.length}곳</dd></div><div><dt>이상 감지</dt><dd>산업 ${hot.length}개 · 지역 ${hz.length}곳</dd></div></dl>
      <div class="sx-st sw-st"><div><b>${A.in}</b><span>● 범위 내</span></div><div><b>${A.up}</b><span>▲ 이상 증가</span></div><div><b>${A.dn}</b><span>▼ 이상 감소</span></div><div><b>${A.na}</b><span>– 판정 불가</span></div></div>
      <div class="sw-cs">${TH.map(card).join("")}</div>
      <p class="oe-t sw-nt">초록은 평년 범위 안이라는 뜻이고 호재가 아니에요. 증가·감소도 그 자체로 호재·악재가 아니에요.</p>
      ${hot.map(warn).join("")}${th ? detail(th) : ""}
      <button type="button" class="oe-more sx-mo" data-ec="more:sxm">${S.more.sxm ? "판정 기준·보정·교차검증 접기" : "판정 기준 · 보정 방법 · 교차검증 · 다른 위성 자료"}</button>
      ${S.more.sxm ? `${epHead("판정 기준은 어떻게 정했나요", "")}<ul class="ec-ul"><li><b>통계로 계산한 운영 기준이에요.</b> 지난 해들(3~4개 해)의 같은 ${M.win}일이 해마다 흔들린 폭의 2배를 넘으면 이상으로 봐요. 지금은 ${swRng(Tn)}이고, 고정된 ±15%가 아니라 갱신할 때마다 다시 계산해요.</li>
        ${C ? `<li><b>과거에 얼마나 자주 벗어났나</b> ${esc(md(C.from))}부터 주마다 다시 판정해 보면 ${C.judged.toLocaleString("en-US")}건 중 ${C.out}건(${(C.out / C.judged * 100).toFixed(1)}%)이 범위 밖이었어요.</li>` : ""}
        <li><b>아직 검증되지 않은 것</b> 범위를 벗어난 뒤 생산량이나 주가가 어떻게 됐는지는 검증 중이에요. 그래서 테마 점수·순위에 쓰지 않아요.</li></ul>
        /*KEEP:corr*/
        ${epHead("실제 산업 통계와 맞춰 본 결과", `${esc(String(M.first).slice(0, 7))}부터 월별로 비교했어요. 일관되게 앞서는 관계는 확인되지 않았어요 — 그래서 점수·순위에 넣지 않아요.`)}
        <div class="sx-tw"><table class="sx-t"><thead><tr><th>위성 값</th><th>비교 대상</th><th>같은 달</th><th>위성 1개월 먼저</th><th>표본</th></tr></thead><tbody>${xr.map(r => `<tr><th>${esc(r.a)}</th><td class="l">${esc(r.b)}</td><td>${f2(r.r0)}</td><td>${r.lead === undefined || r.lead === null ? "—" : f2(r.lead)}</td><td>${r.n}개월</td></tr>`).join("")}</tbody></table></div><p class="oe-t">${esc((D.xc || {}).note || "")} 세계은행 중국 산업생산·수출 자료는 ${esc(String((D.xc || {}).wb_last || "").replace("M", "년 "))}월까지예요.</p>
        ${epHead("다른 위성 자료", "")}<ul class="ec-ul"><li><b>야간 밝기(NASA Black Marble)</b> 숫자 미확보 — 무료 Earthdata 계정 토큰이 있어야 해요. 공개 지도 그림은 밝기 숫자가 아니고 도심이 하얗게 포화돼 비교에 쓸 수 없어요.</li>${fr && fr.rows.length ? `<li><b>열원(NASA FIRMS)</b> <span>최근 7일(${esc(fr.span)}) 열 감지(NOAA-20 위성):</span> ${fr.rows.map(r => `<span>${esc(sxNm({ name: r[0] }))} ${r[1]}건</span>`).join(", ")}. <span>${esc(fr.zero)}</span> <span>화재·가스 연소 등 원인이 여러 가지라 생산량으로 읽지 않아요. 과거 자료는 무료 키가 필요해서 평년 비교는 아직 못 해요.</span></li>` : ""}<li><b>기상(NASA POWER)</b> 기온·풍속·강수는 받을 수 있어요. 아직 보정에는 쓰지 않았어요.</li></ul>${epSrc(esc(M.source))}` : ""}
      <button type="button" class="oe-more sx-mo" data-ec="more:sxp">${S.more.sxp ? "원본 위성 사진 접기" : "원본 위성 사진 보기(참고)"}</button>
      ${S.more.sxp ? safe(satMap) : ""}
      <p class="oe-t">위성으로 받은 선박 위치 신호(AIS)로 센 통과량은 ${btn("ept:ship", "항만·물류", false)}에서 이미 쓰고 있어요.</p>`;
  }
  /* 카테고리를 펼치면 맨 위에 나오는 한 줄 브리핑(시안 2026-12-25) — 이미 계산된 미국 테마 실물경제 점수(50 = 평소)에서
     '이 칸의 지표가 가장 큰 이유'인 테마만 옮긴다. 새 점수·새 연결을 만들지 않는다.
     테마 점수에 연결된 지표가 없는 칸(항만·지정학·유동성)은 지금 상태만 한 줄로 적고 테마를 짚지 않는다. */
  const EPBC = { trade: "trade", retail: "life", hire: "life", house: "life", tank: "fuel", fuel: "fuel", ind: "ind" };
  function epBr(k, alt, D) {
    const I = alt.indicators || {}, st = (alt.geo || {}).state || {}, one = (t, s) => `<div class="ep-b1"><p>${t}</p>${s ? `<small>${s}</small>` : ""}</div>`;
    if (k === "ship") { const c = (st.chokepoints || []).filter(x => ok(x.yoy)), g = st.gscpi || {};
      return c.length ? one(`주요 해협 ${c.length}곳 중 <b>${c.filter(x => x.yoy < 0).length}곳</b>에서 통과 선박이 작년보다 줄었어요${ok(g.v) ? ` · 공급망 압력 <b>${epP(g.v, 2, "")}</b>(0이 평균)` : ""}`, "이 칸의 지표는 테마 점수에 직접 연결돼 있지 않아서 유리한 테마·조심할 테마를 짚지 않아요.") : ""; }
    if (k === "geo") { const G = st.gpr || {}, v = (((alt.geo || {}).validation || {}).georisk || {}).verdict;
      return ok(G.pctl10y) ? one(`지정학 위험 지수는 최근 10년 가운데 <b>${gprW(G.pctl10y)}</b> 수준이에요(${G.pctl10y.toFixed(0)}번째 백분위)`, `지정학에 민감한 테마 순위는 '${esc(v || "검증 전")}' 상태라 테마를 짚지 않아요.`) : ""; }
    if (k === "liq") { const m = (D && D.market) || {}, L = m.liq || {}, R = m.regime || {};
      return L.word ? one(`미국 유동성은 <b>${esc(L.word)}</b>${R.ko ? `, 나스닥은 운영 기준 <b>${esc(R.ko)}</b>` : ""}이에요`, "") : ""; }
    if (!Object.values(EPBC).includes(k)) return "";
    const R = ((((alt.us || {}).lists || {}).A || {}).rows || []).filter(x => ok(x.score)), cat = id => I[id] ? EPBC[epCat(id, I[id])] : null;
    const pick = (rows, key) => rows.filter(x => x[key] && cat(x[key].id) === k), up = pick(R.filter(x => x.score > 50), "up"), dn = pick(R.filter(x => x.score < 50).reverse(), "down");
    const row = (c, lab, L, key) => { const why = [...new Set(L.map(x => x[key].name))];
      return `<div class="${c}"><b>${lab}</b><p>${L.slice(0, 6).map(x => `${esc(x.name)} <i>${fx(x.score, 0)}</i>`).join(" · ")}${L.length > 6 ? ` 외 ${L.length - 6}` : ""}<small>이유 — ${why.slice(0, 4).map(esc).join(" · ")}${why.length > 4 ? ` 외 ${why.length - 4}` : ""}</small></p></div>`; };
    if (!up.length && !dn.length) return one("이 칸의 지표가 가장 큰 이유인 테마가 지금은 없어요", "");
    return `<div class="ep-b1 g">${up.length ? row("u", "＋ 유리한 쪽", up, "up") : ""}${dn.length ? row("d", "！ 조심할 쪽", dn, "down") : ""}
      <small>미국 테마 실물경제 점수(50이 평소)에서 이 칸의 지표가 가장 큰 이유인 테마예요. 점수는 주가가 오를 확률이 아니고 매수·매도 추천이 아니에요.</small></div>`;
  }
