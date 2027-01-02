package kr.jigeumini.widget

import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast

private val NAME = mapOf(W9::class.java to "종합 전체", W7::class.java to "주간 브리핑", W1::class.java to "신호 집중", W3::class.java to "옵션·경제 집중", W5::class.java to "실적 캘린더 집중", W8::class.java to "대형 4×4", W4::class.java to "중형 4×2", W2::class.java to "소형 2×2")
private val WHAT = mapOf(W9::class.java to R.string.w9d, W7::class.java to R.string.w7d, W1::class.java to R.string.w1d, W3::class.java to R.string.w3d, W5::class.java to R.string.w5d, W8::class.java to R.string.w8d, W4::class.java to R.string.w4d, W2::class.java to R.string.w2d)
private fun base(k: Class<*>) = if (one(k)) "붙이기" else if (k == W8::class.java) "큰 숫자" else "조각 타일"
/** 모양이 하나뿐인 위젯 */
private fun one(k: Class<*>) = k != W8::class.java && k != W4::class.java && k != W2::class.java

/** 상태 막대 아래로 내용을 내리고 글자색을 맞춘다 */
internal fun Activity.fit(v: View) {
  v.setOnApplyWindowInsetsListener { x, i -> val s = i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()); x.setPadding(s.left, s.top, s.right, s.bottom); i }
  val m = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS; window.insetsController?.setSystemBarsAppearance(if (resources.configuration.isNightModeActive) 0 else m, m)
}

