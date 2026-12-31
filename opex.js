/* opex.js — 옵션만기일 직전 주가흐름(미국 분기 동시만기 · 옛 이름 '네 마녀의 날') 패널
   2026-12-15 원호스트 허락 요청으로 추가. 이 파일은 계산하지 않고 보여 주기만 한다(산식은 tools/opex-study.py 하나).
   - 미국 전용: 🇰🇷 화면에서는 그리지 않는다(한·미 데이터를 한 순위에 섞지 않는다).
   - 자료: backtest/opex-core.json(핵심) · opex-es.json(이벤트 스터디) · opex-detail.json(통계) · opex-options.json(행사가·감마)
     = CI(.github/workflows/opex-study.yml)가 야후 일봉·옵션 체인과 공식 거시 자료로 만든 실제 값.
   - 기존 판정(evaluate)·기존 테마 순위에 아무것도 더하지 않는다. 옵션 점수는 접힌 '옵션 기반 테마 순위'에만 있다.
   - 값이 없으면 0이 아니라 '데이터 부족'·'산출 불가'로 쓴다. 아직 오지 않은 날짜에는 실제값을 그리지 않는다.
   - 표시 규칙: D-5 거래일부터 자동 표시 → 만기일(D) → D+5 거래일까지 모니터링 → 그 뒤에는 접힌 '과거 통계'로만 남는다. */
