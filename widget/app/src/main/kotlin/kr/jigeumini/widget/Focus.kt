package kr.jigeumini.widget

import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import java.time.LocalDate

/* 한 가지에 집중하는 위젯 셋 — 신호 / 옵션·경제 / 실적 캘린더. 값은 모두 저장된 그대로이고 여기서 계산하는 것은 배치뿐이다. */

private const val DP = TypedValue.COMPLEX_UNIT_DIP
private val WD = listOf("월", "화", "수", "목", "금", "토", "일")
private fun LocalDate.md() = "$monthValue.$dayOfMonth"
private fun LocalDate.wd() = WD[dayOfWeek.value - 1]
/** 펼친 화면만큼 넓은지 */
private val Look.spread get() = w >= 560
internal val Look.wide get() = w >= 560 && h >= 590

/** 위젯 안에서 밀어 볼 수 있는 목록. 줄을 누르면 template이 줄마다 적힌 곳으로 간다. */
private fun Look.fill(id: Int, x: List<RemoteViews>) {
  val b = RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(false).setViewTypeCount(4); x.forEachIndexed { i, v -> b.addItem(i.toLong(), v) }
  r.setRemoteAdapter(id, b.build())
  r.setPendingIntentTemplate(id, PendingIntent.getActivity(c, 3, Intent(Intent.ACTION_VIEW, null, c, SiteActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE))
}
private fun jump(p: String, ticker: String? = null) = Intent().setData(Uri.Builder().scheme("jg").authority("go").appendPath(p).apply { if (ticker != null) appendQueryParameter("t", ticker) }.build())
private fun Look.note(x: String) = row(R.layout.r_note).also { t(R.id.nt, x, 10.5f, 0, it) }

// ── 신호 집중: 켜진 신호 종목만, 황금 → 기회 → 정밀 → 매수로 묶어 모두
internal fun Look.signals() {
  val room = w - 16 - 26; val half = if (spread) (room - 18) / 2 else room
  t(R.id.big, if (s.all > 0) "신호 ${s.all}종목" else "켜진 신호 없음", 19f); t(R.id.side, regime, 12.5f); show(R.id.bar, bars(room) > 0)
  show(R.id.list, s.stocks.isNotEmpty()); show(R.id.none, s.stocks.isEmpty()); t(R.id.none, "지금 켜진 신호가 없어요", 13.5f)
  val o = ArrayList<RemoteViews>()
  Grade.entries.forEach { g -> val x = s.stocks.filter { it.grade == g }; if (x.isEmpty()) return@forEach
    o += row(R.layout.r_sec).also { v -> v.setInt(R.id.sc_b, "setBackgroundResource", g.bar); t(R.id.sc_n, g.full, 12.5f, g.ink, v); t(R.id.sc_c, "${x.size}", 12.5f, 0, v); v.setOnClickFillInIntent(R.id.sc, jump("signals")) }
    x.chunked(if (spread) 2 else 1).forEach { p -> o += row(R.layout.r_sig).also { v ->
      if (p.any { it.won != null }) v.setViewLayoutHeight(R.id.sl, maxOf(34f, pair(13.5f, 10f) + 1), DP)
      cell(v, p[0], half, R.id.st1, R.id.sn1, R.id.sk1, R.id.sp1, R.id.sw1, R.id.sg1); v.setViewVisibility(R.id.st2, if (!spread) View.GONE else if (p.size > 1) View.VISIBLE else View.INVISIBLE)
      if (p.size > 1) cell(v, p[1], half, R.id.st2, R.id.sn2, R.id.sk2, R.id.sp2, R.id.sw2, R.id.sg2) } } }
  if (s.baseUs != null || s.baseKr != null) o += note("가격은 종가 · " + listOfNotNull(s.baseUs?.let { "미국 $it" }, s.baseKr?.let { "한국 $it" }).joinToString(" · "))
  if (s.fxRate != null) o += note("원화는 ${Clock.md(s.fxDay)} 고시환율 · 1달러 ${String.format(java.util.Locale.US, "%,.1f", s.fxRate)}원") else if (s.fxNo) o += note("원화는 환율 자료 미확인")
  fill(R.id.list, o)
  hits(); tap(R.id.sum, "signals"); tap(R.id.bar, "signals"); tap(R.id.side, "brief"); stale(true, R.id.sum, R.id.bar, R.id.list)
}
/** 나라별 과거 적중률 한 칸(처음은 미국). 종목 목록이 넉넉히 남을 때만 놓는다 — 종목이 먼저다 */
private fun Look.hits() {
  val land = Store.land(c, id); val x = s.hits(land)?.takeIf { h >= if (s.stocks.isEmpty()) 250f else 330f }
  show(R.id.hit, x != null); if (x == null) return
  listOf("us" to R.id.hl_u, "kr" to R.id.hl_k).forEach { (k, v) -> val sel = k == land; t(v, if (k == "kr") "한국" else "미국", 12f, if (sel) R.color.blue else R.color.faint); r.setInt(v, "setBackgroundResource", if (sel) R.drawable.day_sel else 0)
    r.setContentDescription(v, (if (k == "kr") "한국" else "미국") + if (sel) " 적중률을 보고 있어요" else " 적중률로 바꾸기")
    r.setOnClickPendingIntent(v, PendingIntent.getBroadcast(c, 0, Intent(c, Tap::class.java).setAction("land").setData(Uri.parse("jg://land/$id/$k")), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)) }
  // 좁은 칸에서는 숫자를 줄이지 않고 % 기호를 이름표로 옮겨 숫자 사이를 띄운다
  fun col(l: String) = (w - 16 - 14 - maxOf(76f, len(l, 10.5f)) - 10) / 4
  val long = "5거래일 적중률"; val tight = len("88.8%", 15f) + 6 > col(long); val lab = if (tight) "5일 적중률 %" else long; t(R.id.hl_t, lab, 10.5f)
  val say = x.s.map { v -> v?.let { String.format(java.util.Locale.US, if (tight) "%.1f" else "%.1f%%", it) } ?: "–" }; val z = say.minOf { fit(it, 15f, col(lab) - if (tight) 5 else 0, 11f) }
  listOf(R.id.h1 to R.id.v1, R.id.h2 to R.id.v2, R.id.h3 to R.id.v3, R.id.h4 to R.id.v4).forEachIndexed { i, (a, b) -> t(a, Grade.entries[i].brief, 11f, Grade.entries[i].ink); t(b, say[i], z) }
  r.setOnClickPendingIntent(R.id.hv, go("hit", land)); r.setContentDescription(R.id.hv, (if (land == "kr") "한국" else "미국") + " ${x.n}종목, 신호가 켜지고 5거래일 뒤 오른 비율. " + Grade.entries.mapIndexed { i, g -> "${g.full} ${say[i]}" }.joinToString(", "))
}
private fun Look.cell(v: RemoteViews, x: Stock, room: Float, box: Int, nm: Int, code: Int, price: Int, won: Int, chg: Int) {
  val left = room - 61 - 6 - maxOf(len(x.price, 13.5f), len(x.won, 10f)); val z = fit(x.name, 14f, left, 11f); val k = if (x.short == x.t && left - len(x.name, z) - 5 > len(x.t, 10.5f) + 1) x.t else ""
  t(nm, x.name, z, 0, v); v.setViewLayoutWidth(nm, minOf(len(x.name, z) + 1, left), DP); t(code, k, 10.5f, 0, v); t(price, x.price, 13.5f, 0, v); t(won, x.won ?: "", 10f, 0, v); v.setViewVisibility(won, if (x.won == null) View.GONE else View.VISIBLE); t(chg, pct(x.chg), 13f, dir(x.chg), v); v.setOnClickFillInIntent(box, jump("stock", x.t))
}

// ── 옵션·경제 집중: 시장 요약 · 공포·탐욕 게이지 · 뉴스 보도량(자리가 되면 관찰 테마와 지표까지)
internal fun Look.economy() {
  val e = s.eco; val room = w - 16 - 24
  t(R.id.hd_nm, "옵션·경제", 14f); listOf(R.id.g1, R.id.g2, R.id.nw, R.id.obs).forEach { show(it, e != null) }; show(R.id.ec_x, e == null); show(R.id.ec_l, e != null)
  if (spread) show(R.id.btm, e != null)
  tap(R.id.eco, "econ"); tap(R.id.nw, "econ"); tap(R.id.obs, "econ"); stale(true, R.id.ec_l, R.id.ec_p, R.id.g1, R.id.g2, R.id.nw, R.id.obs)
  if (e == null) { show(R.id.ec_p, false); return t(R.id.ec_x, if (st.busy) "옵션·경제 요약을 받는 중이에요" else "옵션·경제 요약을 아직 받지 못했어요", 13f) }
  // 시장 요약
  val word = if (e.old) "이전 자료" else e.phase ?: ""; t(R.id.ec_rg, word, 11.5f, if (e.old || e.tone == "c") R.color.cau else if (e.tone == "p") R.color.pos else R.color.blue); show(R.id.ec_rg, word.isNotEmpty())
  val hw = room - len(word, 11.5f) - 26; val one = e.head.joinToString(" "); val big = if (spread) 18f else 16f; val z1 = fit(one, big, hw, 14f)
  val h1 = if (len(one, z1) <= hw - 1 || e.head.size < 2) one else e.head.joinToString("\n"); val zh = if ('\n' in h1) fit(e.head.maxBy { it.length }, big, hw, 12f) else z1; t(R.id.ec_h, h1, zh)
  t(R.id.ec_p, listOfNotNull(e.day?.let { "$it 미국 마감" }, e.sub).joinToString(" · "), 11.5f)
  val sub = 3 + tall(listOfNotNull(e.day?.let { "$it 미국 마감" }, e.sub).joinToString(" · "), 11.5f, room, 2, 1.08f)
  val top = 17 + 24 + 5 + tall(h1, zh, hw, 2, 1.06f)
  // 게이지: 접은 화면은 두 칸씩 두 줄, 펼친 화면은 네 칸 한 줄
  val g = e.gauges.take(4); val across = if (spread) 4 else 2; val lines = (g.size + across - 1) / across; var num = 23f; var base = 13 + lh(11.5f) + lh(num) + 9
  // 관찰·지표
  val two = if (spread && !wide) (w - 22) / 2 - 16 else w - 32; val half = (two - 7) / 2 - 18; var nameH = 0f; var whyH = 0f
  fun ob(k: Int, n: Int, y: Int, name: String, x: Watch?) { val a = x?.names.orEmpty().take(2); val l = if (a.isEmpty()) "지금은 없어요" else a.joinToString("\n"); val q = if (a.isEmpty()) 12f else fit(a.maxBy { it.length }, 13f, half)
    t(k, name, 11.5f); t(n, l, q, if (a.isEmpty()) R.color.sub else R.color.ink); t(y, x?.why, 10.5f); nameH = maxOf(nameH, tall(l, q, half, 2, 1.06f)); whyH = maxOf(whyH, tall(x?.why, 10.5f, half, 2)) }
  ob(R.id.opt, R.id.opn, R.id.opw, "긍정적 관찰", e.good); ob(R.id.oct, R.id.ocn, R.id.ocw, "주의 관찰", e.bad)
  val obs = 16 + 16 + lh(11.5f) + nameH; val why = 2 + whyH; val fx = e.facts.filter { it.first != "세계 긴장도" }; val fh = 5 + fx.size * 22f
  // 뉴스: 세계·미국 증시에서 평소보다 늘어난 것. 막대는 보여 주는 것 가운데 가장 큰 배수를 끝으로 한 길이
  val nr = maxOf(e.world.size + e.us.size, 1); val few = maxOf(minOf(e.world.size, 1) + minOf(e.us.size, 1), 1); fun nh(n: Int) = 17 + lh(12f) + n * 22f
  val warn = if (staleHigh > 0) staleHigh + 6 else 0f; val all = h - 16 - warn - top
  var gap: Float; val on = HashSet<Int>(); var news: Int; var fl = 22f; var nl = 22f
  if (spread) { gap = all - sub - 6 - base - 6; on += R.id.ec_p
    val left = { x: Set<Int> -> obs + (if (R.id.opw in x) why else 0f) + (if (R.id.fx in x) fh else 0f) }
    listOf(R.id.opw, R.id.fx).forEach { if (left(on + it) <= gap) on += it }; if (left(on) <= gap) on += R.id.obs; news = if (nh(nr) <= gap) nr else if (nh(few) <= gap) few else 0
    if (wide) { // 세로로 긴 펼친 화면: 관찰 아래에 뉴스를 한 폭으로 놓고, 남는 자리는 줄 간격으로 고르게 나눈다
      news = (nr downTo 1).firstOrNull { left(on) + 6 + nh(it) <= gap } ?: 0; gap -= left(on) + 6 + nh(news); val each = (gap * 0.62f / (fx.size + news)).coerceIn(0f, 16f); fl += each; nl += each; gap -= each * (fx.size + news); r.setViewLayoutHeight(R.id.obs, left(on) + each * fx.size + gap * 0.2f, DP); gap *= 0.6f
    } else { gap -= maxOf(if (R.id.obs in on) left(on) else 0f, if (news > 0) nh(news) else 0f)
      // 두 칸의 높이를 맞춘다: 짧은 쪽은 줄 간격을 넓힌다
      val more = (gap - 34).coerceAtLeast(0f); val tallest = maxOf(if (R.id.obs in on) left(on) else 0f, if (news > 0) nh(news) else 0f) + more
      if (R.id.fx in on && fx.isNotEmpty()) fl += ((tallest - left(on)) / fx.size).coerceIn(0f, 16f); if (news > 0) nl += ((tallest - nh(news)) / news).coerceIn(0f, 24f) }
  } else { if (all - lines * (base + 6) < nh(few) + 6) base -= 6
    // 낮은 위젯: 뉴스 한 줄은 들어가도록 게이지 숫자를 줄인다
    if (all - lines * (base + 6) < nh(1) + 6) { base -= lh(num); num = 16f; base += lh(num) }
    gap = all - lines * (base + 6); news = 0
    fun put(k: Int, x: Float) { if (gap >= x) { gap -= x; on += k } }
    (few downTo 1).firstOrNull { gap >= nh(it) + 6 }?.let { news = it; gap -= nh(it) + 6 }; put(R.id.ec_p, sub); if (news > 0) while (news < nr && gap >= 22) { news++; gap -= 22 }
    put(R.id.obs, obs + 6); if (R.id.obs in on) { put(R.id.opw, why); put(R.id.fx, fh) } }
  // 남는 자리는 게이지 칸을 키우고, 그래도 남으면 뉴스 줄 간격으로
  val grow = (gap / lines).coerceIn(0f, if (spread) 34f else 20f); gap -= grow * lines; if (news > 0 && !spread) nl += (gap / news).coerceIn(0f, 10f)
  gauges(R.id.g1, g.take(across), across, base + grow, num); gauges(R.id.g2, g.drop(across), across, base + grow, num); show(R.id.g2, g.size > across)
  listOf(R.id.ec_p, R.id.obs, R.id.fx).forEach { show(it, it in on) }; listOf(R.id.opw, R.id.ocw).forEach { show(it, R.id.opw in on) }; show(R.id.nw, news > 0 || spread)
  r.removeAllViews(R.id.fx); fx.forEach { (n, v, w) -> val x = row(R.layout.r_fx); x.setViewLayoutHeight(R.id.fr, fl, DP); t(R.id.fk, n, 12f, 0, x); t(R.id.fv, v, 12.5f, 0, x); t(R.id.fw, if (v.any(Char::isDigit)) w else null, 12f, 0, x); if (w == null || !v.any(Char::isDigit)) x.setViewVisibility(R.id.fw, View.GONE); r.addView(R.id.fx, x) }
  bulk(e, news, nl, if (spread && !wide) (w - 22) / 2 - 26 else w - 42)
}
private fun Look.gauges(id: Int, x: List<Gauge>, n: Int, high: Float, z: Float) {
  r.removeAllViews(id); if (x.isEmpty()) return; r.setViewLayoutHeight(id, high, DP); val cell = (w - 16 - 6 * (n - 1)) / n - 26
  x.forEachIndexed { i, g -> val v = row(R.layout.r_g4); val warm = g.kind in setOf("f0", "f1", "g2", "g3", "g4"); val good = g.kind in setOf("f3", "f4"); val old = g.kind == "l"
    if (i > 0) v.setViewLayoutMargin(R.id.gc, RemoteViews.MARGIN_START, 6f, DP)
    val name = when (g.name) { "긴장도" -> "세계 긴장도"; else -> g.name + " 공포·탐욕" }; val date = g.day ?: ""; val short = len(name, 11.5f) + 5 + len(date, 10f) > cell; val nm = if (short) g.name + if (g.name == "긴장도") "" else " 공탐" else name
    t(R.id.gk, nm, fit(nm, 11.5f, cell - len(date, 10f) - 4, 9f), 0, v); t(R.id.gd, date, 10f, if (old) R.color.cau else R.color.faint, v)
    val num = g.v?.toString() ?: "–"; t(R.id.gv, num, z, if (old) R.color.sub else R.color.ink, v)
    val word = g.word ?: "확인 필요"; t(R.id.gu, word, fit(word, 12.5f, cell - len(num, z) - 8, 9.5f), if (old) R.color.sub else if (warm) R.color.cau else if (good) R.color.pos else R.color.sub, v)
    v.setInt(R.id.gf, "setBackgroundResource", if (old) R.drawable.bar_none else if (warm) R.drawable.bar_cau else if (good) R.drawable.bar_pos else R.drawable.bar_info)
    v.setViewLayoutWidth(R.id.gf, cell * (g.v ?: 0).coerceIn(0, 100) / 100, DP); v.setOnClickPendingIntent(R.id.gc, go("econ")); r.addView(id, v) }
}
private fun Look.bulk(e: Eco, n: Int, line: Float, room: Float) {
  r.removeAllViews(R.id.nw_r); if (n <= 0) return; t(R.id.nw_t, "평소보다 늘어난 뉴스", 12f); t(R.id.nw_d, if (e.newsDay == null) "" else "${Clock.md(e.newsDay)} · 평소 대비 보도량", 10.5f)
  val none = { x: String -> val v = row(R.layout.r_note); t(R.id.nt, x, 12f, R.color.sub, v); r.addView(R.id.nw_r, v) }
  if (e.newsDay == null) return none("뉴스 보도량을 아직 받지 못했어요"); if (e.world.isEmpty() && e.us.isEmpty()) return none("크게 늘어난 뉴스가 없어요")
  // 자리가 모자라면 세계·미국 증시를 하나씩 번갈아 남긴다
  var a = 0; var b = 0; while (a + b < n && (a < e.world.size || b < e.us.size)) if (a < e.world.size && (a <= b || b >= e.us.size)) a++ else b++
  val x = e.world.take(a).mapIndexed { i, q -> (if (i == 0) "세계" else "") to q } + e.us.take(b).mapIndexed { i, q -> (if (i == 0) "미국 증시" else "") to q }; val top = x.maxOf { it.second.x }; val kw = len("미국 증시", 11.5f) + 8; val bar = if (room > 330) 70f else 46f
  // 줄이 넉넉하면 막대를 이름 아래에 길게 그린다
  val two = line >= lh(13.5f) + 13; val long = if (two) room - kw else bar; val z = if (two) 13.5f else 12.5f
  x.forEach { (k, q) -> val v = row(if (two) R.layout.r_nwb2 else R.layout.r_nwb); v.setViewLayoutHeight(R.id.nb, line, DP); t(R.id.nk, k, 11.5f, 0, v); v.setViewLayoutWidth(R.id.nk, kw, DP); t(R.id.nn, q.name, fit(q.name, z, if (two) long - 46 else room - kw - bar - 50, 10f), 0, v)
    v.setViewLayoutWidth(R.id.nt_b, long, DP); v.setViewLayoutWidth(R.id.nf, (long * q.x / top).toFloat(), DP); t(R.id.nx, String.format(java.util.Locale.US, "%.1f배", q.x), z, 0, v); r.addView(R.id.nw_r, v) }
}

// ── 실적 캘린더 집중: 이번 주부터 몇 주 달력 + 날짜별 발표 종목. 날짜를 누르면 그날만 본다
internal fun Look.calendar() {
  t(R.id.hd_nm, "실적 캘린더", 14f); val cal = s.cal; val today = LocalDate.now(Clock.KST); val from = today.minusDays((today.dayOfWeek.value % 7).toLong())   // 일요일부터
  val warn = if (staleHigh > 0) staleHigh + 6 else 0f; val head = 15 + lh(14f) + 8 + lh(10.5f)
  val weeks = if (spread) ((h - 16 - 31 - warn - head) / 38).toInt().coerceIn(1, 6) else ((h - 16 - 31 - warn - head - 6 - 128) / 34).toInt().coerceIn(1, 5)
  val high = if (spread) ((h - 16 - 31 - warn - head - 4) / weeks).coerceIn(30f, 90f) else 34f
  val end = from.plusDays(weeks * 7L - 1); val all = cal?.list.orEmpty(); val sel = Store.day(c, id)?.let { d -> runCatching { LocalDate.parse(d) }.getOrNull() }?.takeIf { it in from..end }
  t(R.id.cl_m, "${from.md()} ~ ${end.md()}", 14f)
  r.removeAllViews(R.id.grid)
  for (k in 0 until weeks) { val v = row(R.layout.r_week); v.setViewLayoutHeight(R.id.wk, high, DP)
    for (i in 0..6) { val d = from.plusDays(k * 7L + i); val x = all.filter { it.day == d }; val past = d < today; val weekend = i == 0 || i == 6
      t(DN[i], if (d.dayOfMonth == 1) "${d.monthValue}/1" else "${d.dayOfMonth}", if (d.dayOfMonth == 1) 12f else 13f, if (d == today) R.color.h_ink else if (d == sel) R.color.blue else if (weekend || past || x.isEmpty()) R.color.faint else R.color.ink, v)
      v.setInt(DN[i], "setBackgroundResource", if (d == today) R.drawable.day_now else if (d == sel) R.drawable.day_sel else R.drawable.day_no); v.setFloat(DN[i], "setAlpha", if (past) .55f else 1f)
      v.setViewVisibility(DU[i], if (x.any { !it.kr }) View.VISIBLE else View.GONE); v.setViewVisibility(DK[i], if (x.any { it.kr }) View.VISIBLE else View.GONE)
      v.setContentDescription(DC[i], "${d.monthValue}월 ${d.dayOfMonth}일 ${d.wd()}요일 실적 ${x.size}종목"); v.setOnClickPendingIntent(DC[i], pick(if (d == sel) null else d)) }
    r.addView(R.id.grid, v) }
  // 날짜별 목록
  val x = if (sel != null) all.filter { it.day == sel } else all; val room = (if (spread) (w - 22) / 2 else w - 16) - 26
  t(R.id.cl_t, if (cal != null && !cal.ok) "조회 실패 · 전에 받은 날짜예요" else if (sel != null) "${sel.monthValue}월 ${sel.dayOfMonth}일 ${sel.wd()}요일 · ${x.size}종목" else "다가오는 실적 · ${x.size}종목", 12.5f, if (cal != null && !cal.ok) R.color.cau else R.color.ink)
  show(R.id.cl_a, sel != null); r.setOnClickPendingIntent(R.id.cl_a, pick(null)); show(R.id.cl_h, cal != null)
  show(R.id.list, x.isNotEmpty()); show(R.id.none, x.isEmpty())
  t(R.id.none, when { cal == null -> if (st.busy) "실적 날짜를 받는 중이에요" else "실적 날짜를 아직 받지 못했어요"; sel != null -> "이 날은 관심종목 실적 일정이 없어요"; !cal.ok -> "실적 날짜를 조회하지 못했어요"; else -> "날짜가 나온 관심종목 실적이 없어요" }, 13f)
  val o = ArrayList<RemoteViews>(); var last: LocalDate? = null; val dw = len("12.31 목", 12f) + 9
  x.forEach { e -> val v = row(R.layout.r_ev); val first = e.day != last; last = e.day
    t(R.id.ed, if (first) "${e.day.md()} ${e.day.wd()}" else "", 12f, if (e.day == today) R.color.blue else R.color.sub, v); v.setViewLayoutWidth(R.id.ed, dw, DP); v.setInt(R.id.eb, "setBackgroundResource", if (e.kr) R.drawable.dot_kr else R.drawable.dot_us)
    val tag = when { e.kr -> if (e.sure) "확정일" else "예상일"; e.time == "BMO" -> "장 시작 전"; e.time == "AMC" -> "장 종료 후"; else -> "시간 미확인" }; val hold = if (e.hold) "보류" else ""
    val left = room - dw - 13 - 5 - len(tag, 11.5f) - 6 - (if (e.hold) len(hold, 11.5f) + 6 else 0f); val z = fit(e.name, 13.5f, left, 10.5f); val code = if (!e.kr && left - len(e.name, z) > len(e.t, 10.5f) + 1) e.t else ""
    t(R.id.en, e.name, z, 0, v); v.setViewLayoutWidth(R.id.en, minOf(len(e.name, z) + 1, left), DP); t(R.id.ec, code, 10.5f, 0, v); t(R.id.eh, hold, 11.5f, 0, v); v.setViewVisibility(R.id.eh, if (e.hold) View.VISIBLE else View.GONE); t(R.id.et, tag, 11.5f, 0, v); v.setOnClickFillInIntent(R.id.ev, jump("stock", e.t)); o += v }
  if (x.isNotEmpty()) o += note(listOfNotNull(if (x.any { !it.kr }) "미국은 현지 날짜예요. ‘장 종료 후’는 한국시간 다음 날 새벽이에요." else null, if (x.any { it.kr && !it.sure }) "한국 ‘예상일’은 야후가 추정한 날짜라 바뀔 수 있어요." else null, if (sel == null) "날짜가 나온 종목만 보여요." else null).joinToString("\n"))
  fill(R.id.list, o); tap(R.id.hd_nm, "cal"); tap(R.id.cl_t, "cal"); stale(true, R.id.grid, R.id.list)
}
/** 달력 칸을 눌렀을 때: 이 위젯에서 볼 날짜만 바꾼다(null = 전체) */
private fun Look.pick(d: LocalDate?): PendingIntent = PendingIntent.getBroadcast(c, 0, Intent(c, Tap::class.java).setAction("day").setData(Uri.parse("jg://day/$id/${d ?: "all"}")), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
private val DC = intArrayOf(R.id.dc0, R.id.dc1, R.id.dc2, R.id.dc3, R.id.dc4, R.id.dc5, R.id.dc6); private val DN = intArrayOf(R.id.dn0, R.id.dn1, R.id.dn2, R.id.dn3, R.id.dn4, R.id.dn5, R.id.dn6)
private val DU = intArrayOf(R.id.du0, R.id.du1, R.id.du2, R.id.du3, R.id.du4, R.id.du5, R.id.du6); private val DK = intArrayOf(R.id.dk0, R.id.dk1, R.id.dk2, R.id.dk3, R.id.dk4, R.id.dk5, R.id.dk6)
