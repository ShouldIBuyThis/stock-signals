package kr.jigeumini.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProviderInfo
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.StyleSpan
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import java.util.Locale
import kotlin.math.abs

/** 위젯 그리기. 크기에 맞는 모양을 고르고 저장된 값을 그대로 채운다.
 *  색은 이름으로만 넘겨 라이트·다크가 바뀌면 화면이 알아서 바꾼다(다시 받지 않음). */
object Draw {
  val KINDS = listOf(W8::class.java, W4::class.java, W2::class.java)
  private fun ids(c: Context, k: Class<*>) = AppWidgetManager.getInstance(c).getAppWidgetIds(ComponentName(c, k))!!
  fun placed(c: Context): List<Pair<Class<*>, Int>> = KINDS.flatMap { k -> ids(c, k).map { k to it } }
  fun none(c: Context) = KINDS.all { ids(c, it).isEmpty() }

  fun all(c: Context) { val m = AppWidgetManager.getInstance(c); val st = Store.state(c); placed(c).forEach { one(c, m, it.second, st) }; preview(c, m, st) }
  fun one(c: Context, m: AppWidgetManager, id: Int, st: St = Store.state(c)) {
    val s = sizes(m.getAppWidgetOptions(id), m.getAppWidgetInfo(id)?.provider?.className); val list = Store.list(c, id)
    val v = s.associateWith { Look(c, st, it.width, it.height, list).make() }
    m.updateAppWidget(id, if (v.size == 1) v.values.first() else RemoteViews(v))
  }

  /** 바탕화면이 알려 준 실제 크기(접은 화면·펼친 화면·가로)마다 따로 그린다 */
  @Suppress("DEPRECATION") private fun sizes(o: Bundle, kind: String?): List<SizeF> {
    val a = o.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES).orEmpty().filter { it.width > 0 && it.height > 0 }
    if (a.isNotEmpty()) return a.distinct().take(8)
    val g = { k: String -> o.getInt(k).toFloat() }
    val b = listOf(SizeF(g(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), g(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)), SizeF(g(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH), g(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT))).filter { it.width > 0 && it.height > 0 }
    if (b.isNotEmpty()) return b.distinct()
    return listOf(when (kind) { W8::class.java.name -> SizeF(340f, 400f); W4::class.java.name -> SizeF(340f, 190f); else -> SizeF(165f, 190f) })
  }

  /** 위젯 고르는 화면의 미리 보기도 실제 자료로(안드로이드 15 이상, 하루 한 번) */
  private fun preview(c: Context, m: AppWidgetManager, st: St) {
    if (Build.VERSION.SDK_INT < 35 || st.snap == null || st.old) return
    val p = Store.sp(c); if (p.getString("pv", "") == st.snap.gen.take(10)) return
    runCatching { listOf(SizeF(350f, 420f), SizeF(350f, 200f), SizeF(170f, 200f)).forEachIndexed { i, s -> m.setWidgetPreview(ComponentName(c, KINDS[i]), AppWidgetProviderInfo.WIDGET_CATEGORY_HOME_SCREEN, Look(c, st, s.width, s.height, false).make()) }; p.edit().putString("pv", st.snap.gen.take(10)).apply() }
  }
}

private class Look(val c: Context, val st: St, val w: Float, val h: Float, val list: Boolean) {
  private val f = c.resources.configuration.fontScale.coerceIn(.95f, 1.12f)   // 글자 크기 설정을 따르되 칸을 넘지 않을 만큼만
  private lateinit var r: RemoteViews
  private val s get() = st.snap!!

  fun make(): RemoteViews {
    val big = w >= 240 && h >= 300; val wide = w >= 225
    r = RemoteViews(c.packageName, when { st.snap == null -> R.layout.w_load; big -> if (list) R.layout.w_list else R.layout.w_big; wide -> if (list) R.layout.w_list4 else R.layout.w_tile4; else -> if (list) R.layout.w_list2 else R.layout.w_tile2 })
    r.setOnClickPendingIntent(android.R.id.background, go("home"))
    head(big && !list && st.snap != null, wide)
    when { st.snap == null -> load(); big -> if (list) listBig() else bigNumber(); wide -> if (list) listWide() else tileWide(); else -> if (list) listSmall() else tileSmall() }
    return r
  }

