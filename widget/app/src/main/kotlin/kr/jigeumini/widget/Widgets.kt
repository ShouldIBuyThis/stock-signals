package kr.jigeumini.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper

/** 위젯 네 종류의 공통 동작. 저장된 자료로 바로 그리고, 자료가 없거나 오래됐을 때만 새로 확인한다. */
open class Base : AppWidgetProvider() {
  override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
    val st = Store.state(c); ids.forEach { Draw.one(c, m, it, st) }; Plan.arm(c)
    if (!st.busy && System.currentTimeMillis() - maxOf(st.okAt, st.failAt) > (if (st.snap == null) 60_000L else 4 * HOUR)) Plan.now(c)
  }
  /** 크기를 바꾸거나 폴드를 접고 펼 때 */
  override fun onAppWidgetOptionsChanged(c: Context, m: AppWidgetManager, id: Int, o: Bundle) = Draw.one(c, m, id)
  override fun onDeleted(c: Context, ids: IntArray) { Store.drop(c, ids); if (Draw.none(c)) Plan.off(c) }
}
/** 꽉 찬 위젯: 처음 붙였을 때 옵션·경제 요약이 아직 없으면 바로 받는다 */
class W9 : Base() {
  override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
    super.onUpdate(c, m, ids); val st = Store.state(c)
    if (st.snap != null && st.snap.eco == null && !st.busy && System.currentTimeMillis() - st.failAt > 60_000L) Plan.now(c)
  }
}
class W8 : Base()
class W4 : Base()
class W2 : Base()

/** 새로고침 단추, 앱에서 위젯을 붙였을 때의 모양 지정 */
class Tap : BroadcastReceiver() {
  override fun onReceive(c: Context, i: Intent) {
    if (i.action == "r") { Plan.now(c); val w = goAsync(); Handler(Looper.getMainLooper()).postDelayed({ Plan.stuck(c); w.finish() }, 7000); return }
    val id = i.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0)
    if (i.action == "pin" && id != 0) { Store.list(c, id, i.getBooleanExtra("list", false)); Draw.one(c, AppWidgetManager.getInstance(c), id) }
  }
}
