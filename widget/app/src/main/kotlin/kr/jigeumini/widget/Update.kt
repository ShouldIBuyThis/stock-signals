package kr.jigeumini.widget

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Handler
import android.os.Looper
import java.util.concurrent.Executors

/** 언제 확인할지. 위젯이 하나도 없으면 아무것도 예약하지 않는다. */
object Plan {
  const val PERIOD = 1; const val SLOT = 2; const val NOW = 3; const val RETRY = 4
  private fun js(c: Context) = c.getSystemService(JobScheduler::class.java)!!
  private fun job(c: Context, id: Int) = JobInfo.Builder(id, ComponentName(c, UpdateJob::class.java)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)

  /** 평소: 3시간마다 '바뀌었나'만 확인(배터리 부족이면 쉼) + 사이트 자료가 바뀌는 시각에 한 번씩 */
  fun arm(c: Context) {
    if (js(c).getPendingJob(PERIOD) == null) js(c).schedule(job(c, PERIOD).setPeriodic(3 * HOUR, HOUR).setRequiresBatteryNotLow(true).setPersisted(true).build())
    if (js(c).getPendingJob(SLOT) == null) slot(c)
  }
  /** 다음 자료 시각에 한 번. 도는 중인 작업과 같은 번호로 예약하면 그 작업이 멈추므로, 끝난 뒤에만 다시 잡는다. */
  fun slot(c: Context) = js(c).schedule(job(c, SLOT).setMinimumLatency(Clock.next()).setPersisted(true).build())
  fun off(c: Context) = js(c).cancelAll()

  /** 새로고침을 눌렀을 때: 바로 실행. 인터넷이 없으면 기다리지 않고 실패로 알린다. */
  fun now(c: Context) {
    if (!Net.online(c)) { Store.fail(c, "인터넷 연결 없음"); Draw.all(c); return }
    Store.busy(c); Draw.all(c)
    /* '급한 작업'은 절전모드에서도 인터넷을 쓸 수 있다. 하루 몫을 다 써서 거절되면 보통 작업으로 — 막혀 있으면 보통 작업은 시작되지 않으므로 바로 알린다 */
    if (js(c).schedule(job(c, NOW).setExpedited(true).build()) == JobScheduler.RESULT_SUCCESS) return
    if (Net.blocked(c) == null) js(c).schedule(job(c, NOW).build()) else stuck(c)
  }
  /** 눌렀는데 작업이 시작되지 못했을 때: 기다리게 두지 않고 까닭을 적는다 */
  fun stuck(c: Context) { if (UpdateJob.running || !Store.state(c).busy || Net.blocked(c) == null) return; js(c).cancel(NOW); Store.fail(c, "뒤에서 받지 못함"); Draw.all(c) }
  fun retry(c: Context) { val n = Store.sp(c).getInt("tries", 0); if (n in 1..3) js(c).schedule(job(c, RETRY).setMinimumLatency(n * 15 * 60_000L).build()) }
}

class UpdateJob : JobService() {
  private var reader: Reader? = null; private var mine = false

  override fun onStartJob(p: JobParameters): Boolean {
    val c = applicationContext
    if (Draw.none(c) && p.jobId != Plan.NOW) { Plan.off(c); return false }
    if (!Draw.none(c)) Plan.arm(c)
    if (running) return false
    running = true; mine = true
    fun finish(why: String?) {
      if (!mine) return
      mine = false; running = false; reader = null
      if (why != null) Store.fail(c, why)
      Draw.all(c); jobFinished(p, false)
      if (p.jobId == Plan.SLOT) Plan.slot(c)
      if (why != null && p.jobId != Plan.NOW) Plan.retry(c)
    }
    io.execute {
      val sp = Store.sp(c)
      try {
        val tags = Net.tags()
        /* 네 파일이 모두 그대로면 여기서 끝 — 하루 한 번은 그래도 새로 읽는다 */
        if (tags == sp.getString("tags", "") && System.currentTimeMillis() - sp.getLong("read", 0) < 24 * HOUR) { Store.same(c); main.post { finish(null) }; return@execute }
        val html = Net.text(Net.SITE + "index.html")
        main.post {
          if (!mine) return@post
          val r = runCatching { Reader(c, html) { j, why -> finish(if (j == null) why else runCatching { Store.save(c, j, tags) }.exceptionOrNull()?.let { "자료 모양이 다름" }) } }
          reader = r.getOrNull(); r.onFailure { finish(it.message ?: "읽지 못함") }; runCatching { reader?.start() }.onFailure { finish("화면 엔진을 열지 못함") }
        }
      } catch (e: Exception) { main.post { finish(e.message ?: e.javaClass.simpleName) } }
    }
    return true
  }

  /** 시스템이 중간에 멈추면(연결 끊김 등) 실패로 적고 나중에 다시 한다 */
  override fun onStopJob(p: JobParameters): Boolean { if (mine) { mine = false; running = false; Store.fail(applicationContext, "중간에 멈춤"); Draw.all(applicationContext) }; reader?.stop(); reader = null; return p.jobId != Plan.NOW }

  companion object {
    var running = false
      private set
    private val io = Executors.newSingleThreadExecutor()!!; private val main = Handler(Looper.getMainLooper())
  }
}