(function () {
  "use strict";
  /* 미국(XNYS) 분기 동시만기 D와 그 앞뒤 실제 거래일 [D-6 … D+5] — exchange_calendars로 생성(휴장일 반영, 범위 2025~2030).
     2026-12-16 감사 D: 24개 창 중 2개가 틀려 exchange_calendars 4.13.4로 다시 만들었다 — 2027-03-19 창(03-26 성금요일 휴장이 들어 있고 03-29가 빠짐),
     2030-06-21 창(06-19 준틴스 휴장 때문에 D가 6번째가 아닌 5번째 칸 → D-k가 하루 밀림). 나머지 22개는 그대로다. */
  const CAL = [["2025-03-21",["20250313","20250314","20250317","20250318","20250319","20250320","20250321","20250324","20250325","20250326","20250327","20250328"]],["2025-06-20",["20250611","20250612","20250613","20250616","20250617","20250618","20250620","20250623","20250624","20250625","20250626","20250627"]],["2025-09-19",["20250911","20250912","20250915","20250916","20250917","20250918","20250919","20250922","20250923","20250924","20250925","20250926"]],["2025-12-19",["20251211","20251212","20251215","20251216","20251217","20251218","20251219","20251222","20251223","20251224","20251226","20251229"]],["2026-03-20",["20260312","20260313","20260316","20260317","20260318","20260319","20260320","20260323","20260324","20260325","20260326","20260327"]],["2026-06-18",["20260610","20260611","20260612","20260615","20260616","20260617","20260618","20260622","20260623","20260624","20260625","20260626"]],["2026-09-18",["20260910","20260911","20260914","20260915","20260916","20260917","20260918","20260921","20260922","20260923","20260924","20260925"]],["2026-12-18",["20261210","20261211","20261214","20261215","20261216","20261217","20261218","20261221","20261222","20261223","20261224","20261228"]],["2027-03-19",["20270311","20270312","20270315","20270316","20270317","20270318","20270319","20270322","20270323","20270324","20270325","20270329"]],["2027-06-17",["20270609","20270610","20270611","20270614","20270615","20270616","20270617","20270621","20270622","20270623","20270624","20270625"]],["2027-09-17",["20270909","20270910","20270913","20270914","20270915","20270916","20270917","20270920","20270921","20270922","20270923","20270924"]],["2027-12-17",["20271209","20271210","20271213","20271214","20271215","20271216","20271217","20271220","20271221","20271222","20271223","20271227"]],["2028-03-17",["20280309","20280310","20280313","20280314","20280315","20280316","20280317","20280320","20280321","20280322","20280323","20280324"]],["2028-06-16",["20280608","20280609","20280612","20280613","20280614","20280615","20280616","20280620","20280621","20280622","20280623","20280626"]],["2028-09-15",["20280907","20280908","20280911","20280912","20280913","20280914","20280915","20280918","20280919","20280920","20280921","20280922"]],["2028-12-15",["20281207","20281208","20281211","20281212","20281213","20281214","20281215","20281218","20281219","20281220","20281221","20281222"]],["2029-03-16",["20290308","20290309","20290312","20290313","20290314","20290315","20290316","20290319","20290320","20290321","20290322","20290323"]],["2029-06-15",["20290607","20290608","20290611","20290612","20290613","20290614","20290615","20290618","20290620","20290621","20290622","20290625"]],["2029-09-21",["20290913","20290914","20290917","20290918","20290919","20290920","20290921","20290924","20290925","20290926","20290927","20290928"]],["2029-12-21",["20291213","20291214","20291217","20291218","20291219","20291220","20291221","20291224","20291226","20291227","20291228","20291231"]],["2030-03-15",["20300307","20300308","20300311","20300312","20300313","20300314","20300315","20300318","20300319","20300320","20300321","20300322"]],["2030-06-21",["20300612","20300613","20300614","20300617","20300618","20300620","20300621","20300624","20300625","20300626","20300627","20300628"]],["2030-09-20",["20300912","20300913","20300916","20300917","20300918","20300919","20300920","20300923","20300924","20300925","20300926","20300927"]],["2030-12-20",["20301212","20301213","20301216","20301217","20301218","20301219","20301220","20301223","20301224","20301226","20301227","20301230"]]];
  const RAW = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/backtest/";
  const FILES = { core: "opex-core.json", es: "opex-es.json", det: "opex-detail.json", opt: "opex-options.json" };
  const S = { data: {}, st: {}, tab: "c1", theme: null, sel: null, open: {}, or: "O", dt: "es", sort: "A", dir: 1, q: "", type: "",
              es: "@SPY", per: "ext", c3: "pu5", c3all: false, otk: "SPY", heat: "ex" };

  /* ── 작은 도우미 ── */
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ok = v => typeof v === "number" && isFinite(v);
  const NA = t => `<span class="ox-na">${esc(t || "데이터 부족")}</span>`;
  const NAs = () => `<span class="ox-na" title="데이터 부족 — 산출 불가">부족</span>`;
  const sg = (v, d = 1, u = "%") => ok(v) ? `<span class="num ${v > 0 ? "up" : v < 0 ? "down" : ""}">${v > 0 ? "+" : ""}${v.toFixed(d)}${u}</span>` : NAs();
  const sn = (v, d = 1, u = "%") => ok(v) ? `<span class="num">${v > 0 ? "+" : ""}${v.toFixed(d)}${u}</span>` : NAs();   // 부호만, 색 없음(가격 방향이 아닌 값)
  const dc = v => v == null ? `<span class="ox-na">해당 없음</span>` : ok(v) ? `<span class="num${v > 0 ? " ox-caut" : ""}">${v > 0 ? "+" : ""}${v.toFixed(1)}%p</span>` : NAs();   // 상승 둔화율: +면 둔화(주의)
  const pc = (v, d = 0, u = "%") => ok(v) ? `<span class="num">${v.toFixed(d)}${u}</span>` : NAs();
  const nm = (v, d = 2) => ok(v) ? `<span class="num">${v.toFixed(d)}</span>` : NAs();
  const qf = v => ok(v) ? (v < 0.001 ? "<0.001" : v.toFixed(3)) : "—";
  /* 초보자/전문가 보기 — 옵션·경제 탭(econ.js)과 같은 저장값. 초보자는 표·상세 메뉴를 접고 그래프마다 쉬운 해석을 붙인다.
     두 보기의 숫자·순위는 같은 자료에서 그대로 나온다(2026-12-16 3단계). */
  const PRO = () => { if (window.ecMode) return window.ecMode() === "pro"; try { return localStorage.getItem("id_mode") === "pro"; } catch (e) { return false; } };
  const ez = t => t ? `<div class="ox-ez"><span aria-hidden="true">💬</span> ${t}</div>` : "";
  const TT = (k, lab) => window.ecTerm ? window.ecTerm(k, lab) : esc(lab);
  const ymd = s => String(s || "").replace(/-/g, "");
  const md = s => { const t = ymd(s); return t.length >= 8 ? (+t.slice(4, 6)) + "/" + (+t.slice(6, 8)) : ""; };
  const dw = s => { const t = ymd(s); return "일월화수목금토"[new Date(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8)).getDay()]; };
  const dlab = o => o === 0 ? "D" : o > 0 ? "D+" + o : "D−" + (-o);
  const wlab = w => String(w).replace("-", "−");
  const tyCls = t => /지속/.test(t) ? "t1" : /과열/.test(t) ? "t2" : /반등 후보/.test(t) ? "t3" : "t4";
  const tyShort = t => /지속/.test(t) ? "추세 지속" : /과열/.test(t) ? "과열·둔화" : /반등 후보/.test(t) ? "반등 후보" : /구조적/.test(t) ? "구조적 하락" : (t || "");
  const TYPES = ["상승 추세 지속형", "과열 및 상승 둔화형", "일시적 수급 악화·반등 후보형", "구조적 하락·반등 신뢰도 부족형"];
  let uid = 0;

  function etNow() {
    try {
      const p = {};
      new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date()).forEach(x => { p[x.type] = x.value; });
      return { d: p.year + p.month + p.day, m: (+p.hour % 24) * 60 + (+p.minute) };
    } catch (e) { return null; }
  }
  /* 지금이 어느 국면인가 — 미국 동부시간 · 실제 거래일 기준.
     '기준 거래일' = 아직 장이 끝나지 않은 가장 가까운 거래일(오늘 16:00 ET 전이면 오늘). D-k는 그 거래일이 만기일보다 k거래일 앞이라는 뜻. */
  function phase() {
    const n = etNow();
    if (!n) return { mode: "off" };
    for (const [d, w] of CAL) {
      if (n.d < w[0] || n.d > w[11]) continue;
      let bi = -1;
      for (let i = 0; i < w.length; i++) if (w[i] > n.d || (w[i] === n.d && n.m < 960)) { bi = i; break; }
      if (bi <= 0) continue;                       // D-6 장 마감 전(아직) · D+5 장 마감 뒤(끝)
      const k = bi - 6;
      return { mode: k < 0 ? "pre" : k === 0 ? "day" : "post", d, w, k, bi, today: n.d, todaySess: w.includes(n.d) && n.m < 960 };
    }
    const nx = CAL.find(([, w]) => w[1] > n.d);
    return { mode: "off", next: nx ? { d: nx[0], start: nx[1][1] } : null };
  }

  /* 자료는 저장소 main을 먼저 읽는다(분석 워크플로우가 배포 뒤에 자료를 갱신하므로 사이트 사본이 한 번 늦다) → 실패하면 사이트 사본 */
  /* 2026-12-16 원호스트 허락 요청(감사 12번) — 실패가 영구히 굳지 않게: 실패 30초 뒤 다시 그릴 때 자동 재시도 + '다시 불러오기' 버튼.
     받은 자료는 모양을 확인한다(옛 형식·깨진 파일이면 다음 주소로). 캐시는 'no-cache' = 서버에 바뀌었는지 묻고 같으면(304) 받은 사본을 재사용. */
  const SHAPE = { core: d => d && d.meta && Array.isArray(d.themes) && d.core, es: d => d && d.meta && d.es,
                  det: d => d && d.meta && d.reg, opt: d => d && d.meta && d.tickers };
  const ERRAT = {}, SRC = {};
  /* 기준일이 섞였는지 표시(감사 B) — 갱신이 반쯤 반영된 순간 core와 다른 파일의 price_asof가 다를 수 있다. 숫자는 그대로 두고 알리기만 한다. */
  function mixNote() {
    const c = S.data.core && S.data.core.meta && S.data.core.meta.price_asof;
    if (!c) return "";
    const bad = ["es", "det", "opt"].filter(k => S.data[k] && S.data[k].meta && S.data[k].meta.price_asof && S.data[k].meta.price_asof !== c);
    return bad.length ? `<div class="ox-note">⚠ 자료 기준일이 섞여 있어요(핵심 ${esc(c)} · ${bad.map(k => esc(FILES[k]) + " " + esc(S.data[k].meta.price_asof)).join(" · ")}) — 갱신이 반쯤 반영된 순간이에요. 잠시 뒤 새로고침하면 맞춰집니다.</div>` : "";
  }
  function load(k) {
    if (S.st[k] === "err" && Date.now() - (ERRAT[k] || 0) > 30000) delete S.st[k];
    if (S.st[k]) return;
    S.st[k] = "loading";
    const urls = [RAW + FILES[k]];
    if (location.protocol.indexOf("http") === 0) urls.push(location.href.split(/[?#]/)[0].replace(/[^/]*$/, "") + "backtest/" + FILES[k]);
    /* 판본 맞추기(감사 B): 핵심(core)을 받은 곳(GitHub 원본 / 사이트 사본)을 다른 파일도 먼저 시도한다 — 한쪽만 갱신된 순간에 섞이지 않게. */
    if (k !== "core" && SRC.core === 1 && urls.length > 1) urls.reverse();
    (async () => {
      /* 받기와 그리기를 나눈다(감사 B, 2026-12-16): 예전에는 그리기 오류가 '받기 실패'로 잡혀 같은 파일을 다른 주소에서
         또 받고 끝내 'err'로 굳었다. 주소마다 20초 시간 제한 — 응답이 멎은 주소 하나가 다음 후보를 막지 않게. */
      let got = null, gotAt = -1;
      for (let i = 0; i < urls.length && !got; i++) {
        const ctl = typeof AbortController === "function" ? new AbortController() : null;
        const tm = ctl ? setTimeout(() => ctl.abort(), 20000) : 0;
        try {
          const r = await fetch(urls[i], ctl ? { cache: "no-cache", signal: ctl.signal } : { cache: "no-cache" });
          if (!r.ok) continue;
          const d = await r.json();
          if (SHAPE[k](d)) { got = d; gotAt = i; }      // 형식이 다르면(옛 파일·깨진 파일) 다음 주소
        } catch (e) { /* 다음 주소 */ } finally { if (tm) clearTimeout(tm); }
      }
      if (got) { S.data[k] = got; S.st[k] = "ok"; if (k === "core") SRC.core = gotAt; }
      else { S.st[k] = "err"; ERRAT[k] = Date.now(); }
      late(rerender);
    })();
  }
  const need = k => { if (!S.data[k]) load(k); return S.data[k]; };
  const waiting = k => S.st[k] === "err"
    ? `<div class="ox-note">자료(backtest/${esc(FILES[k])})를 불러오지 못했습니다. <button type="button" class="ox-btn" data-ox="retry:${k}">다시 불러오기</button></div>`
    : `<div class="ox-note">불러오는 중…</div>`;

  /* 늦게 온 자료로 다시 그리는 일은 누르는 동안 미룬다(index.html afterPress) — 단추를 눌러 그리는 rerender()는 그대로 바로 그린다 */
  const late = f => { try { typeof afterPress === "function" ? afterPress(f) : f(); } catch (e) { if (typeof console !== "undefined") console.error(e); } };
  function rerender() {
    const el = document.getElementById("oxPanel");
    if (el) el.outerHTML = panel();
  }
  if (window.GL && window.GL.ms) window.GL.ms.on("ox", rerender);   // 테마 여러 개 고르기 단추(gloss.js)가 누르면 다시 그린다

  /* ── SVG 도우미 ── */
  function ticks(lo, hi, n) {
    const span = hi - lo || 1, raw = span / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw)));
    const st = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= raw) || p * 10;
    const out = [];
    for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) out.push(+v.toFixed(6));
    return out;
  }
  function path(arr, X, Y) {
    let d = "", pen = false;
    (arr || []).forEach((v, i) => { if (ok(v)) { d += (pen ? "L" : "M") + X(i).toFixed(1) + "," + Y(v).toFixed(1); pen = true; } else pen = false; });
    return d;
  }
  function band(lo, hi, X, Y) {
    const a = [], b = [];
    lo.forEach((v, i) => { if (ok(v) && ok(hi[i])) { a.push(X(i).toFixed(1) + "," + Y(v).toFixed(1)); b.push(X(i).toFixed(1) + "," + Y(hi[i]).toFixed(1)); } });
    return a.length ? "M" + a.join("L") + "L" + b.reverse().join("L") + "Z" : "";
  }
  const hatch = id => `<defs><pattern id="${id}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" class="ox-hl"/></pattern></defs>`;
  const tw = t => [...String(t)].reduce((s, ch) => s + (/[\u3131-\uD79D]/.test(ch) ? 9.2 : /[·()\s.,]/.test(ch) ? 3.4 : 5.6), 0);   // 9.5px 글꼴 기준 글자 폭 추정
  const fmtT = (v, u) => (v > 0 ? "+" : "") + (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(Math.abs(v) < 1 && v !== 0 ? 1 : 0)) + (u || "");

  /* ══ 패널 ══ */
  function panel() {
    const ph = phase(); need("core");
    return `<section class="section ox" id="oxPanel">${wxWrap(ph, () => body(ph))}</section>`;
  }

  /* ══ 간결한 상단(2026-12-28 시안) — 다음 만기일 · D-day · 현재 위치 · 시장 움직임 · 오늘의 브리핑 한 줄. 나머지는 모두 아래에 접는다.
     이미 받은 자료로만 말한다: signals.json의 지수 60일 + 이 패널의 테마 신고가·신저가 + 옵션 스냅샷. 원인과 방향은 말하지 않는다.
     조기 폐장일(13시 마감)은 거래량과 하루 폭을 평소와 견주지 않는다 — 2010~2027년 실제 거래소 달력 37일과 규칙이 모두 맞음을 확인했다. */
  const WX = { hi: 90, lo: 10, wide: 1.5, thin: 0.6, near: 1, vix: 10 };   // 최근 석 달 상위·하위 10% · 하루 폭 평소의 1.5배 · 거래량 0.6배 이하 · 옵션 몰린 가격 1% 안 · 변동성지수 하루 +10%
  const WXN = { drop: "급락", surge: "급등", wide: "변동성 확대", flat: "횡보", up: "완만한 상승", down: "완만한 하락" };
  const wxHalf = d => { const [y, m, n] = String(d).split("-").map(Number), w = new Date(Date.UTC(y, m - 1, n)).getUTCDay(); return (m === 12 && n === 24) || (m === 7 && n === 3) || (m === 11 && w === 5 && n >= 23 && n <= 29); };
  const wxMed = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };
  function wxCard(k, asof) {
    const d = typeof state !== "undefined" && state.data, c = d && d[k], F = d && d.hist_fields;
    if (!c || !F || !Array.isArray(c.hist)) return null;
    const ix = n => F.indexOf(n), H = asof ? c.hist.filter(h => h[ix("date")] <= asof) : c.hist, n = H.length - 1;
    if (H.length < 30) return null;
    const g = (n0, i = n) => { const v = H[i][ix(n0)]; return v == null ? null : v; }, cl = H.map((_, i) => g("price", i)), dt = H.map((_, i) => g("date", i));
    const r5a = cl.map((v, i) => i >= 5 && ok(v) && ok(cl[i - 5]) ? (v / cl[i - 5] - 1) * 100 : null).filter(ok), r5 = r5a[r5a.length - 1], pct = r5a.filter(v => v <= r5).length / r5a.length * 100;
    const rg = (c.ohlc60 || []).filter(o => o[0] <= dt[n] && !wxHalf(o[0])).map(o => (o[2] - o[3]) / o[4] * 100), w5 = rg.length >= 5 ? rg.slice(-5).reduce((a, b) => a + b, 0) / 5 : null;
    const wr = ok(w5) ? w5 / wxMed(rg) : null, atr = g("atr_pct"), wide = ok(wr) && wr >= WX.wide;
    const sm = ok(atr) && Math.abs(r5) < atr;   // 닷새 동안 움직인 폭이 평소 하루 폭보다 작으면 급등·급락이라 하지 않는다
    const sh = sm ? (wide ? "wide" : "flat") : r5 < 0 && pct <= WX.lo ? "drop" : r5 > 0 && pct >= WX.hi ? "surge" : wide ? "wide" : r5 > 0 ? "up" : "down";
    return { r5, pct, wr, wide, sh, atr, px: cl[n], asof: dt[n], half: wxHalf(dt[n]), cl, dt, ma20: g("ma20"), vr: g("vol_ratio"), vx: g("market_vxn"), vx0: g("market_vxn", n - 1), n: r5a.length };
  }
  const wxSh = M => WXN[M.sh] + (M.wide && M.sh !== "wide" ? " · 변동성 확대" : "");
  /* 오늘 기준 위치 — 남은 날은 한국 날짜로 세고, 만기일이 끝나는 때는 미국 장 마감(16:00 ET)으로 본다 */
  function wxWhen() {
    const n = etNow(); if (!n) return null;
    const i = CAL.findIndex(([d]) => ymd(d) > n.d || (ymd(d) === n.d && n.m < 960)); if (i < 1) return null;
    const nx = CAL[i], pv = CAL[i - 1], u = s => { const t = ymd(s); return Date.UTC(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8)); };
    const kst = ymd(new Date(Date.now() + 324e5).toISOString().slice(0, 10)), days = Math.max(0, Math.round((u(nx[0]) - u(kst)) / 864e5));
    const t = u(n.d), a = u(pv[0]), b = u(pv[1][11]), c = u(nx[1][1]), e = u(nx[0]), f = (x, y) => Math.min(1, Math.max(0, (t - x) / (y - x)));
    const st = days === 0 ? "day" : t <= b ? "post" : t >= c ? "pre" : "off";
    return { nx: nx[0], pv: pv[0], days, st, x: st === "day" ? 100 : st === "post" ? 26 * f(a, b) : st === "pre" ? 74 + 26 * f(c, e) : 26 + 48 * f(b, c) };
  }
  function wxBreadth(c, asof) {
    const D = c && c.core && c.core.dates40, i = D ? D.indexOf(asof) : -1; if (i < 0) return null;
    const m = f => { const a = (c.core.themes || []).map(t => t[f] && t[f][i]).filter(ok); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };
    const h = m("nh20"), l = m("nl20"); return ok(h) && ok(l) ? { h, l } : null;
  }
  function wxChecks(M, st, exp, B) {
    if (M.sh === "flat") return [];
    const up = M.r5 > 0, out = [], put = (k, s, t, v) => out.push({ k, s, t, v }), p1 = v => (v > 0 ? "+" : "") + v.toFixed(1) + "%", i = st === "post" ? M.dt.indexOf(exp) : -1;
    if (i >= 0 && i < M.dt.length - 1) { const g = (M.px / M.cl[i] - 1) * 100; put("exp", up ? g >= 0 : g <= 0, up ? "만기일 종가보다 위" : "만기일 종가보다 아래", p1(g)); }
    if (ok(M.ma20)) { const g = (M.px / M.ma20 - 1) * 100; put("ma", up ? g >= 0 : g < 0, up ? "20일 평균 가격보다 위" : "20일 평균 가격보다 아래", p1(g)); }
    if (B) put("br", up ? B.h > B.l : B.l > B.h, up ? "여러 테마 동반 상승" : "여러 테마 동반 하락", `신고가 ${B.h.toFixed(0)}% · 신저가 ${B.l.toFixed(0)}%`);
    if (M.half) put("vol", null, "거래량이 평소 이상", "조기 폐장일"); else if (ok(M.vr)) put("vol", M.vr >= 1, "거래량이 평소 이상", `평소의 ${M.vr.toFixed(1)}배`);
    return out;
  }
  /* 오늘의 브리핑 — 지금 자료에서 가장 먼저 볼 것 하나만, 한 문장. 원인과 방향은 말하지 않는다 */
  function wxLine(M, st, C) {
    const up = M.r5 > 0, dir = up ? "오름세" : "내림세", no = (C.find(x => x.s === false) || {}).k;
    if (st === "day") return "만기일 하루만 보지 말고, 며칠 뒤에도 같은 흐름인지 살펴보세요.";
    if (st === "pre") return M.sh === "flat" ? "만기일을 지나며 움직임이 커지는지 살펴보세요." : M.sh === "wide" ? "커진 출렁임이 만기 뒤에 잦아드는지 살펴보세요." : `${M.sh === "surge" ? "빠른 상승이" : M.sh === "drop" ? "빠른 하락이" : `완만한 ${dir}가`} 만기 뒤에도 이어지는지 살펴보세요.`;
    if (M.sh === "flat") return "최근 20일 평균 가격에서 크게 벗어나는지 살펴보세요.";
    if (M.half) return `조기 폐장일(${md(M.asof)})이 지난 뒤에도 ${dir}가 이어지는지 살펴보세요.`;
    if (M.sh === "wide") return "커진 출렁임이 잦아드는지 살펴보세요.";
    return { exp: `만기일 종가를 ${up ? "넘어서는지" : "지키는지"} 살펴보세요.`, ma: `최근 20일 평균 가격을 ${up ? "넘어서는지" : "지키는지"} 살펴보세요.`, br: `${dir}가 다른 테마로도 퍼지는지 살펴보세요.`,
      vol: `거래가 평소만큼 늘어난 뒤에도 ${dir}가 이어지는지 살펴보세요.` }[no] || (up ? "여러 테마로 퍼진 오름세가 이어지는지 살펴보세요." : "여러 테마로 번진 내림세가 이어지는지 살펴보세요.");
  }
  function wxWarn(M, Q, o) {
    const w = [], d = state.data;
    if (M.wide && M.sh !== "wide") w.push(["하루 출렁임", `평소의 ${M.wr.toFixed(1)}배`]);
    if (!M.half && ok(M.vr) && M.vr <= WX.thin) w.push(["적은 거래량", `평소의 ${M.vr.toFixed(1)}배`]);
    if (ok(M.vx) && ok(M.vx0) && (M.vx / M.vx0 - 1) * 100 >= WX.vix) w.push(["변동성지수", `하루 만에 +${((M.vx / M.vx0 - 1) * 100).toFixed(0)}%`]);
    const t = o && o.tickers && o.tickers.SPY, od = o && o.meta && String(o.meta.price_asof || "");
    if (t && od === M.asof) { const b = [[t.call_wall, t.call_wall_gap, "위"], [t.put_wall, t.put_wall_gap, "아래"]].filter(x => ok(x[1]) && Math.abs(x[1]) <= WX.near)[0]; if (b) w.push(["옵션이 몰린 가격", `S&amp;P500 ETF ${b[0]}달러${wonTxt(b[0], od)} · ${b[2]}로 ${Math.abs(b[1]).toFixed(1)}%`]); }
    if (Q && Q.sh !== M.sh && (Q.sh === "surge" || Q.sh === "drop")) w.push(["나스닥", `5거래일 ${Q.r5 > 0 ? "+" : ""}${Q.r5.toFixed(1)}% ${WXN[Q.sh]}`]);
    const lim = new Date(Date.parse(M.asof) + 5 * 864e5).toISOString().slice(0, 10), ev = [...new Map((d.market_events || []).filter(e => e.date > M.asof && e.date <= lim && !/마녀|만기/.test(e.type)).map(e => [e.type, e])).values()];
    if (ev.length) w.push(["가까운 발표", ev.slice(0, 3).map(e => `${md(e.date)} ${esc(e.type)}`).join(" · ")]);
    return w;
  }
  function wxChart(M, exp) {
    const n = Math.min(26, M.cl.length), a = M.cl.slice(-n), D = M.dt.slice(-n), lo = Math.min(...a), hi = Math.max(...a), W = 340, H = 96, X = i => 4 + i * (W - 8) / (n - 1), Y = v => 12 + (hi - v) / (hi - lo || 1) * (H - 32), e = D.indexOf(exp), ex = e >= 0 ? X(e) : 0;
    return `<svg class="wx-ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="S&amp;P500 ETF 최근 ${n}거래일 종가">
      ${e >= 0 ? `<line class="wx-ex" x1="${ex}" y1="6" x2="${ex}" y2="${H - 18}"/><text class="wx-tx" x="${ex}" y="${H - 4}" text-anchor="${ex > W - 40 ? "end" : "middle"}">만기일</text>` : ""}
      <path class="wx-ln" d="${path(a, X, Y)}"/><circle class="wx-dt" cx="${X(n - 1)}" cy="${Y(a[n - 1])}" r="4"/>
      ${e >= 0 && ex < 60 ? "" : `<text class="wx-tx" x="4" y="${H - 4}">${md(D[0])}</text>`}${e >= 0 && ex > W - 70 ? "" : `<text class="wx-tx" x="${W - 4}" y="${H - 4}" text-anchor="end">${md(D[n - 1])}</text>`}
      ${a.map((v, i) => `<rect class="ox-hit" x="${X(i) - 6}" y="0" width="12" height="${H - 16}"><title>${md(D[i])} ${v.toFixed(2)}달러${wonTxt(v, D[i])}</title></rect>`).join("")}</svg>`;
  }
  const wxP = v => ok(v) ? `<b class="${v > 0 ? "up" : v < 0 ? "down" : ""}">${v > 0 ? "+" : ""}${v.toFixed(1)}%</b>` : "자료 부족";
  /* 과거 사례 — 가장 최근 만기 앞뒤 네 날을 그날까지의 자료로 다시 계산한다. 60일 자료에서 밀려나면 저장해 둔 2026-12-18 만기 사례(실제 자료)를 쓴다 */
  const WXE = [["평소","2026-12-04","횡보",0,0.5,"최근 20일 평균 가격에서 크게 벗어나는지 살펴보세요."],["만기 전","2026-12-15","급락 · 변동성 확대",-4.9,-3.6,"빠른 하락이 만기 뒤에도 이어지는지 살펴보세요."],["만기 당일","2026-12-18","급등 · 변동성 확대",3.1,5.8,"만기일 하루만 보지 말고, 며칠 뒤에도 같은 흐름인지 살펴보세요."],["만기 직후","2026-12-21","급등 · 변동성 확대",4.9,7.3,"거래가 평소만큼 늘어난 뒤에도 오름세가 이어지는지 살펴보세요."]];
  function wxCases(c) {
    const M = wxCard("spy_card"), e = M && CAL.map(x => x[0]).filter(d => M.dt.includes(d) && M.dt.indexOf(d) < M.dt.length - 1).pop(), i = e ? M.dt.indexOf(e) : -1; if (i < 39) return WXE;
    const R = [["평소", -10, "off"], ["만기 전", -3, "pre"], ["만기 당일", 0, "day"], ["만기 직후", 1, "post"]].map(([n, k, st]) => { const a = M.dt[i + k], m = wxCard("spy_card", a), q = wxCard("qqq_card", a); return m && [n, a, wxSh(m), +m.r5.toFixed(1), q ? +q.r5.toFixed(1) : null, wxLine(m, st, wxChecks(m, st, e, wxBreadth(c, a)))]; });
    return R.every(Boolean) ? R : WXE;
  }
  const wxFold = (k, t, f) => `<details class="wx-d" data-oxd="${k}"${S.open[k] ? " open" : ""}><summary>${t}</summary>${S.open[k] ? `<div class="wx-q">${f()}</div>` : ""}</details>`;
  function wxTop() {
    const T = wxWhen(), M = wxCard("spy_card"), Q = wxCard("qqq_card"), c = S.data.core;
    const L = M && T ? wxLine(M, T.st, wxChecks(M, T.st, T.pv, wxBreadth(c, M.asof))) : "";
    return `<div class="wx"><div class="wx-g"><div>
      ${T ? `<div class="wx-h"><div><span>다음 만기일</span><b>${+T.nx.slice(5, 7)}월 ${+T.nx.slice(8)}일 (${dw(T.nx)})</b></div><strong>${T.days ? "D-" + T.days : "D-DAY"}</strong></div>
      <div class="wx-tr"><i class="${T.st === "post" ? "on" : ""}"></i><i class="${T.st === "off" ? "on" : ""}"></i><i class="${T.st === "pre" || T.st === "day" ? "on" : ""}"></i><em style="left:${T.x.toFixed(1)}%"></em></div>
      <div class="wx-tl"><span class="${T.st === "post" ? "on" : ""}">${md(T.pv)} 만기 직후</span><span class="${T.st === "off" ? "on" : ""}">평소</span><span class="${T.st === "pre" || T.st === "day" ? "on" : ""}">${T.st === "day" ? "오늘 만기일" : `${md(T.nx)} 만기 전`}</span></div>` : ""}</div><div>
      <div class="wx-m">${M ? `<div><span>시장 움직임</span><b>${wxSh(M)}</b></div><div><p>S&amp;P500 ${wxP(M.r5)}<i></i>나스닥 ${wxP(Q && Q.r5)}</p><span>5거래일 · ${md(M.asof)} 마감</span></div>` : `<div><span>시장 움직임</span><b>자료 부족</b></div>`}</div>
      ${L ? `<div class="wx-n"><span>오늘의 브리핑</span><p>${esc(L)}</p></div>` : ""}</div></div></div>`;
  }
  function wxCaseHtml() {
    const R = wxCases(S.data.core);
    return `<div class="wx-x">${R.map((r, i) => `<input type="radio" name="wxX" id="wxX${i}"${i === 2 ? " checked" : ""}><label for="wxX${i}">${r[0]}</label>`).join("")}
      ${R.map(r => `<div class="wx-p"><div class="wx-m"><div><span>${md(r[1])}(${dw(r[1])})</span><b>${r[2]}</b></div><div><p>S&amp;P500 ${wxP(r[3])}<i></i>나스닥 ${wxP(r[4])}</p><span>5거래일</span></div></div><p class="wx-pl">${esc(r[5])}</p></div>`).join("")}</div>`;
  }
  function wxMore() {
    const T = wxWhen(), M = wxCard("spy_card"), Q = wxCard("qqq_card"); if (!M || !T) return `<p>자료 부족</p>`;
    need("opt");
    const C = wxChecks(M, T.st, T.pv, wxBreadth(S.data.core, M.asof)), W = wxWarn(M, Q, S.data.opt);
    return `${wxChart(M, T.pv)}
      <dl class="wx-k"><div><dt>하루 출렁임</dt><dd>${ok(M.wr) ? `평소의 ${M.wr.toFixed(1)}배` : "자료 부족"}</dd></div><div><dt>거래량</dt><dd>${M.half ? "조기 폐장일" : ok(M.vr) ? `평소의 ${M.vr.toFixed(1)}배` : "자료 부족"}</dd></div></dl>
      ${C.length ? `<h4>흐름이 이어지는지 볼 때</h4><ul class="wx-c">${C.map(x => `<li class="${x.s ? "y" : ""}"><i aria-hidden="true"></i><b>${x.t}</b><span>${x.v}</span><em>${x.s === null ? "비교 안 함" : x.s ? "맞음" : "아직"}</em></li>`).join("")}</ul>` : ""}
      ${W.length ? `<h4>눈에 띄는 움직임</h4><ul class="wx-c wx-w">${W.map(([a, b]) => `<li><b>${esc(a)}</b><span>${b}</span></li>`).join("")}</ul>` : ""}
      <h4>나누는 기준</h4><p>S&amp;P500 ETF의 5거래일 움직임을 최근 석 달과 견줘요. 평소 하루 폭보다 작으면 횡보, 그보다 크면서 상위 10%면 급등, 하위 10%면 급락이에요. 하루 출렁임이 평소의 1.5배를 넘으면 변동성 확대예요.</p>
      <p>조기 폐장일은 거래 시간이 짧아 거래량과 출렁임을 평소와 비교하지 않아요.</p>`;
  }
  function wxWhat() {
    return `<div class="wx-four"><span>지수 선물</span><span>지수 옵션</span><span>개별주 선물</span><span>개별주 옵션</span></div>
      <p>네 가지 계약이 3·6·9·12월 셋째 금요일에 한꺼번에 끝나는 날이에요. 휴장이면 하루 앞당겨져요.</p>
      <p>끝나는 계약을 정리하거나 다음 계약으로 옮기는 거래가 겹쳐, 가격이 잠깐 흔들리거나 옵션이 몰린 가격 근처에 머물 수 있어요.</p>
      <p>만기 효과는 해마다 달라서, 과거 평균만 믿기는 어려워요.</p>`;
  }
  /* 새 상단 + 기존 화면(통계·사례·적중률·검증 근거)은 그대로 맨 아래에 접어 둔다 */
  function wxWrap(ph, old) {
    const c = S.data.core, n = ((((c || {}).summary || {}).SPY || {}).D || {}).Q, mk = (c && c.sig || {}).mkt;
    return `${wxTop()}<div class="wx-f">${wxFold("wx-case", "과거 사례 보기", wxCaseHtml)}${wxFold("wx-what", "옵션만기일이란?", wxWhat)}${wxFold("wx-how", "시장 움직임 자세히", wxMore)}</div>
      <details class="wx-d wx-old" data-oxd="wx-old"${S.open["wx-old"] ? " open" : ""}><summary>통계와 검증 근거</summary>${S.open["wx-old"] ? `${n && ok(n.n) && mk === 0 ? `<p class="wx-b">만기라서 오르거나 내린다는 근거가 없어, 방향은 예측하지 않아요.</p>` : ""}${mixNote()}${old()}` : ""}</details>`;
  }

  function body(ph) {
    const c = S.data.core;
    if (!c) return waiting("core");
    const th = c.core && c.core.themes || [];
    if (!S.theme || !th.some(t => t.key === S.theme)) S.theme = ((c.rank.A || {}).order || [])[0] || (th[0] || {}).key;
    const pro = PRO();
    return status(c, ph) + coreCharts(c, ph) + (S.sel ? themeCard(c, S.sel) : "") + optRank(c) +
      (pro ? finalTable(c) + more(c) : `<div class="ox-ezmore">테마 종합표(만기 반응·옵션 위험·기간별 상승 확률 전체)와 '자세히 보기'(이벤트 스터디·가설 검정·행사가별 미결제약정 등)는 🔵 전문가 보기에 있어요 — 위 보기 단추로 바꿀 수 있어요.</div>`) +
      `<div class="ox-foot">연구 자료(원장 아님) · 사이트 판정 점수와 무관 · 상관은 인과가 아닙니다 · 과거 통계는 미래 수익을 보장하지 않습니다.</div>`;
  }

  /* 데이터 종류(실시간/지연/전일 종가)와 기준일 — 패널 첫 줄 */
  function status(c, ph) {
    const m = c.meta || {};
    const off = ok(m.d_offset_asof) ? dlab(m.d_offset_asof) : "";
    let warn = "";
    if (ph.d && m.cur_exp && m.cur_exp !== ph.d) warn = `<br><span class="ox-warn">이번 만기(${md(ph.d)}) 자료가 아직 없습니다 — 아래 실제값은 ${md(m.cur_exp)} 만기 기준입니다.</span>`;
    if (m.synthetic) warn += `<br><span class="ox-warn">합성 시험 자료입니다(실제 시장 자료 아님).</span>`;
    const sm = (c.summary || {}).SPY || {}, sig = c.sig || {};
    const q = w => (sm[w] || {}).Q || {}, n = w => (sm[w] || {}).N || {};
    const line = ok(q("D").mean)
      ? `<div class="ox-sum">SPY 과거 분기 만기(${esc(m.period_ext || "")}, n=${q("D").n}): 만기일 당일 평균 ${sg(q("D").mean, 2)} (일반 거래일 ${sg(n("D").mean, 2)}) · 만기 후 5거래일 ${sg(q("D+5").mean, 2)} (일반 ${sg(n("D+5").mean, 2)}) · 20거래일 ${sg(q("D+20").mean, 2)} (일반 ${sg(n("D+20").mean, 2)})<br>
         구간 수익 차이 검정 ${sig.n_tests || "—"}건 중 다중검정(BH) 보정 후 유의: 시장 ${ok(sig.mkt) ? sig.mkt : "—"}건 · 테마 ${ok(sig.theme) ? sig.theme : "—"}/${sig.theme_total || "—"}건${ok(sig.mkt) && sig.mkt === 0 ? " — 시장 전체로는 '만기라서 다르다'는 근거가 없습니다" : ""}</div>`
      : "";
    if (!PRO()) {
      const d0 = q("D"), d5 = q("D+5");
      const ezLine = ok(d0.mean)
        ? `<div class="ox-sum">과거 미국 ${TT("witch", "분기 동시만기")} ${d0.n}번을 보면, SPY는 만기일 당일 평균 ${sg(d0.mean, 2)}(보통 날 ${sg(n("D").mean, 2)}), 만기 후 5거래일 평균 ${sg(d5.mean, 2)}(보통 ${sg(n("D+5").mean, 2)})였어요.
           ${ok(sig.mkt) && sig.mkt === 0 ? "여러 번 시험한 것까지 보정하면 <b>시장 전체로는 '만기라서 다르다'는 근거가 없어요.</b>" : ok(sig.mkt) ? `보정 뒤에도 차이가 남은 시장 구간 ${sig.mkt}건 — 전문가 보기에서 확인하세요.` : ""} 테마별로는 ${ok(sig.theme) ? sig.theme : "—"}건만 남았어요(${sig.theme_total || "—"}건 시험).</div>`
        : "";
      return `<div class="ox-st">가격: <b>${esc(m.price_asof || "—")}</b> 미국 장 마감값(실시간 아님) · 옵션: ${esc(m.options_fetched_et || "")} 수집(미결제약정은 하루 늦은 집계)${warn}</div>${ezLine}`;
    }
    return `<div class="ox-st">가격: <b>${esc(m.price_asof || "—")} 미국 정규장 종가</b>${off ? ` (${off})` : ""} · 전일 종가 기준(실시간 아님)<br>
      옵션: 야후 지연 스냅샷 ${esc(m.options_fetched_et || "")} 수집 · OI는 직전 거래일 OCC 집계${m.market_open_at_fetch ? " · 장중 수집이라 거래량은 진행 중 값" : ""}${warn}</div>${line}`;
  }

  /* ══ 핵심 그래프 3개 ══ */
  function coreCharts(c, ph) {
    const th = c.core.themes;
    const byA = ((c.rank.A || {}).order || []).concat(th.map(t => t.key)).filter((k, i, a) => a.indexOf(k) === i);
    const nameOf = k => (th.find(t => t.key === k) || {}).name || k;
    /* 테마 여러 개 고르기(2026-12-16 F-U2 · gloss.js 공용 단추) — 기본 = 종합 순위 A의 TOP5. 하나면 자세한 그래프, 여럿이면 같은 눈금의 작은 그래프를 나란히.
       gloss.js를 못 받았으면 예전 드롭다운(한 개)으로 돌아간다. */
    const MS = window.GL && window.GL.ms;
    const sel = S.tab === "c3" ? "" : MS ? MS.bar("ox", "ox-core", byA.map(k => [k, nameOf(k)]), 5) : `<label class="ox-pick">테마 <select data-oxsel="theme">${byA.map(k =>
      `<option value="${esc(k)}"${k === S.theme ? " selected" : ""}>${esc(nameOf(k))}</option>`).join("")}</select></label>`;
    const ts = (MS ? MS.get("ox-core", byA, 5) : [S.theme]).map(k => th.find(x => x.key === k)).filter(Boolean);
    const t = ts[0] || (MS ? null : th[0]);
    let inner = "", cap = "";
    if (S.tab !== "c3" && !t) inner = `<div class="ox-note">위에서 테마를 하나 이상 고르세요.</div>`;
    else if (S.tab !== "c3" && ts.length > 1) { inner = multiCharts(c, ts, ph); cap = S.tab === "c1" ? c1EzMulti(ts) : c2EzMulti(c, ts); }
    else if (S.tab === "c1") { inner = chart1(c, t, ph); cap = c1Ez(t); }
    else if (S.tab === "c2") { inner = chart2(c, t, ph); cap = "위 그래프: 테마 종목 중 최근 20일 신고가를 낸 비율(오를수록 강함)과 신저가를 낸 비율(오를수록 약함)이에요. 아래 막대: 최근 5일 수익이 그 전 5일보다 좋아졌으면 빨강(가속), 나빠졌으면 파랑(둔화)이에요. 회색 칸은 이번 만기 주간이에요."; }
    else { inner = chart3(c); cap = "점은 과거 분기 만기 뒤 5거래일 동안 그 테마가 올랐던 비율이고, 가로선은 그 비율의 95% 범위예요. 가운데 세로 점선(50%)을 걸치면 동전 던지기와 구분되지 않아요. 막대는 이번 만기에 옵션 계약이 얼마나 몰렸는지예요 — 두 값을 합친 점수는 없어요."; }
    return `<div class="ox-box" id="oxCharts">
      <div class="tf2-seg ox-seg">${[["c1", "① <span class=\"ox-wide\">만기 전후 </span>초과수익"], ["c2", "② 신고가·신저가<span class=\"ox-wide\">·모멘텀</span>"], ["c3", "③ 반등 확률<span class=\"ox-wide\">·옵션 집중</span>"]].map(([k, l]) =>
        `<button data-ox="tab:${k}" class="${S.tab === k ? "on" : ""}">${l}</button>`).join("")}</div>
      ${sel}${inner}${ez(cap)}</div>`;
  }
  /* 여러 테마 나란히(작은 그래프) — ①은 같은 세로 눈금으로 맞춰 크기를 비교할 수 있게 한다. 범례·단위는 한 번만. */
  function multiCharts(c, ts, ph) {
    const m = c.meta || {};
    if (S.tab === "c1") {
      const all = [].concat(...ts.map(t => [].concat(t.avg || [], t.lo || [], t.hi || [], t.actual || []))).filter(ok);
      const yr = all.length ? [Math.min(0, ...all), Math.max(0, ...all)] : null;
      return `<div class="ox-lg"><span><i class="ox-li act"></i>이번 만기 실제</span><span><i class="ox-li avg"></i>과거 분기 만기 평균</span><span><i class="ox-li bandk"></i>평균의 95% 신뢰구간</span><span>세로 눈금 공통</span></div>
        <div class="ox-mult">${ts.map(t => `<div class="ox-mc"><div class="ox-mct">${esc(t.name)} <span class="ox-sub">n=${t.n_paths || 0}</span></div>${chart1(c, t, ph, { yr, bare: true })}</div>`).join("")}</div>
        <div class="ox-cap">단위: SPY 대비 누적 초과수익(%p), D−21 종가 = 0 · x축: 실제 거래일(D = 만기일 ${md(m.cur_exp)}) · 그래프를 누르면 그날 값이 아래에 보여요</div>`;
    }
    return `<div class="ox-lg"><span><i class="ox-li nh"></i>20일 신고가 종목 비율</span><span><i class="ox-li nl"></i>20일 신저가 종목 비율</span><span><i class="ox-li win"></i>이번 만기 주간</span><span><span class="up">빨강</span>/<span class="down">파랑</span> 막대 = 상승 모멘텀 가속/둔화</span></div>
      <div class="ox-mult">${ts.map(t => `<div class="ox-mc"><div class="ox-mct">${esc(t.name)}</div>${chart2(c, t, ph, { bare: true })}</div>`).join("")}</div>
      <div class="ox-cap">단위: 종목 비율(%) · 가속도(%p, 테마마다 눈금 다름) · 최근 40거래일 · 데이터 기준일 ${esc(m.price_asof || "")} 종가 · 그래프를 누르면 그날 값이 아래에 보여요</div>`;
  }
  /* 여러 테마 쉬운 해석 — 그린 값만 읽는다(새 계산 없음). 과거 평균(D+5)과 이번 실제(지금)를 따로 말한다 — 둘을 섞지 않는다. */
  function c1EzMulti(ts) {
    const past = ts.map(t => ({ t, v: (t.avg || [])[26], lo: (t.lo || [])[26], hi: (t.hi || [])[26] })).filter(x => ok(x.v)).sort((a, b) => b.v - a.v);
    const now = ts.map(t => { const a = t.actual || []; return { t, v: a[a.length - 1], i: a.length - 1 }; }).filter(x => ok(x.v)).sort((a, b) => b.v - a.v);
    const p = [];
    if (past.length) p.push(`과거 분기 만기 평균으로 만기 후 5거래일(D+5)에 SPY보다 가장 나았던 테마는 <b>${esc(past[0].t.name)}</b>(${sg(past[0].v, 1, "%p")}), 가장 약했던 테마는 <b>${esc(past[past.length - 1].t.name)}</b>(${sg(past[past.length - 1].v, 1, "%p")})예요.`
      + ` 그늘(95% 범위)이 0을 걸치는 테마가 ${past.filter(x => ok(x.lo) && ok(x.hi) && x.lo <= 0 && x.hi >= 0).length}/${past.length}개라 대부분 우연과 구분되지 않아요.`);
    if (now.length) p.push(`이번 만기 실제로는 지금 <b>${esc(now[0].t.name)}</b>이(가) ${sg(now[0].v, 1, "%p")}로 가장 앞서 있어요(과거 평균과는 다른 값 — 이번 한 번의 실제).`);
    return p.join(" ") || "고른 테마들의 과거 평균·이번 실제 값이 아직 부족해요.";
  }
  function c2EzMulti(c, ts) {
    const last = a => { const v = (a || []).filter(ok); return v.length ? v[v.length - 1] : null; };
    const r = ts.map(t => ({ t, h: last(t.nh20), l: last(t.nl20) })).filter(x => ok(x.h) && ok(x.l)).sort((a, b) => (b.h - b.l) - (a.h - a.l));
    if (!r.length) return "고른 테마에 구성 종목 자료가 없어 신고가·신저가 비율을 비교할 수 없어요.";
    const top = r[0].h - r[0].l > 0 ? `지금 신고가 비율이 신저가 비율보다 가장 크게 앞선 테마는 <b>${esc(r[0].t.name)}</b>(신고가 ${r[0].h.toFixed(0)}% · 신저가 ${r[0].l.toFixed(0)}%)`
      : `고른 테마 중 신고가 비율이 신저가 비율보다 높은 테마는 없어요 — 가장 덜 약한 테마는 <b>${esc(r[0].t.name)}</b>(신고가 ${r[0].h.toFixed(0)}% · 신저가 ${r[0].l.toFixed(0)}%)`;
    return `${top}, 가장 약한 테마는 <b>${esc(r[r.length - 1].t.name)}</b>(${r[r.length - 1].h.toFixed(0)}% · ${r[r.length - 1].l.toFixed(0)}%)예요. 과거 40거래일의 상태이고 예측이 아니에요.`;
  }
  /* ① 그래프 쉬운 해석 — 그래프에 그린 값(과거 평균·95% 범위·이번 실제)을 그대로 읽어 준다(새 계산 없음) */
  function c1Ez(t) {
    if (!t) return "";
    const a = (t.avg || [])[26], lo = (t.lo || [])[26], hi = (t.hi || [])[26], act = t.actual || [], la = act.length - 1;
    const p = ["점선은 과거 분기 만기 평균 경로, 그늘은 그 95% 범위, 실선은 이번 만기 실제 경로예요. 0보다 위면 그 테마가 SPY보다 나았다는 뜻이에요."];
    if (ok(a)) p.push(`과거 평균으로 <b>${esc(t.name)}</b>은(는) 만기 후 5거래일(D+5)에 SPY보다 ${sg(a, 1, "%")}였어요${ok(lo) && ok(hi) ? (lo <= 0 && hi >= 0 ? " — 그늘이 0을 걸쳐 우연과 구분되지 않아요." : " — 그늘이 0을 걸치지 않아요(그래도 과거 평균이에요).") : "."}`);
    if (la >= 0 && ok(act[la])) p.push(`이번 만기 실제는 지금(${dlab(la - 21)}) ${sg(act[la], 1, "%")}예요.`);
    return p.join(" ");
  }

  /* ① 테마별 만기 전후 누적 초과수익률(SPY 대비) — 이번 만기 실제(실선) vs 과거 분기 만기 평균(점선)·95% 신뢰구간 */
  function chart1(c, t, ph, o) {
    const m = c.meta || {};
    o = o || {};
    if (!t) return NA();
    const avg = t.avg, lo = t.lo, hi = t.hi, act = t.actual;
    const vals = [].concat(avg || [], lo || [], hi || [], act || []).filter(ok);
    if (!vals.length) return `<div class="ox-note">${esc(t.name)}: 과거 분기 만기 경로가 5회 미만이고 이번 실제값도 없어 그릴 수 없습니다(데이터 부족).</div>`;
    let y0 = Math.min(0, ...vals), y1 = Math.max(0, ...vals);
    if (o.yr) { y0 = Math.min(y0, o.yr[0]); y1 = Math.max(y1, o.yr[1]); }   // 여러 테마를 나란히 볼 때 같은 눈금

    const pad = (y1 - y0) * 0.08 || 1; y0 -= pad; y1 += pad;
    const n = 42, W = 360, H = 212, L = 30, R = 8, T = 10, B = 22;
    const X = i => L + (W - L - R) * i / (n - 1), Y = v => T + (H - T - B) * (y1 - v) / (y1 - y0);
    const id = "oxh" + (++uid);
    let g = hatch(id);
    const la = act ? act.length - 1 : -1;
    if (la < n - 1) {
      const x0 = la >= 0 ? (X(la) + X(la + 1)) / 2 : L;
      g += `<rect x="${x0.toFixed(1)}" y="${T}" width="${(W - R - x0).toFixed(1)}" height="${H - T - B}" fill="url(#${id})" class="ox-fut"/>
        <text x="${(W - R - 3)}" y="${T + 10}" text-anchor="end">아직 오지 않은 날 — 실제값 없음</text>`;
    }
    ticks(y0, y1, 5).forEach(v => { g += `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="${v === 0 ? "ox-zero" : "ox-grid"}"/><text x="${L - 3}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end">${fmtT(v)}</text>`; });
    [-20, -10, -5, 0, 5, 10, 20].forEach(o => { g += `<text x="${X(o + 21).toFixed(1)}" y="${H - 7}" text-anchor="middle">${dlab(o)}</text>`; });
    g += `<line x1="${X(21)}" x2="${X(21)}" y1="${T}" y2="${H - B}" class="ox-dline"/>`;
    if (lo && hi) g += `<path d="${band(lo, hi, X, Y)}" class="ox-band"/>`;
    if (avg) g += `<path d="${path(avg, X, Y)}" class="ox-avg"/>`;
    if (act && la >= 0) {
      g += `<path d="${path(act, X, Y)}" class="ox-act"/>`;
      const v = act[la];
      if (ok(v)) g += `<circle cx="${X(la).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="3" class="ox-actdot"/><text x="${(X(la) + 5).toFixed(1)}" y="${(Y(v) - 5).toFixed(1)}" class="ox-lbl">${v > 0 ? "+" : ""}${v.toFixed(1)}%p</text>`;
    }
    const step = (W - L - R) / (n - 1);
    for (let i = 0; i < n; i++) {
      const o = i - 21, a = act && ok(act[i]) ? `이번 만기 실제 ${act[i] > 0 ? "+" : ""}${act[i].toFixed(1)}%p` : (i > la ? "이번 만기 실제값 없음(미래)" : "실제 부족");
      const b = avg && ok(avg[i]) ? `과거 평균 ${avg[i] > 0 ? "+" : ""}${avg[i].toFixed(1)}%p (95% ${lo[i].toFixed(1)}~${hi[i].toFixed(1)})` : "과거 평균 부족";
      g += `<rect x="${(X(i) - step / 2).toFixed(1)}" y="${T}" width="${step.toFixed(1)}" height="${H - T - B}" class="ox-hit"><title>${esc(dlab(o) + " · " + a + " · " + b)}</title></rect>`;
    }
    const lastDate = (c.core.dates40 || []).slice(-1)[0] || m.price_asof;
    const svg = `<svg viewBox="0 0 ${W} ${H}" class="ox-svg" role="img" aria-label="${esc(t.name)} 만기 전후 누적 초과수익">${g}</svg>`;
    if (o.bare) return svg;
    return `<div class="ox-lg"><span><i class="ox-li act"></i>이번 만기 실제 (${md(m.cur_exp)} 기준 ${esc(md(lastDate))}까지)</span>
        <span><i class="ox-li avg"></i>과거 분기 만기 평균 ${t.n_paths ? `(n=${t.n_paths})` : "(부족)"}</span><span><i class="ox-li bandk"></i>평균의 95% 신뢰구간</span></div>
      ${svg}
      <div class="ox-cap">단위: SPY 대비 누적 초과수익(%p), D−21 종가 = 0 · x축: 실제 거래일(D = 만기일 ${md(m.cur_exp)}) · 기간: ${esc(m.period_ext || "")} 분기 동시만기 ${t.n_paths || 0}회 · 데이터 기준일 ${esc(m.price_asof || "")} 종가 · 대표 시계열 ${esc(srcOf(c, t.key))}</div>`;
  }
  const srcOf = (c, k) => ((c.themes || []).find(x => x.key === k) || {}).src || "";

  /* ② 신고가율·신저가율(20일) 교차 + 상승 모멘텀(가속도) — 최근 40거래일 */
  function chart2(c, t, ph, o) {
    const m = c.meta || {}, ds = c.core.dates40 || [];
    o = o || {};
    if (!t) return NA();
    const nh = t.nh20, nl = t.nl20, acc = t.acc;
    const hasB = (nh || []).some(ok) || (nl || []).some(ok);
    const n = ds.length, W = 360, L = 30, R = 8;
    const X = i => L + (W - L - R) * i / Math.max(1, n - 1);
    const win = ph && ph.w ? ph.w.slice(1, 7) : [];          // D-5 … D
    const shade = (T, B, H) => {
      const idx = ds.map((d, i) => win.includes(ymd(d)) ? i : -1).filter(i => i >= 0);
      if (!idx.length) return "";
      const step = (W - L - R) / Math.max(1, n - 1), x0 = X(idx[0]) - step / 2, x1 = X(idx[idx.length - 1]) + step / 2;
      return `<rect x="${x0.toFixed(1)}" y="${T}" width="${(x1 - x0).toFixed(1)}" height="${H - T - B}" class="ox-win"/>`;
    };
    const xl = (H) => [0, Math.floor((n - 1) / 2), n - 1].map(i => `<text x="${X(i).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}">${md(ds[i])}</text>`).join("");
    let top = "";
    if (hasB) {
      const H = 150, T = 8, B = 20, Y = v => T + (H - T - B) * (100 - v) / 100;
      let g = shade(T, B, H);
      [0, 25, 50, 75, 100].forEach(v => { g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 0 ? "ox-zero" : "ox-grid"}"/><text x="${L - 3}" y="${Y(v) + 3}" text-anchor="end">${v}</text>`; });
      g += xl(H) + `<path d="${path(nh, X, Y)}" class="ox-nh"/><path d="${path(nl, X, Y)}" class="ox-nl"/>`;
      const step = (W - L - R) / Math.max(1, n - 1);
      for (let i = 0; i < n; i++) g += `<rect x="${(X(i) - step / 2).toFixed(1)}" y="${T}" width="${step.toFixed(1)}" height="${H - T - B}" class="ox-hit"><title>${esc(md(ds[i]) + " · 20일 신고가 " + (ok(nh[i]) ? nh[i].toFixed(0) + "%" : "부족") + " · 20일 신저가 " + (ok(nl[i]) ? nl[i].toFixed(0) + "%" : "부족"))}</title></rect>`;
      top = `${o.bare ? "" : `<div class="ox-lg"><span><i class="ox-li nh"></i>20일 신고가 종목 비율</span><span><i class="ox-li nl"></i>20일 신저가 종목 비율</span><span><i class="ox-li win"></i>이번 만기 주간(D−5~D)</span></div>`}
        <svg viewBox="0 0 ${W} ${H}" class="ox-svg" role="img" aria-label="${esc(t.name)} 신고가·신저가 비율">${g}</svg>`;
    } else {
      top = `<div class="ox-note">${esc(t.name)}: 구성 종목이 없는 ETF 단독 테마라 신고가·신저가 비율은 산출 불가입니다.</div>`;
    }
    let bot = "";
    if ((acc || []).some(ok)) {
      const H = 96, T = 6, B = 18, mx = Math.max(1, ...acc.filter(ok).map(Math.abs)), lim = Math.ceil(mx);
      const Y = v => T + (H - T - B) * (lim - v) / (2 * lim);
      let g = shade(T, B, H) + `<line x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" class="ox-zero"/><text x="${L - 3}" y="${Y(lim) + 6}" text-anchor="end">+${lim}</text><text x="${L - 3}" y="${Y(-lim)}" text-anchor="end">−${lim}</text>`;
      const bw = Math.max(1.5, (W - L - R) / n - 1.2);
      acc.forEach((v, i) => { if (!ok(v)) return; const y = Math.min(Y(0), Y(v)), h = Math.max(0.8, Math.abs(Y(v) - Y(0)));
        g += `<rect x="${(X(i) - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="1" class="${v >= 0 ? "ox-bu" : "ox-bd"}"><title>${esc(md(ds[i]) + " · 가속도 " + (v > 0 ? "+" : "") + v.toFixed(1) + "%p")}</title></rect>`; });
      g += xl(H);
      bot = `${o.bare ? "" : `<div class="ox-lg" style="margin-top:6px"><span>상승 모멘텀 변화 = 최근 5일 수익률 − 직전 5일 수익률(%p) · <span class="up">빨강 가속</span> · <span class="down">파랑 둔화</span></span></div>`}
        <svg viewBox="0 0 ${W} ${H}" class="ox-svg" role="img" aria-label="상승 모멘텀 변화">${g}</svg>`;
    }
    const f = (c.final || []).find(x => x.key === t.key) || {};
    if (o.bare) return top + bot;
    return top + bot + `<div class="ox-cap">단위: 종목 비율(%) · 가속도(%p) · 기간: 최근 40거래일(${md(ds[0])}~${md(ds[n - 1])}) · 데이터 기준일 ${esc(m.price_asof || "")} 종가 · 구성 ${f.top ? esc(f.top.join("·")) + " 등 " : ""}${(c.themes.find(x => x.key === t.key) || {}).n_members || 0}종목 · 상승 둔화율(20일 상승 테마의 직전 5일−최근 5일, +면 둔화) ${f.decel != null ? dc(f.decel) : NA("해당 없음(20일 하락)")}</div>`;
  }

  /* ③ 과거 분기 만기 후 5거래일 상승 비율(윌슨 95% 구간, n) · 이번 만기(12/18) OI 비중 — 두 값을 합치지 않는다 */
  function chart3(c) {
    const m = c.meta || {};
    const rows = (c.final || []).slice();
    rows.sort(S.c3 === "t0" ? (a, b) => (ok(b.t0_share) ? b.t0_share : -1) - (ok(a.t0_share) ? a.t0_share : -1)
                            : (a, b) => (ok(b.pu5) ? b.pu5 : -1) - (ok(a.pu5) ? a.pu5 : -1));
    const show = S.c3all ? rows : rows.slice(0, 15);
    const tmax = Math.max(10, ...rows.map(f => f.t0_share).filter(ok)), tm = Math.ceil(tmax / 10) * 10;
    const r = f => `<div class="ox-c3r" data-ox="pick:${esc(f.key)}" role="button" tabindex="0" title="${esc(f.name)} 상세 보기">
        <span class="ox-c3n">${esc(f.name)}</span>
        <span class="ox-c3a"><i class="ox-mid"></i>${ok(f.pu5) ? `<i class="ox-ci" style="left:${(f.pu5_lo || 0).toFixed(1)}%;width:${((f.pu5_hi || 0) - (f.pu5_lo || 0)).toFixed(1)}%"></i><i class="ox-dot" style="left:${f.pu5.toFixed(1)}%"></i><em class="num">${f.pu5.toFixed(0)}%<small> n=${f.n_q}</small></em>` : `<em>${NAs()}</em>`}</span>
        <span class="ox-c3b">${ok(f.t0_share) ? `<i class="ox-bar" style="width:${(f.t0_share / tm * 100).toFixed(1)}%"></i><em class="num">${f.t0_share.toFixed(0)}%</em>` : `<em>${NA("옵션 없음")}</em>`}</span></div>`;
    return `<div class="ox-ctl"><span class="ox-sub">정렬</span>
        <button class="chip ${S.c3 === "pu5" ? "on" : ""}" data-ox="c3:pu5">반등 확률순</button><button class="chip ${S.c3 === "t0" ? "on" : ""}" data-ox="c3:t0">옵션 집중순</button></div>
      <div class="ox-c3h"><span>테마</span><span>과거 만기 후 5일 상승 비율 (0~100%, ┊=50%)</span><span>${md(m.cur_exp)} 만기 OI 비중 (0~${tm}%)</span></div>
      ${show.map(r).join("")}
      ${rows.length > 15 ? `<button class="chip ox-more" data-ox="c3all">${S.c3all ? "상위 15개만" : `${rows.length}개 모두 보기`}</button>` : ""}
      <div class="ox-cap">점 = 과거 분기 만기(${esc(m.period_ext || "")}) 뒤 5거래일 수익이 플러스였던 비율, 선 = 윌슨 95% 구간 · 막대 = 테마 대표 옵션(ETF·대표주)의 전체 미결제약정 중 ${md(m.cur_exp)} 만기 비중(명목 가중) · 옵션 기준 ${esc(m.options_fetched_et || "")}<br>
      반등 확률은 <b>조건 없는 과거 평균</b>이고, 옵션 집중이 그 확률을 바꾼다는 과거 검증은 할 수 없습니다(과거 OI 이력 없음). 50% 근처는 동전 던지기와 구별되지 않습니다.</div>`;
  }

  /* ── 테마 상세(테마명을 누르면) ── */
  function themeCard(c, k) {
    const f = (c.final || []).find(x => x.key === k), t = (c.themes || []).find(x => x.key === k);
    if (!f || !t) return "";
    const o = t.opt || {}, rk = f.rank || {};
    const kv = (a, b) => `<div><span>${a}</span><span>${b}</span></div>`;
    const site = f.site_cat ? `${esc(f.site_cat)} ${ok(f.site_rank_before) ? f.site_rank_before + "위" : "—"} → ${ok(f.site_rank_after) ? f.site_rank_after + "위" : "—"}` : "해당 없음(사이트에 없는 테마)";
    return `<div class="ox-card" id="oxCard"><h3>${esc(f.name)} <span class="ox-ty ${tyCls(f.type)}">${esc(f.type)}</span><button class="ox-x" data-ox="close" aria-label="닫기">✕</button></h3>
      <div class="ox-sub">대표 시계열 ${esc(t.src)} · 대표 종목 ${esc((f.top || []).join(", ") || String(t.src || "").replace(/^ETF:/, "") || "—")} · 구성 ${esc((t.members || []).join(", ") || "ETF 단독")}${(t.adr || []).length ? ` · ADR ${esc(t.adr.join(", "))}` : ""}${(t.foreign || []).length ? ` · 해외 본사 ${esc(t.foreign.join(", "))}` : ""} · 이력 시작 ${esc(t.hist_start || "—")}</div>
      <div class="ox-kv">
        ${kv("5일·20일·60일", `${sg(f.r5)} ${sg(f.r20)} ${sg(f.r60)}`)}
        ${kv("20일 SPY 초과", sg(f.ex20, 1, "%p"))}
        ${kv("신고가 20일·52주", `${pc(f.nh20)} · ${pc(f.nh252)}`)}
        ${kv("신저가 20일·52주", `${pc(f.nl20)} · ${pc(f.nl252)}`)}
        ${kv("상승 종목·20일선 위", `${pc(f.up1)} · ${pc(f.ab20)}`)}
        ${kv("상승 둔화율", dc(f.decel))}
        ${kv("시총가중−동일가중(20일)", sn(t.cwew_gap, 1, "%p"))}
        ${kv(`${md(c.meta.cur_exp)} OI 비중`, pc(o.t0_share))}
        ${kv("풋/콜 OI", nm(o.pcr_oi))}
        ${kv("감마 A·B /거래대금", `${sn(o.gexA_adv)} · ${sn(o.gexB_adv)}`)}
        ${kv("감마 플립(A) 거리", sn(o.flip_gap))}
        ${kv("IV−실현변동성", sn(o.iv_rv, 1, "%p"))}
        ${kv("만기 후 상승 1·3·5일", `${pc(f.pu1)} ${pc(f.pu3)} ${pc(f.pu5)}`)}
        ${kv("만기 후 상승 10·20일", `${pc(f.pu10)} ${pc(f.pu20)} <small>n=${f.n_q}</small>`)}
        ${kv("예상 위험도", esc(f.risk || "—"))}
        ${kv("통계적 신뢰도", esc(f.conf || "—"))}
        ${kv("사이트 '앞설 테마' 기존→수정", site)}
        ${kv("순위 A·B·D·H·O", ["A", "B", "D", "H", "O"].map(x => ok(rk[x]) ? x + rk[x] : x + "—").join(" "))}
      </div>
      <div class="ox-sub" style="margin-top:6px">유형 근거: ${esc((f.why || []).join(", ") || "—")} · 요인: ${esc((f.factors || []).join(", ") || "—")}</div>
      <div class="ox-ctl"><button class="chip" data-ox="chart:${esc(k)}:c1">① 만기 전후 그래프</button><button class="chip" data-ox="chart:${esc(k)}:c2">② 신고가·신저가</button><button class="chip" data-ox="dt:es:${esc(k)}">이벤트 스터디 표</button></div></div>`;
  }

  /* ══ 옵션 기반 테마 순위(기존 순위와 별개, 접힘) ══ */
  const OR = [["O", "옵션 수급 강세 테마"], ["E", "만기 이후 반등 가능성"], ["C", "상승 모멘텀 둔화 위험"], ["D", "옵션 만기 수급 민감도"], ["F", "만기 이후 추세 지속 가능성"]];
  function optRank(c) {
    const open = !!S.open.or;
    return `<details class="cr-box" data-oxd="or"${open ? " open" : ""}><summary>🧩 <b>옵션 기반 테마 순위</b><span class="sub">기존 테마 순위와 별개 · 기존 순위에 더하지 않음</span></summary>
      ${open ? orBody(c) : ""}</details>`;
  }
  function orBody(c) {
    const r = (c.rank || {})[S.or] || {};
    const nameOf = k => ((c.final || []).find(f => f.key === k) || {}).name || k;
    const optOf = k => ((c.themes || []).find(t => t.key === k) || {}).opt || {};
    let list;
    if (!(r.order || []).length) {
      list = `<div class="ox-note"><b>검증 통과 지표 없음 — 이 순위는 매기지 않았습니다.</b> 과거 월간·분기 만기에서 미래 수익과의 순위상관(IC)이 다중검정 보정(BH q&lt;0.10) 뒤에도 유의하고, 기대한 방향이며, 표본 앞·뒤 절반에서 부호가 같은 지표만 가중치를 받습니다.</div>` + valTable(r.validation);
    } else {
      const rows = r.order.map((k, i) => {
        const o = optOf(k);
        const ev = S.or === "O" ? `풋/콜 ${nm(o.pcr_oi)} · 감마A ${sn(o.gexA_adv)} · 플립 거리 ${sn(o.flip_gap)}`
          : S.or === "D" ? `만기 비중 ${pc(o.t0_share)} · 명목/거래대금 ${nm(o.notional_adv, 1)}배 · 감마A ${sn(o.gexA_adv)} · 벽 거리 ${pc(o.wall_gap, 1)}`
          : "";
        return `<tr data-ox="pick:${esc(k)}"><td>${i + 1}. ${esc(nameOf(k))}</td><td>${nm(r.score[k], 1)}</td><td class="ox-l">${ev}</td></tr>`;
      }).join("");
      list = `<div class="ox-tw"><table class="ox-t"><thead><tr><th>테마</th><th>점수(0~100)</th><th class="ox-l">근거 값</th></tr></thead><tbody>${rows}</tbody></table></div>` + (r.validation ? valTable(r.validation) : "");
    }
    return `<div class="ox-tabs">${OR.map(([k, l]) => `<button data-ox="or:${k}" class="${S.or === k ? "on" : ""}">${l}</button>`).join("")}</div>
      <div class="ox-sub"><b>${esc(r.title || "")}</b> · ${esc(r.kind || "")}${PRO() ? `<br>산식: ${esc(r.formula || "")}` : ""}</div>${PRO() ? "" : ez("옵션 계약 자료로 매긴 테마 순위예요. 과거 만기에서 실제 수익과 관계가 확인된 지표만 점수에 들어가요. 확인된 지표가 없으면 순위를 매기지 않아요.")}${list}
      <div class="ox-cap">옵션 자료는 ${esc((c.meta || {}).options_fetched_et || "")} 한 번의 스냅샷입니다. 딜러의 실제 포지션은 공개 OI로 알 수 없어 감마는 시나리오 A(딜러 콜 롱·풋 숏)·B(전부 숏)로만 추정합니다. 콜이 많다는 것은 상승 예측이 아닙니다.</div>`;
  }
  function valTable(v) {
    if (!v || !v.length) return "";
    return `<div class="ox-tw"><table class="ox-t"><thead><tr><th>지표</th><th>기대 방향</th><th>IC</th><th>t</th><th>q(BH)</th><th>앞·뒤 절반 IC</th><th>n(만기)</th><th>가중치</th></tr></thead><tbody>
      ${v.map(x => `<tr><td>${esc(x.name)}</td><td>${x.sign > 0 ? "+" : "−"}</td><td>${nm(x.ic, 3)}</td><td>${nm(x.t, 2)}</td><td>${qf(x.q)}</td><td>${x.half ? x.half.map(h => ok(h) ? h.toFixed(3) : "—").join(" / ") : "—"}</td><td>${x.n || "—"}</td><td>${x.used ? nm(x.weight, 2) : `<span class="ox-na">제외</span>`}</td></tr>`).join("")}
      </tbody></table></div>`;
  }

  /* ══ 테마 종합표(최종 결과표) — 정렬·검색·유형 필터 ══ */
  const COLS = [
    ["name", "테마", f => `<b>${esc(f.name)}</b>`, f => f.name],
    ["type", "유형", f => `<span class="ox-ty ${tyCls(f.type)}">${esc(tyShort(f.type))}</span>`, f => TYPES.indexOf(f.type)],
    ["site", "사이트 기존→수정", f => f.site_cat ? `${ok(f.site_rank_before) ? f.site_rank_before : "—"}→${ok(f.site_rank_after) ? f.site_rank_after : "—"}` : `<span class="ox-na">해당 없음</span>`, f => ok(f.site_rank_after) ? f.site_rank_after : null],
    ["A", "주도 순위(A)", f => ok((f.rank || {}).A) ? f.rank.A : NAs(), f => (f.rank || {}).A],
    ["top", "대표 종목", f => esc((f.top || []).join(" ") || String(f.src || "").replace(/^ETF:/, "") || "—"), f => (f.top || [])[0] || f.src],
    ["r5", "5일", f => sg(f.r5), f => f.r5], ["r20", "20일", f => sg(f.r20), f => f.r20], ["r60", "60일", f => sg(f.r60), f => f.r60],
    ["nh20", "신고가 20일", f => pc(f.nh20), f => f.nh20], ["nh252", "신고가 52주", f => pc(f.nh252), f => f.nh252],
    ["nl20", "신저가 20일", f => pc(f.nl20), f => f.nl20], ["nl252", "신저가 52주", f => pc(f.nl252), f => f.nl252],
    ["up1", "상승 종목", f => pc(f.up1), f => f.up1], ["decel", "상승 둔화율", f => dc(f.decel), f => f.decel],
    ["t0", "만기 OI 비중", f => pc(f.t0_share), f => f.t0_share], ["gA", "감마 A", f => sn(f.gexA_adv), f => f.gexA_adv], ["gB", "감마 B", f => sn(f.gexB_adv), f => f.gexB_adv],
    ["pu3", "만기 후 3일↑", f => pc(f.pu3), f => f.pu3], ["pu5", "5일↑", f => pc(f.pu5), f => f.pu5], ["pu10", "10일↑", f => pc(f.pu10), f => f.pu10],
    ["risk", "위험도", f => esc(f.risk || "—"), f => ({ "낮음": 0, "중간": 1, "높음": 2 })[f.risk]],
    ["conf", "신뢰도", f => esc(f.conf || "—"), f => f.n_q],
    ["fac", "주요 상승·하락 요인", f => { const t = (f.factors || []).join(", ") || (f.why || []).join(", "); return `<span class="ox-fac" title="${esc(t)}">${esc(t || "—")}</span>`; }, f => (f.factors || []).length]
  ];
  function finalTable(c) {
    const open = !!S.open.fin;
    return `<details class="cr-box" data-oxd="fin"${open ? " open" : ""}><summary>📋 <b>테마 종합표</b><span class="sub">미국 ${(c.final || []).length}개 테마 전체 · 정렬·검색·유형 필터 · 테마를 누르면 상세</span></summary>
      ${open ? `<div class="ox-ctl"><input type="search" placeholder="테마·종목 검색 (예: 반도체, NVDA)" value="${esc(S.q)}" data-oxq="1" aria-label="테마 검색">
        <select data-oxsel="type" aria-label="유형 필터"><option value="">유형 전체</option>${TYPES.map(t => `<option value="${esc(t)}"${S.type === t ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></div>
        <div id="oxTbl">${tableHtml(c)}</div>
        <div class="ox-cap">수익률·비율은 ${esc((c.meta || {}).price_asof || "")} 종가 기준 · 감마 A/B = 딜러 시나리오별 1% 움직임당 달러 감마 ÷ 20일 거래대금(%) · 만기 후 상승 = 과거 분기 만기(${esc((c.meta || {}).period_ext || "")}) 뒤 그 기간 수익이 플러스였던 비율 · 신뢰도는 표본 수 기준(50+ 사용 가능 / 30~50 방향만 / 15~30 참고 / 15 미만 신뢰 불가) · 사이트 기존→수정 = 화면 '앞설 테마' 순위(국내 상장 ETF 포함 → 제외)</div>` : ""}</details>`;
  }
  function tableHtml(c) {
    const q = S.q.trim().toLowerCase();
    let rows = (c.final || []).filter(f => (!S.type || f.type === S.type) && (!q || (f.name + " " + f.key + " " + (f.top || []).join(" ") + " " +
      (((c.themes || []).find(t => t.key === f.key) || {}).members || []).join(" ")).toLowerCase().includes(q)));
    const col = COLS.find(x => x[0] === S.sort) || COLS[3];
    rows.sort((a, b) => {
      const va = col[3](a), vb = col[3](b);
      const na = va == null || (typeof va === "number" && !isFinite(va)), nb = vb == null || (typeof vb === "number" && !isFinite(vb));
      if (na !== nb) return na ? 1 : -1;                       // 데이터 없는 행은 정렬 방향과 무관하게 맨 뒤
      if (na) return 0;
      return (typeof va === "string" ? va.localeCompare(vb, "ko") : va - vb) * S.dir;
    });
    if (!rows.length) return `<div class="ox-note">조건에 맞는 테마가 없습니다.</div>`;
    return `<div class="ox-tw"><table class="ox-t ox-fin"><thead><tr>${COLS.map(([k, l]) => `<th><button data-ox="sort:${k}" title="${esc(l)} 기준 정렬">${esc(l)}${S.sort === k ? (S.dir > 0 ? " ▲" : " ▼") : ""}</button></th>`).join("")}</tr></thead>
      <tbody>${rows.map(f => `<tr data-ox="pick:${esc(f.key)}" class="${S.sel === f.key ? "on" : ""}">${COLS.map(x => `<td>${x[2](f)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }

  /* ══ 자세히 보기(상세 분석 메뉴) ══ */
  const DT = [["es", "④ 이벤트 스터디·히트맵"], ["hyp", "가설 ①~⑨"], ["reg", "⑭ 설명력·예측력"], ["rank", "순위 A~I 전체"], ["oi", "⑥ 행사가별 OI"],
    ["gex", "⑦ 감마 노출"], ["q5", "⑤ 분위수 수익"], ["sc", "⑧ 산점도"], ["hz", "⑨ 기간별 상승 비율(과거)"], ["rot", "⑩ 순위 변화"], ["quad", "⑪ 4분면"],
    ["div", "⑫ 다이버전스"], ["dec", "⑬ 12월 만기 분포"], ["house", "주택·NAIL"], ["adr", "ADR·신규 테마"], ["audit", "사이트 순위 검증"], ["lim", "출처·한계"]];
  /* 자세히 보기 — 항목마다 한두 문장 쉬운 해석(그래프·표를 읽는 법). 전문가 보기에서만 열리지만 같이 보여 준다. */
  const EZ_DT = {
    es: "만기일을 D로 놓고 그 앞뒤 며칠 동안의 평균 수익을 모은 거예요. 칸 색이 진할수록 평균이 0에서 멀어요 — 표본이 적은 칸은 우연일 수 있어요.",
    hyp: "'만기 앞뒤로 무슨 일이 생긴다'는 가설을 하나씩 시험한 결과예요. 여러 개를 한꺼번에 시험해서 우연히 맞는 것을 걸러낸(보정한) 뒤의 판정을 보세요.",
    reg: "만기 뒤 오르내림을 가격 지표로 얼마나 가려냈는지(AUC)예요. 0.5면 동전 던지기, 1에 가까울수록 잘 가려낸 거예요. 옵션 지표는 과거 이력이 없어 아직 못 쟀어요.",
    rank: "여러 기준으로 매긴 테마 순위 전체예요. 설명용 순위는 지금 상태를 줄 세운 것이고, 예측용 순위는 과거 검증을 통과한 지표만 써요(통과한 지표가 없으면 비어 있어요).",
    oi: "행사가별로 남아 있는 옵션 계약(미결제약정)이에요. 막대가 높은 가격대에 계약이 몰려 있어요 — 그 가격이 꼭 지지선·저항선이 된다는 검증은 없어요.",
    gex: "주가가 1% 움직일 때 딜러가 사고팔아야 하는 양을 추정한 감마예요. 딜러 포지션은 공개되지 않아 가정에 따라 값이 달라져요.",
    q5: "만기 전 지표(만기 전 20일 초과수익·RSI·신고가율 변화 등) 크기로 5묶음을 나눠, 묶음별 만기 뒤 평균 초과수익과 상승 비율을 비교한 거예요. 계단처럼 고르게 오르내려야 관계가 있다고 볼 수 있어요.",
    sc: "점 하나가 '테마 하나의 만기 한 번'이에요. 오른쪽 위로 모여 있으면 두 값이 같이 움직인 거예요 — 같이 움직인다고 원인은 아니에요.",
    hz: "만기일 종가보다 며칠 뒤 종가가 높았던 비율이에요. 보통 날의 비율(기준선)과 붙어 있으면 '만기 뒤라서' 오른다는 근거가 없어요.",
    rot: "현재 시장 주도 순위를 5거래일마다 다시 계산해 칸으로 늘어놓은 거예요. 칸이 진할수록 상위권이에요.",
    quad: "두 점수(0~100)로 테마를 네 칸에 나눠 본 거예요. 오른쪽 위가 두 점수 모두 높은 테마예요 — 지금 상태 설명이지 예측이 아니에요.",
    div: "주가와 지표가 서로 다른 방향으로 간 구간이에요. 이것이 만기 뒤 수익을 예측하는지는 '가설' 항목에서 따로 검정해요.",
    dec: "눈금 하나가 한 해의 12월 만기예요. 10번 안팎뿐이라 평균은 우연에 크게 흔들려요 — 양쪽 끝(크게 오르거나 내린 해)도 같이 보세요.",
    house: "주택 관련 테마와 3배 레버리지 ETF(NAIL)의 만기 전후 흐름이에요. 레버리지 ETF는 오래 들고 있으면 지수 3배와 크게 달라질 수 있어요.",
    adr: "해외 본사 종목(ADR)을 넣었을 때와 뺐을 때 테마 성적·순위가 달라지는지, 그리고 미국 산업 ETF 중 새로 강해진 테마 후보예요.",
    audit: "이 사이트의 기존 테마 순위가 만기 전후에도 잘 맞았는지 점검한 결과예요.",
    lim: "자료 출처와 한계예요. 무료 지연 자료라 실시간 값과 다를 수 있어요."
  };
  function more(c) {
    const open = !!S.open.more;
    let v = "";
    if (open) {
      const f = { es: vES, hyp: vHyp, reg: vReg, rank: vRank, oi: vOI, gex: vGEX, q5: vQ5, sc: vSC, hz: vHZ, rot: vRot, quad: vQuad, div: vDiv,
        dec: vDec, house: vHouse, adr: vADR, audit: vAudit, lim: vLim }[S.dt] || vES;
      try { v = f(c); } catch (e) { v = `<div class="ox-note">이 항목을 그리지 못했습니다(${esc(e.message)}).</div>`; }
      v += ez(EZ_DT[S.dt] || "");
    }
    return `<details class="cr-box" data-oxd="more"${open ? " open" : ""}><summary>🔬 <b>자세히 보기</b><span class="sub">이벤트 스터디·가설 검정·회귀·옵션 상세·주택(NAIL) — 항목을 고르면 그 표·그래프만 열립니다</span></summary>
      ${open ? `<div class="ox-tabs">${DT.map(([k, l]) => `<button data-ox="dt:${k}" class="${S.dt === k ? "on" : ""}">${l}</button>`).join("")}</div><div class="ox-view">${v}</div>` : ""}</details>`;
  }
  /* 표 하나를 볼 테마 고르기 단추(2026-12-16 G — 드롭다운 대신). 표는 테마 하나씩이라 한 개만 켠다 · 기본 = 종합 순위 A의 TOP5 + 지수 3 · '전체'로 나머지. */
  function esPick(c, cur) {
    const RA = (c.rank && c.rank.A && c.rank.A.order) || [], fk = (c.final || []).map(f => f.key);
    const order = RA.filter(k => fk.includes(k)).concat(fk.filter(k => !RA.includes(k)));
    const nm = k => k[0] === "@" ? k.slice(1) + "(지수)" : ((c.final || []).find(f => f.key === k) || {}).name || k;
    let show = S.esAll ? order.slice() : order.slice(0, 5);
    if (cur && cur[0] !== "@" && !show.includes(cur)) show.push(cur);
    show = show.concat(["@SPY", "@QQQ", "@IWM"]);
    return `<div class="ox-ctl ox-pickrow" role="group" aria-label="표에 보일 테마(하나)"><span class="ox-sub">표에 보일 테마</span>${show.map(k => `<button type="button" class="chip${k === cur ? " on" : ""}" aria-pressed="${k === cur}" data-ox="es:${esc(k)}">${esc(nm(k))}</button>`).join("")}
      <button type="button" class="chip" data-ox="esall:1">${S.esAll ? "TOP5만 ▲" : `전체 ${order.length}개 ▼`}</button></div>`;
  }
  const themeOpts = (c, cur, extra) => (extra || []).concat((c.final || []).map(f => [f.key, f.name])).map(([k, n]) => `<option value="${esc(k)}"${k === cur ? " selected" : ""}>${esc(n)}</option>`).join("");

  /* ④ 이벤트 스터디 — 구간별 평균·중앙값·상승확률·초과·MDD·표준편차·95% CI·n, 분기 vs 월간/금요일/일반일 검정 */
  function vES(c) {
    const e = need("es");
    if (!e) return waiting("es");
    const F = e.es_fields, ix = f => F.indexOf(f), k = S.es, per = S.per;
    const blk = ((e.es || {})[k] || {})[per];
    const ctl = `${esPick(c, k)}<div class="ox-ctl">
      <button class="chip ${per === "ext" ? "on" : ""}" data-ox="per:ext">확장 ${esc(c.meta.period_ext)}</button><button class="chip ${per === "main" ? "on" : ""}" data-ox="per:main">기본 ${esc(c.meta.period_main)}</button>
      <button class="chip ${S.heat === "ex" ? "on" : ""}" data-ox="heat:ex">히트맵: 초과</button><button class="chip ${S.heat === "mean" ? "on" : ""}" data-ox="heat:mean">히트맵: 수익</button></div>`;
    if (!blk) return ctl + NA();
    const g = (ty, wi, f) => { const a = (blk[ty] || [])[wi]; return a ? a[ix(f)] : null; };
    const T = {};
    (e.tests || []).forEach(t => { if (t[0] === k && t[1] === per) T[t[2] + "|" + t[3]] = t; });
    const TF = e.test_fields, tq = (w, vs) => { const t = T[w + "|" + vs]; return t ? t[TF.indexOf("q")] : null; }, td = (w, vs) => { const t = T[w + "|" + vs]; return t ? t[TF.indexOf("diff")] : null; };
    const rows = e.wins.map((w, wi) => `<tr><td>${esc(wlab(w))}</td><td>${sg(g("Q", wi, "mean"), 2)} <small class="ox-na">[${ok(g("Q", wi, "lo")) ? g("Q", wi, "lo").toFixed(2) : "—"}, ${ok(g("Q", wi, "hi")) ? g("Q", wi, "hi").toFixed(2) : "—"}]</small></td>
      <td>${sg(g("Q", wi, "med"), 2)}</td><td>${pc(g("Q", wi, "up"))}</td><td>${k[0] === "@" ? "—" : sg(g("Q", wi, "ex"), 2, "%p")}</td><td>${sg(g("Q", wi, "mdd"), 1)}</td><td>${pc(g("Q", wi, "sd"), 2)}</td><td>${g("Q", wi, "n") || "—"}</td>
      <td>${sg(g("M", wi, "mean"), 2)}</td><td>${sg(g("F", wi, "mean"), 2)}</td><td>${sg(g("N", wi, "mean"), 2)}</td>
      <td>${sg(td(w, "N"), 2, "%p")} <small class="${ok(tq(w, "N")) && tq(w, "N") < 0.1 ? "ox-sig" : "ox-na"}">q=${qf(tq(w, "N"))}</small></td></tr>`).join("");
    const tbl = `<div class="ox-tw"><table class="ox-t"><thead><tr><th>구간</th><th>분기 만기 평균 [95% CI]</th><th>중앙값</th><th>상승%</th><th>SPY 초과</th><th>구간 MDD</th><th>표준편차</th><th>n</th><th>월간 만기</th><th>일반 금요일</th><th>일반 거래일</th><th>분기−일반 (BH q)</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="ox-cap">구간: D−k = 만기 전 k거래일(D−k−1 종가→D−1 종가) · D = 만기일 당일 · D+k = 만기일 종가→k거래일 뒤 종가 · 단위 % · 겹치는 구간은 유효 표본으로 CI를 넓혔습니다 · q = 같은 묶음 안 BH 다중검정 보정값(0.10 미만이면 <span class="ox-sig">굵게</span>) · 기준일 ${esc(c.meta.price_asof)}</div>`;
    return ctl + tbl + heat(c, e);
  }
  function heat(c, e) {
    const F = e.es_fields, ix = F.indexOf(S.heat === "ex" ? "ex" : "mean"), per = S.per;
    const keys = (c.final || []).map(f => f.key);
    const vals = [];
    keys.forEach(k => { const q = (((e.es || {})[k] || {})[per] || {}).Q || []; q.forEach(a => { if (a && ok(a[ix])) vals.push(Math.abs(a[ix])); }); });
    vals.sort((a, b) => a - b);
    const cap = vals.length ? vals[Math.floor(vals.length * 0.95)] || 1 : 1;
    const sig = {};
    (e.tests || []).forEach(t => { if (t[1] === per && t[3] === "N" && ok(t[7]) && t[7] < 0.1) sig[t[0] + "|" + t[2]] = 1; });
    const cell = (k, wi, w) => {
      const a = ((((e.es || {})[k] || {})[per] || {}).Q || [])[wi];
      const v = a ? a[ix] : null;
      if (!ok(v)) return `<td class="ox-na">·</td>`;
      const al = Math.min(1, Math.abs(v) / cap) * 0.55;
      const bg = v > 0 ? `rgba(229,72,77,${al.toFixed(2)})` : `rgba(47,111,237,${al.toFixed(2)})`;
      return `<td style="background:${bg}" title="${esc(((c.final.find(f => f.key === k) || {}).name || k) + " " + wlab(w) + " " + v.toFixed(2) + "%")}">${v.toFixed(1)}${sig[k + "|" + w] ? "●" : ""}</td>`;
    };
    return `<div class="ox-h4">④ 테마 × 구간 히트맵 — 분기 만기 평균 ${S.heat === "ex" ? "SPY 초과수익(%p)" : "수익(%)"}</div>
      <div class="ox-tw"><table class="ox-t ox-heat"><thead><tr><th>테마</th>${e.wins.map(w => `<th>${esc(wlab(w))}</th>`).join("")}</tr></thead>
      <tbody>${keys.map(k => `<tr data-ox="es:${esc(k)}"><td>${esc((c.final.find(f => f.key === k) || {}).name || k)}</td>${e.wins.map((w, wi) => cell(k, wi, w)).join("")}</tr>`).join("")}</tbody></table></div>
      <div class="ox-cap">빨강 = 플러스, 파랑 = 마이너스(진하기는 상위 95% 값 기준) · ● = 일반 거래일과의 차이가 BH 보정 후 q&lt;0.10 · 기간 ${esc(per === "ext" ? c.meta.period_ext : c.meta.period_main)} · 테마별 n은 이력 시작에 따라 다릅니다(행을 누르면 위 표가 그 테마로 바뀝니다)</div>`;
  }

  /* 가설 ①~⑨ — 사건(만기일) 단위 부트스트랩 차이·IC·BH 보정 */
  function vHyp(c) {
    const H = c.hyp || {};
    const verdict = x => !x ? NA("산출 불가") : (ok(x.q) && x.q < 0.1 && ok(x.lo) && ok(x.hi) && (x.lo > 0 || x.hi < 0)) ? `<b class="ox-sig">지지(보정 후 유의)</b>` : `<span class="ox-na">근거 부족</span>`;
    const dr = (lab, x, u) => x ? `<tr><td class="ox-l">${lab}</td><td>${x.n1}/${x.n0}</td><td>${sg(x.m1, 2, u)} vs ${sg(x.m0, 2, u)}</td><td>${sg(x.diff, 2, "%p")} <small class="ox-na">[${ok(x.lo) ? x.lo.toFixed(2) : "—"}, ${ok(x.hi) ? x.hi.toFixed(2) : "—"}]</small></td><td>${pc(x.up1, 0)} vs ${pc(x.up0, 0)}</td><td>${qf(x.p)}</td><td>${qf(x.q)}</td><td>${verdict(x)}</td></tr>`
      : `<tr><td class="ox-l">${lab}</td><td colspan="7">${NA("산출 불가")}</td></tr>`;
    const h1 = H.h1 || {}, ic = h1.ic5;
    const tb = `<div class="ox-tw"><table class="ox-t"><thead><tr><th class="ox-l">가설·검정(분기 만기, 해당 테마 vs 나머지)</th><th>n(해당/나머지)</th><th>만기 후 평균</th><th>차이 [95% 부트스트랩]</th><th>상승 비율</th><th>p</th><th>q(BH)</th><th>판정</th></tr></thead><tbody>
      ${dr("① 만기 전 강세(20일 초과 상위 1/3) → 만기 후 5일 초과", h1.top5, "%p")}${dr("① 〃 → 10일 초과", h1.top10, "%p")}${dr("① 〃 → 20일 초과", h1.top20, "%p")}
      ${dr("② 과열(RSI≥70 또는 20일 z≥2) → 만기 후 5일 초과", (H.h2 || {}).over5, "%p")}${dr("② 〃 → 10일 초과", (H.h2 || {}).over10, "%p")}${dr("② 〃 → 20일 초과", (H.h2 || {}).over20, "%p")}
      ${dr("③ 만기 전 약세(하위 1/3) → 만기 후 5일 수익", (H.h3 || {}).bot5)}${dr("③ 〃 → 10일 수익", (H.h3 || {}).bot10)}${dr("③ 〃 → 20일 수익", (H.h3 || {}).bot20)}
      <tr><td class="ox-l">④ 옵션 만기 집중도 ↑ → 만기 전후 변동성·반전 ↑</td><td colspan="7">${NA("검증 불가 — 과거 옵션 OI 이력이 무료 출처에 없음(현재 스냅샷만)")}</td></tr>
      ${dr("⑤ 가격↑·신고가율↓(부정 다이버전스) → 만기 후 5일 초과", (H.h5 || {}).neg5, "%p")}${dr("⑤ 〃 → 10일 초과", (H.h5 || {}).neg10, "%p")}
      ${dr("⑥ 가격↓·신저가율↓(긍정 다이버전스) → 만기 후 5일 수익", (H.h6 || {}).pos5)}${dr("⑥ 〃 → 10일 수익", (H.h6 || {}).pos10)}
      <tr><td class="ox-l">⑦ 감마 노출·옵션 집중 가격대 → 만기일 움직임</td><td colspan="7">${NA("검증 불가 — 과거 감마·OI 이력 없음")}</td></tr>
      </tbody></table></div>`;
    const icl = ["ic3", "ic5", "ic10", "ic20"].map(x => h1[x] ? `${x.slice(2)}일 IC ${h1[x].ic.toFixed(3)} (q=${qf(h1[x].q)}, 앞·뒤 ${h1[x].half ? h1[x].half.map(v => ok(v) ? v.toFixed(3) : "—").join("/") : "—"})` : "").filter(Boolean).join(" · ");
    const h8 = H.h8 || {};
    const h8r = Object.keys(h8).map(nmk => `<tr><td>${esc(nmk)}</td>${[1, 3, 5, 10, 20].map(kk => { const x = (h8[nmk] || []).find(z => z.k === kk); if (!x) return `<td>${NAs()}</td>`; const v = ok(x.diff) ? x.diff : x.mean;
      const sigx = ok(x.lo) && ok(x.hi) && (x.lo > 0 || x.hi < 0); return `<td>${sg(v, 2, "%p")} <small class="${sigx ? "ox-sig" : "ox-na"}">[${ok(x.lo) ? x.lo.toFixed(2) : "—"}, ${ok(x.hi) ? x.hi.toFixed(2) : "—"}]</small></td>`; }).join("")}</tr>`).join("");
    const h9 = H.h9 || {};
    const h9r = Object.keys(h9).map(nmk => `<tr><td>${esc(nmk)}</td>${["3", "6", "9", "12"].map(mm => { const x = ((h9[nmk] || {}).by || {})[mm] || {}; return `<td>${sg(x.mean, 2)} <small class="ox-na">${ok(x.up) ? x.up.toFixed(0) + "%↑" : ""} n=${x.n || 0}</small></td>`; }).join("")}<td>${qf((h9[nmk] || {}).kw_p)}</td></tr>`).join("");
    return tb + `<div class="ox-cap">해당/나머지 = (테마×만기) 표본 수 · 차이 CI는 만기일 단위로 다시 뽑는 부트스트랩(같은 날 테마끼리 묶임) · q는 가설 ①②③⑤⑥ 전체에 대한 BH 보정 · ① 순위상관: ${esc(icl)}</div>
      <div class="ox-h4">⑧ 만기 효과는 며칠 가나 — 분기 만기 후 k일 평균 − 일반 거래일 k일 평균</div>
      <div class="ox-tw"><table class="ox-t"><thead><tr><th>대상</th><th>1일</th><th>3일</th><th>5일</th><th>10일</th><th>20일</th></tr></thead><tbody>${h8r}</tbody></table></div>
      <div class="ox-cap">[95% CI]가 0을 포함하면 일반 거래일과 구별되지 않습니다 · 테마평균(초과) 행은 만기별 테마 평균 SPY 초과수익(부트스트랩 CI)</div>
      <div class="ox-h4">⑨ 3·6·9·12월 차이 — 만기 후 5거래일 평균</div>
      <div class="ox-tw"><table class="ox-t"><thead><tr><th>대상</th><th>3월</th><th>6월</th><th>9월</th><th>12월</th><th>크루스칼-월리스 p</th></tr></thead><tbody>${h9r}</tbody></table></div>
      <div class="ox-cap">달마다 표본 약 10회라 차이를 판별하기 어렵습니다 · 12월 분기 만기는 대개 FOMC 주간과 겹칩니다 · 기간 ${esc(c.meta.period_ext)}</div>`;
  }

  /* ⑭ 옵션·가격 변수의 설명력(IC)·예측력(표본외 AUC) + 회귀(OLS·로지스틱·패널 FE) + 워크포워드 */
  function vReg(c) {
    const d = need("det");
    if (!d) return waiting("det");
    const fi = (d.fi || []).slice();
    const bars = fi.map(x => {
      if (x.na) return `<div class="ox-fir"><span>${esc(x.f)}</span><span>${NA(x.na)}</span></div>`;
      const a = x.oos_auc, lo = x.oos_lo, hi = x.oos_hi;
      const P = v => ((Math.max(0.3, Math.min(0.7, v)) - 0.3) / 0.4 * 100).toFixed(1);
      return `<div class="ox-fir"><span>${esc(x.f)}</span><span class="ox-c3a"><i class="ox-mid"></i>${ok(a) ? `<i class="ox-ci" style="left:${P(lo)}%;width:${(P(hi) - P(lo)).toFixed(1)}%"></i><i class="ox-dot" style="left:${P(a)}%"></i><em class="num">${a.toFixed(3)}</em>` : `<em>${NAs()}</em>`}</span><span class="num">${ok(x.ic) ? x.ic.toFixed(3) : "—"} <small class="${ok(x.ic_q) && x.ic_q < 0.1 ? "ox-sig" : "ox-na"}">q=${qf(x.ic_q)}</small></span></div>`;
    }).join("");
    const reg = d.reg || {};
    const rt = (nmk, r, lab) => !r ? "" : r.err ? `<div class="ox-note">${esc(lab)}: 산출 실패(${esc(r.err)})</div>` :
      `<div class="ox-h4">${esc(lab)} — n=${r.n}${ok(r.r2) ? ` · R²=${r.r2.toFixed(3)}` : ""}${ok(r.pr2) ? ` · 의사 R²=${r.pr2.toFixed(3)}` : ""}</div>
       <div class="ox-tw"><table class="ox-t"><thead><tr><th>변수(표준화)</th><th>계수</th><th>p(만기일 군집)</th><th>q(BH)</th></tr></thead><tbody>
       ${Object.keys(r.coef || {}).map(k => { const v = r.coef[k]; return `<tr><td>${esc(k)}</td><td>${nm(v[0], 3)}</td><td>${qf(v[1])}</td><td class="${ok(v[2]) && v[2] < 0.1 ? "ox-sig" : ""}">${qf(v[2])}</td></tr>`; }).join("")}</tbody></table></div>`;
    const wf = c.wf || {};
    const wft = Object.keys(wf).map(k => { const w = wf[k]; return `<tr><td class="ox-l">${esc(w.label || k)}</td><td>${w.n || "—"} / ${w.n_ev || "—"}</td><td>${nm(w.auc, 3)} <small class="ox-na">[${ok(w.auc_lo) ? w.auc_lo.toFixed(3) : "—"}, ${ok(w.auc_hi) ? w.auc_hi.toFixed(3) : "—"}]</small></td><td>${pc(w.base, 1)}</td><td>${nm(w.brier, 4)} vs ${nm(w.brier0, 4)}</td><td>${sg(w.spread, 2, "%p")}</td></tr>`; }).join("");
    return `<div class="ox-h4">⑭ 변수별 설명력(순위상관 IC)·예측력(표본외 AUC) — 분기+월간 만기 패널, 만기 후 5일</div>
      <div class="ox-fih"><span>변수</span><span>표본외 AUC (0.3~0.7, ┊=0.5 무작위)</span><span>IC (BH q)</span></div>${bars}
      <div class="ox-cap">AUC 0.5 = 동전 던지기 · 선은 만기일 단위 부트스트랩 95% 구간 · 옵션 변수(OI 집중·감마·PCR·IV)는 과거 이력이 없어 산출 불가로 남깁니다(임의 생성 금지) · 기준일 ${esc(c.meta.price_asof)}</div>
      <div class="ox-h4">워크포워드(과거로만 학습 → 다음 만기 예측)</div>
      <div class="ox-tw"><table class="ox-t"><thead><tr><th class="ox-l">대상</th><th>n / 만기 수</th><th>AUC [95%]</th><th>기준 상승률</th><th>브라이어(모형 vs 기준)</th><th>상위−하위 1/3 수익차</th></tr></thead><tbody>${wft}</tbody></table></div>
      <div class="ox-cap">브라이어 점수가 기준보다 크면 단순 평균보다 못한 예측입니다 · 통제 변수: VIX·10년물 20일 변화·달러지수 20일 변화·SPY 60일 추세·FOMC·12월</div>
      ${rt("ols", reg.ols, "OLS: 만기 후 5일 SPY 초과수익(%)")}${rt("logit", reg.logit, "로지스틱: 만기 후 5일 상승 여부")}${rt("fe", reg.panel_fe, "패널 고정효과(테마·만기일): 만기 후 5일 초과")}`;
  }

  /* 순위 A~I(+O) — 전체 테마, 산식·종류·검증 공개 */
  function vRank(c) {
    const R = c.rank || {}, nameOf = k => ((c.final || []).find(f => f.key === k) || {}).name || k;
    return ["A", "B", "C", "D", "E", "F", "G", "H", "I", "O"].filter(x => R[x]).map(x => {
      const r = R[x], ord = r.order || [];
      return `<div class="ox-rk"><div class="ox-h4">${x}. ${esc(r.title)} <span class="ox-sub">${esc(r.kind)}</span></div><div class="ox-sub">산식: ${esc(r.formula)}</div>
        ${ord.length ? `<div class="ox-rkl">${ord.map((k, i) => `<button data-ox="pick:${esc(k)}">${i + 1}. ${esc(nameOf(k))} <small class="num">${ok(r.score[k]) ? r.score[k].toFixed(0) : ""}</small></button>`).join("")}</div>`
          : `<div class="ox-note">순위 없음 — ${esc(r.kind)}</div>`}${r.validation ? `<details class="ox-val"><summary>검증표</summary>${valTable(r.validation)}</details>` : ""}</div>`;
    }).join("") + `<div class="ox-cap">설명용 순위(A·B·D·H·O)는 현재 상태를 백분위로 묶은 것이고 미래 수익 예측이 아닙니다 · 예측 순위(C·E·F·G·I)는 과거 검증을 통과한 지표만 |IC| 가중치로 씁니다(임의 가중치 없음) · 출처: 야후 파이낸스 일봉·옵션 체인 · 기준일 ${esc(c.meta.price_asof)}</div>`;
  }

  /* 옵션 화면 공통: 티커 고르기 */
  function optPick(c, o) {
    const tks = Object.keys(o.tickers || {});
    const lead = ["SPY", "QQQ", "IWM"].filter(t => tks.includes(t));
    const rest = tks.filter(t => !lead.includes(t)).sort();
    if (!tks.includes(S.otk)) S.otk = lead[0] || rest[0];
    return `<div class="ox-ctl"><select data-oxsel="otk">${lead.concat(rest).map(t => `<option${t === S.otk ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>
      <span class="ox-sub">테마 대표 ETF·대표주 ${tks.length}개 · ${esc(o.meta && o.meta.options_fetched_et || "")} 지연 스냅샷</span></div>`;
  }
  /* ⑥ 행사가별 콜·풋 OI(이번 만기) */
  function vOI(c) {
    const o = need("opt");
    if (!o) return waiting("opt");
    const head = optPick(c, o), x = (o.tickers || {})[S.otk];
    if (!x || !(x.strikes || []).length) return head + NA("이번 만기 행사가 자료 없음");
    const ks = x.strikes, mx = Math.max(1, ...ks.map(r => Math.max(r[1], r[2])));
    const n = ks.length, W = 360, rowH = Math.max(7, Math.min(12, 300 / n)), H = 18 + n * rowH, mid = W / 2, half = W / 2 - 46;
    const S0 = x.spot;
    let g = `<text x="${mid - 6}" y="11" text-anchor="end">← 풋 OI</text><text x="${mid + 6}" y="11">콜 OI →</text>`;
    ks.forEach((r, i) => {
      const y = 16 + i * rowH, wc = r[1] / mx * half, wp = r[2] / mx * half;
      const near = i < n - 1 && S0 >= ks[i][0] && S0 < ks[i + 1][0];
      g += `<rect x="${(mid - wp).toFixed(1)}" y="${y}" width="${wp.toFixed(1)}" height="${(rowH - 1.5).toFixed(1)}" class="ox-bd" rx="1"><title>${esc("행사가 " + r[0] + " 풋 OI " + r[2].toLocaleString())}</title></rect>
        <rect x="${mid}" y="${y}" width="${wc.toFixed(1)}" height="${(rowH - 1.5).toFixed(1)}" class="ox-bu" rx="1"><title>${esc("행사가 " + r[0] + " 콜 OI " + r[1].toLocaleString())}</title></rect>`;
      if (i % Math.ceil(n / 12) === 0 || near) g += `<text x="${W - 2}" y="${y + rowH - 2}" text-anchor="end">${r[0]}</text>`;
      if (near) g += `<line x1="0" x2="${W - 40}" y1="${y + rowH}" y2="${y + rowH}" class="ox-dline"/><text x="2" y="${y + rowH - 2}" class="ox-lbl">현재가 ${S0}</text>`;
    });
    const kv = (a, b) => `<div><span>${a}</span><span>${b}</span></div>`;
    return head + `<div class="ox-lg"><span><i class="ox-sw bu"></i>콜 미결제약정</span><span><i class="ox-sw bd"></i>풋 미결제약정</span></div>
      <svg viewBox="0 0 ${W} ${H}" class="ox-svg" role="img" aria-label="행사가별 OI">${g}</svg>
      <div class="ox-kv">${kv("만기", esc(x.exp_target || "—"))}${kv("이번 만기 풋/콜 OI", nm(x.t0_pcr_oi))}${kv("콜 벽(최대 콜 OI)", ok(x.call_wall) ? `${x.call_wall} (${sn(x.call_wall_gap)})` : NAs())}
        ${kv("풋 벽(최대 풋 OI)", ok(x.put_wall) ? `${x.put_wall} (${sn(x.put_wall_gap)})` : NAs())}${kv("맥스 페인(보조 지표)", ok(x.max_pain) ? `${x.max_pain} (${sn(x.max_pain_gap)})` : NAs())}
        ${kv("이번 만기 비중", pc(x.t0_share))}${kv("다음 만기", `${esc(x.next_exp || "—")} OI ${ok(x.next_oi) ? x.next_oi.toLocaleString() : "—"}`)}
        ${kv("롤오버(다음 만기 OI 변화)", x.roll ? sn(x.roll.next_chg) + " (" + esc(x.roll.since || "") + "부터)" : NA("기록 쌓는 중"))}</div>
      <div class="ox-cap">단위: 계약 수(1계약 = 100주) · 행사가 ±25% 범위 · OI = 직전 거래일 OCC 집계(장중 갱신 안 됨) · 맥스 페인은 '그 가격으로 끌려간다'는 근거가 약해 보조로만 표시 · 콜 OI가 많다고 상승을 뜻하지 않습니다(매수·매도 주체 구분 불가)</div>`;
  }
  /* ⑦ 감마 노출 프로필(가격 ±20%) — 딜러 시나리오 A·B·D */
  function vGEX(c) {
    const o = need("opt");
    if (!o) return waiting("opt");
    const head = optPick(c, o), x = (o.tickers || {})[S.otk];
    if (!x) return head + NA();
    if (!x.prof) return head + `<div class="ox-note">${esc(S.otk)}: 옵션 가격으로 IV를 역산할 수 있는 만기의 OI가 30% 미만이라 감마는 산출 불가입니다(IV 역산 비중 ${ok(x.iv_cov) ? x.iv_cov + "%" : "—"}).</div>`;
    const P0 = x.prof, n = P0.x.length, big = Math.max(...[].concat(P0.A, P0.B, P0.D).filter(ok).map(Math.abs)) >= 2000;
    const sc = a => (a || []).map(v => ok(v) ? (big ? v / 1000 : v) : null), P = { x: P0.x, A: sc(P0.A), B: sc(P0.B), D: sc(P0.D) }, unit = big ? "십억 달러" : "백만 달러";
    const all = [].concat(P.A, P.B, P.D).filter(ok);
    let y0 = Math.min(0, ...all), y1 = Math.max(0, ...all); const pad = (y1 - y0) * 0.06 || 1; y0 -= pad; y1 += pad;
    const W = 360, H = 220, L = 40, R = 8, T = 10, B = 22;
    const X = i => L + (W - L - R) * i / (n - 1), Y = v => T + (H - T - B) * (y1 - v) / (y1 - y0);
    let g = "";
    ticks(y0, y1, 6).forEach(v => { g += `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="${v === 0 ? "ox-zero" : "ox-grid"}"/><text x="${L - 3}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end">${fmtT(v)}</text>`; });
    [0, 10, 20, 30, 40].forEach(i => { if (i < n) g += `<text x="${X(i).toFixed(1)}" y="${H - 7}" text-anchor="middle">${P.x[i]}</text>`; });
    const iS = (n - 1) / 2;
    g += `<line x1="${X(iS)}" x2="${X(iS)}" y1="${T}" y2="${H - B}" class="ox-dline"/><text x="${X(iS) + 3}" y="${T + 9}" class="ox-lbl">현재가 ${x.spot}</text>`;
    g += `<path d="${path(P.B, X, Y)}" class="ox-gB"/><path d="${path(P.D, X, Y)}" class="ox-gD"/><path d="${path(P.A, X, Y)}" class="ox-gA"/>`;
    if (ok(x.flipA)) { const fi = (x.flipA - P.x[0]) / (P.x[n - 1] - P.x[0]) * (n - 1); if (fi >= 0 && fi <= n - 1) g += `<line x1="${X(fi).toFixed(1)}" x2="${X(fi).toFixed(1)}" y1="${T}" y2="${H - B}" class="ox-flip"/><text x="${(X(fi) + 3).toFixed(1)}" y="${H - B - 4}">플립(A) ${x.flipA}</text>`; }
    for (let i = 0; i < n; i++) { const st = (W - L - R) / (n - 1); g += `<rect x="${(X(i) - st / 2).toFixed(1)}" y="${T}" width="${st.toFixed(1)}" height="${H - T - B}" class="ox-hit"><title>${esc("가격 " + P.x[i] + " · A " + P0.A[i] + " · B " + P0.B[i] + " · D " + P0.D[i] + " (백만 달러/1%)")}</title></rect>`; }
    const kv = (a, b) => `<div><span>${a}</span><span>${b}</span></div>`;
    return head + `<div class="ox-lg"><span><i class="ox-li gA"></i>A 딜러 콜 롱·풋 숏</span><span><i class="ox-li gB"></i>B 딜러 전부 숏</span><span><i class="ox-li gD"></i>D OTM만 딜러 숏</span></div>
      <svg viewBox="0 0 ${W} ${H}" class="ox-svg" role="img" aria-label="감마 노출 프로필">${g}</svg>
      <div class="ox-kv">${kv("GEX A·B·D /거래대금", `${sn(x.gexA_adv)} · ${sn(x.gexB_adv)} · ${sn(x.gexD_adv)}`)}${kv("DEX A /거래대금", sn(x.dexA_adv, 0))}
        ${kv("감마 플립(A)", ok(x.flipA) ? `${x.flipA} (${sn(x.flipA_gap)})` : NA("없음(±20% 안에 0 교차 없음)"))}${kv("명목/20일 거래대금", ok(x.notional_adv) ? x.notional_adv.toFixed(1) + "배" : NAs())}
        ${kv("이번 만기 ATM IV·실현 20일", `${pc(x.iv_t0, 1)} · ${pc(x.rv20, 1)}`)}${kv("30일 스큐(90%풋−110%콜)", sn(x.skew30, 1, "%p"))}
        ${kv("IV Rank·Percentile", ok(x.iv_rank) ? `${x.iv_rank.toFixed(0)} · ${x.iv_pctl.toFixed(0)} (${esc(x.iv_rank_src)})` : NA("변동성 지수 없음 — 산출 불가"))}${kv("IV 출처·역산 OI 비중", `${esc(x.iv_src || "—")} · ${pc(x.iv_cov)}`)}</div>
      <div class="ox-cap">세로축 단위: 가격 1% 움직임당 달러 감마(${unit}) · 가로축: 기초자산 가격(현재가 ±20%) · 딜러의 실제 포지션은 공개 OI로 확정할 수 없어 시나리오별로만 보여 줍니다 · 양(+)의 감마는 변동성을 누르는 쪽, 음(−)은 키우는 쪽으로 '해석'되지만 과거 검증은 없습니다 · IV는 야후 제공값 대신 옵션 가격에서 직접 역산(장 마감 뒤 야후 IV가 계산 실패값이라서)${/체결가/.test(x.iv_src || "") ? " · 이 티커는 호가가 비어 마지막 체결가로 역산 — 체결 시각이 제각각이라 큰 변동일에는 스큐·기간구조가 기울 수 있습니다" : ""} · 기간구조: ${(x.term || []).slice(0, 6).map(t => md(t[0]) + " " + t[2] + "%").join(", ") || "—"}</div>`;
  }
  /* ⑤ 분위수 수익 — 가격 지표는 과거 검증, 옵션 집중도는 현재 단면(설명용) */
  function vQ5(c) {
    const d = need("det");
    if (!d) return waiting("det");
    const Q = d.quant || {};
    const lab = { pre20ex: "만기 전 20일 초과", rsi: "RSI", dNH: "신고가율 변화", dNL: "신저가율 변화", acc: "가속도" };
    const rows = Object.keys(Q).map(k => `<tr><td>${esc(lab[k] || k)}</td>${(Q[k] || []).map(x => `<td>${sg(x.ex, 2, "%p")} <small class="ox-na">${ok(x.up) ? x.up.toFixed(0) + "%↑" : ""} n=${x.n}</small></td>`).join("")}</tr>`).join("");
    const fin = (c.final || []).filter(f => ok(f.t0_share)).sort((a, b) => a.t0_share - b.t0_share);
    const k3 = Math.ceil(fin.length / 3), grp = [fin.slice(0, k3), fin.slice(k3, 2 * k3), fin.slice(2 * k3)];
    const av = (a, f) => { const v = a.map(f).filter(ok); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
    const tert = grp.map((g, i) => `<tr><td>${["하위 1/3", "중간 1/3", "상위 1/3"][i]} (${g.length ? g[0].t0_share.toFixed(0) + "~" + g[g.length - 1].t0_share.toFixed(0) + "%" : "—"})</td><td>${g.length}</td><td>${sg(av(g, f => f.r5), 2)}</td><td>${sg(av(g, f => f.r20), 2)}</td><td>${pc(av(g, f => f.pu5), 0)}</td></tr>`).join("");
    const mx = Math.max(1, ...grp.map(g => Math.abs(av(g, f => f.r5) || 0)));
    const bars = grp.map((g, i) => { const v = av(g, f => f.r5); return `<div class="ox-fir"><span>${["하위", "중간", "상위"][i]} 1/3</span><span class="ox-c3a"><i class="ox-mid"></i>${ok(v) ? `<i class="ox-hb ${v >= 0 ? "bu" : "bd"}" style="${v >= 0 ? "left:50%" : `left:${(50 - Math.abs(v) / mx * 50).toFixed(1)}%`};width:${(Math.abs(v) / mx * 50).toFixed(1)}%"></i>` : ""}</span><span>${sg(v, 2)}</span></div>`; }).join("");
    return `<div class="ox-h4">⑤ 옵션 만기 집중도 분위별 최근 5일 수익 — 현재 단면(설명용)</div>${bars}
      <div class="ox-tw"><table class="ox-t"><thead><tr><th>${md(c.meta.cur_exp)} 만기 OI 비중</th><th>테마 수</th><th>최근 5일</th><th>최근 20일</th><th>과거 만기 후 5일↑(평균)</th></tr></thead><tbody>${tert}</tbody></table></div>
      <div class="ox-cap">과거 만기마다의 OI 집중도 이력이 없어 '집중도가 높으면 만기 후 수익이 어떻다'는 검증은 할 수 없습니다. 위는 오늘 한 시점의 단면일 뿐입니다 · 기준일 ${esc(c.meta.price_asof)}</div>
      <div class="ox-h4">가격 지표 5분위별 만기 후 5일 SPY 초과수익(과거 검증, 분기 만기)</div>
      <div class="ox-tw"><table class="ox-t"><thead><tr><th>지표</th><th>1분위(낮음)</th><th>2</th><th>3</th><th>4</th><th>5분위(높음)</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="ox-cap">단위 %p · 분위 n은 테마×만기 표본 · 기간 ${esc(c.meta.period_ext)}</div>`;
  }
  /* ⑧ 산점도 — 만기 전 신고가율·신저가율 변화 vs 만기 후 5일 수익 */
  function vSC(c) {
    const d = need("det");
    if (!d) return waiting("det");
    const s = d.scatter || {};
    if (!(s.post5 || []).length) return NA();
    const one = (xs, lab, r, p, pr) => {
      const pts = xs.map((x, i) => [x, s.post5[i]]).filter(a => ok(a[0]) && ok(a[1]));
      const xv = pts.map(a => a[0]).sort((a, b) => a - b), yv = pts.map(a => a[1]).sort((a, b) => a - b);
      const q = (a, f) => a[Math.floor((a.length - 1) * f)];
      const x0 = q(xv, 0.01), x1 = q(xv, 0.99), y0 = q(yv, 0.01), y1 = q(yv, 0.99);
      const W = 360, H = 200, L = 30, R = 8, T = 8, B = 22;
      const X = v => L + (W - L - R) * (Math.max(x0, Math.min(x1, v)) - x0) / ((x1 - x0) || 1), Y = v => T + (H - T - B) * (y1 - Math.max(y0, Math.min(y1, v))) / ((y1 - y0) || 1);
      let g = "";
      ticks(y0, y1, 4).forEach(v => { g += `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="${v === 0 ? "ox-zero" : "ox-grid"}"/><text x="${L - 3}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end">${fmtT(v)}</text>`; });
      ticks(x0, x1, 4).forEach(v => { g += `<text x="${X(v).toFixed(1)}" y="${H - 7}" text-anchor="middle">${fmtT(v)}</text>`; });
      g += pts.map(a => `<circle cx="${X(a[0]).toFixed(1)}" cy="${Y(a[1]).toFixed(1)}" r="1.6" class="ox-pt"/>`).join("");
      return `<div class="ox-h4">${esc(lab)} 변화(만기 전 10일, %p) vs 만기 후 5일 수익(%)</div><svg viewBox="0 0 ${W} ${H}" class="ox-svg" role="img" aria-label="${esc(lab)} 산점도">${g}</svg>
        <div class="ox-cap">스피어만 ρ = ${nm(r, 3)} (p=${qf(p)}) · 피어슨 r = ${nm(pr, 3)} · n=${pts.length}(테마×분기 만기) · 축은 상하위 1%를 잘랐습니다(점은 가장자리에 붙임) · 상관이지 인과가 아닙니다</div>`;
    };
    return one(s.dNH || [], "신고가율(20일)", s.r_nh, s.p_nh, s.pr_nh) + one(s.dNL || [], "신저가율(20일)", s.r_nl, s.p_nl, s.pr_nl);
  }
  /* ⑨ 만기 후 1·3·5·10·20일 상승 확률 — 분기 만기 vs 일반 거래일 */
  function vHZ(c) {
    const e = need("es");
    if (!e) return waiting("es");
    const F = e.es_fields, iu = F.indexOf("up"), inn = F.indexOf("n"), per = S.per;
    const hz = ["D+1", "D+3", "D+5", "D+10", "D+20"], wi = w => e.wins.indexOf(w);
    const nameOf = kk => kk[0] === "@" ? kk.slice(1) : ((c.final || []).find(f => f.key === kk) || {}).name || kk;
    /* 테마 여러 개 고르기(2026-12-16 G — 드롭다운 대신) — 기본 = 종합 순위 A의 TOP5 · 지수 3개는 맨 뒤. 고른 것마다 작은 그래프 하나. */
    const RA = (c.rank && c.rank.A && c.rank.A.order) || [], fk = (c.final || []).map(f => f.key);
    const order = RA.filter(k => fk.includes(k)).concat(fk.filter(k => !RA.includes(k))).concat(["@SPY", "@QQQ", "@IWM"]).filter(k => (e.es || {})[k]);
    const MS = window.GL && window.GL.ms;
    const keys = MS ? MS.get("ox-hz", order, 5) : [S.es];
    const sel = MS ? MS.bar("ox", "ox-hz", order.map(k => [k, k[0] === "@" ? nameOf(k) + "(지수)" : nameOf(k)]), 5)
      : `<div class="ox-ctl"><select data-oxsel="es">${themeOpts(c, S.es, [["@SPY", "SPY(S&P500)"], ["@QQQ", "QQQ(나스닥100)"], ["@IWM", "IWM(러셀2000)"]])}</select></div>`;
    const W = 360, H = keys.length > 1 ? 150 : 190, L = 30, R = 8, T = 10, B = 22, X = i => L + (W - L - R) * (i + 0.5) / hz.length, Y = v => T + (H - T - B) * (100 - v) / 100;
    const one = k => {
      const blk = ((e.es || {})[k] || {})[per] || {};
      const val = (ty, w) => { const a = (blk[ty] || [])[wi(w)]; return a ? [a[iu], a[inn]] : [null, null]; };
      let g = "", up = 0, cnt = 0;
      [0, 25, 50, 75, 100].forEach(v => { g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 50 ? "ox-zero" : "ox-grid"}"/><text x="${L - 3}" y="${Y(v) + 3}" text-anchor="end">${v}</text>`; });
      hz.forEach((w, i) => {
        const [q, nq] = val("Q", w), [nn] = val("N", w);
        g += `<text x="${X(i)}" y="${H - 7}" text-anchor="middle">${esc(w.replace("D+", "") + "일")}</text>`;
        if (ok(nn)) g += `<rect x="${X(i) - 9}" y="${Y(nn) - 1}" width="18" height="2" class="ox-base"><title>${esc(nameOf(k) + " " + w + " 일반 거래일 " + nn.toFixed(1) + "%")}</title></rect>`;
        if (ok(q)) { g += `<circle cx="${X(i)}" cy="${Y(q)}" r="4" class="ox-actdot"><title>${esc(nameOf(k) + " " + w + " 분기 만기 후 " + q.toFixed(1) + "% (n=" + nq + ")" + (ok(nn) ? " · 일반 거래일 " + nn.toFixed(1) + "%" : ""))}</title></circle><text x="${X(i) + 7}" y="${Y(q) + 3}" class="ox-lbl">${q.toFixed(0)}%</text>`;
          if (ok(nn)) { cnt++; if (q - nn >= 5) up++; } }
      });
      return `<div class="ox-mct">${esc(nameOf(k))} <span class="ox-sub">${cnt ? `기준선보다 5%p 이상 높은 구간 ${up}/${cnt}` : "자료 부족"}</span></div>
        <svg viewBox="0 0 ${W} ${H}" class="ox-svg" role="img" aria-label="${esc(nameOf(k))} 기간별 상승 비율">${g}</svg>`;
    };
    const all = (c.final || []).map(f => `<tr data-ox="es:${esc(f.key)}:hz"><td>${esc(f.name)}</td><td>${pc(f.pu1)}</td><td>${pc(f.pu3)}</td><td>${pc(f.pu5)}</td><td>${pc(f.pu10)}</td><td>${pc(f.pu20)}</td><td>${f.n_q}</td></tr>`).join("");
    return `${sel}
      <div class="ox-lg"><span><i class="ox-sw dot"></i>분기 만기 후 상승 비율</span><span><i class="ox-sw base"></i>일반 거래일 기준선</span></div>
      ${!keys.length ? `<div class="ox-note">위에서 테마를 하나 이상 고르세요.</div>` : keys.length > 1 ? `<div class="ox-mult">${keys.map(k => `<div class="ox-mc">${one(k)}</div>`).join("")}</div>` : one(keys[0])}
      <div class="ox-cap">단위 % · 기간 ${esc(per === "ext" ? c.meta.period_ext : c.meta.period_main)} · 만기일 종가에서 k거래일 뒤 종가가 높았던 비율(과거 빈도 — 앞으로의 확률 아님) · 점이 기준선과 붙어 있으면 '만기 뒤라서'라는 근거가 없어요 · 그래프를 누르면 값이 아래에 보여요</div>
      <div class="ox-h4">⑨ 전체 테마 — 분기 만기 후 상승 비율(%) <span class="ox-sub">행을 누르면 위 그래프가 그 테마만 보여요</span></div>
      <div class="ox-tw"><table class="ox-t"><thead><tr><th>테마</th><th>1일</th><th>3일</th><th>5일</th><th>10일</th><th>20일</th><th>n</th></tr></thead><tbody>${all}</tbody></table></div>`;
  }
  /* ⑩ 최근 60거래일 A 순위 변화(순환매) */
  function vRot(c) {
    const d = need("det");
    if (!d) return waiting("det");
    const r = d.rotation || {}, ds = r.dates || [];
    const ks = Object.keys(r.rank || {}).sort((a, b) => ((r.rank[a] || []).slice(-1)[0] || 99) - ((r.rank[b] || []).slice(-1)[0] || 99));
    const n = ks.length || 1;
    const cell = v => ok(v) ? `<td style="background:rgba(31,42,68,${(0.04 + 0.5 * (1 - (v - 1) / n)).toFixed(2)});color:${v <= n / 3 ? "#fff" : "inherit"}">${v}</td>` : `<td class="ox-na">·</td>`;
    const nameOf = k => ((c.final || []).find(f => f.key === k) || {}).name || k;
    return `<div class="ox-tw"><table class="ox-t ox-heat ox-rot"><thead><tr><th>테마</th>${ds.map(x => `<th>${md(x)}</th>`).join("")}<th>변화</th></tr></thead><tbody>
      ${ks.map(k => { const a = r.rank[k] || [], f = a.find(ok), l = a.slice().reverse().find(ok); return `<tr data-ox="pick:${esc(k)}"><td>${esc(nameOf(k))}</td>${a.map(cell).join("")}<td>${ok(f) && ok(l) ? sg(f - l, 0, "") : NAs()}</td></tr>`; }).join("")}</tbody></table></div>
      <div class="ox-cap">A 순위(현재 시장 주도: 20·60일 SPY 초과, 52주 신고가율, 60일선 위 비율, 상대강도 변화 — 동일가중 백분위)를 5거래일 간격으로 다시 계산 · 진할수록 상위 · 변화 = 첫 칸 순위 − 마지막 칸 순위(+면 상승)</div>`;
  }
  /* ⑪ 4분면 — 상승 모멘텀(B) vs 옵션 만기 수급 민감도(D) */
  function vQuad(c) {
    const B = (c.rank.B || {}).score || {}, Dd = (c.rank.D || {}).score || {};
    const pts = (c.final || []).filter(f => ok(B[f.key]) && ok(Dd[f.key])).map(f => [f, B[f.key], Dd[f.key]]);
    if (!pts.length) return NA("B·D 점수가 모두 있는 테마 없음");
    const W = 360, H = 300, L = 26, R = 8, T = 10, Bm = 24, X = v => L + (W - L - R) * v / 100, Y = v => T + (H - T - Bm) * (100 - v) / 100;
    let g = `<line x1="${X(50)}" x2="${X(50)}" y1="${T}" y2="${H - Bm}" class="ox-zero"/><line x1="${L}" x2="${W - R}" y1="${Y(50)}" y2="${Y(50)}" class="ox-zero"/>
      <text x="${W - R - 2}" y="${T + 9}" text-anchor="end">모멘텀↑·민감도↑</text><text x="${L + 2}" y="${T + 9}">모멘텀↓·민감도↑</text>
      <text x="${W - R - 2}" y="${H - Bm - 4}" text-anchor="end">모멘텀↑·민감도↓</text><text x="${L + 2}" y="${H - Bm - 4}">모멘텀↓·민감도↓</text>
      <text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">B 상승 모멘텀 강화 점수 →</text><text x="10" y="${(T + H - Bm) / 2}" transform="rotate(-90 10 ${(T + H - Bm) / 2})" text-anchor="middle">D 옵션 만기 민감도 →</text>`;
    pts.forEach(([f, b, d]) => { g += `<circle cx="${X(b).toFixed(1)}" cy="${Y(d).toFixed(1)}" r="3.5" class="ox-pt2" data-ox="pick:${esc(f.key)}"><title>${esc(f.name + " · B " + b.toFixed(0) + " · D " + d.toFixed(0))}</title></circle>`; });
    // 이름표: 중심에서 먼 점부터, 다른 이름표·점과 겹치면 반대쪽·위·아래로 옮기고 그래도 겹치면 생략(점에 마우스를 올리면 이름이 나온다)
    const boxes = pts.map(([, b, d]) => [X(b) - 4, Y(d) - 4, X(b) + 4, Y(d) + 4]), hit = q => boxes.some(r => q[0] < r[2] && q[2] > r[0] && q[1] < r[3] && q[3] > r[1]);
    const cw = tw("모멘텀↑·민감도↑");
    boxes.push([W - R - 2 - cw, T, W - R, T + 11], [L, T, L + 2 + cw, T + 11], [W - R - 2 - cw, H - Bm - 13, W - R, H - Bm], [L, H - Bm - 13, L + 2 + cw, H - Bm]);
    let shown = 0;
    pts.map(p => [p, Math.hypot(p[1] - 50, p[2] - 50)]).sort((a, b) => b[1] - a[1]).forEach(([[f, b, d]]) => {
      if (shown >= 12) return;
      const w = tw(f.name), cx = X(b), cy = Y(d);
      for (const [dx, dy, an] of [[5, 3, "start"], [-5, 3, "end"], [-w / 2, -7, "start"], [-w / 2, 13, "start"]]) {
        const x0 = an === "end" ? cx + dx - w : cx + dx, q = [x0, cy + dy - 9, x0 + w, cy + dy + 2];
        if (q[0] < L || q[2] > W - R || q[1] < T || q[3] > H - Bm || hit(q)) continue;
        boxes.push(q); shown++;
        g += `<text x="${(an === "end" ? cx + dx : x0).toFixed(1)}" y="${(cy + dy).toFixed(1)}" text-anchor="${an}" class="ox-lbl">${esc(f.name)}</text>`;
        break;
      }
    });
    return `<svg viewBox="0 0 ${W} ${H}" class="ox-svg" role="img" aria-label="모멘텀·옵션 민감도 4분면">${g}</svg>
      <div class="ox-cap">두 점수 모두 0~100 백분위(설명용, 미래 예측 아님) · 이름은 중심에서 먼 점부터 겹치지 않게 최대 12개(점에 마우스를 올리면 전체) · n=${pts.length} · 옵션 ${esc(c.meta.options_fetched_et || "")} · 가격 ${esc(c.meta.price_asof)}</div>`;
  }
  /* ⑫ 가격(10일 수익) vs 내부 강도(신고가−신저가) 다이버전스 — 최근 60거래일 */
  function vDiv(c) {
    const d = need("det");
    if (!d) return waiting("det");
    const ks = Object.keys(d.divergence || {}), ds = d.dates60 || [];
    if (!ks.includes(S.theme)) S.theme = ks[0];
    const nameOf = k => ((c.final || []).find(f => f.key === k) || {}).name || k;
    /* 테마 여러 개 고르기(2026-12-16 F-U2) — 기본 = 종합 순위 A의 TOP5. gloss.js가 없으면 예전 드롭다운. */
    const RA = (c.rank.A || {}).order || [], order = RA.filter(k => ks.includes(k)).concat(ks.filter(k => !RA.includes(k)));
    const MS = window.GL && window.GL.ms;
    const sel = MS ? MS.bar("ox", "ox-div", order.map(k => [k, nameOf(k)]), 5)
      : `<div class="ox-ctl"><select data-oxsel="theme">${ks.map(k => `<option value="${esc(k)}"${k === S.theme ? " selected" : ""}>${esc(nameOf(k))}</option>`).join("")}</select></div>`;
    const keys = MS ? MS.get("ox-div", order, 5) : [S.theme];
    if (!keys.length) return sel + `<div class="ox-note">위에서 테마를 하나 이상 고르세요.</div>`;
    const W = 360, L = 30, R = 8;
    const mk = (x, arr, H, cls, unit, lab) => {
      const n = arr.length, X = i => L + (W - L - R) * i / Math.max(1, n - 1);
      const v = arr.filter(ok); if (!v.length) return NA();
      let y0 = Math.min(0, ...v), y1 = Math.max(0, ...v); const pad = (y1 - y0) * 0.08 || 1; y0 -= pad; y1 += pad;
      const T = 6, B = 18, Y = q => T + (H - T - B) * (y1 - q) / (y1 - y0), step = (W - L - R) / Math.max(1, n - 1);
      let g = "";
      ticks(y0, y1, 3).forEach(q => { g += `<line x1="${L}" x2="${W - R}" y1="${Y(q).toFixed(1)}" y2="${Y(q).toFixed(1)}" class="${q === 0 ? "ox-zero" : "ox-grid"}"/><text x="${L - 3}" y="${(Y(q) + 3).toFixed(1)}" text-anchor="end">${fmtT(q)}</text>`; });
      (x.neg || []).forEach((f, i) => { if (f === 1) g += `<rect x="${(X(i) - 2).toFixed(1)}" y="${T}" width="4" height="${H - T - B}" class="ox-neg"/>`; });
      (x.pos || []).forEach((f, i) => { if (f === 1) g += `<rect x="${(X(i) - 2).toFixed(1)}" y="${T}" width="4" height="${H - T - B}" class="ox-pos"/>`; });
      g += `<path d="${path(arr, X, Y)}" class="${cls}"/>`;
      [0, Math.floor((n - 1) / 2), n - 1].forEach(i => { g += `<text x="${X(i).toFixed(1)}" y="${H - 5}" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}">${md(ds[i] || "")}</text>`; });
      arr.forEach((q, i) => { g += `<rect x="${(X(i) - step / 2).toFixed(1)}" y="${T}" width="${step.toFixed(1)}" height="${H - T - B}" class="ox-hit"><title>${esc(md(ds[i] || "") + " · " + lab + " " + (ok(q) ? (q > 0 ? "+" : "") + q.toFixed(1) + unit : "부족") + ((x.neg || [])[i] === 1 ? " · 부정 다이버전스" : "") + ((x.pos || [])[i] === 1 ? " · 긍정 다이버전스" : ""))}</title></rect>`; });
      return `<svg viewBox="0 0 ${W} ${H}" class="ox-svg" role="img" aria-label="${esc(lab)}">${g}</svg>`;
    };
    const one = k => {
      const x = (d.divergence || {})[k] || {};
      if (!(x.r10 || []).length) return `<div class="ox-note">${esc(nameOf(k))}: 자료 없음</div>`;
      const cntN = (x.neg || []).filter(v => v === 1).length, cntP = (x.pos || []).filter(v => v === 1).length;
      return `<div class="ox-mct">${esc(nameOf(k))} <span class="ox-sub">부정 ${cntN}일 · 긍정 ${cntP}일</span></div>
        <div class="ox-h4">가격: 10일 수익(%)</div>${mk(x, x.r10 || [], keys.length > 1 ? 100 : 120, "ox-act", "%", "10일 수익")}
        <div class="ox-h4">내부 강도: 20일 신고가 − 신저가 비율(%p)</div>${mk(x, x.net20 || [], keys.length > 1 ? 92 : 110, "ox-avg2", "%p", "신고가−신저가")}`;
    };
    return sel + `<div class="ox-lg"><span><i class="ox-sw neg"></i>부정 다이버전스(가격↑·신고가율↓ 또는 신저가율↑)</span><span><i class="ox-sw pos"></i>긍정 다이버전스(가격↓·신저가율↓·상승 종목↑ 또는 거래대금↑)</span></div>
      ${keys.length > 1 ? `<div class="ox-mult">${keys.map(k => `<div class="ox-mc">${one(k)}</div>`).join("")}</div>` : one(keys[0])}
      <div class="ox-cap">최근 60거래일 · 기준일 ${esc(c.meta.price_asof)} · 테마마다 세로 눈금이 달라요 · 그래프를 누르면 그날 값이 아래에 보여요 · 다이버전스가 만기 후 수익을 예측하는지는 '가설 ⑤·⑥'에서 검정(보정 후 유의하지 않으면 참고만)</div>`;
  }
  /* ⑬ 과거 12월 분기 만기 후 수익 분포 */
  function vDec(c) {
    const d = need("det");
    if (!d) return waiting("det");
    const D = d.dec || {}, k = D[S.theme] ? S.theme : (c.final || [])[0].key;
    const nameOf = kk => kk[0] === "@" ? kk.slice(1) : ((c.final || []).find(f => f.key === kk) || {}).name || kk;
    const strip = (kk) => {
      const a = (D[kk] || []).filter(r => ok(r[1]));
      if (!a.length) return `<div class="ox-fir"><span>${esc(nameOf(kk))}</span><span>${NAs()}</span><span></span></div>`;
      const v = a.map(r => r[1]), mean = v.reduce((s, x) => s + x, 0) / v.length, up = v.filter(x => x > 0).length / v.length * 100;
      const P = x => (Math.max(-15, Math.min(15, x)) + 15) / 30 * 100;
      return `<div class="ox-fir"><span>${esc(nameOf(kk))}</span><span class="ox-c3a"><i class="ox-mid"></i>${a.map(r => `<i class="ox-tick ${r[1] >= 0 ? "bu" : "bd"}" style="left:${P(r[1]).toFixed(1)}%" title="${esc(r[0] + " 만기 후 5일 " + r[1].toFixed(2) + "% · 10일 " + (ok(r[2]) ? r[2].toFixed(2) : "—") + "%")}"></i>`).join("")}</span><span class="num">${sg(mean, 1)} <small class="ox-na">${up.toFixed(0)}%↑ n=${v.length}</small></span></div>`;
    };
    const keys = ["@SPY", "@QQQ"].concat((c.final || []).map(f => f.key)).filter(kk => D[kk]);
    return `<div class="ox-fih"><span>대상</span><span>12월 분기 만기 후 5일 수익 (−15%~+15%, ┊=0)</span><span>평균 · 상승 비율</span></div>
      ${keys.map(strip).join("")}
      <div class="ox-cap">눈금 하나 = 한 해의 12월 분기 만기(${esc(c.meta.period_ext)}) · 범위 밖 값은 가장자리에 붙임 · 표본이 10개 안팎이라 평균은 우연에 크게 흔들립니다 · 12월 만기 주간은 대개 FOMC·연말 리밸런싱과 겹칩니다</div>`;
  }
  /* 주택·NAIL 특별 분석 — 펀더멘털(금리·지표)과 옵션 수급을 나눠 본다 */
  function vHouse(c) {
    const h = c.housing || {};
    if (h.error) return `<div class="ox-note">주택 분석 산출 실패: ${esc(h.error)}</div>`;
    const P = h.prices || {}, lev = h.leverage || {}, rt = h.rates || {}, ow = h.opex_window || {}, br = h.breadth || {}, ev = h.event || {}, op = h.options || {}, fr = h.fred || {};
    const pr = Object.keys(P).map(t => `<tr><td>${esc(t)}</td><td>${sg(P[t].r5)}</td><td>${sg(P[t].r20)}</td><td>${sg(P[t].r60)}</td><td>${sg(P[t].dd52)}</td></tr>`).join("");
    const lv = Object.keys(lev).map(w => { const x = lev[w]; return `<tr><td>${w}일</td><td>${sg(x.itb)}</td><td>${sg(x.nail)}</td><td>${sg(x.x3)}</td><td>${sg(x.daily3)}</td><td>${sg(x.vol_drag, 1, "%p")}</td><td>${sg(x.track, 1, "%p")}</td></tr>`; }).join("");
    const evr = ["ITB", "XHB", "NAIL"].filter(t => ev[t]).map(t => `<tr><td>${t}</td>${["D+1", "D+3", "D+5", "D+10", "D+20"].map(w => { const q = ((ev[t] || {}).Q || {})[w], nn = ((ev[t] || {}).N || {})[w];
      return `<td>${q ? sg(q.mean, 2) : NAs()} <small class="ox-na">${q ? q.up.toFixed(0) + "%↑" : ""}${nn ? " · 일반 " + (nn.mean > 0 ? "+" : "") + nn.mean.toFixed(2) : ""}</small></td>`; }).join("")}<td>${(((ev[t] || {}).Q || {})["D+5"] || {}).n || "—"}</td></tr>`).join("");
    const opr = ["NAIL", "ITB", "XHB"].filter(t => op[t]).map(t => { const x = op[t]; return `<tr><td>${t}</td><td>${pc(x.t0_share)}</td><td>${nm(x.pcr_oi)}</td><td>${ok(x.call_wall) ? x.call_wall + " (" + (x.call_wall_gap > 0 ? "+" : "") + x.call_wall_gap + "%)" : "—"}</td><td>${ok(x.put_wall) ? x.put_wall + " (" + (x.put_wall_gap > 0 ? "+" : "") + x.put_wall_gap + "%)" : "—"}</td><td>${pc(x.iv_t0, 1)} / ${pc(x.rv20, 1)}</td><td>${sn(x.gexA_adv)}</td><td>${ok(x.max_pain) ? x.max_pain : "—"}</td></tr>`; }).join("");
    const frr = Object.keys(fr).map(k => { const x = fr[k]; return `<tr><td class="ox-l">${esc(x.label)}<br><small class="ox-na">${esc(x.src || "FRED")}</small></td><td>${esc(x.date)}</td><td>${nm(x.value, 2)}</td><td>${sg(x.chg_3m, 2, "")}</td><td>${sg(x.yoy, 2, "")}</td></tr>`; }).join("");
    return `<div class="ox-h4">가격 — 기준일 ${esc(c.meta.price_asof)}</div><div class="ox-tw"><table class="ox-t"><thead><tr><th>티커</th><th>5일</th><th>20일</th><th>60일</th><th>52주 고점 대비</th></tr></thead><tbody>${pr}</tbody></table></div>
      <div class="ox-h4">NAIL 레버리지 감쇠 — ITB 3배와 비교</div><div class="ox-tw"><table class="ox-t"><thead><tr><th>기간</th><th>ITB</th><th>NAIL 실제</th><th>ITB×3(단순)</th><th>매일 3배 복리(이론)</th><th>변동성 손실</th><th>추적 오차</th></tr></thead><tbody>${lv}</tbody></table></div>
      <div class="ox-cap">변동성 손실 = 매일 3배 복리 − 단순 3배 · 추적 오차 = NAIL 실제 − 매일 3배 복리(비용·괴리) · 기초지수가 같은 날 NAIL은 등락이 반복될수록 손해가 커집니다</div>
      <div class="ox-h4">① 펀더멘털 쪽 — 금리 민감도(최근 ${rt.n || "—"}거래일 회귀, HAC)</div>
      <div class="ox-kv"><div><span>시장 베타</span><span>${nm(rt.beta_mkt)}</span></div><div><span>10년물 +10bp당 ITB</span><span>${sg(rt.beta_10y, 2)} <small class="ox-na">p=${qf(rt.p_10y)}</small></span></div><div><span>R²</span><span>${nm(rt.r2)}</span></div>
        <div><span>최근 20일 10년물 변화</span><span>${sg(rt.d10y_20, 1, "bp")}</span></div><div><span>최근 20일 ITB</span><span>${sg(rt.itb_20)}</span></div>
        <div><span>금리·시장·잔차 몫</span><span>${sg(rt.c_rate)} · ${sg(rt.c_mkt)} · ${sg(rt.c_resid)}</span></div></div>
      <div class="ox-h4">② 수급 쪽 — 이번 만기 창(${esc(ow.start || "—")}~) 설명 안 된 잔차</div>
      <div class="ox-kv"><div><span>ITB 실제</span><span>${sg(ow.itb)}</span></div><div><span>금리·시장으로 설명</span><span>${sg(ow.explained)}</span></div><div><span>잔차</span><span>${sg(ow.resid)}</span></div><div><span>과거 분기 만기 같은 창 잔차 중 위치</span><span>${ok(ow.resid_pctl) ? "하위 " + ow.resid_pctl.toFixed(0) + "% (n=" + ow.n_hist + ")" : NAs()}</span></div></div>
      <div class="ox-h4">주택건설주 8종목 내부 강도</div><div class="ox-kv">${["nh20", "nh252", "nl20", "nl252", "ab20", "ab60", "ab200"].map(k => `<div><span>${{ nh20: "신고가 20일", nh252: "신고가 52주", nl20: "신저가 20일", nl252: "신저가 52주", ab20: "20일선 위", ab60: "60일선 위", ab200: "200일선 위" }[k]}</span><span>${pc(br[k])}</span></div>`).join("")}</div>
      <div class="ox-h4">과거 분기 만기 후 수익(평균 · 상승 비율 · 일반 거래일 평균)</div><div class="ox-tw"><table class="ox-t"><thead><tr><th>티커</th><th>1일</th><th>3일</th><th>5일</th><th>10일</th><th>20일</th><th>n</th></tr></thead><tbody>${evr}</tbody></table></div>
      <div class="ox-h4">옵션(${esc(c.meta.options_fetched_et || "")})</div><div class="ox-tw"><table class="ox-t"><thead><tr><th>티커</th><th>만기 OI 비중</th><th>풋/콜</th><th>콜 벽</th><th>풋 벽</th><th>ATM IV / 실현20일</th><th>감마 A</th><th>맥스 페인(보조)</th></tr></thead><tbody>${opr}</tbody></table></div>
      <div class="ox-h4">주택 지표</div>${frr ? `<div class="ox-tw"><table class="ox-t"><thead><tr><th class="ox-l">지표 · 출처</th><th>최근</th><th>값</th><th>3개월 변화</th><th>1년 변화</th></tr></thead><tbody>${frr}</tbody></table></div>` : ""}
      ${(h.fred_missing || []).length ? `<div class="ox-note">수집 못 한 지표: ${esc(h.fred_missing.join(", "))}</div>` : ""}
      ${(h.notes || []).length ? `<div class="ox-cap">${h.notes.map(esc).join("<br>")}</div>` : ""}
      <div class="ox-cap">펀더멘털(금리·주택 지표)과 옵션 수급을 섞지 않고 따로 보여 줍니다. 회귀의 금리 몫은 상관 분해이지 인과가 아닙니다.</div>`;
  }
  /* ADR 포함·제외 순위 비교 + 새 주도 테마 후보 */
  function vADR(c) {
    const a = c.adr_cmp || [], dsc = c.discovery || [];
    const ar = a.map(x => `<tr><td>${esc(x.name)}</td><td>${esc((x.adr || []).join(", "))}</td><td>${sg(x.ex20_with, 1, "%p")} → ${sg(x.ex20_without, 1, "%p")}</td><td>${sg(x.ex60_with, 1, "%p")} → ${sg(x.ex60_without, 1, "%p")}</td><td>${x.rankA_with || "—"} → ${x.rankA_without || "—"}</td></tr>`).join("");
    const dr = dsc.slice(0, 20).map(x => `<tr><td>${esc(x.t)}${x.candidate ? ` <span class="ox-ty t1">후보</span>` : ""}${x.foreign ? ` <span class="ox-na">해외시장(참고)</span>` : ""}${x.covered ? ` <span class="ox-na">기존 테마</span>` : ""}</td><td>${nm(x.score, 0)}</td><td>${sg(x.ex20, 1, "%p")}</td><td>${sg(x.ex60, 1, "%p")}</td><td>${sg(x.rs20chg, 1, "%p")}</td><td>${sg(x.dd52, 1)}</td></tr>`).join("");
    return `<div class="ox-h4">ADR·해외 본사 종목 포함 vs 제외 — A 순위 영향</div>
      <div class="ox-tw"><table class="ox-t"><thead><tr><th>테마</th><th>ADR·해외</th><th>20일 초과 포함→제외</th><th>60일 초과 포함→제외</th><th>A 순위 포함→제외</th></tr></thead><tbody>${ar || `<tr><td colspan="5">${NA("ADR이 섞인 동일가중 테마 없음")}</td></tr>`}</tbody></table></div>
      <div class="ox-cap">ETF가 대표 시계열인 테마는 ETF 구성 그대로라 제외판을 따로 만들지 않았습니다</div>
      <div class="ox-h4">새 주도 테마 후보 — 미국 산업 ETF ${dsc.length}개 중 강도 상위</div>
      <div class="ox-tw"><table class="ox-t"><thead><tr><th>ETF</th><th>강도(0~100)</th><th>20일 초과</th><th>60일 초과</th><th>RS 20일 변화</th><th>52주 고점 대비</th></tr></thead><tbody>${dr}</tbody></table></div>
      <div class="ox-cap">강도 = 20·60일 SPY 초과, 상대강도 변화, 52주 고점 근접의 백분위 평균(설명용) · '후보' = 기존 테마에 없고 상위 20%인 미국 ETF · 해외시장 ETF는 순위에 넣지 않고 참고만 · 기준일 ${esc(c.meta.price_asof)}</div>`;
  }
  /* 사이트 '앞설 테마' 순위 검증(국내 상장 ETF 혼입 제거 전후) */
  function vAudit(c) {
    const a = c.meta.site_audit || {};
    const rows = Object.keys(a).map(k => `<tr><td class="ox-l">${esc(k)}</td><td>${a[k].hit5 ? `${a[k].hit5.hit}/${a[k].hit5.days} (${a[k].hit5.pct}%)` : "—"}</td><td class="ox-l">${esc((a[k].top || []).join(" > "))}</td></tr>`).join("");
    return `<div class="ox-tw"><table class="ox-t"><thead><tr><th class="ox-l">변형</th><th>TOP3 5일 적중</th><th class="ox-l">앞설 테마 순서</th></tr></thead><tbody>${rows || `<tr><td colspan="3">${NA()}</td></tr>`}</tbody></table></div>
      <div class="ox-cap">화면 함수(themeRowsAt·themeMultiRank)를 그대로 돌린 결과(tools/us-theme-audit.js) · 2026-12-15부터 미국 테마 순위에서 국내 상장 미국테마 ETF 4개(453650.KS·0173Y0.KS·0123G0.KS·0183J0.KS)를 뺐습니다 — 원화·국장 시각 종가라 미국 날짜와 하루 어긋나기 때문 · 레버리지 ETF는 화면이 이미 1배로 환산(levX)해 넣고 있어 그대로 두었습니다 · 🌐 테마 흐름도 미국·한국을 따로 정렬합니다</div>`;
  }
  function vLim(c) {
    const m = c.meta || {};
    return `<div class="ox-h4">출처</div><div class="ox-cap" style="font-size:12px">가격: 야후 파이낸스 일봉(수정주가) · 옵션: 야후 파이낸스 옵션 체인(지연, OI는 OCC 집계) · 변동성 지수: CBOE ^VIX·^VXN·^GVZ(야후) · 금리: ^TNX·^IRX(야후) · 모기지·주택 지표: FRED(막히면 프레디맥 PMMS·미 인구조사국으로 대체, 출처는 각 값에 표기)</div>
      <div class="ox-h4">한계</div><ul class="ox-ul">${(m.limits || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      <div class="ox-kv"><div><span>수집 못 한 티커</span><span>${esc((m.missing_tickers || []).join(", ") || "없음")}</span></div><div><span>옵션 수집 실패</span><span>${esc((m.options_failed || []).map(x => x[0] + "(" + x[1] + ")").join(", ") || "없음")}</span></div>
        <div><span>분기 만기 표본</span><span>${esc(m.period_ext)} ${m.n_q_ext}회 · ${esc(m.period_main)} ${m.n_q_main}회</span></div><div><span>월간 만기 표본</span><span>${m.n_m_ext}회</span></div>
        <div><span>무위험금리(IV 역산)</span><span>${ok(m.r_free) ? (m.r_free * 100).toFixed(2) + "%" : "—"}</span></div><div><span>생성</span><span>${esc(m.generated_et || "")}</span></div></div>`;
  }

  /* ── CSS(한 번만) ── */
  function css() {
    if (document.getElementById("oxCss")) return;
    const s = document.createElement("style");
    s.id = "oxCss";
    s.textContent = `
.wx,.wx-f,.wx-old{--a:#3565b0;--sf:#eef4fc;--ln:#e5e9ef;--mu:#566170;--off:#e3e9f1;--ti:#c5d5ec}
html[data-theme="dark"] :is(.wx,.wx-f,.wx-old){--a:#a9d4ff;--sf:#26354a;--ln:#313c4d;--mu:#bcc6d4;--off:#313c4d;--ti:#4d6484}
[data-ecd="a2"][open]>summary .sub{display:none}
.wx{font-size:14px;line-height:1.5;color:var(--ink);padding:2px 0 14px}.wx-g{display:grid;gap:16px}.wx-g>div{min-width:0}
.wx-h,.wx-m{display:flex;justify-content:space-between;align-items:flex-end;gap:12px}.wx-h span,.wx-m span{display:block;font-size:12.5px;color:var(--mu)}.wx-h b,.wx-m>div:first-child b{display:block;font-size:16px;font-weight:700;letter-spacing:-.01em;margin-top:1px}
.wx-m>div:first-child b::first-letter{text-transform:uppercase}
.wx-h strong{font-size:20px;font-weight:700;line-height:1.3;color:var(--a);letter-spacing:-.01em;font-feature-settings:"tnum" 0}
.wx-tr{position:relative;display:grid;grid-template-columns:26fr 48fr 26fr;gap:3px;margin:14px 7px 8px}.wx-tr i{height:5px;border-radius:3px;background:var(--off)}.wx-tr .on{background:var(--ti)}
.wx-tr em{position:absolute;top:50%;width:13px;height:13px;border-radius:50%;background:var(--a);border:3px solid var(--surface);box-shadow:0 0 0 1.5px var(--a);box-sizing:border-box;transform:translate(-50%,-50%)}
.wx-tl{display:flex;justify-content:space-between;font-size:12px;color:var(--mu)}.wx-tl .on{color:var(--a);font-weight:700}
.wx-m{border-top:1px solid var(--ln);padding-top:14px}.wx-m>div:last-child{text-align:right;white-space:nowrap}.wx-m p{margin:0!important;font-size:13.5px}.wx-m p b{font-weight:700;font-variant-numeric:tabular-nums}.wx-m p i{display:inline-block;width:10px}
.wx-n{margin-top:14px;padding:12px 14px;border-radius:14px;background:var(--sf)}.wx-n span{font-size:12px;font-weight:700;color:var(--a)}.wx-n p{margin:3px 0 0!important;font-size:15px;font-weight:600;line-height:1.5;letter-spacing:-.01em;word-break:keep-all;text-wrap:pretty}
.wx-d{border-top:1px solid var(--ln)}.wx-d>summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;align-items:center;min-height:48px;font-size:14px;font-weight:600;color:var(--ink)}.wx-d>summary::-webkit-details-marker{display:none}
.wx-d>summary::after{content:"";width:7px;height:7px;border-style:solid;border-color:var(--mu);border-width:0 1.5px 1.5px 0;transform:rotate(45deg) translate(-3px,-3px);margin-right:5px;transition:transform .15s}.wx-d[open]>summary::after{transform:rotate(-135deg) translate(-3px,-3px)}
.wx-q{padding:2px 0 16px;font-size:14px;line-height:1.6;color:var(--ink);word-break:keep-all}.wx-q>p{margin:0 0 8px!important}.wx-q h4{font-size:13px;font-weight:700;color:var(--mu);margin:16px 0 4px}.wx-b{margin:0 0 12px!important;font-size:14px;line-height:1.6;word-break:keep-all}
.wx-x{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;position:relative}.wx-x input{position:absolute;opacity:0;pointer-events:none}.wx-x label{display:flex;align-items:center;justify-content:center;min-height:44px;border-radius:10px;font-size:13px;font-weight:600;color:var(--mu);cursor:pointer;white-space:nowrap}.wx-x input:checked+label{background:var(--sf);color:var(--a)}.wx-x input:focus-visible+label{outline:2px solid var(--a);outline-offset:1px}
.wx-p{display:none;grid-column:1/-1;padding-top:8px}.wx-p .wx-m{border:0;padding-top:4px}.wx-pl{margin:8px 0 0!important;font-size:14px;color:var(--ink)}#wxX0:checked~.wx-p:nth-of-type(1),#wxX1:checked~.wx-p:nth-of-type(2),#wxX2:checked~.wx-p:nth-of-type(3),#wxX3:checked~.wx-p:nth-of-type(4){display:block}
.wx-ch{display:block;width:100%;max-width:520px;height:auto;margin:2px 0 8px;overflow:visible}.wx-ln{fill:none;stroke:var(--a);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.wx-dt{fill:var(--a);stroke:var(--surface);stroke-width:2}.wx-ex{stroke:var(--mu);stroke-width:1;stroke-dasharray:3 3}.wx-tx{font-size:11px;fill:var(--mu);font-family:var(--font)}
.wx-k{margin:0;display:grid;grid-template-columns:1fr 1fr;gap:0 20px}.wx-k div{display:flex;justify-content:space-between;gap:8px;align-items:baseline;padding:9px 0;border-top:1px solid var(--ln)}.wx-k dt{font-size:13px;color:var(--mu);white-space:nowrap}.wx-k dd{margin:0;font-size:13.5px;font-weight:700;white-space:nowrap}
.wx-c{list-style:none;margin:0;padding:0}.wx-c li{display:flex;align-items:center;gap:8px;min-height:38px;border-bottom:1px solid var(--ln);font-size:13.5px}.wx-c li:last-child{border:0}.wx-c i{flex:none;width:7px;height:7px;border-radius:50%;background:var(--off);box-shadow:inset 0 0 0 1.5px var(--mu)}.wx-c .y i{background:var(--a);box-shadow:none}.wx-c b{font-weight:600;white-space:nowrap}.wx-c span{margin-left:auto;color:var(--mu);font-size:13px;text-align:right}.wx-c em{flex:none;min-width:2.4em;text-align:right;font-style:normal;font-weight:600;font-size:13px;color:var(--mu)}.wx-c .y em{color:var(--a)}
.wx-four{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:0 0 10px;text-align:center;font-size:12.5px}.wx-four span{background:var(--sf);border-radius:10px;padding:10px 2px}
@media (min-width:720px){.wx-g{grid-template-columns:1fr 1fr;gap:32px;align-items:start}.wx-g>div:last-child .wx-m{border:0;padding-top:0}}
@media (max-width:360px){.wx-k{grid-template-columns:1fr}.wx-m{gap:8px}.wx-m>div:first-child b{font-size:15px;white-space:nowrap}.wx-m p i{width:5px}.wx-m p{font-size:12.5px}.wx-c span{font-size:12.5px;white-space:nowrap}.wx-c em{min-width:0}}
@media (prefers-reduced-motion:reduce){.wx-d>summary::after{transition:none}}
.ox .ox-st{font-size:11.5px;color:var(--muted);line-height:1.6;margin:-2px 0 6px}
.ox .ox-sum{font-size:12px;line-height:1.65;margin:0 0 8px;padding:7px 10px;border-radius:10px;background:var(--surface2);border:1px solid var(--line)}
.ox .ox-warn{color:var(--sell);font-weight:700}
.ox-na{color:var(--faint)} .ox-sig{color:var(--ink);font-weight:800} .ox-caut{color:var(--sell);font-weight:700}
.ox-fac{display:inline-block;max-width:260px;overflow:hidden;text-overflow:ellipsis;vertical-align:bottom;text-align:left}
.ox-note{font-size:12.5px;color:var(--muted);padding:8px 2px;line-height:1.6}
.ox-btn{margin-left:6px;padding:3px 10px;border:1px solid var(--line);border-radius:999px;background:var(--surface2);color:var(--text);font-size:12px;cursor:pointer}
.ox-box{border:1px solid var(--line);border-radius:12px;background:var(--surface);padding:8px 10px 10px}
.ox-seg{margin-bottom:8px}
.ox-pick{display:inline-flex;gap:6px;align-items:center;font-size:12px;color:var(--muted);margin:0 0 4px}
.ox-mult{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:8px 12px;margin:4px 0}
.ox-mc{min-width:0;border:1px solid var(--line);border-radius:10px;padding:5px 7px;background:var(--surface)}
.ox-mct{font-size:12.5px;font-weight:700;margin:0 0 2px}
.ox-pickrow{display:flex;flex-wrap:wrap;gap:4px 5px;align-items:center}
.ox-pickrow .chip{font-size:11.5px;padding:3px 9px}
.ox-pick select,.ox-ctl select,.ox-ctl input{font:inherit;font-size:12.5px;padding:5px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);max-width:100%}
.ox-ctl{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0}
.ox-ctl input{flex:1 1 160px;min-width:0}
.ox .chip{border:1px solid var(--line);background:var(--surface);color:var(--muted);font:inherit;font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;cursor:pointer}
.ox .chip.on{background:var(--navy);border-color:var(--navy);color:#fff}
.ox-more{margin-top:6px}
.ox-tabs{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0}
.ox-tabs button{border:1px solid var(--line);background:var(--surface);color:var(--muted);font:inherit;font-size:12px;font-weight:700;padding:4px 9px;border-radius:999px;cursor:pointer}
.ox-tabs button.on{background:var(--navy);border-color:var(--navy);color:#fff}
.ox-lg{display:flex;flex-wrap:wrap;gap:3px 12px;font-size:11.5px;color:var(--muted);margin:4px 0 2px}
.ox-li{display:inline-block;width:18px;height:0;border-top:2px solid var(--ink);vertical-align:middle;margin-right:4px}
.ox-li.avg{border-top:2px dashed var(--muted)} .ox-li.bandk{border-top:8px solid var(--muted);opacity:.25}
.ox-li.nh{border-color:var(--up)} .ox-li.nl{border-color:var(--down)} .ox-li.win{border-top:8px solid var(--sell);opacity:.25}
.ox-li.gA{border-color:var(--ink)} .ox-li.gB{border-top:2px dashed var(--down)} .ox-li.gD{border-top:2px dotted var(--sell)}
.ox-sw{display:inline-block;width:10px;height:10px;border-radius:2px;vertical-align:-1px;margin-right:4px}
.ox-sw.bu{background:var(--up)} .ox-sw.bd{background:var(--down)} .ox-sw.dot{background:var(--ink);border-radius:50%} .ox-sw.base{height:2px;background:var(--muted)}
.ox-sw.neg{background:var(--sell);opacity:.45} .ox-sw.pos{background:var(--buy);opacity:.45}
.ox-cap{font-size:11px;color:var(--muted);line-height:1.6;margin-top:4px}
.ox-h4{font-size:12.5px;font-weight:800;margin:12px 0 4px}
.ox-svg{width:100%;max-width:560px;height:auto;display:block;overflow:visible}
.ox-svg text{font-size:9.5px;fill:var(--muted);font-family:var(--font)}
.ox-svg .ox-lbl{fill:var(--ink);font-weight:700}
.ox-grid{stroke:var(--line);stroke-width:.6} .ox-zero{stroke:var(--faint);stroke-width:.9}
.ox-dline{stroke:var(--ink);stroke-width:.8;stroke-dasharray:3 3;opacity:.5}
.ox-hl{stroke:var(--line);stroke-width:2}
.ox-band{fill:var(--muted);opacity:.18;stroke:none}
.ox-avg{fill:none;stroke:var(--muted);stroke-width:1.6;stroke-dasharray:5 4}
.ox-avg2{fill:none;stroke:var(--navy);stroke-width:1.8}
html[data-theme="dark"] .ox-avg2{stroke:var(--muted)}
.ox-act{fill:none;stroke:var(--ink);stroke-width:2} .ox-actdot{fill:var(--ink)}
.ox-hit{fill:transparent} .ox-hit:hover{fill:var(--ink);fill-opacity:.06}
.ox-nh{fill:none;stroke:var(--up);stroke-width:2} .ox-nl{fill:none;stroke:var(--down);stroke-width:2}
.ox-bu{fill:var(--up)} .ox-bd{fill:var(--down)} .ox-win{fill:var(--sell);opacity:.1}
.ox-gA{fill:none;stroke:var(--ink);stroke-width:2} .ox-gB{fill:none;stroke:var(--down);stroke-width:1.6;stroke-dasharray:5 3} .ox-gD{fill:none;stroke:var(--sell);stroke-width:1.6;stroke-dasharray:2 2}
.ox-flip{stroke:var(--sell);stroke-width:1;stroke-dasharray:2 2}
.ox-pt{fill:var(--ink);fill-opacity:.28} .ox-pt2{fill:var(--ink);fill-opacity:.85;stroke:var(--surface);stroke-width:1.2;cursor:pointer}
.ox-base{fill:var(--muted)} .ox-neg{fill:var(--sell);opacity:.2} .ox-pos{fill:var(--buy);opacity:.2}
.ox-c3h,.ox-c3r,.ox-fir,.ox-fih{display:grid;grid-template-columns:minmax(74px,120px) 1fr minmax(64px,.55fr);gap:8px;align-items:center}
.ox-c3h,.ox-fih{font-size:10.5px;color:var(--muted);margin:4px 0 2px}
.ox-c3r,.ox-fir{font-size:12px;padding:3px 0;border-top:1px solid var(--line)}
.ox-c3r{cursor:pointer} .ox-c3r:hover{background:var(--surface2)}
.ox-c3n,.ox-fir>span:first-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ox-c3a,.ox-c3b{position:relative;height:16px;display:block}
.ox-mid{position:absolute;left:50%;top:0;bottom:0;border-left:1px dashed var(--faint)}
.ox-c3b .ox-mid{display:none}
.ox-ci{position:absolute;top:7px;height:2px;background:var(--muted)}
.ox-dot{position:absolute;top:3px;width:10px;height:10px;margin-left:-5px;border-radius:50%;background:var(--ink)}
.ox-bar{position:absolute;left:0;top:3px;height:10px;border-radius:0 3px 3px 0;background:var(--navy);opacity:.6}
html[data-theme="dark"] .ox-bar{background:var(--muted)}
.ox-hb{position:absolute;top:3px;height:10px;border-radius:2px} .ox-hb.bu{background:var(--up)} .ox-hb.bd{background:var(--down)}
.ox-tick{position:absolute;top:1px;width:2px;height:14px;margin-left:-1px;border-radius:1px} .ox-tick.bu{background:var(--up)} .ox-tick.bd{background:var(--down)}
.ox-c3a em,.ox-c3b em{position:absolute;right:0;top:-1px;font-style:normal;font-size:11px;color:var(--ink);background:var(--surface);padding-left:3px;line-height:18px}
.ox-c3a small{color:var(--faint);font-weight:400}
.ox-tw{overflow-x:auto;-webkit-overflow-scrolling:touch;margin-top:6px;border:1px solid var(--line);border-radius:10px;max-width:100%}
.ox-t{border-collapse:collapse;font-size:12px;min-width:100%;white-space:nowrap}
.ox-t th,.ox-t td{padding:5px 7px;border-bottom:1px solid var(--line);text-align:right}
.ox-t th{background:var(--surface2);font-size:11px;color:var(--muted);font-weight:700}
.ox-t th button{all:unset;cursor:pointer}
.ox-t td:first-child,.ox-t th:first-child{position:sticky;left:0;background:var(--surface);text-align:left;z-index:1}
.ox-t th:first-child{background:var(--surface2)}
.ox-t .ox-l{text-align:left;white-space:normal;min-width:160px}
.ox-t tr[data-ox]{cursor:pointer} .ox-t tr[data-ox]:hover td{background:var(--surface2)}
.ox-t tr.on td{background:var(--navy-soft)}
.ox-heat td{text-align:center;min-width:34px;color:var(--ink)}
.ox-rot td{min-width:24px}
.ox-ty{display:inline-block;font-size:10.5px;font-weight:700;border-radius:6px;padding:1px 6px;white-space:nowrap}
.ox-ty.t1{color:var(--up);background:rgba(229,72,77,.1)} .ox-ty.t2{color:var(--sell);background:rgba(240,135,43,.12)}
.ox-ty.t3{color:var(--navy);background:var(--navy-soft)} .ox-ty.t4{color:var(--down);background:rgba(47,111,237,.1)}
html[data-theme="dark"] .ox-ty.t3{color:var(--ink)}
.ox-card{margin-top:10px;border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--surface)}
.ox-card h3{font-size:14px;margin:0 0 6px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.ox-kv{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:2px 14px;font-size:12px;margin-top:6px}
.ox-kv>div{display:flex;justify-content:space-between;gap:8px;border-bottom:1px dashed var(--line);padding:3px 0}
.ox-kv>div>span:first-child{color:var(--muted)}
.ox-x{margin-left:auto;border:0;background:transparent;color:var(--muted);font-size:16px;cursor:pointer;padding:0 4px}
.ox .ox-sub{font-size:11.5px;color:var(--muted);line-height:1.6}
.ox .cr-box{margin-top:10px;background:var(--surface)}
.ox-rk{border-top:1px solid var(--line);padding:6px 0}
.ox-rkl{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}
.ox-rkl button{border:1px solid var(--line);background:var(--surface);color:var(--ink);font:inherit;font-size:11.5px;padding:2px 7px;border-radius:7px;cursor:pointer}
.ox-val summary{font-size:11.5px;color:var(--muted);cursor:pointer;margin-top:4px}
.ox-ul{margin:4px 0 8px 18px;padding:0;font-size:12px;line-height:1.7}
.ox-foot{font-size:11px;color:var(--faint);margin-top:8px}
@media(max-width:520px){.ox-c3h,.ox-c3r,.ox-fir,.ox-fih{grid-template-columns:78px 1fr 62px;gap:6px}.ox-kv{grid-template-columns:1fr}.ox-wide{display:none}.ox-fac{max-width:180px}}
.ox-ez{font-size:12px;line-height:1.65;background:var(--surface2);border-radius:8px;padding:5px 9px;margin:6px 0 4px}
.ox-ezmore{font-size:12px;color:var(--muted);line-height:1.7;margin:10px 0 4px;padding:7px 10px;border:1px dashed var(--line);border-radius:10px}`;
    document.head.appendChild(s);
  }

  /* ── 이벤트(패널 안에서만) ── */
  function scrollTo(id) { setTimeout(() => { const el = document.getElementById(id); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 30); }
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-ox]");
    if (!b || !b.closest("#oxPanel")) return;
    const p = b.dataset.ox.split(":"), a = p[0], v = p[1];
    if (a === "tab") S.tab = v;
    else if (a === "pick") { S.sel = v; S.theme = v; S.es = v; rerender(); scrollTo("oxCard"); return; }
    else if (a === "close") S.sel = null;
    else if (a === "chart") { S.theme = v; if (window.GL && window.GL.ms) window.GL.ms.set("ox-core", [v]); S.tab = p[2] || "c1"; rerender(); scrollTo("oxCharts"); return; }
    else if (a === "c3") S.c3 = v;
    else if (a === "c3all") S.c3all = !S.c3all;
    else if (a === "or") S.or = v;
    else if (a === "dt") { S.dt = v; S.open.more = true; if (p[2]) { S.es = p[2]; S.theme = p[2]; } rerender(); if (p[2]) scrollTo("oxPanel"); return; }
    else if (a === "sort") { if (S.sort === v) S.dir = -S.dir; else { S.sort = v; S.dir = v === "A" || v === "name" || v === "type" || v === "site" ? 1 : -1; } }
    else if (a === "per") S.per = v;
    else if (a === "heat") S.heat = v;
    else if (a === "es") { S.es = v; if (p[2] === "hz" && window.GL && window.GL.ms) window.GL.ms.set("ox-hz", [v]); }
    else if (a === "esall") S.esAll = !S.esAll;
    else if (a === "retry") { if (S.st[v] !== "loading") { delete S.st[v]; load(v); } }
    else return;
    rerender();
  });
  document.addEventListener("keydown", e => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const b = e.target.closest && e.target.closest("[data-ox][role=button]");
    if (b && b.closest("#oxPanel")) { e.preventDefault(); b.click(); }
  });
  document.addEventListener("change", e => {
    const t = e.target.closest && e.target.closest("[data-oxsel]");
    if (!t || !t.closest("#oxPanel")) return;
    const k = t.dataset.oxsel;
    if (k === "theme") S.theme = t.value;
    else if (k === "type") S.type = t.value;
    else if (k === "es") S.es = t.value;
    else if (k === "otk") S.otk = t.value;
    if (k === "type") { const el = document.getElementById("oxTbl"); if (el && S.data.core) { el.innerHTML = tableHtml(S.data.core); return; } }
    rerender();
  });
  document.addEventListener("input", e => {
    const t = e.target.closest && e.target.closest("[data-oxq]");
    if (!t || !t.closest("#oxPanel")) return;
    S.q = t.value;
    const el = document.getElementById("oxTbl");
    if (el && S.data.core) el.innerHTML = tableHtml(S.data.core);   // 표만 다시 그려 입력 칸 포커스를 지킨다
  });
  document.addEventListener("toggle", e => {
    const d = e.target;
    if (!d || !d.matches || !d.matches("details[data-oxd]") || !d.closest("#oxPanel")) return;
    const k = d.dataset.oxd, was = !!S.open[k];
    S.open[k] = d.open;
    if (d.open && !was) rerender();               // 펼칠 때만 내용을 만든다(접힌 동안은 비용 0)
  }, true);

  /* 화면 연결점(2026-12-15 원호스트 허락 요청 — 메뉴 재구성): '옵션·경제' 탭(econ.js)의 ② 아코디언 안에서만 그린다.
     테마랭킹 화면에서는 더 이상 그리지 않는다(중복 렌더링 없음). 미국 분기 동시만기 분석이라 시장 선택과 무관하게 미국 자료만 쓴다. */
  window.opexSectionHtml = function (o) {
    try {
      css();
      if (o && o.embed && S.open.off == null) S.open.off = true;   // 탭 안에서는 아코디언이 이미 접혀 있으므로 과거 통계를 한 번 더 접지 않는다
      return panel();
    } catch (e) {
      return "";
    }
  };
  /* D−5~D+5 자동 펼침 판단용 — econ.js가 부른다 */
  window.opexPhaseInfo = function () {
    try {
      const ph = phase(), T = wxWhen();
      return { active: ph.mode !== "off", mode: ph.mode, label: T ? (T.days ? `다음 만기 ${md(T.nx)}(${dw(T.nx)})` : "오늘 만기일") : "" };
    } catch (e) {
      return { active: false, label: "" };
    }
  };
})();
