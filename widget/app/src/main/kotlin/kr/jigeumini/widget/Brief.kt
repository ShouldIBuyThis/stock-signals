package kr.jigeumini.widget

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProviderInfo
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import android.util.LruCache
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.time.OffsetDateTime
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.min
import kotlin.math.roundToInt

/** 주간 브리핑 자료. 사이트가 발행한 파일을 받아, 아이폰과 똑같은 스크립트(assets의 core.js·view.js)로 카드 목록을 만들어 휴대전화 안에 둔다.
 *  지난주 것은 새 호를 온전히 받은 뒤에만 바뀐다. 앱이 값을 계산하거나 글을 지어내지 않는다. */
object Issue {
  private const val AT = Net.RAW + "backtest/weekly/"; private const val MIN = 60_000L
  private fun file(c: Context) = File(c.filesDir, "brief.json")
  private var seen = 0L; private var last: JSONObject? = null
  @Synchronized fun load(c: Context): JSONObject? { val f = file(c); val t = f.lastModified(); if (t == 0L) return null; if (t != seen || last == null) { last = runCatching { JSONObject(f.readText()) }.getOrNull(); seen = t }; return last }

  fun okAt(c: Context) = Store.sp(c).getLong("bok", 0); fun failAt(c: Context) = Store.sp(c).getLong("bfail", 0)
  /** 지금 보이는 것이 지난 호인지: 다음 호가 나올 시각을 6시간 넘겼거나, 이틀 넘게 확인하지 못했을 때 */
  fun old(c: Context): Boolean { val now = System.currentTimeMillis(); val n = Store.sp(c).getLong("bnext", 0); return n > 0 && now > n + 6 * HOUR || now - okAt(c) > 48 * HOUR }
  /** 다음 호가 나오는 시각 뒤로 세 번(12분·45분·2시간) 더 본다 */
  fun wait(c: Context): Long? { val n = Store.sp(c).getLong("bnext", 0); val now = System.currentTimeMillis(); return if (n == 0L) null else listOf(12, 45, 120).map { n + it * MIN - now }.firstOrNull { it > 3 * MIN } }

  /** 새 호가 나왔는지 작은 목록(1KB 안팎)만 먼저 보고, 나왔을 때만 본문을 받는다. 화면이 바뀌면 true. 화면을 그리는 곳이 아닌 뒤쪽에서 부른다. */
  fun pull(c: Context): Boolean {
    val p = Store.sp(c); val ix = JSONObject(Net.text(AT + "index.json")); val all = ix.getJSONArray("issues"); val it = (0 until all.length()).map { i -> all.getJSONObject(i) }.maxBy { x -> x.getString("id") }
    val id = it.getString("id"); require(Regex("wr-\\d{4}-\\d\\d-\\d\\d").matches(id)) { "주간 브리핑 번호가 다름" }; val now = System.currentTimeMillis()
    val next = runCatching { OffsetDateTime.parse(ix.getJSONObject("next").getString("at")).toInstant().toEpochMilli() }.getOrDefault(0L)
    val sig = "$id|${it.optString("sha")}|${BuildConfig.VERSION_CODE}"; val kept = p.getString("bsig", "") == sig && file(c).exists()
    if (kept && now - p.getLong("bread", 0) < (if (p.getBoolean("bwhole", false)) 24 else 1) * HOUR) { p.edit().putLong("bok", now).putLong("bnext", next).commit(); return false }
    val d = id.substring(3); var miss = 0
    /* 본문(wr)·근거(wx)·해설(wv)이 모두 올라온 뒤에 바꾼다(하나라도 없으면 지난 호를 그대로 두고 다시 본다). 점검(ra)과 공포탐욕은 없으면 그 칸만 빠진다 */
    val part = { u: String -> try { JSONObject(Net.text(u)) } catch (e: IOException) { miss++; null } catch (e: org.json.JSONException) { miss++; null } }
    val wr = JSONObject(Net.text("$AT$id.json")); val wx = JSONObject(Net.text("${AT}wx-$d.json")); val wv = JSONObject(Net.text("${AT}wv-$d.json")); val ra = part("${AT}ra-$d.json"); val cnn = part(Net.RAW + "backtest/fear_greed.json")?.optJSONObject("cnn_days")
    if (kept && miss > 0) { p.edit().putLong("bok", now).putLong("bread", now).commit(); return false }   // 이미 온전한 것이 있으면 빠진 것으로 바꾸지 않는다
    val s = make(c, listOf(wr, wx, wv, ra, cnn).joinToString(",") { x -> x?.toString() ?: "null" }); val j = JSONObject(s); require(j.getString("id").endsWith(d) && j.getJSONObject("c").has("ix")) { "주간 브리핑 모양이 다름" }
    val same = file(c).let { f -> f.exists() && f.readText() == s }
    if (!same) { val t = File(c.filesDir, "brief.tmp"); t.writeText(s); if (!t.renameTo(file(c))) throw IOException("저장하지 못함") }
    p.edit().putString("bsig", sig).putLong("bok", now).putLong("bread", now).putLong("bnext", next).putBoolean("bwhole", miss == 0).commit(); return !same
  }
  fun fail(c: Context) = Store.sp(c).edit().putLong("bfail", System.currentTimeMillis()).commit()

