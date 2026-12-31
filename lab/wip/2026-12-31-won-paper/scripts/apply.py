#!/usr/bin/env python3
"""원화 병기 시안을 $SP/wt-kw에 붙인다. 깨끗한 main 위에서 처음부터 다시 만든다(git show로 원본을 읽어 덮어쓴다)."""
import subprocess, sys, re
R = "/tmp/claude-0/-home-user-stock-signals/44897d7e-d377-5521-a287-9de9da5feee5/scratchpad/wt-kw/"
F = {}
def get(f):
    if f not in F: F[f] = subprocess.run(["git", "-C", R, "show", "HEAD:" + f], capture_output=True, check=True).stdout.decode()
    return F[f]
bad = []
def rep(f, a, b, n=1):
    s = get(f); c = s.count(a)
    if c != n: bad.append((f, c, n, a[:90])); return
    F[f] = s.replace(a, b)

I = "index.html"
# ── 1. 핵심 함수 ──
rep(I, """function fmtChg(v){
  if (!has(v)) return "";""", r"""/* 원화 병기(화면 표시 전용 · 산식·수익률·저장값에는 쓰지 않는다). 환율 = 유럽중앙은행 고시환율(원/유로 ÷ 달러/유로)을 평일 순서로 담은 배열.
   그 가격 날짜의 고시를 쓰고, 고시가 없는 날은 바로 앞 고시(최대 5평일)를 쓴다. 자료가 없거나 그보다 오래됐으면 '원화 미확인' — 값을 지어내지 않는다. */
let FX = null, FXH = null, FX_ST = "wait", FXH_ST = "";
const fxWk = d => { const s = String(d).replace(/\D/g, "").slice(0, 8), n = Date.UTC(+s.slice(0,4), +s.slice(4,6)-1, +s.slice(6,8))/864e5 + 3; return Math.floor(n/7)*5 + Math.min(n%7, 4); };   // 1970-01-05(월) 앞 주 월요일부터 센 평일 번호(주말은 앞 금요일)
const fxDate = w => new Date((Math.floor(w/5)*7 + w%5 - 3)*864e5).toISOString().slice(0, 10);
function fxFind(F, w){ const s = fxWk(F.start), i = w - s; if (i < 0) return undefined; for (let k = 0; k <= 5; k++) if (F.v[i-k]) return { r: F.v[i-k], d: fxDate(w-k) }; return null; }
/* 돌려주는 값: {r: 1달러의 원, d: 환율 날짜} · null = 미확인 · undefined = 아직 받는 중 */
function fxAt(day){
  if (!FX) return FX_ST === "wait" ? undefined : null;
  if (!day){ for (let i = FX.v.length-1; i >= 0; i--) if (FX.v[i]) return { r: FX.v[i], d: fxDate(fxWk(FX.start)+i) }; return null; }
  const w = fxWk(day), o = fxFind(FX, w); if (o !== undefined) return o;
  if (!FXH){ fxWait = true; loadFxHist(); return FXH_ST === "fail" ? null : undefined; }
  return fxFind(FXH, w) || null;
}
const fxEn = () => window.__LANG === "en";
const fxNo = () => fxEn() ? "KRW n/a" : "원화 미확인";
const fxFmt = (w, big) => { const s = w < 0 ? "−" : "", a = Math.abs(w), n = x => Math.round(x).toLocaleString("en-US"); return fxEn() ? `${s}₩${n(a)}` : !big || a < 1e6 ? `${s}${n(a)}원` : big === 2 && a >= 1e8 ? `${s}${(a/1e8).toFixed(2)}억 원` : a >= 1e8 ? `${s}${n(Math.floor(a/1e8))}억 ${n(a%1e8/1e4)}만 원` : `${s}${n(a/1e4)}만 원`; };
function wonTxt(v, day, big){ if (!has(v)) return ""; const o = fxAt(day); return o === undefined ? "" : ` (${o ? fxFmt(v*o.r, big) : fxNo()})`; }
const isUsd = s => !!s && s.currency === "USD" && !/^\^/.test(s.ticker || "");
const wonS = (s, v, day) => isUsd(s) ? wonTxt(v, day || s.last_date) : "";
const kwTag = t => t ? `<small class="kw" data-noi18n>${t.trim()}</small>` : "";
const wonH = (s, v, day) => kwTag(wonS(s, v, day));
/* 가격 기준일·환율 기준일·출처 한 줄 */
const fxMd = d => { const s = String(d).replace(/\D/g, ""); return `${+s.slice(4,6)}/${+s.slice(6,8)}`; };
function fxNote(day, plain){
  const o = fxAt(day), md = fxMd; if (o === undefined) return "";
  const t = !o ? (fxEn() ? "KRW: exchange rate not available" : "원화: 환율 자료 미확인") : fxEn() ? `KRW at the ECB reference rate of ${md(o.d)}: $1 = ₩${o.r.toLocaleString("en-US")}` : `원화는 유럽중앙은행 ${md(o.d)} 고시환율 · 1달러 ${o.r.toLocaleString("en-US")}원`;
  return plain ? t : `<span class="kwn" data-noi18n>${t}</span>`;
}
async function fxGet(name){
  const tries = []; if (location.protocol.startsWith("http")) tries.push(location.href.split("?")[0].split("#")[0].replace(/[^/]*$/, "") + name);
  tries.push("https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/" + name);
  for (const u of tries){ try { const j = await fetchJsonT(u); if (j && j.start && Array.isArray(j.v) && j.v.length) return j; } catch(e){} }
  return null;
}
async function loadFx(){ FX = await fxGet("backtest/fx.json"); FX_ST = FX ? "ok" : "fail"; const f = document.getElementById("fxLine"); if (f) f.innerHTML = fxNote(null); if (state.data) renderSoon(); }
let fxHistP = null, fxWait = false;   // 2010년부터의 환율(35KB)은 옛 날짜 가격을 그릴 때 한 번만 받는다
function loadFxHist(){ return fxHistP || (fxHistP = fxGet("backtest/fx-hist.json").then(j => { FXH = j; FXH_ST = j ? "ok" : "fail"; if (fxWait && state.data) renderSoon(); return j; })); }
function fmtChg(v){
  if (!has(v)) return "";""")