  // ── 공통
  private fun t(id: Int, x: CharSequence?, size: Float = 0f, ink: Int = 0, on: RemoteViews = r) { on.setTextViewText(id, x ?: "–"); if (size > 0) on.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_DIP, size * f); if (ink != 0) on.setColor(id, "setTextColor", ink) }
  private fun show(id: Int, on: Boolean, off: Int = View.GONE) = r.setViewVisibility(id, if (on) View.VISIBLE else off)
  private fun row(l: Int) = RemoteViews(c.packageName, l)
  private fun go(to: String, ticker: String? = null): PendingIntent {
    val u = Uri.Builder().scheme("jg").authority("go").appendPath(to).apply { if (ticker != null) appendQueryParameter("t", ticker) }.build()
    return PendingIntent.getActivity(c, 0, Intent(Intent.ACTION_VIEW, u, c, SiteActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }
  private fun tap(id: Int, to: String) = r.setOnClickPendingIntent(id, go(to))
  private val again get() = PendingIntent.getBroadcast(c, 0, Intent(c, Tap::class.java).setAction("r"), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  private fun pct(v: Double?, d: Int = 2) = when { v == null -> "–"; abs(v) < .5 * Math.pow(10.0, -d.toDouble()) -> String.format(Locale.US, "%.${d}f%%", 0.0); else -> (if (v > 0) "+" else "−") + String.format(Locale.US, "%,.${d}f%%", abs(v)) }
  private fun dir(v: Double?) = when { v == null || pct(v).startsWith("0") -> R.color.sub; v > 0 -> R.color.up; else -> R.color.dn }
  private fun dir(p: String) = when (p.firstOrNull()) { '+' -> R.color.up; '−', '-' -> R.color.dn; else -> R.color.sub }

  private fun head(hero: Boolean, wide: Boolean) {
    val slim = w < 172; val z = st.snap?.let { if (slim) Clock.brief(it.gen) else Clock.data(it.gen) }
    val x = when {
      st.busy -> if (wide) "새 자료 확인 중" else "확인 중"
      z == null -> if (st.failed) "갱신 실패" else ""
      st.failed -> if (wide) "갱신 실패 · 이전 자료 $z" else "실패 · 이전 $z"
      st.late -> if (wide) "이전 자료 · $z" else "이전 $z"
      else -> if (wide) "$z 자료 · ${Clock.at(st.okAt)} 확인" else z
    }
    val warn = !st.busy && (st.old || st.snap == null && st.failed)
    t(R.id.hd_tm, x, if (wide) 11f else 10.5f, if (warn) (if (hero) R.color.h_old else R.color.cau) else if (hero) R.color.h_time else R.color.faint)
    t(R.id.hd_nm, "지금이니?", if (wide) 13f else 12.5f); show(R.id.hd_nm, wide || !warn)
    if (!wide) r.setInt(R.id.hd_tm, "setGravity", if (warn) android.view.Gravity.START else android.view.Gravity.END)
    show(R.id.hd_ic, !st.busy); show(R.id.hd_pb, st.busy)
    r.setOnClickPendingIntent(R.id.hd_rf, again)
  }
  /** 값 흐리게. 바탕화면은 전에 그린 것 위에 덧그리므로, 정상으로 돌아올 때도 꼭 다시 적는다. */
  private fun fade(vararg v: Int) = v.forEach { r.setFloat(it, "setAlpha", if (st.old) .58f else 1f) }
  /** 이전 자료일 때: 값은 흐리게, 아래에 다시 받기 줄 */
  private fun stale(room: Boolean, vararg dim: Int) {
    val on = st.old && !st.busy
    fade(*dim)
    show(R.id.stale, on && room); if (!on) return
    t(R.id.stale, if (st.failed) "${Clock.at(st.failAt)} 새 자료를 못 받았어요 · 눌러서 다시 받기" else "새 자료를 확인하지 못했어요 · 눌러서 다시 받기", 11.5f)
    r.setOnClickPendingIntent(R.id.stale, again)
  }
  private fun load() { t(R.id.msg, if (st.failed && !st.busy) "아직 받은 자료가 없어요\n눌러서 다시 받기" else "자료를 받는 중이에요", 13.5f); r.setOnClickPendingIntent(R.id.msg, again) }

  private fun stocks(layout: Int, room: Float) {
    r.removeAllViews(R.id.rows); val k = (room / 29f).toInt().coerceIn(1, 9); val narrow = w < 345
    show(R.id.rows, s.stocks.isNotEmpty()); show(R.id.none, s.stocks.isEmpty())
    if (s.stocks.isEmpty()) return t(R.id.none, "지금 켜진 매수 신호가 없어요", 13f)
    s.stocks.take(k).forEach { x -> val v = row(layout)
      if (layout == R.layout.r_stock) v.setInt(R.id.mk, "setBackgroundResource", x.grade.bar)
      t(R.id.nm, x.name, if (narrow) 13f else 14f, 0, v); t(R.id.kd, if (layout == R.layout.r_stock) x.grade.brief else x.grade.full, if (layout == R.layout.r_stock) 10.5f else 11f, x.grade.ink, v)
      t(R.id.pr, x.price, if (narrow) 12.5f else 13.5f, 0, v); t(R.id.ch, pct(x.chg), if (narrow) 12f else 13f, dir(x.chg), v)
      v.setOnClickPendingIntent(R.id.r, go("stock", x.t)); r.addView(R.id.rows, v) }
  }
  private fun grades() = Grade.entries.filter { s.count(it) > 0 }.joinToString(" · ") { "${it.brief} ${s.count(it)}" }
  private fun held() = s.rb!!.list.count { it.held > 0 }.let { if (it == 0) "매수 대기" else "${it}개 보유 중" }
  private fun lastPick(a: Ai, lines: Boolean): String { val p = a.last
    return when { !a.hasLive -> "최근 실제 픽 확인 전"; p == null || p.names.isEmpty() -> "최근 실제 픽 없음 (${Clock.md(a.from)}~)"
      else -> "최근 실제 픽 ${Clock.md(p.signal)}" + (if (lines) "\n" else " · ") + p.names[0] + (if (p.names.size > 1) " 외 ${p.names.size - 1}" else "") + (if (p.ret != null) " ${pct(p.ret)}" else "") + (if (p.days != null) " · ${p.days}거래일" else "") } }

  // ── 대형 · 2안 큰 숫자
  private fun bigNumber() {
    val tight = h < 372; val two = s.ai?.last?.names?.isNotEmpty() == true
    t(R.id.big, "${s.all}", 40f)
    val a = SpannableStringBuilder("미국 "); fun b(x: String?) { val i = a.length; a.append(x ?: "–"); a.setSpan(StyleSpan(android.graphics.Typeface.BOLD), i, a.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }
    b(s.us); a.append(" · 한국 "); b(s.kr); a.append("\n").append(grades().ifEmpty { "켜진 신호 없음" }); t(R.id.side, a, 12.5f)
    val on = Grade.entries.filter { s.count(it) > 0 }; val full = w - 36 - 3 * on.size; val sum = on.sumOf { s.count(it) }
    show(R.id.bar, sum > 0)
    Grade.entries.forEach { g -> show(g.seg, g in on); if (g in on) r.setViewLayoutWidth(g.seg, (full * s.count(g) / sum).coerceAtLeast(4f), TypedValue.COMPLEX_UNIT_DIP) }
    t(R.id.say, s.say, 12.5f); show(R.id.say, !tight && s.say != null)
    val warn = st.old && !st.busy
    stocks(R.layout.r_stock, h - ((if (tight) 252 else 278) + (if (two) 13 else 0) + (if (warn) 36 else 0)) * (1 + (f - 1) * .8f))
    ai(two); robots()
    tap(R.id.sum, "signals"); tap(R.id.bar, "signals"); tap(R.id.say, "brief"); tap(R.id.ai, "ai"); tap(R.id.rb, "robot"); stale(true, R.id.sum, R.id.bar, R.id.say, R.id.rows, R.id.two)
  }
  private fun ai(two: Boolean) {
    t(R.id.ai_t, "AI 종합분석 v2", 11.5f); r.removeAllViews(R.id.ai_r); val a = s.ai
    if (a == null) { t(R.id.ai_s, "자료 없음", 11.5f); t(R.id.ai_l, "", 11f); t(R.id.ai_f, "", 11f); return }
    val rest = a.rest || a.picks.isEmpty()
    t(R.id.ai_s, if (a.old) "이전 자료" else if (rest) "관망" else "픽 ${a.picks.size}개", 11.5f, if (a.old) R.color.cau else if (rest) R.color.sub else R.color.blue)
    t(R.id.ai_l, if (rest) "관찰 테마 · 정식 픽 아님" else "이번 주 픽 · ${Clock.md(a.asof)} 기준", 11f)
    (if (rest) a.top else a.picks).take(3).forEachIndexed { i, n -> val v = row(R.layout.r_rank); t(R.id.i, "${i + 1}", 13f, 0, v); t(R.id.n, n, if (w < 372) 12.5f else 13f, 0, v); r.addView(R.id.ai_r, v) }
    t(R.id.ai_f, lastPick(a, two), if (w < 372) 10.5f else 11f)
  }
  private fun robots() {
    t(R.id.rb_t, "모의 로봇", 11.5f); r.removeAllViews(R.id.rb_r); val b = s.rb
    if (b == null) { t(R.id.rb_s, "자료 없음", 11.5f); t(R.id.rb_f, "", 11f); return }
    t(R.id.rb_s, if (b.old) "이전 자료" else held(), 11.5f, if (b.old) R.color.cau else R.color.sub)
    fun line(n: String, x: Double?, y: Double?, soft: Boolean) { val v = row(R.layout.r_robot); val z = if (w < 372) 12f else 12.5f; t(R.id.n, n, z, if (soft) R.color.sub else 0, v); t(R.id.a, pct(x), z, dir(x), v); t(R.id.b, pct(y, 0), z, dir(y), v); r.addView(R.id.rb_r, v) }
    b.list.take(2).forEach { line(it.name, it.live, it.back, false) }; line("나스닥100", b.qLive, b.qBack, true)
    t(R.id.rb_f, "운영 ${Clock.md(b.from)}~ · 백테스트 ${b.year}~", if (w < 372) 10.5f else 11f)
  }

  // ── 중형·소형 · 3안 조각 타일
  private fun count(l: Int, n: Int, g: Grade, size: Float) { t(l, if (w < 225) g.brief else g.full, if (h < 165) 10.5f else 11.5f); t(n, "${s.count(g)}", size, if (s.count(g) > 0) g.ink else R.color.sub) }
  private fun theme(m: Int, p: Int, x: List<Theme>) { val a = x.firstOrNull(); val z = if (h < 165) 12.5f else 13.5f; t(m, a?.name ?: "자료 없음", z); t(p, a?.pct ?: "", z, dir(a?.pct ?: "")) }
  private fun tileWide() {
    val z = if (h < 165) 19f else 26f; val q = if (h < 165) 10.5f else 11.5f
    count(R.id.l0, R.id.n0, Grade.GOLD, z); count(R.id.l1, R.id.n1, Grade.STRICT, z); count(R.id.l3, R.id.n3, Grade.STRONG, z)
    t(R.id.lu, "미국 주도 테마", q); t(R.id.lk, "한국 주도 테마", q); theme(R.id.mu, R.id.pu, s.themeUs); theme(R.id.mk, R.id.pk, s.themeKr)
    show(R.id.low, h >= 140)
    listOf(R.id.t0, R.id.t1, R.id.t3).forEach { tap(it, "signals") }; tap(R.id.tu, "theme"); tap(R.id.tk, "theme"); stale(h >= 205, R.id.top, R.id.low)
  }
  private fun tileSmall() {
    val z = if (h < 165) 18f else 26f; val q = if (h < 165) 10.5f else 11.5f
    t(R.id.lu, "미국", q); t(R.id.lk, "한국", q); t(R.id.nu, s.us, if (h < 165) 15f else 18f); t(R.id.nk, s.kr, if (h < 165) 15f else 18f)
    count(R.id.l0, R.id.n0, Grade.GOLD, z); t(R.id.la, if (w < 172) "전체" else "전체 신호", q); t(R.id.na, "${s.all}", z, if (s.all > 0) R.color.blue else R.color.sub)
    show(R.id.top, h >= 130)
    tap(R.id.tu, "brief"); tap(R.id.tk, "brief"); tap(R.id.t0, "signals"); tap(R.id.ta, "signals"); fade(R.id.top, R.id.low)
  }

  // ── 리스트형 · 1안
  private fun listBig() {
    val warn = st.old && !st.busy; val tight = h < 372
    t(R.id.ttl, if (s.all > 0) "${s.all}종목에서 매수 신호가 켜졌어요" else "켜진 매수 신호가 없어요", if (w < 345) 16f else 17f)
    t(R.id.say, s.say, 12.5f); show(R.id.say, s.say != null && !tight); t(R.id.base, "미장 ${s.baseUs ?: "–"} · 국장 ${s.baseKr ?: "–"} 종가", 11f); show(R.id.base, !tight)
    stocks(R.layout.r_item, h - ((if (tight) 234 else 270) + (if (warn) 36 else 0)) * (1 + (f - 1) * .8f))
    t(R.id.ai_t, "AI 종합분석 v2", 11.5f); r.removeAllViews(R.id.ai_r); val a = s.ai; val rest = a == null || a.rest || a.picks.isEmpty()
    t(R.id.ai_s, when { a == null -> "자료 없음"; a.old -> "이전 자료"; rest -> "이번 주 관망 · 관찰 테마"; else -> "이번 주 픽 · ${Clock.md(a.asof)} 기준" }, 11.5f, if (a?.old == true) R.color.cau else R.color.sub)
    if (a != null) (if (rest) a.top else a.picks).take(3).forEachIndexed { i, n -> val v = row(R.layout.r_inline); t(R.id.i, "${i + 1}", 13f, 0, v); t(R.id.n, n, if (w < 345) 12.5f else 13f, 0, v); r.addView(R.id.ai_r, v) }
    t(R.id.ai_f, a?.let { lastPick(it, false) } ?: "", 11f)
    r.removeAllViews(R.id.rb_r); val b = s.rb; t(R.id.rb_t, "모의 로봇 수익률", 11.5f)
    t(R.id.rb_s, when { b == null -> "자료 없음"; b.old -> "이전 자료"; else -> held() }, 11.5f, if (b?.old == true) R.color.cau else R.color.sub)
    if (b != null) { val two = b.list.take(2)
      row(R.layout.r_rb3).also { v -> t(R.id.n, "", 11f, 0, v); listOf(R.id.a, R.id.b).forEachIndexed { i, id -> t(id, two.getOrNull(i)?.name ?: "", 11f, R.color.sub, v) }; t(R.id.c, "나스닥100", 11f, R.color.sub, v); r.addView(R.id.rb_r, v) }
      fun line(n: String, d: Int, x: List<Double?>) = row(R.layout.r_rb3).let { v -> t(R.id.n, n, 11f, 0, v); listOf(R.id.a, R.id.b, R.id.c).forEachIndexed { i, id -> t(id, pct(x.getOrNull(i), d), 13f, dir(x.getOrNull(i)), v) }; r.addView(R.id.rb_r, v) }
      line("운영 ${Clock.md(b.from)}~", 2, listOf(two.getOrNull(0)?.live, two.getOrNull(1)?.live, b.qLive)); line("백테스트 ${b.year}~", 0, listOf(two.getOrNull(0)?.back, two.getOrNull(1)?.back, b.qBack)) }
    tap(R.id.ttl, "signals"); tap(R.id.say, "brief"); tap(R.id.base, "brief"); tap(R.id.ai, "ai"); tap(R.id.rb, "robot"); stale(true, R.id.ttl, R.id.say, R.id.rows, R.id.ai, R.id.rb)
  }
  private fun listWide() {
    r.removeAllViews(R.id.t0); r.removeAllViews(R.id.tu)
    listOf(Grade.GOLD, Grade.STRICT, Grade.STRONG).forEach { g -> val v = row(R.layout.r_two); t(R.id.n, g.full, 13.5f, R.color.ink, v); t(R.id.a, "${s.count(g)}", if (h < 165) 16f else 19f, if (s.count(g) > 0) g.ink else R.color.sub, v); r.addView(R.id.t0, v) }
    val k = if (h > 180) 2 else 1
    listOf("미국" to s.themeUs, "한국" to s.themeKr).forEach { (m, x) -> x.take(k).forEachIndexed { i, y -> val v = row(R.layout.r_theme); t(R.id.k, if (i == 0) m else "", 11.5f, 0, v); t(R.id.n, y.name, 13f, 0, v); t(R.id.a, y.pct, 13f, dir(y.pct), v); r.addView(R.id.tu, v) } }
    t(R.id.foot, "다중신호 ${s.count(Grade.MULTI)} 포함 전체 ${s.all}종목 · 오른쪽은 주도 테마", 11f); show(R.id.foot, h >= 150 && !(st.old && !st.busy && h < 205))
    tap(R.id.t0, "signals"); tap(R.id.tu, "theme"); stale(h >= 180, R.id.t0, R.id.tu)
  }
  private fun listSmall() {
    r.removeAllViews(R.id.t0)
    fun line(n: String, x: String, ink: Int, to: String) { val v = row(R.layout.r_two); t(R.id.n, n, if (h < 150) 12f else 13f, 0, v); t(R.id.a, x, if (h < 150) 13.5f else 16f, ink, v); v.setOnClickPendingIntent(R.id.r, go(to)); r.addView(R.id.t0, v) }
    if (h >= 130) { line("미국 시장", s.us ?: "–", R.color.ink, "brief"); line("한국 시장", s.kr ?: "–", R.color.ink, "brief") }
    line(if (w < 172) "신호" else "매수 신호", "${s.all}", if (s.all > 0) R.color.blue else R.color.sub, "signals"); line("황금신호", "${s.count(Grade.GOLD)}", if (s.count(Grade.GOLD) > 0) R.color.gold else R.color.sub, "signals")
    fade(R.id.t0)
  }
}