  /** 숨은 창에서 스크립트만 돌린다. 인터넷은 쓰지 않는다 */
  @SuppressLint("SetJavaScriptEnabled") private fun make(c: Context, args: String): String {
    val asset = { n: String -> c.assets.open(n).bufferedReader().use { it.readText() } }; val js = asset("core.js") + "\n" + asset("view.js") + "\n;(function(){try{return JSON.stringify(BVIEW.galaxy(BRIEF.brief($args)))}catch(e){return ''}})()"
    val gate = CountDownLatch(1); var out: String? = null; var web: WebView? = null; val main = Handler(Looper.getMainLooper()); var ran = false
    main.post {
      try { val w = WebView(c); web = w; w.settings.apply { javaScriptEnabled = true; blockNetworkLoads = true; allowFileAccess = false; allowContentAccess = false }
        w.webViewClient = object : WebViewClient() {
          override fun onPageFinished(v: WebView, u: String?) { if (ran) return; ran = true; v.evaluateJavascript(js) { r -> out = runCatching { JSONTokener(r).nextValue() as? String }.getOrNull(); gate.countDown() } }
          override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean { gate.countDown(); return true }
        }
        w.loadData("<html></html>", "text/html", "utf-8") } catch (e: Exception) { gate.countDown() }
    }
    gate.await(40, TimeUnit.SECONDS); main.post { web?.destroy() }
    return out?.takeIf { it.isNotEmpty() } ?: throw IOException("주간 브리핑을 그리지 못함")
  }
}

/** 점·선 목록(core.js) → 그림. 라이트·다크 두 장을 함께 넘기면 화면 모드가 바뀔 때 바탕화면이 알아서 바꿔 단다. */
private object Pic {
  private val box = LruCache<String, ByteArray>(160)
  /** 작은 그림은 명령에 그대로 실려 한도를 채우므로, 따로 실리는 크기(16KB)보다 크게 맞춘다. WebP는 뒤에 붙은 빈 칸을 읽지 않는다 */
  private const val FLOOR = 16 * 1024 + 64