rep(I, "  loadBoardData();        // 🚦", "  loadFx();               // 원화 병기용 환율 — 늦게 오면 한 번 다시 그린다\n  loadBoardData();        // 🚦")
rep(I, '    <div id="capLine" style="margin-top:6px"></div>', '    <div id="fxLine" style="margin-top:6px"></div>\n    <div id="capLine" style="margin-top:6px"></div>')
# ── 2. 모양 ──
rep(I, ".c-price em{font-style:normal;font-size:10.5px;font-weight:600}", """.c-price em{font-style:normal;font-size:10.5px;font-weight:600}
.kw{font-size:.72em;font-weight:500;color:var(--muted);white-space:nowrap;letter-spacing:-.2px;margin-left:4px;font-style:normal}
.s-price .p .kw{display:block;font-size:12px;line-height:1.35;margin:0}
.c-price .kw{font-size:10.5px;margin:0}
.ix-h .p .kw{font-size:12px;margin:0}
.lvcur .kw,.lv2 .kw,td .kw{font-size:10px}
.id-px .kw{font-size:13px}
.kwn,.kwp{font-size:12px;color:var(--muted);line-height:1.5}.kwp{margin:8px 0 0}.kwp b{color:var(--ink);font-weight:600}.kwp span{white-space:nowrap;margin-right:8px}.kwp .kwn{white-space:normal;margin:0}""")
# ── 3. 카드·목록 ──
rep(I, '<span class="p num">${fmtPrice(s)}</span><span class="cx-dc">${s.last_date?', '<span class="p num">${fmtPrice(s)}${wonH(s,s.price)}</span><span class="cx-dc">${s.last_date?')
rep(I, '<div class="p"><b class="num">${fmtPrice(s)}</b><span', '<div class="p"><b class="num">${fmtPrice(s)}</b>${wonH(s,s.price)}<span')
rep(I, '<span class="c-price num">${fmtPrice(s)}<em', '<span class="c-price num">${fmtPrice(s)}${wonH(s,s.price)}<em')
rep(I, '${hi?"신고가":"신저가"} · ${fmtPrice(s)}</small>', '${hi?"신고가":"신저가"} · ${fmtPrice(s)}${wonS(s,s.price)}</small>')
# 지지·저항(장바구니 · AI 비서 · 종목 상담) — f0 = 숫자만, f = 원화까지
rep(I, """  const f = v => v==null ? "—" : (s.currency==="KRW" ? "\\u20a9"+Math.round(v).toLocaleString("ko-KR")
                                 : "$"+v.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}));
  return {sup1, sup2, ma20, res1, res2, hi52, gap, f};""", """  const f0 = v => v==null ? "—" : (s.currency==="KRW" ? "\\u20a9"+Math.round(v).toLocaleString("ko-KR")
                                 : "$"+v.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}));
  const f = v => f0(v) + (v==null ? "" : wonS(s, v)), h = v => f0(v) + (v==null ? "" : wonH(s, v));
  return {sup1, sup2, ma20, res1, res2, hi52, gap, f, f0, h};""")
