/* help-ui.js — 도움말 v2(2026-12-24). 도움말 탭을 처음 열 때만 index.html이 이 파일을 받는다(첫 화면 요청 0).
   못 받거나 여기서 오류가 나면 index.html의 helpHtml()이 기존 renderHelp() 화면을 그대로 보여 준다.
   · 하는 일: 기존 renderHelp()가 만든 HTML을 받아 '접힌 줄'로 다시 묶는다. 들어가면 전부 닫혀 있고, 누른 줄만 펼쳐진다.
     순서 = 황금신호 전시 → 강한매수 반등 성공 사례 → 실물경제·섹터 적중률 → 기술적 신호·개별주 적중률 → 나스닥 → 기존 상세 도움말 → 방명록.
   · 황금신호·성공 사례·검증 표·상세 도움말의 안쪽 HTML은 기존 것을 그대로 옮긴다(삭제·수치 변경 없음).
   · 숫자는 전부 기존 함수·자료 파일에서 읽는다 — 산식·원장·순위 계산·정렬은 하나도 건드리지 않는다.
   · 색·글자·여백은 econ.js의 .oe 규격(--oe-*, --ep-*)과 같은 이름·같은 값이다. econ.js는 옵션·경제 탭을 처음 열 때만
     받기 때문에(지연 로딩) 그 CSS가 없는 화면에서도 똑같이 보이도록 토큰을 .hx-sh 안에만 따로 둔다.
   · .hx-inner = 기존 블록을 담는 칸. 글자 크기·줄 높이·자간을 페이지 기본값(body 14px, 640px 이하 13.5px)으로 되돌려 지금 사이트와 같은 모양으로 보이게 한다.
   · STEP 영상 카드는 재디자인 승인 전이라 싣지 않는다(끼울 자리는 아래 hxHelp 안에 주석으로 표시). */
