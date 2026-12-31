# apply.py가 불러서 rep()으로 고친다
def patch(rep):
    G = "robot-log.js"
    rep(G, "  const px = (b, v) => b.id === 'dkr' || b.id === 'x3' ? `${Math.round(v).toLocaleString()}원` : `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;",
"""  /* 원화 병기: 그 거래일(d)의 고시환율. d가 없으면 붙이지 않는다. 자산 합계는 만 원까지만 */
  const wo = (v, d, big) => d && v != null && typeof wonTxt === 'function' ? wonTxt(v, d, big) : '', kwb = t => t ? `<i class="kw" data-noi18n>${esc(t.trim())}</i>` : '';
  const px = (b, v, d) => b.id === 'dkr' || b.id === 'x3' ? `${Math.round(v).toLocaleString()}원` : `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` + wo(v, d);
  const kp = (b, v, d) => b.id === 'dkr' || b.id === 'x3' ? '' : kwb(wo(v, d)), kk = (b, v, d, k) => b.cur === '$' ? kwb(wo(v, d, k || 1)) : '';
  /* 기록에 저장된 문장 속 달러 금액 뒤에 그날 환율의 원화를 붙인다(기록 파일은 그대로) */
  const sw = (t, d, V) => String(t).replace(/\\$([\\d,]+(?:\\.\\d+)?)/g, (m, a) => { const n = +a.replace(/,/g, ''), e = V && !a.includes('.') ? V.find(v => Math.round(Math.abs(v)) === n) : null; return m + wo(e == null ? n : Math.abs(e), d, 1); }).replace(/([\\d,]+)달러/g, (m, a) => m + wo(+a.replace(/,/g, ''), d, 1));
  /* 문장에는 반올림한 달러만 있다. 원화는 같은 날 거래의 반올림 전 값(또는 그 합)으로 계산해 아래 표와 맞춘다 */
  const xv = (b, o) => { const V = [], S = {}; (o.legs || []).forEach(x => { const t = x[0] !== 'tax' && Number.isInteger(x[1]) && b.T ? b.T[x[1]] : x[1]; if (typeof t === 'number') V.push(t); else if (t && typeof t === 'object') ['gain', 'a'].forEach(f => { if (t[f] != null) { const k = f + (t.k || x[0]); V.push(t[f]); S[k] = (S[k] || 0) + t[f]; } }); }); return V.concat(Object.values(S)); };""")
    rep(G, "const am = (b, v) => { const s = v < 0 ? '−' : '', a = Math.abs(v); if (b.cur === '$') return `${s}$${Math.round(a).toLocaleString()}`;",
           "const am = (b, v, d) => { const s = v < 0 ? '−' : '', a = Math.abs(v); if (b.cur === '$') return `${s}$${Math.round(a).toLocaleString()}` + wo(v, d, 1);")
    rep(G, "const sg = (b, v) => (v > 0 ? '+' : '') + am(b, v);", "const sg = (b, v, d) => (v > 0 ? '+' : '') + am(b, v, d);")
    # 차트: 축 아래 한 줄 + 짚은 값
    rep(G, "R = o.right || 46, T = 22", "R = (o.right || 46) + (o.w ? 16 : 0), T = 22")
    rep(G, "[lo, hi].forEach(v => { h += `<text x=\"${w - R + 6}\" y=\"${Y(v) + 4}\">${esc(o.f(v))}</text>`; });",
           "[lo, hi].forEach(v => { h += `<text x=\"${w - R + 6}\" y=\"${Y(v) + 4}\">${esc(o.f(v))}</text>`; const k = o.w ? o.w(v, o.x[n - 1]).trim().replace(/[()]/g, '') : ''; if (k) h += `<text class=\"kw\" x=\"${w - R + 6}\" y=\"${Y(v) + 17}\">${esc(k)}</text>`; });")
    rep(G, "${esc(l.n ? l.n + ' ' : '')}${esc(o.f(l.v[i]))}</span>`", "${esc(l.n ? l.n + ' ' : '')}${esc(o.f(l.v[i]) + (o.w ? o.w(l.v[i], o.x[i]) : ''))}</span>`")
    rep(G, "h: 215, right: 40, f: v =>", "h: 215, right: 40, w: (v, d) => wo(v, d), f: v =>")
    rep(G, "key: [`▲ 매수 ${ms(e.d)} $${e.p.toFixed(2)}`, `▼ 매도 ${ms(e.x)} $${e.xp.toFixed(2)}`]", "key: [`▲ 매수 ${ms(e.d)} $${e.p.toFixed(2)}${wo(e.p, e.d)}`, `▼ 매도 ${ms(e.x)} $${e.xp.toFixed(2)}${wo(e.xp, e.x)}`]")
    rep(G, "h: 160, f: v =>", "h: 160, w: (v, d) => wo(v, d), f: v =>")
    rep(G, "key: [`▲ 매수 ${ms(t.d)} $${t.p.toFixed(2)}`, `▼ 매도 ${ms(t.x)} $${t.xp.toFixed(2)}`]", "key: [`▲ 매수 ${ms(t.d)} $${t.p.toFixed(2)}${wo(t.p, t.d)}`, `▼ 매도 ${ms(t.x)} $${t.xp.toFixed(2)}${wo(t.xp, t.x)}`]")
    rep(G, "h: 140, right: b.cur === '$' ? 52 : 60, f: v =>", "h: 140, right: b.cur === '$' ? 52 : 60, w: b.cur === '$' ? (v, d) => wo(v, d, 1) : null, f: v =>")
    # 계좌 요약·표(자산은 기록 마지막 날 환율)
    rep(G, "<td>${am(b, c[1])}</td><td>${c[2] ? am(b, c[2]) : '–'}</td>", "<td>${am(b, c[1])}${kk(b, c[1], D.asof)}</td><td>${c[2] ? am(b, c[2]) + kk(b, c[2], D.asof) : '–'}</td>")
    rep(G, "'100만 원' : '700달러'}, 모두 ${am(b, b.seed)}을", "'100만 원' : '700달러'}, 모두 ${am(b, b.seed, D.asof)}을")
    rep(G, "<dd>${am(b, b.yd)}</dd>`", "<dd>${am(b, b.yd)}${kk(b, b.yd, D.asof)}</dd>`")
    rep(G, ": am(b, r[1]).replace(' 원', '')}</small>", ": am(b, r[1]).replace(' 원', '')}</small>${kk(b, r[1], D.asof, 2)}")
    rep(G, ": am(b, v).replace(' 원', '')}<small class", ": am(b, v).replace(' 원', '')}${kk(b, v, D.asof, 2)}<small class")
    rep(G, "${sg(b, b.real)}</span>`], ['배당금', b.div ? am(b, b.div) : '수익률에 포함'], b.win == null ? ['한 해 배당', am(b, b.yd)]",
           "${sg(b, b.real)}</span>${kk(b, b.real, D.asof)}`], ['배당금', b.div ? am(b, b.div) + kk(b, b.div, D.asof) : '수익률에 포함'], b.win == null ? ['한 해 배당', am(b, b.yd) + kk(b, b.yd, D.asof)]")
    rep(G, "<strong>${am(b, b.now)}</strong><b class", "<strong>${am(b, b.now)}</strong>${kk(b, b.now, D.asof)}<b class")
    rep(G, "`${am(b, b.seed)}을 15년 동안 나눠 넣었어요` : `${am(b, b.seed)}${b.cur === '₩' || /원$/.test(am(b, b.seed)) ? '으로' : '로'} 시작 · ${since(b)}`}</p>",
           "`${am(b, b.seed, D.asof)}을 15년 동안 나눠 넣었어요` : `${am(b, b.seed, b.curve && b.curve[0] && b.curve[0][0])}${b.cur === '₩' || /원\\)?$/.test(am(b, b.seed, D.asof)) ? '으로' : '로'} 시작 · ${since(b)}`}</p>${b.cur === '$' && typeof fxNote === 'function' && fxNote(D.asof, 1) ? `<p class=\"s\">수익률은 달러 기준이에요. ${esc(fxNote(D.asof, 1))}이고, 지난 매매는 그날 환율이에요.</p>` : ''}")
    # 체결·주문·보유
    rep(G, "const tax = (b, g) =>", "const tax = (b, g, d) =>")
    rep(G, "['세금 22%까지 빼면', sg(b, g * .78), cl(g)]", "['세금 22%까지 빼면', sg(b, g * .78, d), cl(g)]")
    rep(G, "[g > 0 ? '번 돈(비용 뺀)' : '손실(비용 포함)', sg(b, g), cl(g)], tax(b, g),", "[g > 0 ? '번 돈(비용 뺀)' : '손실(비용 포함)', sg(b, g, d), cl(g)], tax(b, g, d),")
    rep(G, "<span class=\"r\">${am(b, -v)}</span></div>`; if (k0 === 'miss')", "<span class=\"r\">${am(b, -v)}${kk(b, -v, d)}</span></div>`; if (k0 === 'miss')")
    rep(G, "r = `${am(b, t.a)}<small>${t.p ? px(b, t.p) : ''}</small>`; rows = [['체결 가격', t.p ? px(b, t.p) :", "r = `${am(b, t.a)}${kk(b, t.a, d)}<small>${t.p ? px(b, t.p) : ''}</small>`; rows = [['체결 가격', t.p ? px(b, t.p, d) :")
    rep(G, "['금액', am(b, t.a)]]; if (!f) rows.push(['익절 지정가', t.tp ? px(b, t.tp) : '없음']", "['금액', am(b, t.a, d)]]; if (!f) rows.push(['익절 지정가', t.tp ? px(b, t.tp, d) : '없음']")
    rep(G, "r = `${px(b, p)}<small>${f ? '+3%'", "r = `${px(b, p)}${kp(b, p, d)}<small>${f ? '+3%'")
    rep(G, "rows = [['지정가', px(b, p)], ['수량', t.q == null", "rows = [['지정가', px(b, p, d)], ['수량', t.q == null")
    rep(G, "r = `${px(b, t.tp)}<small>미체결</small>`; rows = [['지정가', px(b, t.tp)]", "r = `${px(b, t.tp)}${kp(b, t.tp, d)}<small>미체결</small>`; rows = [['지정가', px(b, t.tp, d)]")
    rep(G, "r = `<span class=\"${cl(g)}\">${sg(b, g)}</span><small>${pc(rr)}</small>`; rows = [['체결 가격', p ? px(b, p) :", "r = `<span class=\"${cl(g)}\">${sg(b, g)}</span>${kk(b, g, d)}<small>${pc(rr)}</small>`; rows = [['체결 가격', p ? px(b, p, d) :")
    rep(G, "['산 가격', `${px(b, t.p)} (${ms(t.d)})`]", "['산 가격', `${px(b, t.p, t.d)} · ${ms(t.d)}`]")
    rep(G, "`<span class=\"${cl(t)}\">${sg(b, t)}</span>` : am(b, t)}</span></summary>", "`<span class=\"${cl(t)}\">${sg(b, t)}</span>` : am(b, t)}${kk(b, t, o.d)}</span></summary>")
    rep(G, "<span class=\"r\">${am(b, (h[2] + h[3]) * h[5])}<small", "<span class=\"r\">${am(b, (h[2] + h[3]) * h[5])}${kk(b, (h[2] + h[3]) * h[5], D.asof)}<small")
    rep(G, "<span class=\"r\">${p[4] ? am(b, p[4]) : ''}<small", "<span class=\"r\">${p[4] ? am(b, p[4]) + kk(b, p[4], D.asof) : ''}<small")
    rep(G, "종가 $${p[3]}</small>", "종가 $${p[3]}${wo(p[3], D.asof)}</small>")
    rep(G, "<small>${am(b, b.now * p[2])}</small>", "<small>${am(b, b.now * p[2])}</small>${kk(b, b.now * p[2], D.asof)}")
    rep(G, "100%<small>${am(b, b.now)}</small>", "100%<small>${am(b, b.now)}</small>${kk(b, b.now, D.asof)}")
    rep(G, "${ms(t.d)} ${t.p ? px(b, t.p) : ''} 매수${t.q", "${ms(t.d)} ${t.p ? px(b, t.p, t.d) : ''} 매수${t.q")
    rep(G, "`${am(b, t.a)}<small>산 금액</small>` : `${am(b, v)}<small class", "`${am(b, t.a)}${kk(b, t.a, t.d)}<small>산 금액</small>` : `${am(b, v)}${kk(b, v, d)}<small class")
    rep(G, "${rest != null ? am(b, rest) : '나머지'}", "${rest != null ? am(b, rest) + kk(b, rest, d) : '나머지'}")
    rep(G, "<span class=\"r\">${am(b, -b.tax26)}</span>", "<span class=\"r\">${am(b, -b.tax26)}${kk(b, -b.tax26, D.asof)}</span>")
    rep(G, "<span class=\"r\">${px(b, h[6])}<small>${`지금 ${px(b, h[5])} ·", "<span class=\"r\">${px(b, h[6])}${kp(b, h[6], D.asof)}<small>${`지금 ${px(b, h[5], D.asof)} ·")
    rep(G, "종가까지 · ${qty(t.q)}`, px(b, t.tp), '지정가')", "종가까지 · ${qty(t.q)}`, px(b, t.tp, d), '지정가')")
    rep(G, "x.say.map(esc).join(' ')", "(V => x.say.map(t => esc(sw(t, x.d, V))).join(' '))(xv(b, x))")
    rep(G, "concat(o.say).map(t => `<p>${esc(t)}</p>`)", "concat(o.say).map((V => t => `<p>${esc(sw(t, o.d, V))}</p>`)(xv(b, o)))")
    rep(G, "rows = t.ev.concat([['주문'", "rows = t.ev.map(e => [e[0], sw(e[1], t.s)]).concat([['주문'")
    rep(G, "t.ev.map(e => `${e[0]} ${e[1]}`)", "t.ev.map(e => `${e[0]} ${sw(e[1], t.s)}`)")
    rep(G, "'100만 원' : '700달러'}, 모두", "'100만 원' : '700달러' + wo(700, D.asof)}, 모두")
    # AI 비서 답
    rep(G, "시가${t.p ? ` ${px(b, t.p)}` : ''}에 샀어요.`", "시가${t.p ? ` ${px(b, t.p, t.d)}` : ''}에 샀어요.`")
    rep(G, "${t.xp ? `${px(b, t.xp)}에 ` : ''}팔아 ${pc(t.r)}, ${am(b, Math.abs(t.gain))} ${t.gain", "${t.xp ? `${px(b, t.xp, t.x)}에 ` : ''}팔아 ${pc(t.r)}, ${am(b, Math.abs(t.gain), t.x)} ${t.gain")
    # 로봇 자료를 열 때 옛 환율도 함께(실패해도 로봇 화면은 그대로 열린다)
    rep("robot-ui.js", "json(LOG), json(GUIDE), json(CROSS), dash()]).then(a =>", "json(LOG), json(GUIDE), json(CROSS), dash(), typeof loadFxHist === \"function\" ? Promise.all([fxP, loadFxHist()]).catch(() => 0) : 0]).then(a =>")
    X = "robot-cross.js"
    rep(X, "cur = (t, v) => t.m === 'KR' ? `${Math.round(v).toLocaleString('en-US')}원` : `$${v.toFixed(2)}`;", "cur = (t, v, d) => t.m === 'KR' ? `${Math.round(v).toLocaleString('en-US')}원` : `$${v.toFixed(2)}${typeof wonTxt === 'function' ? wonTxt(v, d) : ''}`;")
    rep(X, "['체결가', cur(t, t.p)]", "['체결가', cur(t, t.p, t.d)]")
    rep(X, "['매도가', cur(t, t.xp)]", "['매도가', cur(t, t.xp, t.x)]")
    # 활용법의 매매 표
    Q = "robot-guide.js"
    rep(Q, "cur = v => v == null ? null : kr ? `${Math.round(v).toLocaleString('en-US')}원` : `$${v.toFixed(2)}`, p =", "wd = T && T.d ? T.d : t[0], cur = v => v == null ? null : kr ? `${Math.round(v).toLocaleString('en-US')}원` : `$${v.toFixed(2)}${typeof wonTxt === 'function' && /^\\d{8}$/.test(wd) ? wonTxt(v, wd) : ''}`, p =")
    rep(Q, "신호 날 종가)$/.test(x[0])).map(x => `${x[0]} ${x[1]}`)", "신호 날 종가)$/.test(x[0])).map(x => `${x[0]} ${String(x[1]).replace(/\\$([\\d,]+(?:\\.\\d+)?)/g, (m, a) => m + (typeof wonTxt === 'function' ? wonTxt(+a.replace(/,/g, ''), T.s) : ''))}`)")
    S = "robot-ui.css"
    rep(S, ".rl .m3 dd,.rl .m3 dt{white-space:nowrap}", ".rl .m3 dd,.rl .m3 dt{white-space:nowrap}\n.rl .kw{display:block;font-style:normal;font-size:12px;line-height:1.35;font-weight:400;color:var(--sub);white-space:nowrap;letter-spacing:-.2px}.rl .ac .a1 .kw{display:inline;font-size:13.5px}.rl td .kw,.rl th .kw{font-size:11px;letter-spacing:-.4px}.rl svg text.kw{font-size:10.5px}")