rep(I, '<span class="lvcur">${L.f(s.price)}</span></td>', '<span class="lvcur">${L.h(s.price)}</span></td>')
rep(I, '<td class="num">${L.f(L.sup1)}${g(L.sup1)}<br><span class="lv2">${L.f(L.sup2)}</span></td>', '<td class="num">${L.h(L.sup1)}${g(L.sup1)}<br><span class="lv2">${L.h(L.sup2)}</span></td>')
rep(I, '<td class="num">${L.f(L.res1)}${g(L.res1)}<br><span class="lv2">${L.f(L.res2)}</span></td>', '<td class="num">${L.h(L.res1)}${g(L.res1)}<br><span class="lv2">${L.h(L.res2)}</span></td>')
rep(I, '<tr><td>${lab}</td><td>${L.f(v)}</td>', '<tr><td>${lab}</td><td>${L.h(v)}</td>')
# 고점 경고 글
rep(I, "기준 ${peakPx(s, p.support)}(${p.support_src}) → 종가 ${peakPx(s, p.close)}", "기준 ${peakPx(s, p.support)}${wonS(s, p.support, p.date)} · ${p.support_src} → 종가 ${peakPx(s, p.close)}${wonS(s, p.close, p.date)}")
# 지난 신호 예시(산 날·판 날의 환율)
rep(I, "const priceText=(tk,p)=>{ const st=allStocks().find(x=>x.ticker===tk); if(!has(p)) return \"—\"; return st&&st.currency===\"KRW\" ? `₩${Math.round(p).toLocaleString(\"ko-KR\")}` : `$${Number(p).toLocaleString(\"en-US\",{minimumFractionDigits:2,maximumFractionDigits:2})}`; };",
    "const priceText=(tk,p,d)=>{ const st=allStocks().find(x=>x.ticker===tk); if(!has(p)) return \"—\"; return st&&st.currency===\"KRW\" ? `₩${Math.round(p).toLocaleString(\"ko-KR\")}` : `$${Number(p).toLocaleString(\"en-US\",{minimumFractionDigits:2,maximumFractionDigits:2})}${wonS(st,p,d)}`; };")
