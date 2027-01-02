package kr.jigeumini.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProviderInfo
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.StaticLayout
import android.text.TextPaint
import android.text.style.StyleSpan
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import java.util.Locale
import kotlin.math.abs
import kotlin.math.min

/** 위젯 그리기. 크기에 맞는 모양을 고르고 저장된 값을 그대로 채운다.
 *  색은 이름으로만 넘겨 라이트·다크가 바뀌면 화면이 알아서 바꾼다(다시 받지 않음). */
object Draw {
  val KINDS = listOf(W9::class.java, W7::class.java, W1::class.java, W3::class.java, W5::class.java, W8::class.java, W4::class.java, W2::class.java)
  /** 크기를 아직 모를 때와 미리 보기에 쓰는 크기 */
  private fun size(k: Class<*>) = when (k) { W9::class.java, W7::class.java -> SizeF(350f, 640f); W1::class.java -> SizeF(350f, 420f); W3::class.java, W5::class.java -> SizeF(350f, 520f); W8::class.java -> SizeF(350f, 420f); W4::class.java -> SizeF(350f, 200f); else -> SizeF(170f, 200f) }
  private fun ids(c: Context, k: Class<*>) = AppWidgetManager.getInstance(c).getAppWidgetIds(ComponentName(c, k))!!
  fun placed(c: Context): List<Pair<Class<*>, Int>> = KINDS.flatMap { k -> ids(c, k).map { k to it } }
  fun none(c: Context) = KINDS.all { ids(c, it).isEmpty() }
  /** 옵션·경제 요약까지 받아야 하는지 — 종합 전체나 옵션·경제 위젯을 붙였을 때만 */
  fun eco(c: Context) = ids(c, W9::class.java).isNotEmpty() || ids(c, W3::class.java).isNotEmpty()

  fun all(c: Context) { val m = AppWidgetManager.getInstance(c); val st = Store.state(c); placed(c).forEach { one(c, m, it.second, st, false) }; preview(c, m, st); if (brief(c)) Sheet.preview(c, m) }
  /** 주간 브리핑 위젯이 있는지 / 그것뿐인지 */
  fun brief(c: Context) = ids(c, W7::class.java).isNotEmpty()
  fun onlyBrief(c: Context) = placed(c).let { x -> x.isNotEmpty() && x.all { it.first == W7::class.java } }
  fun one(c: Context, m: AppWidgetManager, id: Int, st: St = Store.state(c), always: Boolean = true) {
    val n = m.getAppWidgetInfo(id)?.provider?.className; val k = KINDS.firstOrNull { it.name == n } ?: return; val s = sizes(m.getAppWidgetOptions(id), k); if (k == W7::class.java) return Sheet.put(c, m, id, s, always); val list = Store.list(c, id)
    val v = s.associateWith { Look(c, st, it.width, it.height, list, k, id).make() }
    m.updateAppWidget(id, if (v.size == 1) v.values.first() else RemoteViews(v))
  }

  /** 바탕화면이 알려 준 실제 크기(접은 화면·펼친 화면·가로)마다 따로 그린다 */
  @Suppress("DEPRECATION") private fun sizes(o: Bundle, kind: Class<*>): List<SizeF> {
    val a = o.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES).orEmpty().filter { it.width > 0 && it.height > 0 }
    if (a.isNotEmpty()) return a.distinct().take(8)
    val g = { k: String -> o.getInt(k).toFloat() }
    val b = listOf(SizeF(g(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), g(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)), SizeF(g(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH), g(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT))).filter { it.width > 0 && it.height > 0 }
    if (b.isNotEmpty()) return b.distinct()
    return listOf(size(kind))
  }

  /** 위젯 고르는 화면의 미리 보기도 실제 자료로(안드로이드 15 이상, 하루 한 번) */
  private fun preview(c: Context, m: AppWidgetManager, st: St) {
    if (Build.VERSION.SDK_INT < 35 || st.snap == null || st.old) return
    val p = Store.sp(c)
    val v = c.packageManager.getPackageInfo(c.packageName, 0).longVersionCode.toString() + st.snap.gen.take(10) + (st.snap.eco != null)
    if (p.getString("pv", "") == v) return
    runCatching { KINDS.filter { it != W7::class.java }.forEach { k -> val s = size(k); if (st.snap.eco != null || k != W9::class.java && k != W3::class.java) m.setWidgetPreview(ComponentName(c, k), AppWidgetProviderInfo.WIDGET_CATEGORY_HOME_SCREEN, Look(c, st, s.width, s.height, false, k).make()) }; p.edit().putString("pv", v).apply() }
  }
}

internal class Look(val c: Context, val st: St, val w: Float, val h: Float, val list: Boolean, val kind: Class<*>, val id: Int = 0) {
  private val full = kind == W9::class.java
  private val f = c.resources.configuration.fontScale.coerceIn(.95f, 1.12f)   // 글자 크기 설정을 따르되 칸을 넘지 않을 만큼만
  lateinit var r: RemoteViews
  val s get() = st.snap!!
  private val slim = w < 332   // 대형 두 칸(AI·로봇)을 나란히 놓으면 이름이 잘리는 폭
  private val pen = TextPaint().apply { typeface = Typeface.create(Typeface.DEFAULT, 600, false) }
  /** 글자 폭(dp) — 휴대전화에 설정된 글꼴 그대로 잰다 */
  fun len(x: CharSequence?, z: Float): Float { pen.textSize = z * f * 10; return pen.measureText(x?.toString() ?: "") / 10 }
  /** 글이 차지하는 높이(dp). 한글 글꼴은 전화기마다 줄 높이가 달라 그 전화기의 글꼴로 잰다 */
  fun tall(x: String?, z: Float, room: Float = 9999f, max: Int = 1, gap: Float = 1f): Float { if (x.isNullOrEmpty()) return 0f; pen.textSize = z * f * 10
    return StaticLayout.Builder.obtain(x, 0, x.length, pen, (room * 10).toInt().coerceAtLeast(10)).setIncludePad(false).setUseLineSpacingFromFallbacks(true).setLineSpacing(0f, gap).setMaxLines(max).build().let { it.getLineBottom(min(it.lineCount, max) - 1) / 10f } }
  fun lh(z: Float) = tall("가A1", z)
  /** 칸을 넘으면 넘지 않을 만큼 글자를 줄인다 */
  fun fit(x: CharSequence?, z: Float, room: Float, min: Float = 10.5f): Float { val a = len(x, z); return if (a <= room - 1) z else (z * (room - 1) / a).coerceIn(min, z) }