/** 앱 화면: 마지막 갱신 상태 · 위젯 붙이기 · 붙인 위젯의 모양 바꾸기 · 사이트 열기 */
class MainActivity : Activity(), SharedPreferences.OnSharedPreferenceChangeListener {
  override fun onCreate(b: Bundle?) {
    super.onCreate(b); setContentView(R.layout.a_main); fit(requireViewById(R.id.page))
    requireViewById<View>(R.id.go_now).setOnClickListener { Plan.now(this) }
    requireViewById<View>(R.id.go_site).setOnClickListener { startActivity(Intent(this, SiteActivity::class.java).setData(Uri.parse("jg://go/home"))) }
    requireViewById<View>(R.id.go_bat).setOnClickListener { runCatching { startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))) } }
    requireViewById<View>(R.id.go_web).setOnClickListener { runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(Net.SITE))) } }
    requireViewById<View>(R.id.up_go).setOnClickListener { fresh?.let { n -> Renew.go(this, n) { if (!isDestroyed) requireViewById<TextView>(R.id.up_s).text = it } } }
    val add = requireViewById<LinearLayout>(R.id.add)
    Draw.KINDS.forEach { k -> line(add, NAME[k]!!, getString(WHAT[k]!!), base(k) to { pin(k, false) }, if (one(k)) null else "리스트형" to { pin(k, true) }) }
  }
  private var fresh: Renew.New? = null
  /** 앱을 열 때마다 새 버전이 나왔는지 물어본다. 있을 때만 맨 위에 업데이트 칸이 보인다 */
  private fun ask() { val v = requireViewById<TextView>(R.id.ver); val now = "버전 ${BuildConfig.VERSION_NAME}"; if (v.text.isEmpty()) v.text = now
    Renew.check { n, ok -> if (isDestroyed) return@check; if (ok) fresh = n; val f = fresh; requireViewById<View>(R.id.up_box).visibility = if (f == null) View.GONE else View.VISIBLE; v.text = if (f != null) "$now · 새 버전 ${f.name}" else if (ok) "$now · 최신이에요" else now
      if (f != null) { requireViewById<TextView>(R.id.up_t).text = "새 버전 ${f.name}이 나왔어요"; val old = Store.sp(this).getString("renew", null); requireViewById<TextView>(R.id.up_s).text = old ?: f.note.ifEmpty { "붙인 위젯은 그대로 있어요" }; if (old != null) Store.sp(this).edit().remove("renew").apply() } } }
  override fun onNewIntent(i: Intent) { super.onNewIntent(i); intent = i }
  override fun onResume() { super.onResume(); val get = intent?.action == "get"; if (get) intent = Intent(this, MainActivity::class.java)
    Store.sp(this).registerOnSharedPreferenceChangeListener(this); show(); ask(); val s = Store.state(this); if (get || s.snap == null && !s.busy || !s.busy && System.currentTimeMillis() - s.okAt > 4 * HOUR) Plan.now(this) }
  override fun onPause() { Store.sp(this).unregisterOnSharedPreferenceChangeListener(this); super.onPause() }
  override fun onSharedPreferenceChanged(p: SharedPreferences?, k: String?) { runOnUiThread { show() } }

  private fun show() {
    val s = Store.state(this); val x = requireViewById<TextView>(R.id.st1); val y = requireViewById<TextView>(R.id.st2)
    x.text = when { s.busy -> "새 자료를 확인하고 있어요"; s.snap == null -> if (s.failed) "아직 받은 자료가 없어요" else "첫 자료를 받는 중이에요"; s.failed -> "갱신 실패 · 이전 자료예요"; s.late -> "이전 자료예요"; else -> "최신 자료예요" }
    x.setTextColor(getColor(if (!s.busy && (s.old || s.snap == null && s.failed)) R.color.cau else R.color.ink))
    y.text = listOfNotNull(s.snap?.let { "사이트 자료 ${Clock.data(it.gen)}" }, if (s.okAt > 0) "마지막 정상 확인 ${Clock.at(s.okAt)}" else null, if (s.failed) "실패 ${Clock.at(s.failAt)} · ${Store.sp(this).getString("why", "")}" else null).joinToString("\n")
    y.visibility = if (y.text.isEmpty()) View.GONE else View.VISIBLE
    val l = requireViewById<LinearLayout>(R.id.mine); l.removeAllViews(); val w = Draw.placed(this).filter { !one(it.first) || it.first == W1::class.java }; requireViewById<View>(R.id.mine_box).visibility = if (w.isEmpty()) View.GONE else View.VISIBLE
    val seen = HashMap<Class<*>, Int>()
    w.forEach { (k, id) -> val n = (seen[k] ?: 0) + 1; seen[k] = n; if (k == W1::class.java) { val kr = Store.land(this, id) == "kr"; fun pick(v: String) { Store.land(this, id, v); Draw.one(this, AppWidgetManager.getInstance(this), id) }
        return@forEach line(l, NAME[k]!! + if (n > 1) " · $n" else "", "적중률을 보여 줄 나라", (if (kr) "" else "✓ ") + "미국" to { pick("us") }, (if (kr) "✓ " else "") + "한국" to { pick("kr") }) }
      val list = Store.list(this, id); fun set(on: Boolean) { Store.list(this, id, on); Draw.one(this, AppWidgetManager.getInstance(this), id) }
      line(l, NAME[k]!! + if (n > 1) " · $n" else "", "", (if (list) "" else "✓ ") + base(k) to { set(false) }, (if (list) "✓ " else "") + "리스트형" to { set(true) }) }
  }
  private fun line(to: LinearLayout, name: String, sub: String, a: Pair<String, () -> Unit>, b: Pair<String, () -> Unit>?) {
    val v = LayoutInflater.from(this).inflate(R.layout.a_row, to, false) as ViewGroup; v.requireViewById<TextView>(R.id.name).text = name; v.requireViewById<TextView>(R.id.sub).apply { text = sub; visibility = if (sub.isEmpty()) View.GONE else View.VISIBLE }
    v.requireViewById<TextView>(R.id.b1).apply { text = a.first; setOnClickListener { a.second() } }; v.requireViewById<TextView>(R.id.b2).apply { if (b == null) visibility = View.GONE else { text = b.first; setOnClickListener { b.second() } } }; to.addView(v)
  }
  /** 바탕화면에 바로 붙이기. 붙은 뒤에 고른 모양을 그 위젯에 적어 둔다. */
  private fun pin(k: Class<*>, list: Boolean) {
    val m = AppWidgetManager.getInstance(this)
    val done = PendingIntent.getBroadcast(this, if (list) 2 else 1, Intent(this, Tap::class.java).setAction("pin").putExtra("list", list), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE)
    if (!m.isRequestPinAppWidgetSupported || !m.requestPinAppWidget(ComponentName(this, k), null, done)) Toast.makeText(this, "바탕화면을 길게 눌러 위젯 → 지금이니?에서 붙여 주세요", Toast.LENGTH_LONG).show()
  }
}

/** 위젯을 길게 눌러 '설정'을 고르면 나오는 모양 선택 화면 */
class StyleActivity : Activity() {
  override fun onCreate(b: Bundle?) {
    super.onCreate(b); val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0); val back = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id); setResult(RESULT_CANCELED, back)
    val k = Draw.placed(this).firstOrNull { it.second == id }?.first ?: runCatching { Class.forName(AppWidgetManager.getInstance(this).getAppWidgetInfo(id).provider.className) }.getOrNull(); if (id == 0 || k == null) return finish()
    setContentView(R.layout.a_style); fit(requireViewById(R.id.page)); requireViewById<TextView>(R.id.name).text = "${NAME[k] ?: ""} 위젯 모양"
    val list = Store.list(this, id)
    fun set(v: Int, on: Boolean, name: String, sub: String) = requireViewById<TextView>(v).apply { text = (if (on == list) "✓ " else "") + name + "\n" + sub; setOnClickListener { Store.list(this@StyleActivity, id, on); Draw.one(this@StyleActivity, AppWidgetManager.getInstance(this@StyleActivity), id); setResult(RESULT_OK, back); finish() } }
    set(R.id.b1, false, base(k), if (k == W8::class.java) "신호 수를 크게, 종목은 색 막대로" else "값마다 나뉜 칸으로"); set(R.id.b2, true, "리스트형", "한 장에 줄로 정리")
  }
}