rep(I, "매수가 ${esc(priceText(x.ticker,x.buyPrice))}", "매수가 ${esc(priceText(x.ticker,x.buyPrice,x.date))}")
# 캔들 팝업·일봉 그래프
rep(I, 'const fmtP = v => !has(v) ? "—" : (st && st.currency==="KRW" ? Math.round(v).toLocaleString("ko-KR") : Number(v).toFixed(2));', 'const fmtP = v => !has(v) ? "—" : (st && st.currency==="KRW" ? Math.round(v).toLocaleString("ko-KR") : (isUsd(st) ? "$" : "") + Number(v).toFixed(2) + wonS(st, v, lastBar && lastBar[0]));')
rep(I, "<title>${esc(r[0])} 시 ${o} 고 ${r[2]} 저 ${r[3]} 종 ${c}</title>", "<title>${esc(r[0])} 시 ${o} 고 ${r[2]} 저 ${r[3]} 종 ${c}${wonS(s, c, r[0])}</title>")
rep(I, '${realChartSvg(st, true)}<div class="modal-actions">', '${realChartSvg(st, true)}${chartWon(st)}<div class="modal-actions">')
rep(I, "function openRealChartModal(tk){", """/* 일봉 차트 아래 두 줄 — 축 글자는 휴대폰에서 작아서 마지막 종가와 40일 고가·저가의 원화를 글로 적는다(그 날짜의 환율) */
const chartWon = s => { const D = isUsd(s) ? (s.ohlc60||[]).filter(r=>r && has(r[2]) && has(r[3]) && has(r[4])).slice(-40) : [], b = D[D.length-1]; if (!b) return ""; const en = fxEn(), p = (v, d) => `$${Number(v).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}${wonS(s, v, d)}`, h = D.reduce((a,r)=>r[2]>a[2]?r:a), l = D.reduce((a,r)=>r[3]<a[3]?r:a);
  return `<p class="kwp" data-noi18n><span>${en?"Close":"종가"} ${fxMd(b[0])} <b>${p(b[4], b[0])}</b></span> <span>${en?"40-day high":"40일 고가"} ${fxMd(h[0])} <b>${p(h[2], h[0])}</b></span> <span>${en?"low":"저가"} ${fxMd(l[0])} <b>${p(l[3], l[0])}</b></span><br>${fxNote(b[0])}${fxAt(b[0]) ? `<span class="kwn"> · ${en?"past prices use that day's rate":"지난 가격은 그날 환율"}</span>` : ""}</p>`; };
function openRealChartModal(tk){""")
# ── 4. 장중 화면 ──
rep(I, "function idTzName(tz){", """/* 장중 가격의 원화(그 거래일 고시환율) — 원화 종목·지수·홍콩에는 붙이지 않는다 */
const idUsd = t => !/[\\^=]|\\.[A-Z]+$/i.test(t || ""), idWon = (t, p, day) => p == null || !isFinite(p) || !idUsd(t) ? "" : wonTxt(p, day);
const idPxW = (t, p, day) => idPx(t, p) + idWon(t, p, day);
function idTzName(tz){""")
rep(I, " · 현재가 ${idPx(r.t, r.px)}${r.chg", " · 현재가 ${idPxW(r.t, r.px)}${r.chg")
rep(I, "const P$ = v => idPx(t, v), T = { pre:", "const P$ = v => idPxW(t, v), T = { pre:")
rep(I, "const reg = d.reg || {}, P$ = p => idPx(t, p);", "const reg = d.reg || {}, P$ = p => idPxW(t, p, lastDay), p0 = p => idPx(t, p);")
rep(I, '<div class="id-px">${P$(price)}${chg', '<div class="id-px">${p0(price)}${kwTag(idWon(t, price, lastDay))}${chg')
rep(I, '${chg > 0 ? "+" : ""}${P$(chg)} (${chgP', '${chg > 0 ? "+" : ""}${p0(chg)} (${chgP')
rep(I, "· ATR ${P$(P.atr)}", "· ATR ${p0(P.atr)}")
# ── 5. 다른 파일 ──
M = "main-ui.js"
rep(M, "price = `<b>${fmtPrice(s)}</b><small class=", "price = `<b>${fmtPrice(s)}</b>${wonH(s, s.price)}<small class=", 2)
rep(M, "const px = (s, v) => { try { return idPx(s.ticker, v); } catch (e) { return String(v); } };", "const px = (s, v) => { try { return idPxW(s.ticker, v); } catch (e) { return String(v); } };")
rep(M, ".mu-sh .pr .up{", ".mu-sh .pr .kw{font-size:12px;margin:0}.mu-sh .pr .up{")
rep("full-ui.js", '<span class="fv-p">${fmtPrice(s)}</span>', '<span class="fv-p">${fmtPrice(s)}${wonH(s, s.price)}</span>')
C = "cart-ui.js"
rep(C, "try { pr = `<b>${fmtPrice(s)}</b><small class=", "try { pr = `<b>${fmtPrice(s)}</b>${wonH(s, s.price)}<small class=")
rep(C, "<td><b>${V.f(v)}</b></td>", "<td><b>${V.h(v)}</b></td>")
rep(C, "const c = calc(s), f = lv(s).f, m =", "const c = calc(s), f = lv(s).h, m =")
rep(C, '저항이 없으면 이미 그 고점을 넘어선 상태예요.", "Support', '저항이 없으면 이미 그 고점을 넘어선 상태예요.", "Support')
A = "ai-ui.js"
rep(A, 'const asof = s => K(`${md(s.last_date)} 종가 기준`, `As of ${md(s.last_date)} close`),', 'const asof = s => K(`${md(s.last_date)} 종가 기준`, `As of ${md(s.last_date)} close`) + (isUsd(s) && fxNote(s.last_date, 1) ? " · " + fxNote(s.last_date, 1) : ""),')
rep("peak-ui.js", "const P = v => fmtPrice({ price: v, currency: s.currency }),", "const P = v => fmtPrice({ price: v, currency: s.currency }) + wonS(s, v),")
rep("capture.js", 'isKRt(t) ? idPx(t, p) + "원" : "$" + idPx(t, p);', 'isKRt(t) ? idPx(t, p) + "원" : "$" + idPxW(t, p, WD);')
rep("capture.js", "const px$ = (t, p) =>", "let WD = null;   // 캡처 거래일 — 원화는 그날 고시환율(모르면 가장 최근)\nconst px$ = (t, p) =>")