  fun icon(key: String, g: JSONObject, pal: JSONObject, px: Float): Icon {
    val k = "$key|${(px * 100).roundToInt()}"; val b = box.get(k) ?: draw(g, pal, px).also { box.put(k, it) }; return Icon.createWithData(b, 0, b.size)
  }
  private fun draw(g: JSONObject, pal: JSONObject, s: Float): ByteArray {
    val w = g.getDouble("w").toFloat(); val h = g.getDouble("h").toFloat(); val m = Bitmap.createBitmap((w * s).roundToInt().coerceAtLeast(1), (h * s).roundToInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888); val c = Canvas(m); c.scale(s, s)
    val ink = { n: String -> Color.parseColor(pal.optString(n, "").ifEmpty { if (n.startsWith("#")) n else "#888888" }) }; val f = { a: JSONArray, i: Int -> a.getDouble(i).toFloat() }
    val fill = Paint(Paint.ANTI_ALIAS_FLAG); val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }; val pen = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply { letterSpacing = -.025f }
    val L = g.getJSONArray("ops"); val trace = { a: JSONArray -> Path().apply { for (i in 0 until a.length() step 2) if (i == 0) moveTo(f(a, 0), f(a, 1)) else lineTo(f(a, i), f(a, i + 1)) } }
    for (i in 0 until L.length()) { val o = L.getJSONArray(i); when (o.getString(0)) {
      "l" -> { line.color = ink(o.getString(1)); line.strokeWidth = f(o, 2); c.drawPath(trace(o.getJSONArray(3)), line) }
      "b" -> { line.color = ink(o.getString(1)); line.strokeWidth = f(o, 2); val b = o.getJSONArray(3); c.drawPath(Path().apply { moveTo(f(b, 0), f(b, 1)); cubicTo(f(b, 2), f(b, 3), f(b, 4), f(b, 5), f(b, 6), f(b, 7)) }, line) }
      "p" -> { fill.color = ink(o.getString(1)); fill.alpha = (o.getDouble(2) * 255).roundToInt(); c.drawPath(trace(o.getJSONArray(3)).apply { close() }, fill) }
      "r" -> { fill.color = ink(o.getString(1)); val r = o.optDouble(6, 0.0).toFloat(); c.drawRoundRect(f(o, 2), f(o, 3), f(o, 2) + f(o, 4), f(o, 3) + f(o, 5), r, r, fill) }
      "c" -> { fill.color = ink(o.getString(1)); c.drawCircle(f(o, 2), f(o, 3), f(o, 4), fill); if (o.length() > 5 && !o.isNull(5)) { line.color = ink(o.getString(5)); line.strokeWidth = f(o, 6); c.drawCircle(f(o, 2), f(o, 3), f(o, 4), line) } }
      "t" -> { pen.color = ink(o.getString(1)); pen.textSize = f(o, 5); pen.typeface = Typeface.create(Typeface.DEFAULT, o.getInt(6), false); val x = o.getString(2); val n = pen.measureText(x); val a = o.optInt(7, 0); c.drawText(x, f(o, 3) - (if (a == 2) n else if (a == 1) n / 2 else 0f), f(o, 4) + f(o, 5) * .36f, pen) }
    } }
    val o = ByteArrayOutputStream(); m.compress(Bitmap.CompressFormat.WEBP_LOSSLESS, 60, o); m.recycle(); val b = o.toByteArray(); return if (b.size < FLOOR) b.copyOf(FLOOR) else b
  }
}