(function () {
  if (window.__hxOn) return; window.__hxOn = 1;
  const E = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const f1 = v => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
  const sg = v => (v >= 0 ? "+" : "") + f1(v);
  const nf = n => Number(n).toLocaleString("ko-KR");
  const grade = n => n >= 50 ? "사용 가능" : n >= 30 ? "방향만" : n >= 15 ? "참고" : "신뢰 불가";   // 방법론 §5-1 표본 등급 그대로
  const cl = v => Math.max(0, Math.min(100, v));

  const CSS = `
.hx-wrap{display:block}
.hx-sh{--oe-bg:#fff;--oe-surface:#f7f8fa;--oe-text-primary:#191f28;--oe-text-secondary:#6b7684;--oe-text-tertiary:#8b95a1;--oe-divider:rgba(0,0,0,.07);--oe-positive:#22a06b;--oe-caution:#e16a52;--oe-rank-top:#d6eee4;--oe-rank-text:#247453;--ep-g:#d3d9e0;--ep-n:#3182f6;
  background:var(--oe-bg);color:var(--oe-text-primary);border-radius:16px;padding:24px 20px 20px;margin:12px 0 0;font-size:14px;line-height:1.6;letter-spacing:-.025em;word-break:keep-all;overflow-wrap:anywhere;min-width:0}
html[data-theme="dark"] .hx-sh{--oe-bg:var(--surface);--oe-surface:var(--surface2);--oe-text-primary:var(--ink);--oe-text-secondary:var(--muted);--oe-text-tertiary:#8490a4;--oe-divider:rgba(255,255,255,.09);--oe-positive:#4cc38a;--oe-caution:#f08a74;--oe-rank-top:#24513f;--oe-rank-text:#a5e0c6;--ep-g:#46536a;--ep-n:#5b9dff}
.hx-sh :is(.hx-p,.hx-t,.hx-up,.hx-gh,.hx-g){margin:0}.hx-sh .num{font-variant-numeric:tabular-nums}
.hx-sh button{font-family:inherit;letter-spacing:inherit}
.hx-sh :is(button,summary,a):focus-visible{outline:2px solid var(--oe-positive);outline-offset:2px;border-radius:6px}
.hx-k{font-size:13px;color:var(--oe-text-secondary)}
.hx-hl{font-size:24px;font-weight:700;line-height:1.35;letter-spacing:-.03em;margin:6px 0 8px}
.hx-p{color:var(--oe-text-secondary);max-width:60ch}
.hx-s{padding:26px 0 0;margin:24px 0 0;border-top:1px solid var(--oe-divider);min-width:0}
.hx-ct{display:flex;align-items:center;justify-content:space-between;gap:8px}
.hx-h{font-size:19px;font-weight:650;line-height:1.4;margin:2px 0 4px}
.hx-b{flex:none;font-size:12px;color:var(--oe-text-secondary);border:1px dashed var(--oe-text-tertiary);border-radius:6px;padding:1px 7px;white-space:nowrap}
.hx-b.ok{border:1px solid transparent;background:var(--oe-rank-top);color:var(--oe-rank-text);font-weight:600}
.hx-hero{display:grid;grid-template-columns:124px minmax(0,1fr);gap:16px 18px;align-items:center;margin:20px 0 0;max-width:560px}
.hx-ring{position:relative;width:124px;height:124px}
.hx-ring svg{display:block;width:100%;height:100%;transform:rotate(-90deg)}
.hx-ring circle{fill:none;stroke-width:11;stroke:var(--oe-positive)}
.hx-ring .t{opacity:.18}.hx-ring .v{stroke-linecap:round}
.hx-ring .z{stroke:var(--ep-g);opacity:.5}
.hx-ring line{stroke:var(--oe-bg);stroke-width:6}.hx-ring line+line{stroke:var(--oe-text-primary);stroke-width:2.5}
.hx-rc{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;line-height:1.15;text-align:center}
.hx-rc b{font-size:33px;font-weight:700;letter-spacing:-.04em}.hx-rc b small{font-size:15px;font-weight:650;margin-left:1px;letter-spacing:0}
.hx-rc b.w{font-size:21px;letter-spacing:-.03em}
.hx-rc span{display:flex;align-items:center;gap:4px;font-size:11px;color:var(--oe-text-secondary);margin-top:3px;white-space:nowrap}
.hx-rc i{width:2.5px;height:9px;border-radius:1px;background:var(--oe-text-primary)}
.hx-nm{min-width:0}
.hx-nm>b{display:block;font-size:16px;font-weight:650;line-height:1.4}
.hx-nm>b .hx-b{display:inline-block;margin-left:6px;vertical-align:2px;font-weight:600}
.hx-nm>span{display:block;font-size:13px;line-height:1.5;color:var(--oe-text-secondary)}
.hx-up{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 6px;margin-top:8px!important;font-size:13px;color:var(--oe-text-secondary)}
.hx-up b{font-size:23px;font-weight:700;line-height:1.3;letter-spacing:-.03em;color:var(--oe-positive);white-space:nowrap}
.hx-bars{grid-column:1/-1;display:grid;gap:8px}
.hx-bars>div{display:grid;grid-template-columns:48px minmax(0,1fr) 50px;align-items:center;gap:0 10px}
.hx-bars .l{font-size:12.5px;color:var(--oe-text-secondary);white-space:nowrap}
.hx-bars .k{position:relative;height:12px;border-radius:0 4px 4px 0;background:var(--oe-surface)}
.hx-bars .k i{position:absolute;inset:0 auto 0 0;border-radius:0 4px 4px 0;background:var(--ep-g)}
.hx-bars .k u{position:absolute;top:-4px;bottom:-24px;border-left:1.5px dashed var(--oe-text-primary)}
.hx-bars .v{font-size:14px;font-weight:650;text-align:right;white-space:nowrap}
.hx-bars .on .k i{background:var(--oe-positive)}.hx-bars .on .l{color:var(--oe-text-primary);font-weight:600}.hx-bars .on .v{font-weight:700}
.hx-v{display:grid;grid-template-columns:1fr 1fr;gap:12px 16px;margin:20px 0 0}
.hx-v>div{min-width:0}.hx-v .wd{grid-column:1/-1}
.hx-v dt{font-size:12px;color:var(--oe-text-secondary)}
.hx-v dd{margin:0;font-size:16px;font-weight:600;line-height:1.4}
.hx-v dd small{font-size:12px;font-weight:400;color:var(--oe-text-secondary);margin-left:5px;white-space:nowrap}
.hx-v .wd dd{font-size:14px}
.hx-lim{list-style:none;margin:14px 0 0;padding:0;display:grid;gap:6px}
.hx-lim li{position:relative;padding-left:14px;font-size:12.5px;line-height:1.55;color:var(--oe-text-secondary)}
.hx-lim li::before{content:"";position:absolute;left:1px;top:.62em;width:6px;height:6px;border-radius:50%;background:var(--oe-caution)}
.hx-lim b{font-weight:600;color:var(--oe-text-primary)}
.hx-t{font-size:12px;line-height:1.6;color:var(--oe-text-secondary);margin-top:10px!important}
.hx-no{background:var(--oe-surface);border-radius:14px;padding:16px;margin:14px 0 0;font-size:13px;color:var(--oe-text-secondary)}
.hx-f{border-top:1px solid var(--oe-divider);margin:18px 0 0}.hx-f+.hx-f{margin-top:0}
.hx-f>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:10px;min-height:48px;padding:10px 0;font-size:14px;line-height:1.45}
.hx-f>summary::-webkit-details-marker{display:none}
.hx-f>summary::after{content:"";flex:none;width:7px;height:7px;margin:-3px 4px 0 auto;border:solid var(--oe-text-tertiary);border-width:0 1.75px 1.75px 0;transform:rotate(45deg);transition:transform .15s}
.hx-f[open]>summary::after{transform:rotate(-135deg);margin-top:4px}
.hx-f>summary>span{min-width:0;display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px}
.hx-f>summary b{font-weight:600}.hx-f>summary .sub{font-size:12px;color:var(--oe-text-secondary)}
.hx-f>div{padding:2px 0 14px;min-width:0}
.hx-inner{letter-spacing:normal;font-size:14px;line-height:1.55;color:var(--ink);overflow-wrap:normal;word-break:normal;min-width:0}
@media (max-width:640px){.hx-inner{font-size:13.5px}}
.hx-inner>.section{margin:0}
.hx-sc{overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch}
.hx-tb{width:100%;min-width:430px;border-collapse:collapse;font-size:13px}
.hx-tb th,.hx-tb td{padding:10px 4px;text-align:right;border-bottom:1px solid var(--oe-divider);font-weight:400;white-space:nowrap}
.hx-tb th{font-size:12px;color:var(--oe-text-secondary)}
.hx-tb .l{text-align:left;white-space:normal;padding-left:0}.hx-tb td.l b{font-weight:600;display:block}.hx-tb td.l small{font-size:12px;color:var(--oe-text-secondary)}
.hx-tb tr:last-child td{border-bottom:0}
.hx-gh{font-size:13px;color:var(--oe-text-secondary);margin:22px 0 2px!important}.hx-gh b{font-size:16px;font-weight:650;color:var(--oe-text-primary);margin-right:6px}
.hx-l{list-style:none;margin:0;padding:0}
.hx-l li{display:grid;grid-template-columns:22px minmax(0,1fr) auto;gap:0 4px;align-items:baseline;padding:8px 0}
.hx-l .r{font-size:14px;font-weight:600;color:var(--oe-text-secondary)}
.hx-l .n{font-size:14px;font-weight:600}.hx-l .n small{font-size:12px;font-weight:400;color:var(--oe-text-secondary);margin-left:6px}
.hx-l .e{font-size:15px;font-weight:700}
.hx-l .y{grid-column:2/-1;font-size:12px;line-height:1.5;color:var(--oe-text-secondary)}
.hx-more{display:block;width:100%;min-height:44px;border:0;background:var(--oe-surface);color:var(--oe-text-secondary);border-radius:10px;font-size:13px;font-weight:500;cursor:pointer;margin-top:10px}
.hx-g{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px;font-size:13px;font-weight:600;color:var(--oe-text-primary);margin:24px 0 8px!important}
.hx-g small{font-size:12px;font-weight:400;color:var(--oe-text-secondary)}
.hx-g+.hx-f{margin-top:0}
.hx-r>summary b{font-size:15px}
.hx-r>summary .sub{flex-basis:100%;line-height:1.5}.hx-r>summary .sub b{font-size:12px;font-weight:600;color:var(--oe-text-primary)}
.hx-key{font-style:normal;font-size:12px;font-weight:700;line-height:1.6;border-radius:999px;padding:0 9px;background:rgba(250,204,21,.22);color:#8a6508;white-space:nowrap}
html[data-theme="dark"] .hx-key{background:rgba(250,204,21,.16);color:#f1cd62}
.hx-r>div>.hx-s{padding:2px 0 0;margin:0;border-top:0}
.hx-split{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
.hx-split span{font-size:12px;line-height:1.5;border-radius:8px;padding:4px 10px;background:var(--oe-surface);color:var(--oe-text-secondary)}
.hx-split span b{font-weight:600;color:var(--oe-text-primary)}
.hx-st>.gh-cases-h:first-child{margin-top:0}
.hx-wrap>.section{margin:12px 0 0}
@media (max-width:599px){.hx-sh{margin:12px -14px 0;border-radius:0}.hx-raw{margin-inline:-6px}}
@media (max-width:359px){.hx-hero{grid-template-columns:108px minmax(0,1fr);gap:14px}.hx-ring{width:108px;height:108px}.hx-rc b{font-size:29px}.hx-hl{font-size:22px}}
@media (min-width:600px){.hx-sh{padding:28px 28px 24px}.hx-v{grid-template-columns:1fr 1fr 1.7fr}.hx-v .wd{grid-column:auto}
 .hx-hero{grid-template-columns:136px minmax(0,1fr)}.hx-ring{width:136px;height:136px}.hx-rc b{font-size:36px}}
@media (min-width:1024px){.hx-sh{padding:32px 32px 28px}
 .hx-top{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:0 56px;align-items:center}.hx-top>div{min-width:0}.hx-top .hx-v{grid-template-columns:1fr 1fr;margin-top:20px}.hx-top .hx-v .wd{grid-column:1/-1}
 .hx-l{display:grid;grid-template-columns:1fr 1fr;gap:0 56px}}
@media (prefers-reduced-motion:reduce){.hx-f>summary::after{transition:none}}
`;
  function css() { if (!document.getElementById("hx-css")) { const s = document.createElement("style"); s.id = "hx-css"; s.textContent = CSS; document.head.appendChild(s); } }

  /* ── 공통 조각: 원형 게이지(적중률) · 비교 막대(신호 vs 기준선) · 표본·기간 · 한계 · 접힘 ── */
  function ring(win, base) {
    const a = Math.PI * 2 * cl(base) / 100, x = r => (60 + r * Math.cos(a)).toFixed(1), y = r => (60 + r * Math.sin(a)).toFixed(1), tk = `x1="${x(45)}" y1="${y(45)}" x2="${x(59)}" y2="${y(59)}"`;
    return `<div class="hx-ring" role="img" aria-label="적중률 ${win}% · 기준선 ${base}%"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="t" cx="60" cy="60" r="52"/><circle class="v" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray="${cl(win)} 100"/><line ${tk}/><line ${tk}/></svg>
      <div class="hx-rc"><b>${win}<small>%</small></b><span><i></i>기준선 ${base}%</span></div></div>`;
  }
  const hold = () => `<div class="hx-ring" role="img" aria-label="대표 성과 선정 보류"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="z" cx="60" cy="60" r="52"/></svg><div class="hx-rc"><b class="w">보류</b><span>대표 숫자 없음</span></div></div>`;
  function bars(lab, win, base) {
    return `<div class="hx-bars" role="img" aria-label="${E(lab)} ${win}% · 기준선 ${base}% · 차이 ${sg(win - base)}%p">
      <div class="on"><span class="l">${E(lab)}</span><span class="k"><i style="width:${cl(win)}%"></i><u style="left:${cl(base)}%"></u></span><span class="v num">${win}%</span></div>
      <div><span class="l">기준선</span><span class="k"><i style="width:${cl(base)}%"></i></span><span class="v num">${base}%</span></div></div>`;
  }
  const hero = (o) => `<div class="hx-hero">${ring(o.win, o.base)}<div class="hx-nm"><b>${o.name}</b><span>${o.what}</span><p class="hx-up"><b>${sg(o.d)}%p</b>기준선 대비</p></div>${bars(o.lab, o.win, o.base)}</div>`;
  const meta = a => `<dl class="hx-v">${a.map(x => `<div${x[3] ? ' class="wd"' : ""}><dt>${x[0]}</dt><dd>${x[1]}${x[2] ? `<small>${x[2]}</small>` : ""}</dd></div>`).join("")}</dl>`;
  const lim = a => a.length ? `<ul class="hx-lim">${a.map(x => `<li>${x}</li>`).join("")}</ul>` : "";
  const fold = (t, sub, body) => `<details class="hx-f"><summary><span><b>${t}</b>${sub ? `<span class="sub">${sub}</span>` : ""}</span></summary><div>${body}</div></details>`;
  const head = (k, badge, h, p) => `${k || badge ? `<div class="hx-ct"><span class="hx-k">${k}</span>${badge || ""}</div>` : ""}<h3 class="hx-h">${h}</h3><p class="hx-p">${p}</p>`;

  /* ── A. 섹터(실물경제) — backtest/econ_dash.json(연구 파일에서 그대로 복사한 요약)을 이 줄을 펼칠 때만 받는다 ── */
  let DASH = null, DASH_ERR = 0;
  function loadDash() {
    if (DASH || DASH_ERR === 1) return;
    DASH_ERR = 1;
    fetch("backtest/econ_dash.json").then(r => r.ok ? r.json() : Promise.reject(r.status)).then(j => { DASH = j; DASH_ERR = 0; const el = document.getElementById("hxA"); if (el) el.innerHTML = secAbody(); })
      .catch(() => { DASH_ERR = 2; const el = document.getElementById("hxA"); if (el) el.innerHTML = secAbody(); });
  }
  function secAbody() {
    if (DASH_ERR === 2) return `<div class="hx-no">검증 자료를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</div>`;
    if (!DASH) return `<p class="hx-t">검증 자료를 불러오는 중…</p>`;
    const core = DASH.core || [], pass = core.filter(c => c.adopted && c.ind && c.ind.n);
    const tbl = `<div class="hx-sc"><table class="hx-tb"><tr><th class="l">모델</th><th>적중률</th><th>기준선</th><th>표본</th><th>판정</th></tr>${core.map(c => { const i = c.ind || {};
      return `<tr><td class="l"><b>${E(c.title)}</b><small>${E(i.lab || "—")} · ${c.h}거래일 뒤</small></td><td class="num">${i.win == null ? "—" : f1(i.win) + "%"}</td><td class="num">${i.base == null ? "—" : f1(i.base) + "%"}</td><td class="num">${i.n || "—"}건</td><td><span class="hx-b${c.adopted ? " ok" : ""}">${c.adopted ? "통과" : "미통과"}</span></td></tr>`; }).join("")}</table></div>`;
    const more = fold("검증 방법 자세히", `핵심 모델 ${core.length}개 · 통과 ${pass.length} · 미통과 ${core.length - pass.length}`, `${pass.map(c => { const i = c.ind;
      return `<p class="hx-t" style="margin-top:0!important"><b>${E(c.title)}</b> · 검증 구간 ${E(i.lab)}${i.ci ? ` · 95% 구간 ${f1(i.ci[0])}~${f1(i.ci[1])}%` : ""}${i.halves ? ` · 앞 절반 ${f1(i.halves[0])}% / 뒤 절반 ${f1(i.halves[1])}%` : ""}<br>${E(c.def || "")}</p>`; }).join("")}${tbl}<p class="hx-t">모델마다 검증 구간이 달라요. 같은 줄 안의 적중률과 기준선만 비교하세요.</p>`);
    if (!pass.length) return `<div class="hx-no"><b>지금은 검증을 통과한 모델이 없어요.</b> 통과 모델이 생기면 여기에 대표 성과가 나타나요.</div>${more}`;
    return pass.map(c => { const i = c.ind, d = i.win - i.base, th = (c.rows || []).filter(r => r.th), L = [];
      if (c.abstain) L.push(`<b>이번 주는 관망</b> — 실제로 고른 테마가 없어요. 위 숫자는 과거에 고른 주들의 기록이에요.`);
      if (th.length) L.push(`<b>테마별 적중률은 대표로 쓰지 않아요</b> — 테마 하나의 표본은 ${Math.min.apply(null, th.map(r => r.th.n))}~${Math.max.apply(null, th.map(r => r.th.n))}건뿐이에요(상위 ${th.length}개 중 ${th.filter(r => r.th.n < 15).length}개가 15건 미만).`);
      return `<div class="hx-top">${hero({ win: f1(i.win), base: f1(i.base), d, lab: "이 모델", name: `${E(c.title)}<span class="hx-b ok">검증 통과</span>`, what: `고른 테마가 ${c.h}거래일 뒤 올라 있던 비율` })}
        <div>${meta([["검증 표본", i.n + "건", E(i.grade || grade(i.n))], ["예측 기간", c.h + "거래일", "약 " + Math.round(c.h / 21) + "개월"], ["검증 구간", E(i.lab), "기준일 " + E(c.asof), 1]])}${lim(L)}</div></div>`; }).join("") + more;
  }
  function secA() {
    return `<section class="hx-s" aria-label="섹터별 적중률">${head("", "", "실물경제로 증명한 지금이니 섹터별 적중률", "옵션·경제 탭의 핵심 예측 순위 가운데, 사전에 정한 기준을 통과한 모델만 대표로 보여 드려요.")}
      <div id="hxA">${secAbody()}</div>
      <button type="button" class="hx-more" onclick="document.querySelector('#tabs [data-tab=econ]').click()">옵션·경제에서 모델별 검증 보기</button></section>`;
  }

  /* ── B. 개별주(기술적 신호) — 기존 3년 백테스트 표(validationBlock)와 기존 순위표(tickerHitRanks · openHitRankAll)를 그대로 쓴다 ── */
  function secB(validHtml) {
    let top = "", rk = "";
    try {
      const BT = (typeof VALID_BT !== "undefined" && VALID_BT && VALID_BT.table) ? VALID_BT : null, T = BT && BT.table, H = 3;
      if (T) {
        const base = T.baseline && T.baseline[H], rows = [["💡 강한다중", T.strict], ["🔵 다중신호", T.multi], ["🟢 강한매수", T.strongBuy]]
          .map(([lab, o]) => ({ lab, c: o && o[H] })).filter(x => x.c && x.c.n && x.c.rate != null && base && base.rate != null)
          .map(x => Object.assign(x, { d: x.c.rate - base.rate })).filter(x => x.c.n >= 50 && x.d >= 5).sort((a, b) => b.d - a.d);
        const yrs = Math.max(1, Math.round(BT.days / 245));
        top = rows.length ? (() => { const x = rows[0];
          return `<div class="hx-top">${hero({ win: x.c.rate, base: base.rate, d: x.d, lab: "이 신호", name: `${x.lab} 신호`, what: `신호가 뜬 날 종가에 사서 ${H}거래일 뒤 오른 비율` })}
            <div>${meta([["검증 표본", nf(x.c.n) + "건", grade(x.c.n)], ["예측 기간", "+" + H + "거래일", ""], ["검증 구간", yrs + "년 백테스트", E(BT.from) + " ~ " + E(BT.to), 1]])}
            ${lim([`<b>대표 기준</b> — 표본 50건 이상이면서 기준선(전 종목 매수)보다 5%p 이상 높은 신호만 내세워요.`])}
            ${rows.length > 1 ? `<p class="hx-t">같은 기준을 넘은 다른 신호 · ${rows.slice(1).map(y => `${y.lab} ${y.c.rate}% (${nf(y.c.n)}건)`).join(" · ")}</p>` : ""}</div></div>`; })()
          : `<div class="hx-no"><b>지금은 대표로 내세울 신호가 없어요.</b> 표본 50건 이상이면서 기준선보다 5%p 이상 높은 신호만 대표로 보여 드려요.</div>`;
      } else top = `<div class="hx-no">3년 백테스트 자료를 아직 못 불러왔어요. 아래 최근 기록 표를 참고하세요.</div>`;
    } catch (e) { top = ""; }
    try {
      const m = tickerHitRanks(), list = Object.entries(m).sort((a, b) => a[1].rank - b[1].rank).slice(0, 5);
      const nm = tk => { const s = allStocks().find(x => x.ticker === tk); return s ? (s.name || tk) : tk; };
      if (list.length) rk = `<p class="hx-gh"><b>종목별 적중률 순위</b>상위 5 · 전체 ${Object.keys(m).length}종목</p>
        <ol class="hx-l">${list.map(([tk, x]) => `<li><span class="r num">${x.rank}</span><span class="n">${E(nm(tk))}<small>${E(tk)}${x.tied ? " · 공동" : ""}</small></span><span class="e num">${x.rate}%</span><span class="y">${E(x.kindLabel)} · +${x.h}일 · ${x.n}건 · ${grade(x.n)}</span></li>`).join("")}</ol>
        ${lim([`<b>종목별 순위는 대표 성과가 아니에요</b> — 종목마다 표본이 적어 표본 등급을 함께 적었어요. 기존 순위표 그대로예요(계산·정렬 변경 없음).`])}
        <button type="button" class="hx-more" onclick="openHitRankAll()">전체 순위표 보기</button>`;
    } catch (e) { rk = ""; }
    return `<section class="hx-s" aria-label="개별주 적중률">${head("", "", "기술적 신호로 증명한 지금이니 개별주 적중률", "매수 신호가 뜬 날 샀다면 어땠는지, 신호를 안 보고 산 경우(기준선)와 나란히 봤어요.")}
      ${top}${rk}
      ${fold("신호별 검증 표 · 시장 국면별 승률", "기존 표 그대로", `<div class="hx-inner hx-raw">${validHtml}</div>`)}</section>`;
  }

  /* ── C. 나스닥(시장 흐름) — 기존 나스닥 전용 등급 표(qqqGradeRecordTable)를 그대로 쓴다. 새 숫자는 만들지 않는다 ── */
  function secC() {
    let t = ""; try { t = qqqGradeRecordTable(false); } catch (e) { t = ""; }
    const win = typeof QQQ_FACTS !== "undefined" ? E(QQQ_FACTS.window) : "";
    return `<section class="hx-s" aria-label="나스닥 적중률">${head("", "", "시장 흐름으로 증명한 지금이니 나스닥 적중률", "나스닥100 ETF 카드에 붙는 전용 등급이 과거에 얼마나 맞았는지 보여 드려요.")}
      <div class="hx-top"><div class="hx-hero">${hold()}<div class="hx-nm"><b>대표 성과 선정 보류 · 검증 자료 부족</b><span>최근 3년·5년으로 다시 재면 기존 채택 기준(기준선 +5%p · 앞뒤 절반 모두 · 표본 15건)을 전부 넘는 등급이 없어서, 큰 숫자로 내세우지 않았어요.</span></div></div>
      <div>${meta([["예측 대상", "나스닥100 ETF", ""], ["예측 기간", "+1·3·5·10거래일", ""], ["기록 구간", win || "—", "고정 기록", 1]])}
      ${lim([`<b>개별 종목 표와 같은 자가 아니에요</b> — 지수는 조금이라도 오르면 승으로 세어요.`])}</div></div>
      ${t ? fold("나스닥 전용 등급 기록", "기존 표 그대로", `<div class="hx-inner hx-sc">${t}</div>`) : ""}</section>`;
  }

  /* ── 묶기 — 줄 하나는 옵션·경제 접힘 줄 규격(48px + 꺾쇠). key = 화면 자료에서 읽은 짧은 한 마디 ── */
  const row = (id, t, key, sub, body, cls) => `<details class="hx-f hx-r${cls ? " " + cls : ""}" data-hx="${id}"><summary><span><b>${t}</b>${key ? `<em class="hx-key num">${key}</em>` : ""}${sub ? `<span class="sub">${sub}</span>` : ""}</span></summary><div>${body}</div></details>`;
  const own = el => el ? [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue).join(" ").replace(/\s+/g, " ").trim() : "";   // 요소 바로 아래 글자만(안쪽 단추 글자는 뺀다)
  const SP_V = `<span><b>검증 적중률</b> · 신호 전체를 과거에 대입한 비율(큰 숫자)</span>`, SP_R = `<span><b>실제 수익률</b> · 카드 한 건 한 건의 실제 결과</span>`;
  /* 실물경제 줄을 펼칠 때만 요약 자료를 받는다(다시 그려져 열린 채 돌아올 때도 같은 길로 온다). toggle은 위로 안 올라와서 캡처로 듣는다 */
  document.addEventListener("toggle", e => { const d = e.target; if (d && d.open && d.getAttribute && d.getAttribute("data-hx") === "A") loadDash(); }, true);

  window.hxHelp = function (origHtml) {
    const box = document.createElement("div"); box.innerHTML = origHtml;
    const kids = [...box.children];
    const guest = kids.find(k => k.querySelector(".guest")), gold = kids.find(k => k.classList.contains("gold-help")), valid = kids.find(k => k.querySelector(".validation-title"));
    const rest = kids.filter(k => k !== guest && k !== gold && k !== valid);
    if (!gold && !valid && !rest.length) return origHtml;   // 알아볼 구역이 없으면 손대지 않는다
    css();
    let rows = "";
    if (gold) {
      /* 강한매수 반등 성공 사례 = 황금신호 블록 안의 [제목 줄 · 카드 묶음 · 설명] 세 덩어리. 글자가 아니라 구조로 찾아, 그대로 떼어 바로 다음 줄에 둔다 */
      const ch = [...gold.children]; let at = -1, sHtml = "", sT = "", sSub = "", sN = 0;
      for (let i = 0; i + 2 < ch.length; i++) if (ch[i].matches(".gh-cases-h") && ch[i + 1].matches(".gold-cases") && ch[i + 2].matches("p.gh-note")) at = i;
      if (at >= 0) {
        sT = own(ch[at]); const sm = ch[at].querySelector("small"); sSub = sm ? sm.textContent.replace(/\s+/g, " ").trim() : ""; sN = ch[at + 1].querySelectorAll(".gold-case").length;
        const r = document.createRange(); r.setStartBefore(ch[at]); r.setEndAfter(ch[at + 2]);
        const t = document.createElement("div"); t.appendChild(r.extractContents()); sHtml = t.innerHTML;
      }
      /* 줄 옆 한 마디: 전체 건수('전체 N건 보기' 단추)와 큰 숫자 두 개(이름표·값)를 블록에서 그대로 읽는다 */
      const all = gold.querySelector("details.gh-all>summary"), nAll = all ? (all.textContent.match(/\d[\d,]*/) || [])[0] : "";
      const kp = [...gold.querySelectorAll(".gh-kpi")].map(k => { const b = k.querySelector("b"), sp = k.querySelector("span"), lb = sp && sp.firstChild && sp.firstChild.nodeType === 3 ? sp.firstChild.nodeValue.trim() : "";
        return b && lb ? `${E(lb)} <b class="num">${E(b.textContent.trim())}</b>` : ""; }).filter(Boolean);
      rows += row("gold", `<span aria-hidden="true">🏆 </span>황금신호`, nAll ? `전체 ${E(nAll)}건` : "", kp.join(" · "), `<div class="hx-split">${SP_V}${SP_R}</div><div class="hx-inner hx-raw">${gold.outerHTML}</div>`, "hx-gd");
      if (sHtml) rows += row("strong", E(sT || "강한매수 반등 성공 사례"), sN ? `사례 ${sN}건` : "", E(sSub), `<div class="hx-split">${SP_R}</div><div class="hx-inner hx-raw"><div class="section help-block gold-help hx-st">${sHtml}</div></div>`, "hx-gd");
    }
    rows += `<p class="hx-g">검증 적중률<small>서로 다른 방법으로 잰 과거 기록이라 세 숫자를 서로 비교하지 않아요</small></p>`
      + row("A", "실물경제 · 섹터별 적중률", "", "", secA()) + row("B", "기술적 신호 · 개별주 적중률", "", "", secB(valid ? valid.outerHTML : "")) + row("C", "시장 흐름 · 나스닥 적중률", "", "대표 성과 선정 보류", secC());
    /* STEP 영상 카드 자리 — 재디자인 승인 뒤 여기(적중률 세 줄과 상세 도움말 사이)에 끼운다. 지금은 싣지 않는다(help-video.js도 받지 않는다). */
    if (rest.length) rows += `<p class="hx-g">상세 도움말</p>` + rest.map(k => row("d", E(own(k.querySelector("h3")) || "상세 설명"), "", "", `<div class="hx-inner hx-raw">${k.outerHTML}</div>`)).join("");
    return `<div class="hx-wrap"><section class="hx-sh" aria-label="도움말"><span class="hx-k">도움말</span><h2 class="hx-hl">데이터로 증명하는 지금이니</h2><p class="hx-p">필요한 것만 눌러서 펼쳐 보세요. 모두 과거 기록이고, 앞으로도 같은 결과가 나온다는 보장은 없어요.</p>${rows}</section>${guest ? guest.outerHTML : ""}</div>`;
  };
})();
