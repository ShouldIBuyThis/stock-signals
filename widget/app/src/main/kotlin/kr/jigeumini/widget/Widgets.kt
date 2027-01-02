package kr.jigeumini.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper

/** 위젯 공통 동작. 저장된 자료로 바로 그리고, 자료가 없거나 오래됐을 때만 새로 확인한다. */
open class Base : AppWidgetProvider() {
  override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
    val st = Store.state(c); ids.forEach { Draw.one(c, m, it, st) }; Plan.arm(c)
    if (!st.busy && System.currentTimeMillis() - maxOf(st.okAt, st.failAt) > (if (st.snap == null) 60_000L else 4 * HOUR)) Plan.now(c)
  }
  /** 크기를 바꾸거나 폴드를 접고 펼 때 */
  override fun onAppWidgetOptionsChanged(c: Context, m: AppWidgetManager, id: Int, o: Bundle) = Draw.one(c, m, id)
  override fun onDeleted(c: Context, ids: IntArray) { Store.drop(c, ids); if (Draw.none(c)) Plan.off(c) }
}
/** 다른 위젯에는 없는 자료(옵션·경제 요약, 실적 날짜)를 쓰는 위젯: 처음 붙였을 때 아직 없으면 바로 받는다. 방금 실패한 채라면 1분은 쉰다(그 뒤에 성공했으면 쉬지 않는다) */
abstract class More(private val has: (Snap) -> Boolean) : Base() {
  override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
    super.onUpdate(c, m, ids); val st = Store.state(c)
    if (st.snap != null && !has(st.snap) && !st.busy && (st.okAt >= st.failAt || System.currentTimeMillis() - st.failAt > 60_000L)) Plan.now(c)
  }
}
/** 종합 전체 */
class W9 : More({ it.eco != null })
/** 주간 브리핑 — 새 호는 토요일 아침에만 나오므로 다른 위젯의 사이트 읽기와 따로 움직인다 */
class W7 : AppWidgetProvider() {
  override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
    ids.forEach { Draw.one(c, m, it) }; Plan.arm(c); val now = System.currentTimeMillis(); val t = maxOf(Issue.okAt(c), Issue.failAt(c))
    if (!Store.state(c).busy && now - t > (if (Issue.load(c) == null) 60_000L else 4 * HOUR)) Plan.now(c)
  }
  override fun onAppWidgetOptionsChanged(c: Context, m: AppWidgetManager, id: Int, o: Bundle) = Draw.one(c, m, id)
  override fun onDeleted(c: Context, ids: IntArray) { Store.drop(c, ids); if (Draw.none(c)) Plan.off(c) }
}
/** 신호 집중 */
class W1 : Base()
/** 옵션·경제 집중 */
class W3 : More({ it.eco != null })
/** 실적 캘린더 집중 */
class W5 : More({ it.cal != null })
class W8 : Base()
class W4 : Base()
class W2 : Base()

/** 새로고침 단추, 앱에서 위젯을 붙였을 때의 모양 지정, 실적 달력의 날짜 고르기, 적중률의 나라 고르기, 앱 업데이트 결과 */
class Tap : BroadcastReceiver() {
  override fun onReceive(c: Context, i: Intent) {
    if (i.action == "r") { Plan.now(c); val w = goAsync(); Handler(Looper.getMainLooper()).postDelayed({ Plan.stuck(c); w.finish() }, 7000); return }
    if (i.action == "renew") return Renew.reply(c, i)
    if (i.action == "day") { val p = i.data?.pathSegments.orEmpty(); val w = p.getOrNull(0)?.toIntOrNull() ?: return; Store.day(c, w, p.getOrNull(1)?.takeIf { it != "all" }); return Draw.one(c, AppWidgetManager.getInstance(c), w) }
    if (i.action == "land") { val p = i.data?.pathSegments.orEmpty(); val w = p.getOrNull(0)?.toIntOrNull() ?: return; Store.land(c, w, p.getOrNull(1) ?: "us"); return Draw.one(c, AppWidgetManager.getInstance(c), w) }
    val id = i.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0)
    if (i.action == "pin" && id != 0) { Store.list(c, id, i.getBooleanExtra("list", false)); Draw.one(c, AppWidgetManager.getInstance(c), id) }
  }
}