/** 주간 브리핑 위젯 그리기. 글은 전화기 글꼴 그대로, 그래프는 그림으로. 크기에 따라 소형 · 중형 · 대형(밀어 보기) · 전체 · 펼친 화면 두 줄 */
internal class Sheet(private val c: Context, private val j: JSONObject) {
  private val f = c.resources.configuration.fontScale.coerceIn(.95f, 1.12f); private val dp = c.resources.displayMetrics.density; private val day = j.getJSONObject("pal").getJSONObject("light"); private val night = j.getJSONObject("pal").getJSONObject("dark"); private val id = j.getString("id").let { if (it.startsWith("wr-")) it else "wr-$it" }; private val cards = j.getJSONObject("c"); private val old = Issue.old(c)
  private fun row(l: Int) = RemoteViews(c.packageName, l)
  private fun t(v: RemoteViews, i: Int, x: CharSequence, z: Float = 0f, ink: Int = 0) { v.setTextViewText(i, x); if (z > 0) v.setTextViewTextSize(i, TypedValue.COMPLEX_UNIT_DIP, z * f); if (ink != 0) v.setColor(i, "setTextColor", ink) }
  private fun ink(n: String) = when (n) { "ink" -> R.color.ink; "ink2" -> R.color.b_ink2; "pos" -> R.color.pos; "cau" -> R.color.cau; "up" -> R.color.up; "dn" -> R.color.dn; "blue" -> R.color.b_blue; else -> R.color.sub }
  /** **굵게** 표시를 실제 굵은 글씨로. lead = 앞에 비워 둘 이름표(같은 자리에 색 있는 이름표를 따로 얹는다) */
  private fun rich(x: String, lead: String = ""): CharSequence { val b = SpannableStringBuilder(); if (lead.isNotEmpty()) { b.append("$lead  "); b.setSpan(StyleSpan(Typeface.BOLD), 0, lead.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE); b.setSpan(ForegroundColorSpan(Color.TRANSPARENT), 0, lead.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }
    x.split("**").forEachIndexed { i, s -> val a = b.length; b.append(s); if (i % 2 == 1) b.setSpan(StyleSpan(Typeface.BOLD), a, b.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }; return b }
  /** 한 줄이어야 하는 글이 살짝 넘치면 그만큼만 줄인다(0.9배까지). 그래도 길면 원래 크기로 두 줄 */
  private fun fit(o: JSONObject, w: Float, z: Float): Float { if (o.optInt("one") != 1) return z; val p = Paint().apply { textSize = z * f; letterSpacing = -.02f }; var n = 2f
    o.optString("s").split("**").forEachIndexed { i, s -> p.typeface = if (i % 2 == 1) Typeface.DEFAULT_BOLD else Typeface.DEFAULT; n += p.measureText(s) }; p.typeface = Typeface.DEFAULT_BOLD; o.optString("l").let { if (it.isNotEmpty()) n += p.measureText("$it  ") }
    return if (n > w && n * .9f <= w) z * w / n else z }
  private fun labeled(v: RemoteViews, a: Int, b: Int, o: JSONObject, lab: String, z: Float) { t(v, a, rich(o.optString("s"), lab), z, if (a == R.id.sx) R.color.b_ink2 else R.color.ink); if (o.optInt("one") == 1) v.setInt(a, "setMaxLines", 2); v.setViewVisibility(b, if (lab.isEmpty()) View.GONE else View.VISIBLE); if (lab.isNotEmpty()) { t(v, b, SpannableStringBuilder(lab).apply { setSpan(StyleSpan(Typeface.BOLD), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }, z, if (a == R.id.sx) R.color.b_blue else ink(o.optString("lc", "sub"))) } }

  private fun block(o: JSONObject, w: Float, key: String, name: String): RemoteViews = when (o.getString("k")) {
    "g" -> row(R.layout.b_img).also { v -> val g = o.getJSONObject("g"); pic(v, R.id.bi, g, min(w / g.getDouble("w").toFloat() * dp, 3.2f), key); v.setContentDescription(R.id.bi, "$name 그래프") }
    "t" -> row(R.layout.b_text).also { labeled(it, R.id.tx, R.id.tl, o, o.optString("l"), fit(o, w, 13f)) }
    "s" -> row(R.layout.b_see).also { labeled(it, R.id.sx, R.id.sl, o, "볼 것", 12.5f) }
    "i" -> row(R.layout.b_note).also { t(it, R.id.un, rich("**${o.getString("l")}** · ${o.getString("s")}"), 12.5f, R.color.ink); it.setInt(R.id.un, "setMaxLines", 4) }
    "p" -> row(R.layout.b_pair).also { t(it, R.id.pn, o.getString("n"), o.optDouble("z", 13.0).toFloat(), ink(o.optString("nc", "ink"))); t(it, R.id.pv, o.optString("v"), o.optDouble("vz", 13.0).toFloat(), ink(o.optString("c", "ink"))) }
    "u" -> row(R.layout.b_note).also { t(it, R.id.un, rich(o.getString("s")), o.optDouble("z", 11.5).toFloat(), ink(o.optString("c", "sub"))); if (o.optInt("one") == 1) it.setInt(R.id.un, "setMaxLines", 2) }
    "d" -> row(R.layout.b_line).also { it.setViewLayoutHeight(R.id.dv, o.getDouble("h").toFloat(), TypedValue.COMPLEX_UNIT_DIP) }
    "w" -> row(R.layout.b_two).also { v -> val q = o.getDouble("q").toFloat() * w / 312; v.setViewLayoutWidth(R.id.wg, q, TypedValue.COMPLEX_UNIT_DIP); fill(v, R.id.wa, o.getJSONArray("a"), (w - q) / 2, "$key-a", name); fill(v, R.id.wb, o.getJSONArray("b"), (w - q) / 2, "$key-b", name) }
    else -> gap(o.optDouble("h", 6.0).toFloat())
  }
  private fun gap(h: Float) = row(R.layout.b_gap).also { it.setViewLayoutHeight(R.id.gp, h, TypedValue.COMPLEX_UNIT_DIP) }
  private fun pic(v: RemoteViews, i: Int, g: JSONObject, px: Float, key: String) = v.setIcon(i, "setImageIcon", Pic.icon("$id|${Store.sp(c).getLong("bread", 0)}|$key|d", g, day, px), Pic.icon("$id|${Store.sp(c).getLong("bread", 0)}|$key|n", g, night, px))
  private fun fill(v: RemoteViews, box: Int, L: JSONArray, w: Float, key: String, name: String) { v.removeAllViews(box); for (i in 0 until L.length()) v.addView(box, block(L.getJSONObject(i), w, "$key$i", name)) }

  private fun card(o: JSONObject, w: Float, key: String): RemoteViews {
    if (o.optInt("x") == 1) return row(R.layout.b_hero).also { hero(it, o); val p = o.optString("p"); t(it, R.id.bp1, rich(p), 13f); it.setViewVisibility(R.id.bp1, if (p.isEmpty()) View.GONE else View.VISIBLE) }
    return row(R.layout.b_card).also { v -> val h = o.optString("h"); t(v, R.id.bh, h, 14f); t(v, R.id.bn, o.optString("n"), 10.5f); v.setViewVisibility(R.id.bhr, if (h.isEmpty()) View.GONE else View.VISIBLE); fill(v, R.id.bc, o.getJSONArray("b"), w - 26, key, h.ifEmpty { "주간 브리핑" }) }
  }
  private fun hero(v: RemoteViews, o: JSONObject, z: Float = 20f, side: Float = 11.5f) { t(v, R.id.bl1, o.optString("l"), side); val r = o.optString("r"); t(v, R.id.br1, if (old) "이전 자료 · $r" else r, side, if (old) R.color.h_old else R.color.h_time); t(v, R.id.bt1, o.optString("h"), z) }

  private fun go(t: String, flag: Int) = PendingIntent.getActivity(c, 7, Intent(Intent.ACTION_VIEW, Uri.parse(t), c, SiteActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or flag)
  private val uri = "jg://go/weekly?t=$id"

  /** 같은 모양이 되는 크기끼리는 한 번만 그리도록 묶는 이름 */
  fun shape(s: SizeF) = when { s.width < 232 -> "s${s.width.toInt()}x${s.height.toInt()}"; s.height < 300 -> "m${s.width.toInt()}x${s.height.toInt()}"; s.width >= 600 -> "d${s.width.toInt() / 10}"; s.height < 520 -> "b${s.width.toInt() / 8}"; else -> "a${s.width.toInt() / 8}" }
  fun make(s: SizeF): RemoteViews { val w = s.width - 14; return when (shape(s)[0]) { 's' -> one(s, j.getJSONArray("sm"), 14.5f, 10.5f, 22f); 'm' -> one(s, j.getJSONArray("med"), 12f, 15f, 22f)
      'd' -> list(listOf(card(cards.getJSONObject("hero"), w, "h"), row(R.layout.b_duo).also { v -> val d = j.getJSONArray("duo"); listOf(R.id.da, R.id.db).forEachIndexed { i, b -> v.removeAllViews(b); val k = d.getJSONArray(i); for (n in 0 until k.length()) { if (n > 0) v.addView(b, gap(6f)); v.addView(b, card(cards.getJSONObject(k.getString(n)), (w - 6) / 2, k.getString(n))) } } }))
      'b' -> { val b = j.getJSONArray("big"); val r = j.getJSONArray("rest"); list((0 until b.length()).map { card(b.getJSONObject(it), w, "b$it") } + (0 until r.length()).map { card(cards.getJSONObject(r.getString(it)), w, r.getString(it)) }) }
      else -> { val r = j.getJSONArray("one"); list(listOf(card(cards.getJSONObject("hero"), w, "h")) + (0 until r.length()).map { card(cards.getJSONObject(r.getString(it)), w, r.getString(it)) }) } } }
  private fun list(x: List<RemoteViews>): RemoteViews = row(R.layout.w_brief).also { r ->
    val b = RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(false).setViewTypeCount(3); val tap = Intent().setData(Uri.parse(uri)); x.forEachIndexed { i, v -> if (v.layoutId == R.layout.b_duo) v.setOnClickFillInIntent(R.id.dz, tap) else v.setOnClickFillInIntent(R.id.bc0, tap); b.addItem(i.toLong(), v) }
    r.setRemoteAdapter(R.id.bl, b.build()); r.setPendingIntentTemplate(R.id.bl, PendingIntent.getActivity(c, 8, Intent(Intent.ACTION_VIEW, null, c, SiteActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE))
    r.setViewVisibility(R.id.bm, View.GONE); r.setViewVisibility(R.id.bl, View.VISIBLE); r.setOnClickPendingIntent(android.R.id.background, go(uri, PendingIntent.FLAG_IMMUTABLE))
  }
  /** 중형·소형: 머리 한 칸과 그림 한 장. 남는 높이에 가장 가까운 그림을 고른다 */
  private fun one(s: SizeF, L: JSONArray, z1: Float, z2: Float, pad: Float): RemoteViews = row(R.layout.w_brief2).also { r ->
    val small = s.width < 232; val w = s.width - 14 - pad; val head = (if (small) 10.5f + 14.5f else 15f + 12f) * f * 1.25f + 21; val room = s.height - 14 - head - 6 - 14
    val pic = { x: JSONArray -> x.getJSONObject(1).getJSONArray("b").getJSONObject(0).getJSONObject("g") }; val tall = { x: JSONArray -> pic(x).getDouble("h") / pic(x).getDouble("w") * w }
    val a = (0 until L.length()).map { L.getJSONArray(it) }; val n = a.lastOrNull { tall(it) <= room + 2 } ?: a.first(); val o = n.getJSONObject(0); val g = pic(n)
    if (small) hero(r, o, z1, z2) else { t(r, R.id.bl1, SpannableStringBuilder(o.getString("h")).apply { setSpan(StyleSpan(Typeface.BOLD), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }, 15f, R.color.h_ink); t(r, R.id.br1, (if (old) "이전 자료 · " else "") + o.optString("r"), 11.5f, if (old) R.color.h_old else R.color.h_time); t(r, R.id.bt2, rich(o.optString("p")), 12f); r.setViewVisibility(R.id.bt1, View.GONE); r.setViewVisibility(R.id.bt2, View.VISIBLE) }
    pic(r, R.id.bi1, g, min(w / g.getDouble("w").toFloat() * dp, 4f), (if (small) "s" else "m") + g.getDouble("h").toInt()); r.setContentDescription(R.id.bi1, "주간 브리핑 그래프"); r.setOnClickPendingIntent(android.R.id.background, go(uri, PendingIntent.FLAG_IMMUTABLE))
  }

  companion object {
    private val drawn = HashMap<Int, String>()
    /** 위젯 하나 그리기. 자료와 크기가 그대로면(always가 아닐 때) 다시 보내지 않는다 */
    fun put(c: Context, m: AppWidgetManager, id: Int, sizes: List<SizeF>, always: Boolean) {
      val j = Issue.load(c) ?: return m.updateAppWidget(id, empty(c)); val s = runCatching { Sheet(c, j) }.getOrNull() ?: return m.updateAppWidget(id, empty(c))
      val sig = "${j.optString("id")}|${Store.sp(c).getLong("bread", 0)}|${s.old}|${s.f}|$sizes"; if (!always && drawn[id] == sig) return
      val by = sizes.groupBy { s.shape(it) }.values.associate { g -> SizeF(g.minOf { it.width }, g.minOf { it.height }) to g.maxBy { it.width } }.mapValues { s.make(it.value) }
      m.updateAppWidget(id, if (by.size == 1) by.values.first() else RemoteViews(by)); drawn[id] = sig
    }
    private fun empty(c: Context) = RemoteViews(c.packageName, R.layout.w_brief).also { r -> val f = Issue.failAt(c) > 0
      r.setViewVisibility(R.id.bl, View.GONE); r.setViewVisibility(R.id.bm, View.VISIBLE); r.setTextViewText(R.id.bm, if (f) "주간 브리핑을 아직 받지 못했어요\n눌러서 다시 받기" else "주간 브리핑을 받는 중이에요"); r.setTextViewTextSize(R.id.bm, TypedValue.COMPLEX_UNIT_DIP, 13.5f); r.setColor(R.id.bm, "setTextColor", R.color.sub)
      val again = PendingIntent.getBroadcast(c, 0, Intent(c, Tap::class.java).setAction("r"), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE); r.setOnClickPendingIntent(R.id.bm, again) }
    /** 위젯 고르는 화면의 미리 보기(안드로이드 15 이상) */
    fun preview(c: Context, m: AppWidgetManager) { if (Build.VERSION.SDK_INT < 35) return; val j = Issue.load(c) ?: return; val p = Store.sp(c); val v = "${BuildConfig.VERSION_CODE}|${j.optString("id")}"; if (p.getString("pvb", "") == v) return
      runCatching { m.setWidgetPreview(ComponentName(c, W7::class.java), AppWidgetProviderInfo.WIDGET_CATEGORY_HOME_SCREEN, Sheet(c, j).make(SizeF(350f, 420f))); p.edit().putString("pvb", v).apply() } }
  }
}