  private var duo = R.layout.w_full2   // 펼친 화면 배치(full()이 빈 자리가 가장 적은 것으로 바꾼다)
  fun make(): RemoteViews {
    if (st.snap != null) one()?.let { return it }
    val most = full && w >= 240 && h >= 380; val big = !most && w >= 240 && h >= 300; val wide = w >= 225
    r = RemoteViews(c.packageName, when { st.snap == null -> R.layout.w_load; most -> if (w >= 560) duo else R.layout.w_full; big -> if (list) R.layout.w_list else if (slim) R.layout.w_big2 else R.layout.w_big; wide -> if (list) R.layout.w_list4 else R.layout.w_tile4; else -> if (list) R.layout.w_list2 else R.layout.w_tile2 })
    r.setOnClickPendingIntent(android.R.id.background, go("home"))
    head((most || big && !list) && st.snap != null, wide)
    when { st.snap == null -> load(); most -> full(); big -> if (list) listBig() else bigNumber(); wide -> if (list) listWide() else tileWide(); else -> if (list) listSmall() else tileSmall() }
    return r
  }

  /** 한 가지에 집중하는 위젯 셋(Focus.kt) */
  private fun one(): RemoteViews? {
    val open = w >= 560
    val (l, f) = when (kind) { W1::class.java -> R.layout.w_sig to { signals() }; W3::class.java -> (if (wide) R.layout.w_eco3 else if (open) R.layout.w_eco2 else R.layout.w_eco) to { economy() }; W5::class.java -> (if (open) R.layout.w_cal2 else R.layout.w_cal) to { calendar() }; else -> return null }
    r = RemoteViews(c.packageName, l); r.setOnClickPendingIntent(android.R.id.background, go(if (kind == W1::class.java) "signals" else if (kind == W3::class.java) "econ" else "cal")); head(kind == W1::class.java, true); f(); return r
  }

