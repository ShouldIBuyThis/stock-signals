/* 도움말 개편 2단계 시안 v2 — 옵션·경제 화면과 같은 디자인 규격(미리보기 전용 · 저장소·사이트 미반영).
   v1(help-ui-v1.js)과 같은 자료·같은 순서이고 모양만 바꿨다.
   · 황금신호·성공사례 블록은 기존 renderHelp()가 만든 것을 그대로 맨 위에 둔다(v1과 같은 HTML).
   · 숫자는 전부 기존 함수·자료 파일에서 읽는다 — 산식·원장·순위 계산은 하나도 건드리지 않는다.
   · 색·글자·여백은 econ.js의 .oe 규격(--oe-*, --ep-*)과 같은 이름·같은 값이다. econ.js는 옵션·경제 탭을 처음 열 때만
     받기 때문에(지연 로딩) 그 CSS가 없는 화면에서도 똑같이 보이도록 토큰을 .hx-sh 안에만 따로 둔다.
   · STEP 카드: window.hxThumb(n)·hxPlay(n)·HX_STEPS(영상 엔진)가 있으면 그것을 쓰고, 없으면 가벼운 SVG 미리보기와 안내 문구를 쓴다. */
(function () {
  if (window.__hxOn) return; window.__hxOn = 1;
  const orig = window.renderHelp;
  const E = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const f1 = v => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
  const sg = v => (v >= 0 ? "+" : "") + f1(v);
  const nf = n => Number(n).toLocaleString("ko-KR");
  const grade = n => n >= 50 ? "사용 가능" : n >= 30 ? "방향만" : n >= 15 ? "참고" : "신뢰 불가";   // 방법론 §5-1 표본 등급 그대로
  const cl = v => Math.max(0, Math.min(100, v));

  const CSS = `
.hx-wrap{display:block}
.hx-split{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 2px}
.hx-split span{font-size:11px;font-weight:700;border-radius:999px;padding:4px 10px;background:var(--surface);border:1px solid var(--line);color:var(--ink);word-break:keep-all}
.hx-split span b{font-weight:800}
.hx-sh{--oe-bg:#fff;--oe-surface:#f7f8fa;--oe-text-primary:#191f28;--oe-text-secondary:#6b7684;--oe-text-tertiary:#8b95a1;--oe-divider:rgba(0,0,0,.07);--oe-positive:#22a06b;--oe-caution:#e16a52;--oe-rank-top:#d6eee4;--oe-rank-text:#247453;--ep-g:#d3d9e0;--ep-n:#3182f6;
  background:var(--oe-bg);color:var(--oe-text-primary);border-radius:16px;padding:24px 20px 20px;margin:12px 0 0;font-size:14px;line-height:1.6;letter-spacing:-.025em;word-break:keep-all;overflow-wrap:anywhere;min-width:0}
html[data-theme="dark"] .hx-sh{--oe-bg:var(--surface);--oe-surface:var(--surface2);--oe-text-primary:var(--ink);--oe-text-secondary:var(--muted);--oe-text-tertiary:#8490a4;--oe-divider:rgba(255,255,255,.09);--oe-positive:#4cc38a;--oe-caution:#f08a74;--oe-rank-top:#24513f;--oe-rank-text:#a5e0c6;--ep-g:#46536a;--ep-n:#5b9dff}
.hx-sh p{margin:0}.hx-sh .num{font-variant-numeric:tabular-nums}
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
.hx-steps{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:18px 0 0}
.hx-step{min-width:0;display:flex;flex-direction:column;background:var(--oe-surface);border-radius:16px;padding:8px 8px 12px}
.hx-th{position:relative;display:block;width:100%;padding:0;border:0;background:none;color:inherit;cursor:pointer;border-radius:10px;text-align:left}
.hx-pv{display:block;aspect-ratio:16/10;border-radius:10px;overflow:hidden;background:var(--oe-bg);isolation:isolate}
.hx-pv>svg{display:block;width:100%;height:100%}
.hx-pv text{font-size:8.5px;font-weight:600;fill:var(--oe-text-primary);letter-spacing:-.02em}
.hx-pv .vh{font-size:9.5px;font-weight:700}.hx-pv .vm{fill:var(--oe-text-secondary);font-weight:500}.hx-pv .vw{fill:var(--oe-bg)}.hx-pv .vt{fill:var(--oe-rank-text);font-size:7.5px}
.hx-pv .vs{fill:var(--oe-surface)}.hx-pv .vg{fill:var(--ep-g)}.hx-pv .vp{fill:var(--oe-positive)}.hx-pv .vc{fill:var(--oe-caution)}.hx-pv .vn{fill:var(--ep-n)}.hx-pv .vi{fill:var(--oe-text-primary)}.hx-pv .vq{fill:var(--oe-rank-top)}.hx-pv .vo{fill:var(--sell)}
.hx-pv .vl{fill:none;stroke:var(--ep-n);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.hx-pv .vd{fill:none;stroke:var(--oe-text-primary);stroke-width:1;stroke-dasharray:3 2.5}.hx-pv .va{fill:none;stroke:var(--ep-g);stroke-width:6;stroke-linecap:round}.hx-pv .va+.va{stroke:var(--oe-positive)}
.hx-tm{position:absolute;left:7px;bottom:7px;font-size:11px;font-weight:600;line-height:1.5;padding:0 6px;border-radius:6px;background:var(--oe-text-primary);color:var(--oe-bg);opacity:.86;white-space:nowrap}
.hx-pl{position:absolute;right:6px;bottom:-18px;width:38px;height:38px;border-radius:50%;display:grid;place-items:center;background:var(--oe-text-primary);color:var(--oe-bg);box-shadow:0 0 0 3px var(--oe-surface)}
.hx-pl svg{width:13px;height:13px;margin-left:2px}
.hx-tm,.hx-pl{z-index:1}.hx-th:has(.hxv-tb) .hx-tm{bottom:16px}
.hx-sb{display:flex;flex-direction:column;gap:2px;padding:10px 4px 0;min-width:0}
.hx-n{display:flex;align-items:center;gap:5px;min-height:22px;padding-right:44px;font-size:11.5px;font-weight:600;color:var(--oe-text-secondary);white-space:nowrap}
.hx-n svg{flex:none;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.hx-st{font-size:15px;font-weight:650;line-height:1.4;margin-top:2px}
.hx-wh{font-size:12px;line-height:1.45;color:var(--oe-text-secondary)}
.hx-ln{font-size:12.5px;line-height:1.5;margin-top:6px!important}
.hx-soon{font-size:11.5px;line-height:1.5;color:var(--oe-text-secondary);margin-top:6px!important}
@media (max-width:599px){.hx-sh{margin:12px -14px 0;border-radius:0}}
@media (max-width:359px){.hx-hero{grid-template-columns:108px minmax(0,1fr);gap:14px}.hx-ring{width:108px;height:108px}.hx-rc b{font-size:29px}.hx-st{font-size:14px}.hx-pl{width:34px;height:34px;bottom:-16px}.hx-n{padding-right:38px}.hx-tm{left:5px;bottom:5px;font-size:10px}}
@media (min-width:600px){.hx-sh{padding:28px 28px 24px}.hx-steps{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.hx-v{grid-template-columns:1fr 1fr 1.7fr}.hx-v .wd{grid-column:auto}
 .hx-hero{grid-template-columns:136px minmax(0,1fr)}.hx-ring{width:136px;height:136px}.hx-rc b{font-size:36px}}
@media (min-width:1024px){.hx-sh{padding:32px 32px 28px}.hx-steps{grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
 .hx-top{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:0 56px;align-items:center}.hx-top>div{min-width:0}.hx-top .hx-v{grid-template-columns:1fr 1fr;margin-top:20px}.hx-top .hx-v .wd{grid-column:1/-1}
 .hx-l{display:grid;grid-template-columns:1fr 1fr;gap:0 56px}.hx-fs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0 28px;align-items:start}.hx-fs>.hx-f{margin-top:18px}.hx-fs>.hx-f[open]{grid-column:1/-1}}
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
  const head = (k, badge, h, p) => `<div class="hx-ct"><span class="hx-k">${k}</span>${badge || ""}</div><h3 class="hx-h">${h}</h3><p class="hx-p">${p}</p>`;

  /* ── A. 섹터(실물경제) — backtest/econ_dash.json(연구 파일에서 그대로 복사한 요약)을 도움말을 열 때만 받는다 ── */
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
    return `<section class="hx-s" aria-label="섹터별 적중률">${head("실물경제 · 섹터", "", "실물경제로 증명한 지금이니 섹터별 적중률", "옵션·경제 탭의 핵심 예측 순위 가운데, 사전에 정한 기준을 통과한 모델만 대표로 보여 드려요.")}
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
    return `<section class="hx-s" aria-label="개별주 적중률">${head("기술적 신호 · 개별주", "", "기술적 신호로 증명한 지금이니 개별주 적중률", "매수 신호가 뜬 날 샀다면 어땠는지, 신호를 안 보고 산 경우(기준선)와 나란히 봤어요.")}
      ${top}${rk}
      ${fold("신호별 검증 표 · 시장 국면별 승률", "기존 표 그대로", `<div class="hx-inner">${validHtml}</div>`)}</section>`;
  }

  /* ── C. 나스닥(시장 흐름) — 기존 나스닥 전용 등급 표(qqqGradeRecordTable)를 그대로 쓴다. 새 숫자는 만들지 않는다 ── */
  function secC() {
    let t = ""; try { t = qqqGradeRecordTable(false); } catch (e) { t = ""; }
    const win = typeof QQQ_FACTS !== "undefined" ? E(QQQ_FACTS.window) : "";
    return `<section class="hx-s" aria-label="나스닥 적중률">${head("시장 흐름 · 나스닥", `<span class="hx-b">선정 보류</span>`, "시장 흐름으로 증명한 지금이니 나스닥 적중률", "나스닥100 ETF 카드에 붙는 전용 등급이 과거에 얼마나 맞았는지 보여 드려요.")}
      <div class="hx-top"><div class="hx-hero">${hold()}<div class="hx-nm"><b>대표 성과 선정 보류 · 검증 자료 부족</b><span>최근 3년·5년으로 다시 재면 기존 채택 기준(기준선 +5%p · 앞뒤 절반 모두 · 표본 15건)을 전부 넘는 등급이 없어서, 큰 숫자로 내세우지 않았어요.</span></div></div>
      <div>${meta([["예측 대상", "나스닥100 ETF", ""], ["예측 기간", "+1·3·5·10거래일", ""], ["기록 구간", win || "—", "고정 기록", 1]])}
      ${lim([`<b>개별 종목 표와 같은 자가 아니에요</b> — 지수는 조금이라도 오르면 승으로 세어요.`])}</div></div>
      ${t ? fold("나스닥 전용 등급 기록", "기존 표 그대로", `<div class="hx-inner hx-sc">${t}</div>`) : ""}</section>`;
  }

  /* ── STEP BY STEP — 카드(아이콘 · 화면 미리보기 · 재생 · 시간 · 배울 점). 영상 엔진이 있으면 그쪽 미리보기·재생을 쓴다 ── */
  const X = (x, y, s, c) => `<text x="${x}" y="${y}"${c ? ` class="${c}"` : ""}>${s}</text>`;
  const B = (x, y, w, h, c, r) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r == null ? 2.5 : r}" class="${c}"/>`;
  const O = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" class="${c}"/>`;
  const mid = (x, y, t, c) => `<text x="${x}" y="${y}" text-anchor="middle" class="${c}">${t}</text>`;
  const chip = (x, y, w, t) => B(x, y, w, 11, "vq", 5.5) + mid(x + w / 2, y + 8.1, t, "vt");
  const rowS = (y, c, t, ch) => B(8, y, 144, 15, "vs", 5) + O(17, y + 7.5, 3, c) + (t ? X(25, y + 10.6, t) : B(25, y + 5, 46, 5, "vg")) + (ch ? chip(120, y + 2, 26, ch) : "");
  const STAR = (x, y, c) => `<path transform="translate(${x} ${y})" d="M6 0l1.8 3.8 4.2.6-3 3 .7 4.1L6 9.6 2.3 11.5 3 7.4 0 4.4l4.2-.6z" class="${c}"/>`;
  /* 미리보기는 실제 화면의 구조만 본뜬 그림이다 — 종목 이름·수치는 넣지 않는다(없는 신호를 보여 주지 않기 위해) */
  const PV = [
    X(10, 16, "오늘의 신호", "vh") + rowS(23, "vp", "반등 신호", "검증") + rowS(42, "vn", "추세전환·상승 지속") + rowS(61, "vp", ""),
    X(10, 16, "단기과열·일부익절", "vh") + `<path class="vd" d="M8 28H152"/><text x="151" y="24.5" text-anchor="end" class="vm">저항</text><path class="vl" d="M8 72l18-7 14 4 20-17 16 5 22-22 16 6 14 8 22 5"/>` + O(98, 35, 4.5, "vc") + B(102, 60, 38, 11, "vs", 5.5) + mid(121, 68.1, "일부익절", "vm"),
    X(10, 16, "AI 비서", "vh") + B(60, 22, 92, 17, "vi", 8.5) + mid(106, 33.6, "이 종목 신호 알려줘", "vw") + B(8, 45, 112, 28, "vs", 9) + B(17, 54, 84, 4.5, "vg") + B(17, 62.5, 58, 4.5, "vg"),
    X(10, 16, "핵심 예측 순위", "vh") + chip(110, 7.5, 42, "검증 통과") + [0, 1, 2].map(i => X(11, 36 + i * 17, i + 1, "vm") + B(22, 30.5 + i * 17, [62, 50, 56][i], 5, "vg")).join("") + `<path class="va" d="M104 72a22 22 0 0144 0"/><path class="va" d="M104 72a22 22 0 0122-22"/>` + O(126, 50, 4, "vp"),
    X(10, 16, "실물경제 데이터 개요", "vh") + [["항만·물류", 58, 44], ["연료·전력", 36, 50], ["무역·산업", 66, 52]].map((r, i) => { const y = 28 + i * 18; return X(10, y + 6.5, r[0], "vm") + B(58, y, 94, 7, "vs", 3.5) + B(58, y, r[1], 7, "vn", 3.5) + `<path class="vd" d="M${58 + r[2]} ${y - 3}v13"/>`; }).join(""),
    X(10, 16, "네 마녀의 날", "vh") + [0, 1, 2].map(r => [0, 1, 2, 3, 4, 5, 6].map(c => B(9 + c * 15, 24 + r * 16, 11, 11, r === 2 && c === 4 ? "vc" : "vs", 3)).join("")).join("") + X(120, 33, "다음 만기", "vm") + B(120, 38, 30, 5, "vg") + X(120, 58, "과거 기록", "vm") + B(120, 63, 24, 5, "vg"),
    X(10, 16, "내 보유종목", "vh") + B(110, 7.5, 42, 11, "vs", 5.5) + mid(131, 15.6, "장바구니", "vm") + [0, 1, 2].map(i => { const y = 23 + i * 19; return B(8, y, 144, 15, "vs", 5) + STAR(13, y + 1.8, i < 2 ? "vo" : "vg") + B(31, y + 5, [52, 40, 58][i], 5, "vg") + (i === 1 ? chip(120, y + 2, 26, "모의") : ""); }).join(""),
  ];
  const IC = [
    "M3 14l4-4 3 3 6-7M12.5 6H16v3.5", "M3 16l5-9 3 5 2-3 4 7M8 4.6v.01", "M4.5 4h11a1.5 1.5 0 011.5 1.5v6a1.5 1.5 0 01-1.5 1.5H9.5L6 16v-3H4.5A1.5 1.5 0 013 11.5v-6A1.5 1.5 0 014.5 4zM7.5 8.5h.01M10 8.5h.01M12.5 8.5h.01",
    "M4 16v-5M8.5 16V5M13 16V9M17 16v-3", "M3 6h7M14 6h3M3 10h2M9 10h8M3 14h8M15 14h2M12 4.5v3M7 8.5v3M13 12.5v3", "M4.5 5h11A1.5 1.5 0 0117 6.5v8a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 013 14.5v-8A1.5 1.5 0 014.5 5zM3 9h14M7 3v3M13 3v3M12 12.5h2", "M10 3l2.1 4.4 4.9.7-3.5 3.4.8 4.8L10 14l-4.3 2.3.8-4.8L3 8.1l4.9-.7z",
  ];
  const STEPS = [
    ["매수 신호 활용법", "첫 화면 › 오늘의 신호", "15~20초", "신호 묶음에서 종목을 눌러 적중률·표본·진입 조건을 확인하는 법"],
    ["익절·고점 신호 활용법", "첫 화면 › 단기과열·일부익절", "15~20초", "과열·일부익절 표시를 분할 익절 판단에 참고하는 법"],
    ["AI 비서 활용법", "화면 오른쪽 아래 › AI 비서", "20~25초", "종목·시장 상황을 묻고 답의 근거를 확인하는 법"],
    ["옵션·경제 활용법", "위쪽 탭 › 옵션·경제", "20~25초", "미래 예측 순위와 현재 실물경제 진단을 구분해 읽는 법"],
    ["전문가 모드 활용법", "옵션·경제 › 초보자 ↔ 전문가", "20~25초", "실물경제 원자료·관측일·출처를 직접 확인하는 법"],
    ["네 마녀의 날 활용법", "옵션·경제 › 네 마녀의 날", "15~20초", "옵션 만기 일정과 과거 기록, 주의사항을 보는 법"],
    ["관심종목 활용법", "위쪽 › 내 보유종목 · 장바구니", "15~20초", "보유종목을 표시하고 모의구매로 점검하는 법 (알림 기능은 아직 없어요)"],
  ];
  function thumb(i) {
    if (typeof window.hxThumb === "function") { try { const t = window.hxThumb(i + 1); if (t) return typeof t === "string" ? t : t.outerHTML || ""; } catch (e) { /* 아래 기본 미리보기로 */ } }
    return `<svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${PV[i]}</svg>`;
  }
  function steps() {
    const V = Array.isArray(window.HX_STEPS) ? window.HX_STEPS : [];
    return `<section class="hx-sh" aria-label="지금이니 활용법"><span class="hx-k">STEP BY STEP · ${STEPS.length}편</span><h2 class="hx-hl">지금이니 활용법</h2><p class="hx-p">메뉴별로 20초 안팎의 짧은 안내예요. 재생 버튼을 눌렀을 때만 시작해요.</p>
      <div class="hx-steps">${STEPS.map((s, i) => { const v = V.find(x => x && +x.n === i + 1), tm = v && v.sec ? v.sec + "초" : s[2];
        return `<article class="hx-step"><button type="button" class="hx-th" aria-label="STEP ${i + 1} ${s[0]} 재생 · 약 ${tm}" onclick="hxGo(this,${i + 1})"><span class="hx-pv" data-hx-thumb="${i + 1}">${thumb(i)}</span><span class="hx-tm">약 ${tm}</span><span class="hx-pl"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5v13l11-6.5z" fill="currentColor"/></svg></span></button>
        <div class="hx-sb"><span class="hx-n"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="${IC[i]}"/></svg>STEP ${String(i + 1).padStart(2, "0")}</span><b class="hx-st">${s[0]}</b><span class="hx-wh">${s[1]}</span><p class="hx-ln">${s[3]}</p><p class="hx-soon" hidden></p></div></article>`; }).join("")}</div></section>`;
  }
  window.hxSoon = b => { const n = b.closest(".hx-step").querySelector(".hx-soon"); if (n) { n.hidden = false; n.textContent = "아직 시안이에요 — 영상은 승인 뒤 3단계에서 만들어요"; } };
  window.hxGo = (b, n) => { if (typeof window.hxPlay === "function") { try { window.hxPlay(n); return; } catch (e) { /* 재생 실패 → 안내 */ } } window.hxSoon(b); };

  window.renderHelp = function () {
    css();
    const box = document.createElement("div"); box.innerHTML = orig();
    const kids = [...box.children];
    const guest = kids.find(k => k.querySelector(".guest")), gold = kids.find(k => k.classList.contains("gold-help")), valid = kids.find(k => k.querySelector(".validation-title"));
    const rest = kids.filter(k => k !== guest && k !== gold && k !== valid);
    if (gold) {   // 성공사례의 '실제 수익률'과 '검증 적중률'을 말로 구분해 둔다 — 숫자·카드·차트는 그대로(v1과 같음)
      const k = gold.querySelector(".gh-kpis"), c = gold.querySelector(".gh-cases-h");
      if (k) k.insertAdjacentHTML("beforebegin", `<div class="hx-split"><span><b>검증 적중률</b> · 신호 전체를 과거에 대입한 비율</span></div>`);
      if (c) c.insertAdjacentHTML("afterend", `<div class="hx-split" style="margin-top:0"><span><b>실제 수익률</b> · 아래 카드 한 건 한 건의 실제 결과</span></div>`);
    }
    setTimeout(loadDash, 0);
    return `<div class="hx-wrap">${gold ? gold.outerHTML : ""}
      <section class="hx-sh" aria-label="데이터로 증명하는 지금이니"><span class="hx-k">검증 기록 3가지</span><h2 class="hx-hl">데이터로 증명하는 지금이니</h2><p class="hx-p">서로 다른 방법으로 검증한 세 가지 기록이에요. 기간과 조건이 달라서 세 숫자를 서로 비교하지 않아요.</p>
      ${lim([`<b>모두 과거 기록이에요.</b> 앞으로도 같은 결과가 나온다는 보장은 없어요.`])}
      ${secA()}${secB(valid ? valid.outerHTML : "")}${secC()}</section>
      ${steps()}
      <section class="hx-sh" aria-label="상세 도움말"><span class="hx-k">더 알아보기</span><h2 class="hx-hl">상세 도움말 · 연구 근거</h2><p class="hx-p">기존 설명은 지우지 않고 여기에 모았어요. 필요한 것만 펼쳐 보세요.</p>
      <div class="hx-fs">${rest.map(k => { const h = k.querySelector("h3"); return fold(E(h ? h.textContent.replace(/\s+/g, " ").trim() : "상세 설명"), "", `<div class="hx-inner">${k.outerHTML}</div>`); }).join("")}</div></section>
      ${guest ? guest.outerHTML : ""}</div>`;
  };
})();
