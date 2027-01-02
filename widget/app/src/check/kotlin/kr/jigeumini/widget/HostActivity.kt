package kr.jigeumini.widget

import android.app.Activity
import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.content.res.Configuration
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.util.Log
import android.util.SizeF
import android.view.ViewGroup
import android.view.WindowInsets
import android.widget.FrameLayout

/** 시험판 전용 — 바탕화면 대신 위젯을 정한 크기로 늘어놓는다. set="종류,너비,높이,리스트형;…" (dp) */
class HostActivity : Activity() {
  private val host by lazy { AppWidgetHost(this, 7) }
  override fun onCreate(b: Bundle?) { super.onCreate(b); lay(intent) }
  override fun onNewIntent(i: Intent) { super.onNewIntent(i); lay(i) }
  override fun onStart() { super.onStart(); host.startListening() }
  override fun onStop() { super.onStop(); host.stopListening() }
  /** 실제 바탕화면처럼, 어두운 화면으로 바뀌면 앱에 묻지 않고 받아 둔 명령으로 다시 그린다 */
  override fun onConfigurationChanged(n: Configuration) { super.onConfigurationChanged(n); val now = n.uiMode and Configuration.UI_MODE_NIGHT_MASK; if (now == mode) return; mode = now; val m = AppWidgetManager.getInstance(this)
    val f = (findViewById<ViewGroup>(android.R.id.content)?.getChildAt(0) as? FrameLayout) ?: return
    (0 until f.childCount).map { f.getChildAt(it) }.filterIsInstance<AppWidgetHostView>().forEach { o -> val p = o.layoutParams; val id = o.appWidgetId; f.removeView(o); f.addView(host.createView(this, id, m.getAppWidgetInfo(id)).apply { setPadding(0, 0, 0, 0) }, p) } }
  private var mode = -1
  private fun lay(i: Intent) { mode = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
    host.appWidgetIds.forEach { host.deleteAppWidgetId(it) }
    val d = resources.displayMetrics.density; val m = AppWidgetManager.getInstance(this)
    val f = FrameLayout(this).apply { background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(0xFF7C93B8.toInt(), 0xFFB9A9C4.toInt(), 0xFFE2C6B3.toInt())) }; setContentView(f)
    f.setOnApplyWindowInsetsListener { v, x -> val s = x.getInsets(WindowInsets.Type.systemBars()); v.setPadding(s.left, s.top, s.right, s.bottom); x }
    val full = resources.configuration.screenWidthDp; var x = 8; var y = 8; var line = 0
    i.getStringExtra("set").orEmpty().split(";").filter { it.isNotBlank() }.forEach { s ->
      val (k, w, h, l) = s.split(",").map { it.trim().toInt() }
      if (x + w > full && x > 8) { x = 8; y += line + 10; line = 0 }
      val id = host.allocateAppWidgetId(); val c = ComponentName(this, when (k) { 9 -> W9::class.java; 7 -> W7::class.java; 1 -> W1::class.java; 3 -> W3::class.java; 5 -> W5::class.java; 8 -> W8::class.java; 4 -> W4::class.java; else -> W2::class.java })
      Store.list(this, id, l == 1)
      val o = Bundle().apply { putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, w); putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, w); putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, h); putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, h); if (i.getBooleanExtra("sizes", true)) putParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, arrayListOf(SizeF(w.toFloat(), h.toFloat()))) }
      if (!m.bindAppWidgetIdIfAllowed(id, c, o)) { Log.e("JGHOST", "bind refused"); return@forEach }
      val v = host.createView(this, id, m.getAppWidgetInfo(id)); v.setPadding(0, 0, 0, 0)
      f.addView(v, FrameLayout.LayoutParams((w * d).toInt(), (h * d).toInt()).apply { leftMargin = (x * d).toInt(); topMargin = (y * d).toInt() }); m.updateAppWidgetOptions(id, o)
      x += w + 10; line = maxOf(line, h)
    }
  }
}