  // ── 공통
  fun t(id: Int, x: CharSequence?, size: Float = 0f, ink: Int = 0, on: RemoteViews = r) { on.setTextViewText(id, x ?: "–"); if (size > 0) on.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_DIP, size * f); if (ink != 0) on.setColor(id, "setTextColor", ink) }
  fun show(id: Int, on: Boolean, off: Int = View.GONE) = r.setViewVisibility(id, if (on) View.VISIBLE else off)
  fun row(l: Int) = RemoteViews(c.packageName, l)
  fun go(to: String, ticker: String? = null): PendingIntent {
    val u = Uri.Builder().scheme("jg").authority("go").appendPath(to).apply { if (ticker != null) appendQueryParameter("t", ticker) }.build()
    return PendingIntent.getActivity(c, 0, Intent(Intent.ACTION_VIEW, u, c, SiteActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }
  fun tap(id: Int, to: String) = r.setOnClickPendingIntent(id, go(to))
  private val again get() = PendingIntent.getBroadcast(c, 0, Intent(c, Tap::class.java).setAction("r"), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  /** 절전모드로 막혔을 때: 앱을 열면 막히지 않으므로 앱에서 받는다 */
  private val open get() = PendingIntent.getActivity(c, 1, Intent(c, MainActivity::class.java).setAction("get").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  fun pct(v: Double?, d: Int = 2) = when { v == null -> "–"; abs(v) < .5 * Math.pow(10.0, -d.toDouble()) -> String.format(Locale.US, "%.${d}f%%", 0.0); else -> (if (v > 0) "+" else "−") + String.format(Locale.US, "%,.${d}f%%", abs(v)) }
  fun dir(v: Double?) = when { v == null || pct(v).startsWith("0") -> R.color.sub; v > 0 -> R.color.up; else -> R.color.dn }
  private fun dir(p: String) = when (p.firstOrNull()) { '+' -> R.color.up; '−', '-' -> R.color.dn; else -> R.color.sub }

  private fun head(hero: Boolean, wide: Boolean) {
    val tiny = w < 172; val z = st.snap?.let { if (tiny) Clock.brief(it.gen) else Clock.data(it.gen) }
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
  fun stale(room: Boolean, vararg dim: Int) {
    val on = st.old && !st.busy
    fade(*dim)
    show(R.id.stale, on && room); if (!on) return
    t(R.id.stale, if (st.held != null) (if (st.held == "절전모드") "절전모드라 " else "연결이 제한돼 ") + (if (w < 310) "앱에서 받기" else "못 받았어요 · 눌러서 앱에서 받기") else if (st.failed) (if (w < 310) "" else "${Clock.at(st.failAt)} ") + "새 자료를 못 받았어요 · 눌러서 다시 받기" else "새 자료를 확인하지 못했어요 · 눌러서 다시 받기", 11.5f)
    r.setOnClickPendingIntent(R.id.stale, if (st.held != null) open else again)
  }
  private fun load() { t(R.id.msg, if (st.failed && !st.busy) "아직 받은 자료가 없어요\n눌러서 다시 받기" else "자료를 받는 중이에요", 13.5f); r.setOnClickPendingIntent(R.id.msg, if (st.held != null) open else again) }

  /** 달러 가격 아래에 원화를 한 줄 더 적는지 */
  private val wons get() = s.stocks.any { it.won != null }
  /** 가격과 원화 두 줄이 눌리지 않는 줄 높이 */
  fun pair(a: Float, b: Float) = lh(a) + lh(b) + 3
  private fun stocks(layout: Int, high: Float, wide: Float = w - 36, only: Int? = null, each: Float = 0f) {
    val slim = wide < 296; val narrow = wide < 309
    r.removeAllViews(R.id.rows); val one = if (slim) 23.5f else 29f; val wz = if (narrow) 9.5f else 10f
    val k = only ?: (high / if (wons) maxOf(one, pair(if (narrow) 12.5f else 13.5f, wz)) else one).toInt().coerceIn(1, 9)
    show(R.id.rows, s.stocks.isNotEmpty()); show(R.id.none, s.stocks.isEmpty())
    if (s.stocks.isEmpty()) return t(R.id.none, "지금 켜진 신호가 없어요", 13f)
    val bar = layout == R.layout.r_stock; val zp = if (narrow) 12.5f else 13.5f; val zc = if (narrow) 12f else 13f; val chg = if (slim) 54f else 61f
    s.stocks.take(k).forEach { x -> val v = row(layout); val kind = if (bar) x.grade.brief else x.grade.full
      if (bar) v.setInt(R.id.dot, "setBackgroundResource", x.grade.bar); if (each > 0) v.setViewLayoutHeight(R.id.r, each, TypedValue.COMPLEX_UNIT_DIP)
      val room = wide - 9 - chg - maxOf(len(x.price, zp), len(x.won, wz)) - if (bar) 19 + len(kind, 10.5f) else 50f
      t(R.id.nm, x.name, fit(x.name, if (narrow) 13f else 14f, room, 11f), 0, v); t(R.id.kd, kind, if (bar) 10.5f else 11f, x.grade.ink, v)
      t(R.id.pr, x.price, zp, 0, v); t(R.id.pw, x.won ?: "", wz, 0, v); v.setViewVisibility(R.id.pw, if (x.won == null) View.GONE else View.VISIBLE); t(R.id.ch, pct(x.chg), zc, dir(x.chg), v); v.setViewLayoutWidth(R.id.ch, chg, TypedValue.COMPLEX_UNIT_DIP)
      v.setOnClickPendingIntent(R.id.r, go("stock", x.t)); r.addView(R.id.rows, v) }
  }
  private fun grades(room: Float): String { val g = Grade.entries.filter { s.count(it) > 0 }.map { "${it.brief} ${s.count(it)}" }; val a = g.joinToString(" · ")
    return if (g.size < 3 || len(a, 12f) <= room) a else g.chunked(2).joinToString("\n") { it.joinToString(" · ") } }
  /** 신호 종류별 비율 막대. 돌려주는 값 = 신호 수 */
  fun bars(room: Float): Int { val on = Grade.entries.filter { s.count(it) > 0 }; val all = room - 3 * on.size; val sum = on.sumOf { s.count(it) }
    Grade.entries.forEach { g -> show(g.seg, g in on); if (g in on) r.setViewLayoutWidth(g.seg, (all * s.count(g) / sum).coerceAtLeast(4f), TypedValue.COMPLEX_UNIT_DIP) }; return sum }

  // ── 등급별 이름 줄: 황금 → 기회 → 정밀 → 매수
  private fun groups(x: List<Stock>) = Grade.entries.map { g -> g to x.filter { it.grade == g }.map { it.short } }.filter { it.second.isNotEmpty() }
  private fun tag(z: Float) = len("황금", z - 1) + 8
  /** 이름을 중간에 끊지 않고 줄에 나눠 담는다 */
  private fun wrap(x: List<String>, room: Float, z: Float): List<List<String>> { val o = mutableListOf(mutableListOf<String>()); val dot = len(" · ", z); var a = 0f
    x.forEach { n -> val k = len(n, z); if (o.last().isNotEmpty() && a + dot + k > room) { o += mutableListOf<String>(); a = 0f }; a += (if (o.last().isEmpty()) 0f else dot) + k; o.last() += n }; return o }
  private fun join(x: List<List<String>>) = x.joinToString("\n") { it.joinToString(" · ") }.replace(" · 외 ", " 외 ")
  private fun step(z: Float) = tall("가A1\n가A1", z, 9999f, 2, 1.08f) - tall("가A1", z, 9999f, 1, 1.08f)
  /** 모두 적는 데 드는 높이 */
  private fun need(x: List<Stock>, room: Float, z: Float) = groups(x).sumOf { (wrap(it.second, room - tag(z), z).size * step(z) + 4).toDouble() }.toFloat()
  /** 자리가 모자라면 높은 등급부터 줄을 주고, 넘친 이름은 '외 N'으로 센다 */
  private fun names(id: Int, x: List<Stock>, room: Float, high: Float, z: Float) {
    r.removeAllViews(id); val g = groups(x); if (g.isEmpty()) return
    val n = ((high - 4 * g.size) / step(z)).toInt().coerceAtLeast(1); val on = g.take(n); var hid = g.drop(n).sumOf { it.second.size }; var left = n - on.size; val rm = room - tag(z)
    on.forEachIndexed { i, (k, a) -> val all = wrap(a, rm, z); val give = 1 + min(all.size - 1, left); left -= give - 1; val rest = if (i == on.lastIndex) hid else 0
      val text = if (give >= all.size && rest == 0) join(all) else join((a.size - (if (rest == 0) 1 else 0) downTo 0).map { m -> wrap(a.take(m) + "외 ${a.size - m + rest}", rm, z) }.firstOrNull { it.size <= give } ?: wrap(listOf("${a.size + rest}종목"), rm, z))
      val v = row(R.layout.r_names); t(R.id.k, k.brief, z - 1, k.ink, v); v.setViewLayoutWidth(R.id.k, tag(z), TypedValue.COMPLEX_UNIT_DIP); t(R.id.n, text, z, 0, v); r.addView(id, v) }
  }
  private fun nothing(): Boolean { val e = s.stocks.isEmpty(); show(R.id.rows, !e); show(R.id.none, e); if (e) t(R.id.none, "지금 켜진 신호가 없어요", 12.5f); return e }
  val regime get() = "미국 ${s.us ?: "–"} · 한국 ${s.kr ?: "–"}"
  /** 주도 테마 한 줄(미국 | 한국) */
  private fun themeLine(id: Int, room: Float) {
    r.removeAllViews(id); val v = row(R.layout.r_duo); val half = room / 2 - 8
    fun one(k: Int, n: Int, a: Int, where: String, x: List<Theme>) { val y = x.firstOrNull(); val p = y?.pct ?: ""; t(k, where, 11.5f, 0, v); t(n, y?.name ?: "자료 없음", fit(y?.name ?: "", 12.5f, half - len(where, 11.5f) - 9 - len(p, 12.5f)), 0, v); t(a, p, 12.5f, dir(p), v) }
    one(R.id.k, R.id.n, R.id.a, "미국", s.themeUs); one(R.id.i, R.id.nm, R.id.ch, "한국", s.themeKr); r.addView(id, v)
  }
  private fun held() = s.rb!!.list.count { it.held > 0 }.let { if (it == 0) "매수 대기" else "${it}개 보유 중" }
  private fun lastPick(a: Ai, lines: Boolean): String { val p = a.last
    return when { !a.hasLive -> "최근 실제 픽 확인 전"; p == null || p.names.isEmpty() -> "최근 실제 픽 없음 (${Clock.md(a.from)}~)"
      else -> "최근 실제 픽 ${Clock.md(p.signal)}" + (if (lines) "\n" else " · ") + p.names[0] + (if (p.names.size > 1) " 외 ${p.names.size - 1}" else "") + (if (p.ret == null) "" else if (lines) "\n${pct(p.ret)}" else " ${pct(p.ret)}") + (if (p.days != null) " · ${p.days}거래일" else "") } }

  // ── 대형 · 2안 큰 숫자
  private fun bigNumber() {
    val tight = h < 372; val two = s.ai?.last?.names?.isNotEmpty() == true
    t(R.id.big, "${s.all}", 40f)
    // 신호 수 옆 설명은 자리가 되는 만큼만 길게, 그래도 넘치면 신호 종류를 두 줄로
    val left = { u: String -> w - 36 - 5 - 6 - len("${s.all}", 40f) - len(u, 14f) }; val need = len(Grade.entries.filter { s.count(it) > 0 }.joinToString(" · ") { "${it.brief} ${s.count(it)}" }, 12f)
    val unit = listOf("종목 신호", "종목").let { u -> u.firstOrNull { left(it) >= need } ?: u[0] }; t(R.id.unit, unit)
    val a = SpannableStringBuilder("미국 "); fun b(x: String?) { val i = a.length; a.append(x ?: "–"); a.setSpan(StyleSpan(android.graphics.Typeface.BOLD), i, a.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }
    b(s.us); a.append(" · 한국 "); b(s.kr); a.append("\n").append(grades(left(unit)).ifEmpty { "켜진 신호 없음" }); t(R.id.side, a, if (a.count { it == '\n' } > 1) 11.5f else if (slim) 12f else 12.5f)
    val sum = bars(w - 36)
    t(R.id.say, s.say, 12.5f); show(R.id.say, !tight && s.say != null)
    val warn = st.old && !st.busy
    val more = if (slim) { val x = aiLine(); robotTable(); (if (tight) 280 else 306) + x + (if (a.count { it == '\n' } > 1) 9 else 0) } else { ai(two); robots(); (if (tight) 252 else 278) + (if (two) 26 else 0) }
    val small = slim && h < 332; show(R.id.bar, sum > 0 && !small)   // 아주 낮은 칸에서는 막대를 빼고 종목 한 줄을 남긴다
    stocks(R.layout.r_stock, h - (more - (if (small) 16 else 0) + (if (warn) 36 else 0)) * (1 + (f - 1) * .8f))
    tap(R.id.sum, "signals"); tap(R.id.bar, "signals"); tap(R.id.say, "brief"); tap(R.id.ai, "ai"); tap(R.id.rb, "robot"); stale(true, R.id.sum, R.id.bar, R.id.say, R.id.rows, R.id.two)
  }
  private fun ai(two: Boolean) {
    t(R.id.ai_t, "AI 종합분석 v2", 11.5f); r.removeAllViews(R.id.ai_r); val a = s.ai
    if (a == null) { t(R.id.ai_s, "자료 없음", 11.5f); t(R.id.ai_l, "", 11f); t(R.id.ai_f, "", 11f); return }
    val rest = a.rest || a.picks.isEmpty()
    t(R.id.ai_s, if (a.old) "이전 자료" else if (rest) "관망" else "픽 ${a.picks.size}개", 11.5f, if (a.old) R.color.cau else if (rest) R.color.sub else R.color.blue)
    t(R.id.ai_l, if (rest) "관찰 테마 · 정식 픽 아님" else "이번 주 픽 · ${Clock.md(a.asof)} 기준", 11f)
    (if (rest) a.top else a.picks).take(3).forEachIndexed { i, n -> val v = row(R.layout.r_rank); t(R.id.i, "${i + 1}", 13f, 0, v); t(R.id.n, n, fit(n, if (w < 372) 12.5f else 13f, (w - 37) / 2.24f - 25), 0, v); r.addView(R.id.ai_r, v) }
    t(R.id.ai_f, lastPick(a, two), if (w < 372) 10.5f else 11f)
  }
  private fun robots() {
    t(R.id.rb_t, "모의 로봇", 11.5f); r.removeAllViews(R.id.rb_r); val b = s.rb
    if (b == null) { t(R.id.rb_s, "자료 없음", 11.5f); t(R.id.rb_f, "", 11f); return }
    t(R.id.rb_s, if (b.old) "이전 자료" else held(), 11.5f, if (b.old) R.color.cau else R.color.sub)
    fun line(n: String, x: Double?, y: Double?, soft: Boolean) { val v = row(R.layout.r_robot); val z = if (w < 372) 12f else 12.5f; t(R.id.n, n, fit(n, z, (w - 37) * 1.24f / 2.24f - 100), if (soft) R.color.sub else 0, v); t(R.id.a, pct(x), z, dir(x), v); t(R.id.b, pct(y, 0), z, dir(y), v); r.addView(R.id.rb_r, v) }
    b.list.take(2).forEach { line(it.name, it.live, it.back, false) }; line("나스닥100", b.qLive, b.qBack, true)
    t(R.id.rb_f, "운영 ${Clock.md(b.from)}~ · 백테스트 ${b.year}~", if (w < 372) 10.5f else 11f)
  }

  // ── 중형·소형 · 조각 타일: 켜진 종목을 등급 순으로 작게 모두
  /** 테마 이름과 등락률이 한 줄에 안 들어가면 등락률을 윗줄 오른쪽으로 */
  private fun theme(l: Int, up: Int, m: Int, p: Int, where: String, x: List<Theme>, room: Float) { val a = x.firstOrNull(); val z = 13.5f; val n = a?.name ?: "자료 없음"; val v = a?.pct ?: ""
    val split = len(n, z) + 4 + len(v, z) > room
    t(l, if (split) "$where 주도" else "$where 주도 테마", 11.5f); show(up, split); show(p, !split); t(up, v, z - 1, dir(v)); t(p, v, z, dir(v)); t(m, n, if (split) fit(n, z, room) else z) }
  private fun themes(half: Float) { theme(R.id.lu, R.id.qu, R.id.mu, R.id.pu, "미국", s.themeUs, half - 24); theme(R.id.lk, R.id.qk, R.id.mk, R.id.pk, "한국", s.themeKr, half - 24); tap(R.id.tu, "theme"); tap(R.id.tk, "theme") }
  private val themeHigh get() = 18 + lh(11.5f) + lh(13.5f)
  val staleHigh get() = if (st.old && !st.busy) 14 + lh(11.5f) else 0f
  private fun tileWide() {
    val z = if (h < 165) 12f else 12.5f; val room = w - 44; val warn = h >= 180 && staleHigh > 0; val all = h - 18 - 26 - 7 - 12 - (if (warn) staleHigh + 7 else 0f)
    val want = need(s.stocks, room, z); val tiles = want <= all - themeHigh - 7; val line = !tiles && h >= 130
    if (!nothing()) names(R.id.rows, s.stocks, room, all - (if (tiles) themeHigh + 7 else if (line) lh(12.5f) + 8 else 0f), z)
    show(R.id.low, tiles); show(R.id.ln, line); if (tiles) themes((w - 25) / 2) else if (line) { themeLine(R.id.ln, w - 32); tap(R.id.ln, "theme") }
    tap(R.id.top, "signals"); stale(warn, R.id.top, R.id.low, R.id.ln)
  }
  private fun tileSmall() {
    val z = if (h < 165) 11.5f else 12f; val on = h >= 125
    if (!nothing()) names(R.id.rows, s.stocks, w - 38, h - 18 - 24 - 7 - 10 - (if (on) lh(11.5f) + 8 else 0f), z)
    t(R.id.mkt, regime, fit(regime, 11.5f, w - 22)); show(R.id.mkt, on); tap(R.id.mkt, "brief"); tap(R.id.top, "signals"); fade(R.id.top, R.id.mkt)
  }

  // ── 꽉 찬 위젯: 신호 종목 + 옵션·경제 초보자 요약 + 뉴스 + 주도 테마 + AI·로봇
  private fun full() {
    val open = w >= 560; val col = if (open) (w - 22) / 2 else w - 16; val room = col - 26; val z = 12.5f; val e = s.eco
    t(R.id.big, if (s.all > 0) "신호 ${s.all}종목" else "켜진 신호 없음", 17f); t(R.id.side, regime, 12.5f); show(R.id.bar, bars(room) > 0)
    val hero = 61 + lh(17f); fun mini(n: Int) = 16 + n * (lh(12f) + 4)
    // 칸마다 드는 높이를 재고, 모자라면 덜 중요한 것부터 줄인다: 덧붙인 설명 → 테마 칸을 한 줄로 → AI·로봇도 한 줄씩 → 이유·설명 → 그래도 모자랄 때만 뺀다
    val eco = economy(e, room); val news = news(e, room); val ai = compact(col); val gone = HashSet<Int>()
    val size = mapOf(R.id.ai_f to ai[1], R.id.ec_f to eco[3], R.id.low to themeHigh + 6, R.id.two to ai[0], R.id.opw to eco[2], R.id.ec_p to eco[1], R.id.nw to news)
    val order = listOf(R.id.ai_f to ai[1], R.id.ec_f to eco[3], R.id.low to themeHigh + 6 - mini(1), R.id.two to ai[0] + mini(1) - mini(3), R.id.opw to eco[2], R.id.ec_p to eco[1], R.id.mini to mini(3), R.id.nw to news)
    fun cut(high: Float, want: Float, mine: (Int) -> Boolean): Float { var a = high - size.filterKeys(mine).values.sum()
      for ((k, g) in order) if (mine(k)) { if (a >= want) break; a += g; gone += k }
      // 큰 칸이 빠지고 자리가 남으면 짧은 설명은 되살린다
      for (k in listOf(R.id.ec_p, R.id.opw, R.id.ec_f, R.id.ai_f)) if (k in gone && mine(k) && a - size[k]!! >= want && (k != R.id.ai_f || R.id.two !in gone)) { gone -= k; a -= size[k]!! }
      return a }
    val want = need(s.stocks, room, z).coerceIn(2 * step(z), 6 * step(z) + 8); val sig = h - 16 - hero - 16 - (if (staleHigh > 0) staleHigh + 6 else 0f)
    // 펼친 화면: 주도 테마와 AI·로봇을 어느 쪽에 두어야 양쪽 빈 자리가 가장 적은지 재서 고른다
    val th = size[R.id.low]!!; val tw = ai[0] + ai[1]; val free = h - 16 - eco.sum() - news
    if (open) { val best = listOf(R.layout.w_full2 to 0f, R.layout.w_full3 to th, R.layout.w_full4 to tw, R.layout.w_full5 to th + tw).filter { it.second <= maxOf(0f, free) }
        .minBy { maxOf(free - it.second, sig - (th + tw - it.second) - min(s.stocks.size, 18) * 34f) }.first
      if (best != duo) { duo = best; make(); return } }
    val right = setOf(R.id.ec_f, R.id.opw, R.id.nw, R.id.ec_p) + (if (duo == R.layout.w_full3 || duo == R.layout.w_full5) setOf(R.id.low) else setOf()) + (if (duo == R.layout.w_full4 || duo == R.layout.w_full5) setOf(R.id.two, R.id.ai_f) else setOf())
    val left = if (open) { val a = cut(h - 16 - eco[0], 0f) { it in right }
      // 그래도 남는 자리는 옵션·경제 칸 안의 간격으로 고르게 나눈다
      if (e != null) (a / 4).coerceIn(0f, 26f).let { g -> listOf(R.id.obs to 7f, R.id.ec_g to 8f, R.id.ec_f to 6f).forEach { (k, m) -> r.setViewLayoutMargin(k, RemoteViews.MARGIN_TOP, m + g, TypedValue.COMPLEX_UNIT_DIP) } }
      cut(sig, want) { it !in right } } else cut(sig - eco[0] - 6, want) { true }
    listOf(R.id.ec_f, R.id.low, R.id.two, R.id.nw, R.id.ec_p).forEach { show(it, it !in gone && size[it]!! > 0) }; listOf(R.id.opw, R.id.ocw).forEach { show(it, R.id.opw !in gone) }; listOf(R.id.ai_f, R.id.rb_f).forEach { show(it, R.id.ai_f !in gone) }
    val small = R.id.low in gone && R.id.mini !in gone; show(R.id.mini, small); r.removeAllViews(R.id.mini); if (small) lines(room, R.id.two in gone)
    if (c.packageName.endsWith(".check")) android.util.Log.i("JGFIT", "${w.toInt()}x${h.toInt()} sig=${left.toInt()} hero=${hero.toInt()} eco=${(eco[0] + listOf(R.id.ec_f, R.id.opw, R.id.ec_p).filter { it !in gone }.sumOf { size[it]!!.toDouble() }).toInt()} nw=${news.toInt()} two=${tw.toInt()} low=${th.toInt()} want=${want.toInt()} duo=${listOf(R.layout.w_full2, R.layout.w_full3, R.layout.w_full4, R.layout.w_full5).indexOf(duo) + 2}")   // 시험판에서만: 잰 높이와 실제 높이 대조
    if (!nothing()) { val n = s.stocks.size; val u = if (wons) pair(if (room < 309) 12.5f else 13.5f, if (room < 309) 9.5f else 10f) else 24f
      val k = (min(n, 18) downTo 0).firstOrNull { it * u + need(s.stocks.drop(it), room, z) <= left } ?: 0; val tail = need(s.stocks.drop(k), room, z)
      show(R.id.rest, k < n); if (k > 0) stocks(R.layout.r_stock, 0f, room, k, min(maxOf(if (open) 34f else 30f, u), (left - tail) / k)); show(R.id.rows, k > 0); names(R.id.rest, s.stocks.drop(k), room, left - k * u, z) } else show(R.id.rest, false)
    if (R.id.low !in gone) themes((col - 7) / 2)
    tap(R.id.sum, "signals"); tap(R.id.bar, "signals"); tap(R.id.side, "brief"); tap(R.id.sig, "signals"); tap(R.id.eco, "econ"); tap(R.id.nw, "econ"); tap(R.id.ai, "ai"); tap(R.id.rb, "robot")
    stale(true, R.id.sum, R.id.bar, R.id.sig, R.id.eco, R.id.nw, R.id.low, R.id.two, R.id.mini)
  }
  /** 자리가 모자랄 때: 주도 테마(와 AI·로봇)를 한 줄씩. 로봇 수익률은 실제 운영 값만 적는다 */
  private fun lines(room: Float, all: Boolean) {
    fun one(to: String, k: String, n: String, a: String, i: String = "", nm: String = "", ch: String = "") { val v = row(R.layout.r_mini); val on = nm.isNotEmpty()
      val z = fit(k + n + a + i + nm + ch, 12f, room - 10 - if (on) 18 else 0, 9.5f)
      t(R.id.k, k, z, 0, v); t(R.id.n, n, z, 0, v); t(R.id.a, a, z, dir(a), v); t(R.id.i, i, z, 0, v); t(R.id.nm, nm, z, 0, v); t(R.id.ch, ch, z, dir(ch), v)
      listOf(R.id.a to a.isNotEmpty(), R.id.i to on, R.id.nm to on, R.id.ch to on).forEach { (d, y) -> v.setViewVisibility(d, if (y) View.VISIBLE else View.GONE) }
      v.setOnClickPendingIntent(R.id.r, go(to)); r.addView(R.id.mini, v) }
    val u = s.themeUs.firstOrNull(); val q = s.themeKr.firstOrNull(); val un = u?.name ?: "자료 없음"; val qn = q?.name ?: "자료 없음"; val up = u?.pct ?: ""; val qp = q?.pct ?: ""
    val far = len("미국 주도$un${up}한국 주도$qn$qp", 12f) <= room - 29; one("theme", if (far) "미국 주도" else "미국", un, up, if (far) "한국 주도" else "한국", qn, qp)
    if (!all) return
    val a = s.ai; val rest = a == null || a.rest || a.picks.isEmpty(); val top = (if (rest) a?.top else a.picks).orEmpty().take(3).toMutableList(); val tag = when { a == null -> "AI"; a.old -> "AI 이전 자료"; rest -> "AI 관망"; else -> "AI 이번 주 픽" }
    while (top.size > 1 && len(tag + top.joinToString(" · "), 11f) > room - 11) top.removeAt(top.lastIndex)
    one("ai", tag, if (top.isEmpty()) "자료 없음" else top.joinToString(" · "), "")
    val b = s.rb; val x = b?.list?.firstOrNull(); if (b == null || x == null) one("robot", "로봇", "자료 없음", "") else one("robot", if (b.old) "로봇 이전 자료" else "로봇 운영", x.name, pct(x.live), "", "나스닥100", pct(b.qLive))
  }
  /** 돌려주는 값 = [꼭 필요한 높이, 덧붙인 한 줄 설명, 관찰 이유, 맨 아래 지표 줄] */
  private fun economy(e: Eco?, room: Float): FloatArray {
    show(R.id.ec_b, e != null); show(R.id.ec_x, e == null); t(R.id.ec_t, if (e?.day != null) "옵션·경제 · ${e.day} 미국 마감" else "옵션·경제", 11.5f)
    if (e == null) { t(R.id.ec_rg, "", 11.5f); t(R.id.ec_x, if (st.busy) "옵션·경제 요약을 받는 중이에요" else "옵션·경제 요약을 아직 받지 못했어요", 12.5f); return floatArrayOf(16 + lh(11.5f) + lh(12.5f), 0f, 0f, 0f) }
    t(R.id.ec_rg, if (e.old) "이전 자료" else e.phase ?: "", 11.5f, if (e.old || e.tone == "c") R.color.cau else if (e.tone == "p") R.color.pos else R.color.blue)
    val one = e.head.joinToString(" "); val z = fit(one, 15f, room, 13.5f); val h1 = if (len(one, z) <= room - 1 || e.head.size < 2) one else e.head.joinToString("\n"); val zh = if ('\n' in h1) fit(e.head.maxBy { it.length }, 15f, room) else z; t(R.id.ec_h, h1, zh)
    t(R.id.ec_p, e.sub, 11.5f)
    val half = (room - 7) / 2 - 18; var names = 0f; var why = 0f
    fun ob(k: Int, n: Int, y: Int, name: String, x: Watch?) { val a = x?.names.orEmpty().take(2); val l = if (a.isEmpty()) "지금은 없어요" else a.joinToString("\n"); val q = if (a.isEmpty()) 12f else fit(a.maxBy { it.length }, 13f, half)
      t(k, name, 11f); t(n, l, q, if (a.isEmpty()) R.color.sub else R.color.ink); t(y, x?.why, 10.5f); names = maxOf(names, tall(l, q, half, 2, 1.06f)); why = maxOf(why, tall(x?.why, 10.5f, half, 2)) }
    ob(R.id.opt, R.id.opn, R.id.opw, "긍정적 관찰", e.good); ob(R.id.oct, R.id.ocn, R.id.ocw, "주의 관찰", e.bad)
    r.removeAllViews(R.id.ec_g); val g = e.gauges.take(4); val cell = room / g.size.coerceAtLeast(1) - 9
    g.forEach { x -> val v = row(R.layout.r_gauge); val warm = x.kind in setOf("f0", "f1", "g2", "g3", "g4"); val good = x.kind in setOf("f3", "f4"); val old = x.kind == "l"
      t(R.id.k, x.name, 11f, 0, v); v.setViewLayoutHeight(R.id.k, lh(11f), TypedValue.COMPLEX_UNIT_DIP); val tight = len(x.name, 11f) + len(x.day.orEmpty(), 10f) + 5 > cell; val d = if (x.day == null || x.day == e.day || tight) "" else x.day; t(R.id.d, d, 10f, 0, v)
      t(R.id.v, x.v?.toString() ?: "–", 16f, if (old) R.color.sub else R.color.ink, v); val bar = cell - len(x.v?.toString() ?: "–", 16f) - 6
      v.setViewLayoutWidth(R.id.f, (bar * (x.v ?: 0).coerceIn(0, 100) / 100).coerceAtLeast(0f), TypedValue.COMPLEX_UNIT_DIP); v.setInt(R.id.f, "setBackgroundResource", if (old) R.drawable.bar_none else if (warm) R.drawable.bar_cau else if (good) R.drawable.bar_pos else R.drawable.bar_info)
      val word = (x.word ?: "확인 필요") + if (old && tight && x.day != null) " " + x.day else ""   // 오래된 값은 날짜를 꼭 적는다 — 이름 옆이 좁으면 아래 줄에
      t(R.id.u, word, fit(word, 10.5f, cell, 9f), if (old) R.color.sub else if (warm) R.color.cau else if (good) R.color.pos else R.color.sub, v); r.addView(R.id.ec_g, v) }
    val f = e.facts.filter { it.first != "세계 긴장도" }.map { (n, v, w) -> n.removePrefix("시장 변동성 ") + " " + v + if (v.any(Char::isDigit) && w != null) " $w" else "" }.toMutableList(); while (f.size > 1 && len(f.joinToString(" · "), 11.5f) > room) f.removeAt(f.lastIndex); t(R.id.ec_f, f.joinToString(" · "), 11.5f)
    return floatArrayOf(16 + lh(11.5f) + 4 + tall(h1, zh, room, 2, 1.06f) + 7 + 16 + lh(11f) + names + (if (g.isEmpty()) 0f else 10 + lh(11f) + tall("0", 16f) + lh(10.5f)), if (e.sub == null) 0f else 3 + tall(e.sub, 11.5f, room, 2, 1.08f), 2 + why, if (f.isEmpty()) 0f else 6 + lh(11.5f))
  }
  private fun news(e: Eco?, room: Float): Float {
    r.removeAllViews(R.id.nw_r); if (e?.newsDay == null) return 0f
    t(R.id.nw_t, "평소보다 늘어난 뉴스", 11.5f); t(R.id.nw_d, "${Clock.md(e.newsDay)} · 숫자는 보도량", 10.5f); val k = len("미국 증시", 11.5f) + 9
    fun line(where: String, x: List<News>) { if (x.isEmpty()) return; val a = x.map { "${it.name} ${String.format(Locale.US, "%.1f", it.x)}배" }.toMutableList(); while (a.size > 1 && len(a.joinToString(" · "), 12f) > room - k) a.removeAt(a.lastIndex)
      val v = row(R.layout.r_news); t(R.id.k, where, 11.5f, 0, v); v.setViewLayoutWidth(R.id.k, k, TypedValue.COMPLEX_UNIT_DIP); t(R.id.n, a.joinToString(" · "), fit(a.joinToString(" · "), 12f, room - k), 0, v); r.addView(R.id.nw_r, v) }
    line("세계", e.world); line("미국 증시", e.us); val n = (if (e.world.isEmpty()) 0 else 1) + if (e.us.isEmpty()) 0 else 1
    if (n == 0) { val v = row(R.layout.r_news); t(R.id.k, "", 11.5f, 0, v); v.setViewLayoutWidth(R.id.k, 0f, TypedValue.COMPLEX_UNIT_DIP); t(R.id.n, "크게 늘어난 뉴스가 없어요", 12f, 0, v); r.addView(R.id.nw_r, v) }
    return 21 + lh(11.5f) + maxOf(n, 1) * (lh(12f) + 4)
  }
  /** AI·로봇 두 칸(짧게). 돌려주는 값 = [높이, 맨 아래 설명 줄] */
  private fun compact(col: Float): FloatArray {
    val a = s.ai; val b = s.rb; val z = 12.5f; val part = (col - 26 - 21) / 2.3f; r.removeAllViews(R.id.ai_r); r.removeAllViews(R.id.rb_r)
    val rest = a == null || a.rest || a.picks.isEmpty(); val top = (if (rest) a?.top else a.picks).orEmpty().take(3); val few = b?.list.orEmpty().take(2)
    t(R.id.ai_t, if (rest) "AI 관찰 테마" else "AI 이번 주 픽", 11.5f); t(R.id.ai_s, when { a == null -> "자료 없음"; a.old -> "이전 자료"; rest -> "관망"; else -> "${a.picks.size}개" }, 11.5f, if (a?.old == true) R.color.cau else if (rest) R.color.sub else R.color.blue)
    top.forEachIndexed { i, n -> val v = row(R.layout.r_rank); t(R.id.i, "${i + 1}", z, 0, v); t(R.id.n, n, fit(n, z, part - 16), 0, v); r.addView(R.id.ai_r, v) }
    t(R.id.rb_t, if (b?.old == true) "로봇 · 이전 자료" else "모의 로봇", 11.5f, if (b?.old == true) R.color.cau else R.color.sub); t(R.id.rb_a, if (b == null) "" else "운영", 10.5f); t(R.id.rb_b, if (b == null) "자료 없음" else "백테스트", 10.5f)
    fun line(n: String, x: Double?, y: Double?, soft: Boolean) { val v = row(R.layout.r_robot); t(R.id.n, n, fit(n, z, part * 1.3f - 90), if (soft) R.color.sub else 0, v); t(R.id.a, pct(x), 12f, dir(x), v); t(R.id.b, pct(y, 0), 12f, dir(y), v); r.addView(R.id.rb_r, v) }
    few.forEach { line(it.name, it.live, it.back, false) }; if (b != null) line("나스닥100", b.qLive, b.qBack, true)
    val p = a?.let { lastPick(it, false) } ?: ""; val zp = fit(p, 10.5f, part, 10f); t(R.id.ai_f, p, zp); t(R.id.rb_f, if (b == null) "" else "운영 ${Clock.md(b.from)}~ · 백테스트 ${b.year}~", 10.5f)
    return floatArrayOf(21 + lh(11.5f) + 3 * (lh(z) + 4), 2 + maxOf(tall(p, zp, part, 2), lh(10.5f)))
  }

  // ── 리스트형 · 1안
  private fun listBig() {
    val warn = st.old && !st.busy; val tight = h < 372
    t(R.id.ttl, if (s.all > 0) "${s.all}종목에서 신호가 켜졌어요" else "켜진 신호가 없어요", if (w < 345) 16f else 17f)
    t(R.id.say, s.say, 12.5f); show(R.id.say, s.say != null && !tight); t(R.id.base, "미장 ${s.baseUs ?: "–"} · 국장 ${s.baseKr ?: "–"} 종가", 11f); show(R.id.base, !tight)
    val x = aiLine(); robotTable()
    stocks(R.layout.r_item, h - ((if (tight) 234 else 270) + x + (if (warn) 36 else 0)) * (1 + (f - 1) * .8f))
    tap(R.id.ttl, "signals"); tap(R.id.say, "brief"); tap(R.id.base, "brief"); tap(R.id.ai, "ai"); tap(R.id.rb, "robot"); stale(true, R.id.ttl, R.id.say, R.id.rows, R.id.ai, R.id.rb)
  }
  /** AI 한 줄(넘치면 다음 줄로). 돌려주는 값 = 한 줄보다 더 쓴 높이 */
  private fun aiLine(): Int {
    t(R.id.ai_t, "AI 종합분석 v2", 11.5f); r.removeAllViews(R.id.ai_r); val a = s.ai; val rest = a == null || a.rest || a.picks.isEmpty(); val room = w - 36; var more = 0
    t(R.id.ai_s, when { a == null -> "자료 없음"; a.old -> "이전 자료"; rest -> "이번 주 관망 · 관찰 테마"; else -> "이번 주 픽 · ${Clock.md(a.asof)} 기준" }, 11.5f, if (a?.old == true) R.color.cau else R.color.sub)
    if (a != null) { val z = if (w < 345) 12.5f else 13f; var v = row(R.layout.r_line); var x = 0f
      (if (rest) a.top else a.picks).take(3).forEachIndexed { i, n -> val o = row(R.layout.r_inline); val q = fit(n, z, room - 28); val k = len("${i + 1}", 13f) + 4 + len(n, q)
        if (x > 0 && x + k > room) { r.addView(R.id.ai_r, v); v = row(R.layout.r_line); x = 0f; more += 20 }
        t(R.id.i, "${i + 1}", 13f, 0, o); t(R.id.n, n, q, 0, o); v.addView(R.id.r, o); x += k + 11 }
      r.addView(R.id.ai_r, v) }
    val p = a?.let { lastPick(it, false) } ?: ""; t(R.id.ai_f, p, 11f); if (len(p, 11f) > room) more += 14
    return more
  }
  private fun robotTable() {
    r.removeAllViews(R.id.rb_r); val b = s.rb; t(R.id.rb_t, "모의 로봇 수익률", 11.5f); val z = if (slim) 10.5f else 11f
    t(R.id.rb_s, when { b == null -> "자료 없음"; b.old -> "이전 자료"; else -> held() }, 11.5f, if (b?.old == true) R.color.cau else R.color.sub)
    if (b == null) return
    val two = b.list.take(2)
    row(R.layout.r_rb3).also { v -> t(R.id.n, "", z, 0, v); listOf(R.id.a, R.id.b).forEachIndexed { i, id -> t(id, two.getOrNull(i)?.name ?: "", z, R.color.sub, v) }; t(R.id.c, "나스닥100", z, R.color.sub, v); r.addView(R.id.rb_r, v) }
    fun line(n: String, d: Int, x: List<Double?>) = row(R.layout.r_rb3).let { v -> t(R.id.n, n, z, 0, v); listOf(R.id.a, R.id.b, R.id.c).forEachIndexed { i, id -> t(id, pct(x.getOrNull(i), d), if (slim) 12.5f else 13f, dir(x.getOrNull(i)), v) }; r.addView(R.id.rb_r, v) }
    line("운영 ${Clock.md(b.from)}~", 2, listOf(two.getOrNull(0)?.live, two.getOrNull(1)?.live, b.qLive)); line("백테스트 ${b.year}~", 0, listOf(two.getOrNull(0)?.back, two.getOrNull(1)?.back, b.qBack))
  }
  private fun listWide() {
    val z = if (h < 165) 12f else 12.5f; val warn = h >= 180 && staleHigh > 0; val all = h - 28 - 24 - 5 - (if (warn) staleHigh + 6 else 0f); val line = h >= 125
    if (!nothing()) names(R.id.rows, s.stocks, w - 36, all - (if (line) lh(12.5f) + 13 else 0f), z)
    show(R.id.low, line); if (line) themeLine(R.id.tu, w - 36)
    tap(R.id.top, "signals"); tap(R.id.low, "theme"); stale(warn, R.id.top, R.id.low)
  }
  private fun listSmall() {
    val z = if (h < 165) 11.5f else 12f; val on = h >= 125
    if (!nothing()) names(R.id.rows, s.stocks, w - 30, h - 26 - 22 - 5 - (if (on) lh(11.5f) + 11 else 0f), z)
    t(R.id.mkt, regime, fit(regime, 11.5f, w - 30)); show(R.id.low, on); tap(R.id.low, "brief"); tap(R.id.top, "signals"); fade(R.id.top, R.id.low)
  }
}
