/* 고점판독기 화면(표시 전용) — 별표(보유)로 담은 종목만 판독한다. 2026-12-27 사용자 확정 시안.
   판정은 기존 함수(prJudge · prP20Match · prVs3Match · prHlMatch · mtfMatch)를 그대로 부른다. 산식·기준·원장·검증 숫자를 바꾸거나 새로 만들지 않는다.
   이 파일의 script 줄을 빼면 예전 고점판독기 화면으로 돌아간다. */
(function () {
  "use strict";
  if (typeof holdPanel === "undefined" || typeof prPanelHtml !== "function" || typeof cxI !== "function") return;
  const E = window.__LANG === "en", K = (ko, en) => E ? en : ko, W = { v: K("수치", "Value"), r: K("기준", "Rule"), w: K("검증", "Tested") }, cnt = n => K(`신호 ${n}개`, `${n} signal${n === 1 ? "" : "s"}`);
  const st = document.createElement("style"); st.textContent = `
.pr-wrap.pkw{padding:14px 14px 10px;border-top:1px solid var(--line)}
.pk{color:var(--ink);font-size:13.5px;line-height:1.5;word-break:keep-all;overflow-wrap:break-word;--pk-b:#2f6fd6}
html[data-theme="dark"] .pk{--pk-b:#3f7fe0}
.holdpanel .pk button{width:auto;border:0;background:none;color:inherit;font:inherit;padding:0;margin:0;text-align:left;cursor:pointer}
.pk p{margin:0}
.pk-hd{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:44px}
.pk-hd .t{display:flex;align-items:center;gap:6px;min-width:0}
.pk-hd .t b{font-size:18px;font-weight:800;letter-spacing:-.5px}
.holdpanel .pk .pk-i{display:inline-flex;align-items:center;gap:2px;min-height:36px;padding:0 4px;font-size:12px;font-weight:500;color:var(--muted)}
.pk-i .cx-i{width:12px;height:12px}
.pk-i[aria-expanded=true] .cx-i{transform:rotate(180deg)}
.holdpanel .pk .pk-run{flex:none;min-height:40px;padding:0 17px;border-radius:12px;background:var(--pk-b);color:#fff;font-size:14px;font-weight:700;letter-spacing:-.2px}
.holdpanel .pk .pk-run.re{background:var(--cx-soft);color:var(--cx-ac)}
.holdpanel .pk .pk-run:disabled{background:var(--surface2);color:var(--muted);cursor:default}
.pk .pk-tip{padding:2px 0 6px;font-size:12.5px;color:var(--reason)}
.pk-n{display:flex;align-items:baseline;gap:4px;flex-wrap:wrap;padding:6px 0 12px;font-size:15px;font-weight:600}
.pk-n b{font-size:24px;line-height:1.2;font-weight:800;letter-spacing:-.6px;color:var(--cx-ac)}
.pk-n small{margin-left:auto;font-size:12px;font-weight:500;color:var(--muted)}
.pk-ls{border-top:1px solid var(--line)}
.pk-it{border-bottom:1px solid var(--line)}
.holdpanel .pk .pk-r{display:grid;grid-template-columns:minmax(0,1fr) auto 15px;align-items:center;gap:1px 9px;width:100%;min-height:60px;padding:9px 0}
.pk-r .a{align-self:baseline;display:flex;align-items:baseline;gap:6px;min-width:0}
.pk-r .a b{font-size:16px;font-weight:700;letter-spacing:-.3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pk-r .a i{flex:none;font-style:normal;font-size:11.5px;color:var(--muted)}
.pk-r .k{grid-column:1/3;font-size:12.5px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pk-r .q{grid-column:2;grid-row:1;align-self:baseline;font-size:14px;font-weight:700;color:var(--cx-ac);white-space:nowrap}
.pk-r .cx-i.ch{grid-column:3;grid-row:1/3;width:15px;height:15px;color:var(--faint);transition:transform .16s}
.pk-r[aria-expanded=true] .cx-i.ch{transform:rotate(180deg)}
.pk-it.z .pk-r .a b{font-weight:600}
.pk-it.z .pk-r .q{font-size:13px;font-weight:600;color:var(--muted)}
.holdpanel .pk .pk-more{display:block;width:100%;min-height:46px;text-align:center;font-size:13px;font-weight:600;color:var(--cx-ac)}
.pk-b{padding:0 0 6px}
.pk-s{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;align-items:baseline;padding:11px 0;border-top:1px solid var(--line)}
.pk-s>b{font-size:14px;font-weight:700;letter-spacing:-.2px}
.pk-s time{font-size:12.5px;color:var(--muted);white-space:nowrap}
.pk-s dl{grid-column:1/-1;display:grid;grid-template-columns:30px minmax(0,1fr);gap:2px 10px;margin:0;font-size:13px}
.pk-s dt{color:var(--muted)}
.pk-s dd{margin:0;color:var(--ink);font-variant-numeric:tabular-nums}
.pk-s dd.w{color:var(--reason)}
.pk .pk-p{padding:10px 0;border-top:1px solid var(--line);font-size:12.5px;color:var(--reason)}
.pk-l{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:0 12px;border-top:1px solid var(--line)}
.pk .pk-l .pk-f.sm{flex:none;border:0}
.pk .pk-l .pk-f.sm[open]{flex:1 0 100%;order:2;border-top:1px solid var(--line)}
.pk .pk-l .pk-f.sm>summary{padding:0;gap:4px}
.pk .pk-l .pk-f.sm[open]>summary{color:var(--ink)}
.holdpanel .pk .pk-go{display:inline-flex;align-items:center;gap:3px;min-height:42px;margin-left:auto;font-size:13px;font-weight:700;color:var(--cx-ac)}
.pk-go .cx-i{width:14px;height:14px}
@media (min-width:760px){
  .pr-wrap.pkw{padding:18px 22px 12px}
  .pk-s dl{grid-template-columns:36px minmax(0,1fr)}
}
.pk-f{border-bottom:1px solid var(--line)}
.pk-f>summary{display:flex;align-items:center;gap:8px;min-height:46px;padding:4px 0;list-style:none;cursor:pointer;font-size:13.5px;font-weight:600}
.pk-f>summary::-webkit-details-marker{display:none}
.pk-f>summary small{font-size:12px;font-weight:500;color:var(--faint)}.pk-f>summary .cx-i{margin-left:auto;color:var(--faint);width:15px;height:15px;stroke-width:2;transition:transform .16s}
.pk-f[open]>summary .cx-i{transform:rotate(180deg)}
.pk-f>div{padding:0 0 12px;font-size:12.5px;color:var(--reason)}
.pk-f .pk-f:last-child{border-bottom:0}
.pk-f.sm{border-bottom:0;border-top:1px solid var(--line)}.pk-f.sm>summary{font-size:12.5px;color:var(--muted);min-height:42px}
.pk-na{padding:7px 0;border-top:1px solid var(--line)}.pk-na:first-child{border-top:0;padding-top:0}.pk-na b{color:var(--ink)}
.pk-ns{font-size:12px;color:var(--muted);line-height:1.7}
.pk .pr-ref,.pk .pr-note,.pk .pr-case,.pk .pr-hl{background:none;border:0;border-radius:0;box-shadow:none;padding:8px 0;margin:0}
.pk .pr-ref+.pr-ref,.pk .pr-hl+.pr-ref{border-top:1px solid var(--line)}
.pk .pr-hl b.t{color:var(--ink)}.pk .pr-badge,.pk .pr-hlb,.pk .pr-tag{background:var(--surface2);color:var(--muted)}
.pk .pr-t{font-size:11.5px}.pk .pr-ct summary{min-height:36px;display:flex;align-items:center;flex-wrap:wrap;gap:0 5px;color:var(--ink);font-weight:600}
.holdpanel .pk .pr-tab{padding:7px 11px;border-radius:9px;background:var(--surface2);color:var(--muted)}.holdpanel .pk .pr-tab.on{background:var(--cx-soft);color:var(--cx-ac);font-weight:700}
.pk-ov{overflow-x:auto}
.pk .pk-nw .pr-t td{white-space:nowrap}
.pk .pr-ref ul,.pk .pr-hl ul{margin:4px 0 0;padding-left:16px}
.pk .pr-ct>summary{list-style:none;cursor:pointer}.pk .pr-ct>summary::-webkit-details-marker{display:none}
.pk .pr-ct>summary::after{content:"";margin-left:auto;width:7px;height:7px;border:solid var(--faint);border-width:0 1.8px 1.8px 0;transform:rotate(45deg) translate(-2px,-2px);flex:none}
.pk .pr-ct[open]>summary::after{transform:rotate(225deg)}
.pk .pr-ct{border-bottom:1px solid var(--line);margin-top:0}.pk .pr-lab .pr-ct:last-child{border-bottom:0}
.pk.en .pk-s dl{grid-template-columns:46px minmax(0,1fr)}
`; document.head.appendChild(st);

  const PK = { key: "", res: new Map(), h: new Map(), run: false, fold: false, tip: false, open: "", more: false, n: 0, ms: 0, busy: false };
  const PK_KIND = { 과열: K("단기 과열", "Short-term overheating"), 약화: K("상승 힘 약화", "Fading momentum"), 캔들: K("위험 캔들", "Risk candle"), 거래량: K("거래량 이상", "Unusual volume"), 이탈: K("지지선 이탈", "Support break"), P20: K("고점 경계 조합", "Near-high caution combo"), VS3: K("안정주 거래량 조합", "Stable-stock volume combo"), HL: K("급등 뒤 조정 조합", "Pullback-after-surge combo"), P2: K("주봉·월봉 약화 조합", "Weekly/monthly weakness combo") };
  /* 연구 화면(맨 아래 접힘)의 신호 조건 목록용 */
  const PK_TY = ["과열", "약화", "캔들", "거래량", "이탈"].map(k => [k, k === "캔들" ? K("고점권 위험 캔들", "Risk candle near the high") : PK_KIND[k]]);
  /* 화면 이름 — 괄호 설명과 연구 표기를 뺀 짧은 이름(정식 이름은 검증 자료에 그대로) */
  const PK_NAME = { EXT: K("20일선 대비 과열", "Stretched above the 20-day MA"), RSI_HOT: K("RSI 과열", "RSI overheated"), BB_WICK: K("볼린저밴드 위 윗꼬리 반복", "Repeated upper wicks above the Bollinger Band"), RSI_DIV: K("RSI 약세 다이버전스", "Bearish RSI divergence"), MACD_FADE: K("MACD 상승 힘 감소", "MACD momentum fading"), MACD_DEAD: K("MACD 데드크로스", "MACD dead cross"), STOCH_DEAD: K("스토캐스틱 데드크로스", "Stochastic dead cross"), FAIL_HIGH: K("전 고점 돌파 실패", "Failed breakout of the prior high"),
      SHOOT: K("유성형 캔들", "Shooting star"), HANG: K("교수형 캔들", "Hanging man"), ESTAR: K("석별형 캔들", "Evening star"), VOL_BEAR: K("대량 거래 음봉", "Heavy-volume down candle"), VOL_STALL: K("거래량 급증 뒤 정체", "Stall after a volume spike"), MA20_BRK: K("20일선 이탈", "Break below the 20-day MA"), MA60_BRK: K("60일선 이탈", "Break below the 60-day MA"), SUP_BRK: K("지지선 붕괴", "Support breakdown"), STAGE3: K("단기 지지선 이탈", "Break below short-term support") };
  const PK_EMO = /(^|>|'|· )(?:🔴|📘|📁|🔬|🟡|🟠|🔶|🌪|🕯|📉|✅|❌|⚠|⭕|🔥)️?\s+/gu, pkPlain = h => String(h).replace(PK_EMO, "$1").replace(/⭐관심/g, "관심");
  const pkDay = d => { const m = String(d || "").match(/^\d{4}-(\d\d)-(\d\d)/); return m ? `${+m[1]}/${+m[2]}` : "—"; };
  /* 신호가 켜진 날의 수치와 기준 — pattern_flags.peak_reader_flags 정의 그대로. 값은 원장(hist)과 저장된 60일 봉에서 읽기만 한다.
     ok = 읽은 값이 기준을 실제로 채우는지(tools/test-peak-ui.js가 확인). 값을 읽지 못하면 지어내지 않고 null. */
  function pkNum(s, c, d){
    const H = PK.h.get(s.ticker) || PK.h.set(s.ticker, histStocks(s) || []).get(s.ticker), i = H.findIndex(h => String(h.last_date) === String(d)), h = H[i], p = H[i - 1], O = (s.ohlc60 || []).filter(o => String(o[0]) <= String(d)), n = O.length, t = O[n - 1];
    if (!h || !t || String(t[0]) !== String(d)) return null;
    const P = v => fmtPrice({ price: v, currency: s.currency }), f1 = v => Number(v).toFixed(1), pc = v => `${Math.round(v * 100)}%`, max = a => Math.max(...a), rg = t[2] - t[3];
    const up = rg > 0 ? (t[2] - Math.max(t[1], t[4])) / rg : 0, lo = rg > 0 ? (Math.min(t[1], t[4]) - t[3]) / rg : 0, bd = rg > 0 ? Math.abs(t[4] - t[1]) / rg : 0, e = .006, hh = max(O.map(o => o[2])), vm = O.slice(-20).reduce((a, o) => a + o[5], 0) / 20, near = t[2] / hh >= .97 - 1e-9;
    switch (c){
      case "EXT": { const x = LEVERAGED[s.ticker] ? LEVERAGED[s.ticker].x || 1 : 1, v = (h.price / h.ma20 - 1) / Math.max(Math.abs(x), 1); return { v: K(`20일 평균보다 ${f1(v * 100)}% 위${x > 1 ? ` (1배로 환산)` : ""}`, `${f1(v * 100)}% above the 20-day average${x > 1 ? " (converted to 1x)" : ""}`), r: K("25% 이상", "25% or more"), ok: v >= .25 - .002 }; }
      case "RSI_HOT": return { v: `RSI ${f1(h.rsi)}`, r: K("75 이상", "75 or higher"), ok: h.rsi >= 74.99 };
      case "BB_WICK": { const L = H.slice(i - 2, i + 1), k = L.filter(x => x.upw >= .495 && x.bb_hi_pos >= 99.9).length; return { v: K(`최근 3일 중 ${k}일`, `${k} of the last 3 days`), r: K("밴드 위에서 절반 넘는 윗꼬리 2일 이상", "Upper wick over half the range above the band on 2+ days"), ok: k >= 2 }; }
      case "RSI_DIV": { const b = O.slice(-21, -1).map(o => o[2]), r = H.slice(Math.max(0, i - 20), i).map(x => x.rsi).filter(has), m = max(r); return { v: K(`RSI ${f1(m)} → ${f1(h.rsi)}, 주가는 새 고점`, `RSI ${f1(m)} → ${f1(h.rsi)} while price made a new high`), r: K("앞선 RSI 70 이상, 지금 5 넘게 낮음", "Earlier RSI 70+, now more than 5 lower"), ok: t[2] >= max(b) - 1e-6 && m >= 69.99 && h.rsi < m - 4.99 }; }
      case "MACD_FADE": { const a = H.slice(i - 3, i + 1).map(x => x.macd); if (a.length < 4) return null; return { v: `${K("MACD 막대", "MACD bar")} ${a.map(x => pkMac(x)).join(" → ")}`, r: K("0 위에서 3일 연속 감소", "Falling 3 days in a row above 0"), ok: a[3] > 0 && a[3] < a[2] && a[2] < a[1] && a[1] < a[0] }; }
      case "MACD_DEAD": return p ? { v: `${K("MACD 막대", "MACD bar")} ${pkMac(p.macd)} → ${pkMac(h.macd)}`, r: K("고점권에서 0 아래로 내려옴", "Dropped below 0 near the high"), ok: p.macd >= 0 && h.macd < 0 } : null;
      case "STOCH_DEAD": return p ? { v: K(`전날 ${f1(p.stoch_k)} → ${f1(h.stoch_k)} (신호선 ${f1(h.stoch_d)})`, `Previous day ${f1(p.stoch_k)} → ${f1(h.stoch_k)} (signal line ${f1(h.stoch_d)})`), r: K("전날 80 이상, 신호선 아래로 내려옴", "80+ the day before, then below the signal line"), ok: p.stoch_k >= 79.99 && h.stoch_k <= h.stoch_d + e && p.stoch_k >= p.stoch_d - e } : null;
      case "FAIL_HIGH": { const pv = max(O.slice(0, n - 10).map(o => o[2])), hi = max(O.slice(-10).map(o => o[2])); return { v: K(`앞선 고점 ${P(pv)}, 최근 고가 ${P(hi)}, 종가 ${P(t[4])}`, `Prior high ${P(pv)}, recent high ${P(hi)}, close ${P(t[4])}`), r: K("고점 97~101%까지 갔다가 종가 97% 아래", "Reached 97–101% of the high, then closed below 97%"), ok: hi >= pv * .97 - 1e-6 && hi <= pv * 1.01 + 1e-6 && t[4] < pv * .97 }; }
      case "SHOOT": return { v: K(`윗꼬리 ${pc(up)}, 몸통 ${pc(bd)}, 아래꼬리 ${pc(lo)}`, `Upper wick ${pc(up)}, body ${pc(bd)}, lower wick ${pc(lo)}`), r: K("윗꼬리 60% 이상, 몸통 30%·아래꼬리 15% 이하", "Upper wick 60%+, body up to 30%, lower wick up to 15%"), ok: up >= .6 - e && bd <= .3 + e && lo <= .15 + e && near };
      case "HANG": return { v: K(`아래꼬리 ${pc(lo)}, 몸통 ${pc(bd)}, 윗꼬리 ${pc(up)}`, `Lower wick ${pc(lo)}, body ${pc(bd)}, upper wick ${pc(up)}`), r: K("아래꼬리 60% 이상, 몸통 30%·윗꼬리 15% 이하", "Lower wick 60%+, body up to 30%, upper wick up to 15%"), ok: lo >= .6 - e && bd <= .3 + e && up <= .15 + e && near };
      case "ESTAR": { const a = O.slice(-3); return { v: `${K("3일 종가", "Closes over 3 days")} ${a.map(o => P(o[4])).join(" → ")}`, r: K("큰 양봉 뒤 작은 봉, 이어서 음봉이 첫 봉 절반 아래", "Big up candle, small candle, then a down candle below the midpoint of the first"), ok: a[0][4] > a[0][1] && t[4] < t[1] && t[4] < (a[0][1] + a[0][4]) / 2 }; }
      case "VOL_BEAR": return { v: K(`거래량 평소의 ${f1(t[5] / vm)}배, 음봉 몸통 ${pc(bd)}`, `Volume ${f1(t[5] / vm)}x normal, down-candle body ${pc(bd)}`), r: K("거래량 2배 이상, 몸통 50% 이상", "Volume 2x+, body 50%+"), ok: t[4] < t[1] && t[5] / vm >= 1.99 && bd >= .5 - e };
      case "VOL_STALL": { const r = O.slice(-6, -1).map((o, j) => { const q = n - 6 + j, w = O.slice(q - 19, q + 1); return o[5] / (w.reduce((a, x) => a + x[5], 0) / w.length); }), g = t[4] / O[n - 6][4] - 1; return { v: K(`거래량 최대 ${f1(max(r))}배, 5일 수익률 ${g >= 0 ? "+" : ""}${f1(g * 100)}%`, `Volume up to ${f1(max(r))}x, 5-day return ${g >= 0 ? "+" : ""}${f1(g * 100)}%`), r: K("거래량 3배 이상 뒤 5일 수익률 1% 미만", "Volume 3x+, then a 5-day return under 1%"), ok: max(r) >= 2.99 && g < .01 }; }
      case "MA20_BRK": return { v: K(`종가 ${P(h.price)}, 20일선 ${P(h.ma20)}${P(h.price) === P(h.ma20) ? " (소수점 차이)" : ""}`, `Close ${P(h.price)}, 20-day MA ${P(h.ma20)}${P(h.price) === P(h.ma20) ? " (differs after the decimals)" : ""}`), r: K("10일 연속 위에 있다가 처음 아래로", "First close below after 10 days above"), ok: h.price < h.ma20 && H.slice(i - 10, i).every(x => x.price > x.ma20) };
      case "MA60_BRK": return { v: K(`종가 ${P(h.price)}, 60일선 ${P(h.ma60)}`, `Close ${P(h.price)}, 60-day MA ${P(h.ma60)}`), r: K("20일 연속 위에 있다가 처음 아래로", "First close below after 20 days above"), ok: h.price < h.ma60 && H.slice(i - 20, i).every(x => x.price > x.ma60) };
      case "SUP_BRK": { const l = Math.min(...O.slice(-21, -1).map(o => o[3])); return { v: K(`종가 ${P(t[4])}, 20일 최저 ${P(l)}, 거래량 ${f1(t[5] / vm)}배`, `Close ${P(t[4])}, 20-day low ${P(l)}, volume ${f1(t[5] / vm)}x`), r: K("20일 최저가 아래, 거래량 1.5배 이상", "Below the 20-day low, volume 1.5x+"), ok: t[4] < l && t[5] / vm >= 1.49 }; }
      case "STAGE3": { const k = s.peak_risk && (s.peak_risk.brk || s.peak_risk.sup); return has(k) ? { v: K(`종가 ${P(t[4])}, 지지선 ${P(k)}`, `Close ${P(t[4])}, support ${P(k)}`), r: K("경고 뒤 10일 안에 지지선 아래로", "Below support within 10 days of a warning"), ok: t[4] < k } : null; }
    }
    return null;
  }
  const pkMac = v => { const a = Math.abs(v); return Number(v).toLocaleString("en-US", { maximumFractionDigits: a >= 100 ? 0 : a >= 1 ? 2 : 3 }); };
  /* 과거 검증 근거 — backtest/peak-reader.json의 검증 기간 집계에 사전 기준(평소보다 5%p · 서로 다른 날 50일)을 그대로 대어 '왜 통과하지 못했는지'만 적는다.
     단독 지표 승률 숫자는 기존 지시대로 적지 않는다. */
  function pkWhy(c){
    const A = PR_DATA.stats && PR_DATA.stats.all, x = A && A.codes[c], b = A && A.base.hold; if (!x || !x.hold) return K("검증 자료 부족", "Not enough test data");
    const h = x.hold, n = h.n.toLocaleString("ko-KR"), a = h.dn10 - b.dn10, g = h.big - b.big;   /* a = 10일 뒤 하락 비율 차이 · g = 20일 안 큰 하락 비율 차이 */
    if (h.dates < 50) return K(`과거 ${n}건뿐이라 표본 부족`, `Only ${n} past cases, too few`);
    return `${K(`과거 ${n}건`, `${n} past cases`)}, ${a >= 5 && g >= 5 ? K("평소보다 더 하락", "fell more than usual") : g >= 5 ? K("큰 하락은 잦았고 10일 뒤는 평소와 비슷", "big drops were more frequent, the 10-day result was about usual") : a >= 5 ? K("10일 뒤는 더 하락, 큰 하락은 평소와 비슷", "fell more after 10 days, big drops about usual") : a <= -5 || g <= -5 ? K("평소와 비슷하거나 덜 하락", "fell about as usual or less") : K("평소와 비슷하게 하락", "fell about as usual")}`;
  }
  /* 조합 신호 — 연구 파일에 있는 이름·기준·건수만 옮긴다 */
  const pkCond = t => E ? String(t) : String(t).replace(/ ∩ /g, ", ").replace(/↑/g, " 이상");
  function pkCombo(s, x){
    if (x.t === "P20") return { v: K("다섯 조건 모두 충족", "All five conditions met"), r: K("고점 부근, 신고가 실패, 스토캐스틱·20일선·테마 약화", "Near the high, failed new high, weaker stochastic, 20-day MA and theme"), w: K(`과거 ${PR_P20.zb.n}건 중 ${PR_P20.zb.hit}건이 20일 뒤 하락 (평소 ${Math.round(PR_P20.zb.base * 100)}%), 표본 적음`, `${PR_P20.zb.hit} of ${PR_P20.zb.n} past cases were lower 20 days later (usual ${Math.round(PR_P20.zb.base * 100)}%), small sample`) };
    if (x.t === "VS3") return { v: K("세 조건 모두 충족", "All three conditions met"), r: K("52주 고가 5% 안, 지지선 이탈, 5일 거래량 1.6배", "Within 5% of the 52-week high, support break, 5-day volume 1.6x"), w: K(`과거 ${PR_VS3.or_.zb[1]}건 중 ${PR_VS3.or_.zb[0]}건이 10일이나 20일 뒤 하락 (평소 ${Math.round(PR_VS3.or_.base[1] * 100)}%), 표본 적음`, `${PR_VS3.or_.zb[0]} of ${PR_VS3.or_.zb[1]} past cases were lower 10 or 20 days later (usual ${Math.round(PR_VS3.or_.base[1] * 100)}%), small sample`) };
    if (x.t === "P2") { const S = x.m.c.fb; return { v: K("세 조건 모두 충족", "All three conditions met"), r: K("거래량 신호, 주봉 RSI 약세, 월봉 자금 흐름 약화", "Volume signal, weak weekly RSI, weaker monthly money flow"), w: K(`과거 ${S.n}건 중 ${Math.round(S.or * 100)}%가 10일 안에 1% 넘게 하락, 표본 적음`, `${Math.round(S.or * 100)}% of ${S.n} past cases fell more than 1% within 10 days, small sample`) }; }
    const m = x.ms[0], q = m.h.readers.Q, e = PR_HL.diag_comparable && m.h.diag && m.h.diag.Q20 ? m.h.diag.Q20.exp : 0; return { v: K(`조합 ${x.ms.length}개 충족`, `${x.ms.length} combination${x.ms.length > 1 ? "s" : ""} met`), r: pkCond(m.h.name), w: q ? K(`과거 ${q.zb_n}건 중 ${q.zb_hit}건(${Math.round(q.zb_hit / q.zb_n * 100)}%)이 20일 안에 고점보다 10% 하락${e ? `, 비슷하게 흔들리는 종목도 평소 ${Math.round(e * 100)}%` : ""}`, `${q.zb_hit} of ${q.zb_n} past cases (${Math.round(q.zb_hit / q.zb_n * 100)}%) fell 10% from the high within 20 days${e ? `; similarly volatile stocks do so ${Math.round(e * 100)}% of the time` : ""}`) : K("검증 자료 부족", "Not enough test data") };
  }
  /* 한 종목 판독 — 자료가 바뀌기 전에는 같은 종목을 다시 계산하지 않는다 */
  function pkRead(s){
    const key = [prDataVer(), !!PR_HL, !!MTF].join("|"); if (PK.key !== key){ PK.key = key; PK.res = new Map(); PK.h = new Map(); }
    if (PK.res.has(s.ticker)) return PK.res.get(s.ticker);
    const t0 = performance.now(), G = PR_DATA.groups || {}, pr = s.peak_reader, J = prJudge(s), run = !!(pr && (pr.run || pr.run_recent)), sig = [], hold = [], na = [];
    const hl = PR_HL ? prHlMatch(s, { held: hold }) : [], p20 = prP20Match(s), vs3 = prVs3Match(s), p2 = mtfMatch(s).filter(m => m.c.kind === "pr");
    if (run) J.on.forEach(c => sig.push({ t: G[c], c, d: pr.on[c] }));
    if (p20) p20.held ? na.push("P20") : sig.push({ t: "P20", d: p20.d }); if (vs3) vs3.held ? na.push("VS3") : sig.push({ t: "VS3", d: vs3.d });
    if (hl.length) sig.push({ t: "HL", d: hl[0].d, ms: hl }); else if (!PR_HL) na.push("HL0"); else if (hold.length) na.push("HL"); if (p2.length) p2[0].held ? na.push("P2") : sig.push({ t: "P2", d: s.last_date, m: p2[0] });
    sig.sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0);
    const r = { s, J, sig, na, st: sig.length ? "on" : !pr ? "na" : run ? "none" : "out", d: sig.length ? sig[0].d : "", ty: Object.keys(PK_KIND).filter(k => sig.some(x => x.t === k)) };
    PK.n++; PK.ms += performance.now() - t0; PK.res.set(s.ticker, r); return r;
  }
  /* 별표 종목 → 신호 있는 종목 먼저. 사이트 목록에 없는 별표(더 이상 갱신하지 않는 종목)는 버리지 않고 자료 부족으로 보인다 */
  const PK_ORD = { on: 0, none: 1, out: 2, na: 3 };
  function pkMine(){
    const A = new Map(allStocks().map(s => [s.ticker, s]));
    return (state.holdings || []).map(t => A.has(t) ? pkRead(A.get(t)) : { s: { ticker: t }, sig: [], na: [], st: "na", gone: true, ty: [], d: "" }).sort((a, b) => PK_ORD[a.st] - PK_ORD[b.st] || b.sig.length - a.sig.length || (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  }
  const PK_ST = { none: [K("신호 없음", "No signal"), K("최근 5거래일에 켜진 신호가 없어요", "Nothing in the last 5 trading days")], out: [K("판독 대상 아님", "Not in scope"), K("크게 오른 구간이 아니에요", "It has not risen sharply")], na: [K("자료 부족", "Not enough data"), K("판독할 자료가 없어요", "No data to read")] };
    const PK_STAGE = { 1: K("고점 경계", "Caution near the high"), 2: K("상승세 약화", "Weakening trend"), 3: K("하락 전환 위험", "Risk of turning down") };
  function pkRange(r){   /* 판독 대상 기준과 지금 값 */
    const s = r.s, pr = s.peak_reader; if (!pr || !has(pr.up120) || !has(pr.hh60)) return "";
    const u = Math.round(pr.up120 * 100), g = Math.round((s.price / pr.hh60 - 1) * 100);
    return `<div class="pk-s"><b>${K("판독 대상 기준", "When a stock is in scope")}</b><dl><dt>${W.v}</dt><dd>${K(`120일 저점보다 ${u >= 0 ? "+" : ""}${u}%, 60일 고점보다 ${g}%`, `${u >= 0 ? "+" : ""}${u}% from the 120-day low, ${g}% from the 60-day high`)}</dd><dt>${W.r}</dt><dd>${K("저점보다 50% 이상 오르고 고점에서 15% 안쪽", "Up 50%+ from the low and within 15% of the high")}</dd></dl></div>`;
  }
  function pkDetail(r){
    const s = r.s; if (r.gone) return `<div class="pk-b"><p class="pk-p">${K("지금은 사이트에서 갱신하지 않는 종목이에요. 신호가 없다는 뜻이 아니에요.", "This site no longer updates this stock. It does not mean there is no signal.")}</p></div>`;
    if (r.st === "na") return `<div class="pk-b"><p class="pk-p">${K("판독에 필요한 일봉이 아직 부족해요. 신호가 없다는 뜻이 아니에요.", "There are not enough daily candles yet. It does not mean there is no signal.")}</p></div>`;
    const T = prTrim(s).map(x => x.replace(/^\S+\s/, "")), J = r.J;
    const row = x => { const k = x.c ? pkNum(s, x.c, x.d) : pkCombo(s, x); return `<div class="pk-s"><b>${esc(x.c ? PK_NAME[x.c] || prName(x.c) : PK_KIND[x.t])}</b><time>${pkDay(x.d)}</time><dl><dt>${W.v}</dt><dd>${k ? esc(k.v) : K("저장된 수치 없음", "No stored value")}</dd>${k ? `<dt>${W.r}</dt><dd>${esc(k.r)}</dd>` : ""}<dt>${W.w}</dt><dd class="w">${esc(x.c ? pkWhy(x.c) : k.w)}</dd></dl></div>`; };
    const nk = r.na.filter(k => PK_KIND[k] && k !== "HL"), na = [nk.length ? K(`${nk.map(k => PK_KIND[k]).join(", ")}은 자료가 부족해 확인하지 못했어요.`, `Not checked for lack of data: ${nk.map(k => PK_KIND[k]).join(", ")}.`) : "", r.na.includes("HL") ? K("급등 뒤 조정 조합 일부는 1년 가격 자료가 부족해 확인하지 못했어요.", "Some pullback-after-surge combos were not checked because a full year of prices is not available.") : "", r.na.includes("HL0") ? K("급등 뒤 조정 조합 자료를 받지 못해 확인하지 못했어요. 다시 판독을 눌러 주세요.", "Pullback-after-surge combos were not checked because their data did not load. Press Read again.") : ""].filter(Boolean).join(" ");
    return `<div class="pk-b">${J.st > 0 ? `<p class="pk-p">${K(`<b>${PK_STAGE[J.st]}</b> 단계예요.`, `Stage: <b>${PK_STAGE[J.st]}</b>`)}</p>` : ""}${r.sig.map(row).join("")}${r.st === "none" || r.st === "out" ? pkRange(r) : ""}
      ${r.st === "out" && J.on.length ? `<p class="pk-p">${K(`개별 조건 ${J.on.map(c => esc(PK_NAME[c] || prName(c))).join(", ")}${pkJosa(PK_NAME[J.on[J.on.length - 1]])} 켜졌지만, 판독 대상이 아니라 신호로 세지 않았어요.`, `On, but not counted because the stock is not in scope: ${J.on.map(c => esc(PK_NAME[c] || prName(c))).join(", ")}.`)}</p>` : ""}
      ${na ? `<p class="pk-p">${na}</p>` : ""}${T.length ? `<p class="pk-p">${K("함께 켜진 익절 참고:", "Also on (take-profit reference):")} ${T.map(x => `<span>${esc(x)}</span>`).join(", ")}</p>` : ""}
      <div class="pk-l"><details class="pk-f sm" data-pklazy="stat:${esc(s.ticker)}"><summary>${K("검증 자료 전체", "All test data")}${cxI("dn")}</summary><div></div></details><button type="button" class="pk-go" data-goto="${esc(s.ticker)}">${K("종목 카드", "Stock card")}${cxI("rt", "ch")}</button></div></div>`;
  }
  const pkJosa = w => { const c = String(w || "").charCodeAt(String(w || "").length - 1); return c >= 0xAC00 && (c - 0xAC00) % 28 ? "이" : "가"; };
  function pkRow(r, all){
    const s = r.s, op = PK.open === s.ticker, z = PK_ST[r.st];
    return `<div class="pk-it${z ? " z" : ""}"><button type="button" class="pk-r" data-pkrow="${esc(s.ticker)}" aria-expanded="${op}"><span class="a"><b>${esc(s.name || s.ticker)}</b>${s.name ? `<i>${esc(s.ticker)}</i>` : ""}</span><span class="q">${z ? z[0] : cnt(r.sig.length)}</span><span class="k">${z ? (r.gone ? K("지금은 갱신하지 않는 종목이에요", "No longer updated") : z[1]) : r.ty.map(t => PK_KIND[t]).join(", ")}</span>${cxI("dn", "ch")}</button>${op ? pkDetail(r) : ""}</div>`;
  }
  function pkListHtml(L){
    const on = L.filter(r => r.st === "on"), off = L.filter(r => r.st !== "on"), cut = off.length > 6 && !PK.more;   /* 신호 없는 종목이 많으면 한 줄로 줄인다 */
    return [...on, ...(cut ? [] : off)].map(r => pkRow(r)).join("") + (cut ? `<button type="button" class="pk-more" data-pkmore="1">${K(`신호가 없는 종목 ${off.length}개 보기`, `Show ${off.length} stocks without a signal`)}</button>` : "");
  }
  /* 맨 아래 접힌 자료 안 — 펼칠 때만 전체 관심종목을 판독한다(기존 '분석하기' 두 개를 대신하는 자리) */
  function pkEveryHtml(){
    const L = allStocks().map(pkRead).filter(r => r.st === "on").sort((a, b) => b.sig.length - a.sig.length || (a.d < b.d ? 1 : -1));
    return `<div class="pk-ls" data-pkevery="1">${L.map(r => `<div class="pk-it"><button type="button" class="pk-r" data-goto="${esc(r.s.ticker)}"><span class="a"><b>${esc(r.s.name || r.s.ticker)}</b><i>${esc(r.s.ticker)}</i></span><span class="q">${cnt(r.sig.length)}</span><span class="k">${r.ty.map(t => PK_KIND[t]).join(", ")}</span>${cxI("rt", "ch")}</button></div>`).join("")}</div>`;
  }
  const pkF = (k, t, sm) => `<details class="pk-f" data-pklazy="lab:${k}"><summary><span>${t}${sm ? ` <small>${sm}</small>` : ""}</span>${cxI("dn")}</summary><div></div></details>`;
  function pkLabHtml(){
    const X = PR_EX && PR_EX.p20 ? PR_EX.p20.parts : null, C = PR_DATA.cases || [], g = { hit: 0, miss: 0, false: 0, quiet: 0 }; C.forEach(c => g[prCaseGroup(c)]++);
    return pkF("ex", X ? K(`과거 사례 ${X.ex.events.length + X.zb.events.length}건`, `${X.ex.events.length + X.zb.events.length} past cases`) : K("과거 사례", "Past cases"), PK_KIND.P20) + pkF("chart", K("고점 차트", "Peak charts"), K(`적중 ${g.hit} · 놓침 ${g.miss} · 오경보 ${g.false} · 경고 없음 ${g.quiet}`, `hit ${g.hit} · missed ${g.miss} · false alarm ${g.false} · no warning ${g.quiet}`)) + pkF("q", K("급등 뒤 조정 조합 사례", "Pullback-after-surge cases"), K(`${((PR_EX || {}).q || []).length}개 조합`, `${((PR_EX || {}).q || []).length} combos`)) + pkF("perf", K("조합별 성적", "Results by combination")) + pkF("how", K("연구 방법과 검증 산식", "Research method and test formulas")) + `<details class="pk-f" data-pklazy="every:1"><summary><span>${K("전체 관심종목 판독", "Read the whole watchlist")}</span>${cxI("dn")}</summary><div></div></details>`;
  }
  function pkLazy(k){
    const [a, b] = k.split(/:(.+)/);
    if (a === "stat"){ const s = allStocks().find(x => x.ticker === b), h = prItemHtml(s), i = h.indexOf('<div class="pr-body">') + 21; const J = prJudge(s); return `<div class="pk-ns"><span>${K("판정", "Verdict")}</span> · <span>${esc(J.label.replace(/^⚪ /, ""))}</span> <span>(${esc(J.why)})</span></div>` + pkPlain(h.slice(i, h.lastIndexOf("</div></details>"))); }
    if (a === "every") return pkEveryHtml();
    if (a === "lab" && b === "all") return pkLabHtml();
    if (b === "chart") return `<div class="pk-ns">${K("사례 단위 검증을 통과한 조건 기준이에요. 고른 사례가 아니라 저장된 차트 전부예요.", "Based on the condition that passed the case-level test. These are all stored charts, not a selection.")}</div>${prLabHtml()}`;
    const cut = (h, sel) => { const t = document.createElement("template"); t.innerHTML = h; return t.content.querySelectorAll(sel); };
    if (b === "ex" || b === "q"){ const d = [...cut(prExHtml(), "details.pr-ct")].filter(x => !x.parentNode.closest || !x.parentNode.closest("details"))[b === "ex" ? 0 : 1]; if (!d) return pkPlain(prExHtml()); const sm = d.querySelector("summary"); return `<div class="pk-ns">${pkPlain(sm.innerHTML)}</div><div class="pk-ov pk-nw">${pkPlain([...d.children].filter(x => x !== sm).map(x => x.outerHTML).join(""))}</div>`; }
    if (b === "perf") return `<b>${K("승률은 단일 지표가 아니라 조합(교집합)으로만 보여 줘요.", "Hit rates are shown only for combinations, never for a single indicator.")}</b><br><div class="pk-ov">${pkPlain(prComboTables())}</div>${pkPlain(prVs3Html({ d: "" }).replace(/<small class="pr-dim">.*? 켜짐 · 소표본<\/small>/, `<small class="pr-dim">${K("소표본 · 대형 안정주만", "small sample · large stable stocks only")}</small>`))}`;
    const h = PK.how(), t = cut(h, ".pr-lead,.pr-note"), f = cut(h, ".pr-fine>div")[0]; const full = f.innerHTML, i = full.lastIndexOf("<br>대상 ");
    return `${[...t].map(x => pkPlain(x.outerHTML.replace("🟡🟠🔴 단계는", E ? "🟡🟠🔴 단계는" : "고점 경계·상승세 약화·하락 전환 위험 단계는"))).join("")}<div class="pk-na">${pkPlain(full.slice(i + 4))}</div>
      <div class="pk-na"><b>${K("신호 조건", "Signal conditions")}</b>${PK_TY.map(([g, nm]) => `<div class="pk-ns"><span>${nm}</span> · ${Object.keys(PR_DATA.groups).filter(c => PR_DATA.groups[c] === g).map(c => `<span>${esc(prName(c))}</span>`).join(", ")}</div>`).join("")}<div class="pk-ns"><span>${PK_KIND.P20}</span> · <span>${esc(PR_P20.name)}</span></div><div class="pk-ns"><span>${PK_KIND.VS3}</span> · <span>${esc(PR_VS3.name)}</span></div></div>`;
  }
  /* 기존 화면의 설명·연구 방법 글을 그대로 가져온다 — 여기서 쓰지 않는 전체 종목 계산·사례 그림은 만들지 않는다 */
    PK.how = (f => () => { const a = prTopBlocksHtml, b = prExHtml, c = prLabHtml; prTopBlocksHtml = prExHtml = prLabHtml = () => ""; try { return f([]); } finally { prTopBlocksHtml = a; prExHtml = b; prLabHtml = c; } })(prPanelHtml);
  prLabHtml = (f => () => pkPlain(f()))(prLabHtml);
  function pkHead(L){
    const n = (state.holdings || []).length, on = L ? L.filter(r => r.st === "on").length : 0, day = L ? L.map(r => String(r.s.last_date || "")).sort().pop() : "", v = prValid().length;
    return `<div class="pk-hd"><div class="t"><b>${K("고점판독기", "Peak reader")}</b><button type="button" class="pk-i" data-pktip="1" aria-expanded="${PK.tip}">${K("관찰용", "Watch only")}${cxI("dn", "ch")}</button></div>
      <button type="button" class="pk-run${L && n ? " re" : ""}" data-pkrun="1"${n && !PK.busy ? "" : " disabled"}>${PK.busy ? K("판독 중", "Reading") : L && n ? K("다시 판독", "Read again") : K("판독하기", "Read")}</button></div>
      ${PK.tip ? `<p class="pk-tip">${v ? K("검증을 통과한 신호 외에는 참고로만 보세요. 매도 신호가 아니에요.", "Treat anything that has not passed testing as reference only. These are not sell signals.") : K("아직 최종 검증을 통과한 고점 신호가 없어요. 매도 신호가 아니라 살펴볼 때 참고하세요.", "No peak signal has passed final testing yet. These are not sell signals, only something to check.")}</p>` : ""}
      ${L && n ? `<div class="pk-n">${K(`신호 발생 <b>${on}</b>종목<small>별표 ${n}종목 중, ${pkDay(day)} 종가</small>`, `Signals on <b>${on}</b> stock${on === 1 ? "" : "s"}<small>of ${n} starred, ${pkDay(day)} close</small>`)}</div>` : n ? "" : `<p class="pk-p" style="border:0">${K("별표로 담은 종목이 없어요. 종목 카드에서 별을 누르면 여기서 판독해요.", "No starred stocks yet. Tap the star on a stock card to read it here.")}</p>`}`;
  }
  prPanelHtml = function(){
    const ok = PK.run && PR_DATA && !PK.busy && (state.holdings || []).length, L = ok ? pkMine() : null;
    return `<div class="pk cx${E ? " en" : ""}">${pkHead(L)}${PK.run && !PK.busy && !PR_DATA ? `<p class="pk-p" style="border:0">${K("판독 자료를 불러오지 못했어요. 다시 눌러 주세요.", "The data did not load. Please press again.")}</p>` : ""}${L ? `<div class="pk-ls" id="pkList">${pkListHtml(L)}</div><details class="pk-f lab" data-pklazy="lab:all"><summary><span>${K("과거 고점 사례와 검증 자료", "Past peaks and test data")}</span>${cxI("dn")}</summary><div></div></details>` : ""}</div>`;
  };
  /* 별표 목록 아래에 바로 보인다(펼치기 버튼 없음). 자료는 '판독하기'를 누른 순간 한 번만 받는다 */
  renderHoldPanel = (f => function(){ const o = PR_OPEN; PR_OPEN = true; f(); PR_OPEN = o; const w = holdPanel.querySelector(".pr-wrap"); if (!w) return; w.classList.add("pkw", "cx"); w.querySelector("[data-peakreader]").remove(); })(renderHoldPanel);
  prToggle = async function(){   /* = 판독하기 */
    if (PK.busy || !(state.holdings || []).length) return; const paint = () => { if (holdPanel.dataset.mode === "hold") renderHoldPanel(); };
    PR_OPEN = PK.run = true; const need = !PR_DATA || !PR_HL;
    if (need){ PK.busy = true; paint(); const q = n => loadJsonFromRepo(n).catch(() => null), k = (v, n) => v || q(n);
      [PR_DATA, PR_TRIM, PR_TF] = await Promise.all([k(PR_DATA, "peak-reader.json"), k(PR_TRIM, "trim-stats.json"), k(PR_TF, "theme-flow.json"), PR_HL ? 0 : prHlLoad(true)]); PK.busy = false; }
    paint();
  };
  holdPanel.addEventListener("click", e => {
    const q = a => e.target.closest(`[data-${a}]`); let b;
    if (q("pkrun")){ e.stopPropagation(); prToggle(); return; }
    if (q("pktip")) PK.tip = !PK.tip; else if (q("pkmore")) PK.more = true; else if ((b = q("pkrow"))) PK.open = PK.open === b.dataset.pkrow ? "" : b.dataset.pkrow; else return;
    e.stopPropagation(); if (q("pktip")){ holdPanel.querySelector(".pk").outerHTML = prPanelHtml(); return; }
      const sel = b ? `[data-pkrow="${b.dataset.pkrow}"]` : "", y = b ? b.getBoundingClientRect().top : 0, box = document.getElementById("pkList"); box.innerHTML = pkListHtml(pkMine());
      const nb = sel && box.querySelector(sel); if (nb){ holdPanel.scrollTop += nb.getBoundingClientRect().top - y; nb.focus({ preventScroll: true }); }   /* 위쪽 종목이 접혀도 누른 줄은 그 자리에 */
  }, true);
  holdPanel.addEventListener("toggle", e => { const d = e.target, k = d.dataset && d.dataset.pklazy; if (!k || !d.open || d._ok) return; d._ok = 1; const el = d.lastElementChild;
    if (PK.lab === true || k === "every:1") { el.innerHTML = pkLazy(k); return; }
    el.innerHTML = `<div class="pk-ns">${K("불러오는 중이에요.", "Loading.")}</div>`; const q = n => loadJsonFromRepo(n).catch(() => null);   /* 연구 자료는 이 칸을 처음 펼칠 때만 받는다 */
    (PK.lab = PK.lab || Promise.all([PR2 || q("peak-reader2.json"), PR_EX || q("peak-examples.json")]).then(x => { [PR2, PR_EX] = x; PK.lab = true; })).then(() => { el.innerHTML = pkLazy(k); }); }, true);
  /* 시험(tools/test-peak-ui.js)용 연결부 — 읽기 전용 */
  window.__pkKit = { PK, PK_KIND, PK_NAME, pkRead, pkMine, pkNum, pkWhy, pkLazy };
})();