rep("capture.js", "Y = A0 ? A0.tf[5].filter(r => r.done) : [], X = R.bars, why = [];", "Y = A0 ? A0.tf[5].filter(r => r.done) : [], X = R.bars, why = [];\n  WD = Y.length ? Y[Y.length - 1].day : null;")
rep("capture.js", "capEnd = lastY.ts + 300 * (X.length - 1 + F.s - (Y.length - 1));\n", "capEnd = lastY.ts + 300 * (X.length - 1 + F.s - (Y.length - 1)); WD = idLocal(capEnd, off).day;\n")

# ── 6. 장바구니 가격 그래프 — 오른쪽 이름표에 원화 한 줄 더 ──
rep(C, "W = Math.max(260, Math.round(box.clientWidth)), H = 236, R = 118, f = lv(s).f;", "US = isUsd(s) && !!fxAt(s.last_date), W = Math.max(260, Math.round(box.clientWidth)), H = US ? 268 : 236, R = 118, f = lv(s).f0, gp = US ? 42 : 29;")
rep(C, "q[i - 1].ty + 29 : 12); }); for (let i = q.length - 1, m = H - 22; i >= 0; i--) { if (q[i].ty > m) q[i].ty = m; m = q[i].ty - 29; }", "q[i - 1].ty + gp : 12); }); for (let i = q.length - 1, m = H - (US ? 35 : 22); i >= 0; i--) { if (q[i].ty > m) q[i].ty = m; m = q[i].ty - gp; }")
rep(C, '"var(--mu-t1)" : c}">${E(f(l.v))}</text>`; });', '"var(--mu-t1)" : c}">${E(f(l.v))}</text>${US ? `<text x="${W - R + 16}" y="${(l.ty + 26).toFixed(1)}" font-size="11" fill="var(--mu-t3)">${E(wonS(s, l.v).trim())}</text>` : ""}`; });')
rep(C, 'K("이미 그', 'K("이미 그', 0)
rep(C, "already above it.\")}</p>", "already above it.\")}${isUsd(s) ? \" \" + fxNote(s.last_date) : \"\"}</p>")
rep(C, "Fees, taxes, FX and slippage are not included.\")}</p>`;", "Fees, taxes, FX and slippage are not included.\")}${isUsd(s) ? \" \" + fxNote(s.last_date) : \"\"}</p>`;")
rep(C, 'band ${Math.round(s.bb_pos)}%`) : ""}`)}`; }', 'band ${Math.round(s.bb_pos)}%`) : ""}`)}${chartWon(s)}`; }')
rep(C, "c.e && c.q ? `${m(c.e)} × ${nf(c.q)}` : \"\"", "c.e && c.q ? K(`${nf(c.q)}주 × ${m(c.e)}`, `${m(c.e)} × ${nf(c.q)}`) : \"\"")
rep(C, "\"+\" + m((c.t - c.e) * c.q)", "(\"+\" + m((c.t - c.e) * c.q)).replace(\">(\", \">(+\")")
rep(C, "\"−\" + m((c.e - c.x) * c.q)", "(\"−\" + m((c.e - c.x) * c.q)).replace(\">(\", \">(−\")")
rep(C, ".cu-out .cu-p{margin:0!important}", ".cu-out .cu-p{margin:0!important}.cu-out .cu-kv .kw{display:block;margin:1px 0 0;font-size:12px}")
rep(I, '<span>▼ 신호일</span> · 아래 막대 = 거래량</div>\n    <details', '<span>▼ 신호일</span> · 아래 막대 = 거래량</div>${chartWon(s)}\n    <details')
# ── 7. 장중 그래프 — 가격축 아래 원화(넓은 화면만 두 줄), 선 이름표 ──
rep(I, '저항${lv.R != null ? ` ${idPx(t, lv.R)}` : ""} 위로', '저항${lv.R != null ? ` ${idPxW(t, lv.R, z.day)}` : ""} 위로')
rep(I, '무효화${lv.inv != null ? ` ${idPx(t, lv.inv)}` : ""} 아래로', '무효화${lv.inv != null ? ` ${idPxW(t, lv.inv, z.day)}` : ""} 아래로')

rep(I, '최근 40거래일 실측 가격</div>${rc}<div', '최근 40거래일 실측 가격</div>${rc}${chartWon(st)}<div')
rep(I, '<div class="id-pop" hidden></div>${lvLeg}`;', '<div class="id-pop" hidden></div>${lvLeg}${idUsd(t) && idWon(t, z.e9, z.day) ? `<p class="kwp" data-noi18n>${[["VWAP", z.vw], ["EMA 9", z.e9], ["EMA 20", z.e20]].filter(x => x[1] != null).map(x => `<span>${x[0]} <b>${idPxW(t, x[1], z.day)}</b></span>`).join(" ")}<br>${fxNote(z.day)}</p>` : ""}`;')

# ── 8. 로봇 화면 ──
rep(I, "let FX = null, FXH = null,", "let fxP = null, FX = null, FXH = null,")
rep(I, "  loadFx();               //", "  fxP = loadFx();         //")
import sys as _s; _s.path.insert(0, "/tmp/claude-0/-home-user-stock-signals/44897d7e-d377-5521-a287-9de9da5feee5/scratchpad/kw")
import apply_robot; apply_robot.patch(rep)

# ── 9. 큰 금액(유동성·재무부 지출·옵션) — 억·조 원 ──
rep(I, "const isUsd = s =>", "/* 십억 달러 → '약 N조 원'(자료 날짜의 환율) */\nfunction wonB(b, day){ if (!has(b)) return \"\"; const o = fxAt(day); if (o === undefined) return \"\"; if (!o) return ` (${fxNo()})`; const t = Math.abs(b)*o.r/1000; return fxEn() ? ` (₩${t >= 1000 ? (t/1000).toFixed(2)+\" quadrillion\" : t.toFixed(t >= 100 ? 0 : 1)+\" trillion\"})` : ` (약 ${t >= 10 ? Math.round(t).toLocaleString(\"en-US\") : t.toFixed(1)}조 원)`; }\nconst isUsd = s =>")
E = "econ.js"
rep(E, '  const usd = b => !ok(b) ? "—" : Math.abs(b) >= 1000 ?', '  const usdW = (b, d) => usd(b) + (ok(b) && typeof wonB === "function" ? wonB(b, d) : "");   // 원화 병기 — 자료 기준일 환율\n  const usd = b => !ok(b) ? "—" : Math.abs(b) >= 1000 ?')
rep(E, '<b class="num">${usd(nl.v)}</b> · 최근 20거래일', '<b class="num">${usdW(nl.v, (d.meta || {}).asof)}</b> · 최근 20거래일')
rep(E, '순유동성 ${esc(usd(nl.v))} · 국면', '순유동성 ${esc(usdW(nl.v, (d.meta || {}).asof))} · 국면')
rep(E, '<b class="num">${fx(x.v, 1)}B</b>(${esc(usd(x.v))})', '<b class="num">${fx(x.v, 1)}B</b>(${esc(usdW(x.v, m.asof).replace(" (", " · ").replace(/\\)$/, ""))})')
for k in ("nl", "tga", "onrrp"): rep(E, '<dd class="num">${usd(v("%s"))}</dd>' % k, '<dd class="num">${usd(v("%s"))}${typeof kwTag === "function" ? kwTag(wonB(v("%s"), (d.meta || {}).asof)) : ""}</dd>' % (k, k))
rep(E, 'ok(L.nl) ? usd(L.nl) : null,', 'ok(L.nl) ? usd(L.nl) + (typeof kwTag === "function" ? kwTag(wonB(L.nl, L.asof || D.asof)) : "") : null,')
B = "brief-ui.js"
rep(B, '${Math.round(Q.liq.chg["20"] * 10).toLocaleString("ko-KR")}억 달러`, ` · net liquidity ${Q.liq.chg["20"] > 0 ? "+" : ""}${Q.liq.chg["20"]}B USD in 20 days`)', '${Math.round(Q.liq.chg["20"] * 10).toLocaleString("ko-KR")}억 달러${wonB(Q.liq.chg["20"], Q.liq.asof)}`, ` · net liquidity ${Q.liq.chg["20"] > 0 ? "+" : ""}${Q.liq.chg["20"]}B USD${wonB(Q.liq.chg["20"], Q.liq.asof)} in 20 days`)')
O = "opex.js"
rep(O, 'S&amp;P500 ETF ${b[0]}달러 ·', 'S&amp;P500 ETF ${b[0]}달러${wonTxt(b[0], od)} ·')
rep(O, '${v.toFixed(2)}달러</title>', '${v.toFixed(2)}달러${wonTxt(v, D[i])}</title>')

if bad:
    for b in bad: print("❌", b)
    sys.exit(1)
for f, s in F.items(): open(R + f, "w", encoding="utf-8").write(s)
print("고친 파일", {f: s.count("\n") for f, s in F.items()})
