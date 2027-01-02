package kr.jigeumini.widget

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import java.io.IOException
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
  fun slot(c: Context) = js(c).schedule(job(c, SLOT).setMinimumLatency(minOf(Clock.next(), (if (Draw.brief(c)) Issue.wait(c) else null) ?: Long.MAX_VALUE)).setPersisted(true).build())
  fun off(c: Context) = js(c).cancelAll()

  /** 이 앱이 켜져 있는 동안 누른 작업을 예약했는지. 받는 도중에 앱이 꺼지면 함께 사라진다 → 그때는 기다리지 않고 바로 새로 받는다 */
  private var sent = false

  /** 새로고침을 눌렀을 때: 바로 실행. 인터넷이 없으면 기다리지 않고 실패로 알린다.
   *  이미 받고 있으면 새로 시작하지 않는다 — 같은 번호로 다시 예약하면 시스템이 받던 작업을 멈춰, 누를 때마다 실패로 끝난다(1.0.2까지의 오류). */
  fun now(c: Context) {
    if (UpdateJob.running) { Store.busy(c); UpdateJob.asked = true; Draw.all(c); return }
    if (sent && Store.state(c).busy && js(c).getPendingJob(NOW) != null) { Draw.all(c); return }
    if (!Net.online(c)) { Store.fail(c, "인터넷 연결 없음"); Draw.all(c); return }
    Store.busy(c); Draw.all(c); start(c)
  }
  /** 누른 작업이 어떤 까닭으로든 끝맺지 못하면(받는 도중에 앱이 꺼지는 등) 45초 뒤 한 번 더 — '확인 중'인 채로 남지 않게. 정상으로 끝나면 취소한다 */
  fun guard(c: Context) { js(c).schedule(job(c, RETRY).setMinimumLatency(45_000L).setOverrideDeadline(60_000L).build()) }
  private fun start(c: Context) {
    sent = true; guard(c)
    /* '급한 작업'은 절전모드에서도 인터넷을 쓸 수 있다. 하루 몫을 다 써서 거절되면 보통 작업으로 — 막혀 있으면 보통 작업은 시작되지 않으므로 바로 알린다 */
    if (js(c).schedule(job(c, NOW).setExpedited(true).build()) == JobScheduler.RESULT_SUCCESS) return
    if (Net.blocked(c) == null) js(c).schedule(job(c, NOW).build()) else stuck(c)
  }
  /** 누른 작업을 시스템이 멈췄을 때: 인터넷이 있으면 한 번은 이어서 다시 받는다 */
  fun again(c: Context): Boolean { if (!Net.online(c)) return false; Store.busy(c); Draw.all(c); start(c); return true }
  fun done(c: Context) = js(c).cancel(RETRY)
  /** 눌렀는데 작업이 시작되지 못했을 때: 기다리게 두지 않고 까닭을 적는다 */
  fun stuck(c: Context) { if (UpdateJob.running || !Store.state(c).busy || Net.blocked(c) == null) return; js(c).cancel(NOW); Store.fail(c, "뒤에서 받지 못함"); Draw.all(c) }
  fun retry(c: Context) { val n = Store.sp(c).getInt("tries", 0); if (n in 1..3) js(c).schedule(job(c, RETRY).setMinimumLatency(n * 15 * 60_000L).build()) }
}

class UpdateJob : JobService() {
  /** 한 번의 실행. 멈춘 실행이 늦게 끝나도 다음 실행의 결과를 건드리지 못하게 실행마다 따로 센다 */
  private class Run(val p: JobParameters, val eco: Boolean) { var reader: Reader? = null; val t0 = SystemClock.elapsedRealtime(); val sec get() = (SystemClock.elapsedRealtime() - t0) / 1000 }
  private var cur: Run? = null

  override fun onStartJob(p: JobParameters): Boolean {
    val c = applicationContext
    if (Draw.none(c) && p.jobId != Plan.NOW) { Plan.off(c); return false }
    if (!Draw.none(c)) Plan.arm(c)
    if (running) { if (p.jobId == Plan.RETRY) main.post { if (running) Plan.guard(c) }; return false }   // 아직 받는 중 — 조금 뒤에 다시 본다
    val run = Run(p, Draw.eco(c)); cur = run; running = true
    io.execute {
      /* 주간 브리핑은 먼저, 따로 받는다 — 여기서 실패해도 다른 위젯은 그대로 이어 간다. 이 위젯만 붙였으면 큰 사이트 파일은 열지 않는다 */
      if (Draw.brief(c)) { val e = runCatching { if (soon { Issue.pull(c) }) main.post { Draw.all(c) } }.exceptionOrNull(); if (e != null) { Issue.fail(c); main.post { Draw.all(c) } }; if (Draw.onlyBrief(c) && p.jobId != Plan.NOW) { main.post { finish(run, e?.let { it.message ?: it.javaClass.simpleName }, true) }; return@execute } }
      try {
        val tags = soon { Net.tags(run.eco) }; val sp = Store.sp(c)
        /* 네 파일이 모두 그대로면 여기서 끝 — 하루 한 번은 그래도 새로 읽는다 */
        if (tags == sp.getString("tags", "") && System.currentTimeMillis() - sp.getLong("read", 0) < 24 * HOUR) { main.post { if (cur === run) { Store.same(c); finish(run, null) } }; return@execute }
        val html = soon { Net.text(Net.SITE + "index.html") }
        main.post { read(run, html, tags, true) }
      } catch (e: Exception) { main.post { finish(run, e.message ?: e.javaClass.simpleName) } }
    }
    return true
  }

  /** 막 깨어난 전화기는 첫 연결이 자주 실패한다 → 2초·4초 쉬고 두 번까지 더 물어본다 */
  private fun <T> soon(f: () -> T): T { for (i in 1..2) try { return f() } catch (e: IOException) { Thread.sleep(i * 2000L) }; return f() }

  /** 숨은 창으로 읽는다. 일찍 실패했으면(파일 하나를 못 받은 경우 등) 한 번 더 */
  private fun read(run: Run, html: String, tags: String, more: Boolean) {
    if (cur !== run) return
    val c = applicationContext
    fun bad(why: String) { if (cur === run && more && run.sec < 40) { if (Store.state(c).busy) Store.busy(c); main.postDelayed({ read(run, html, tags, false) }, 2000) } else finish(run, why) }
    try {
      run.reader = Reader(c, html, run.eco) { j, why -> if (cur === run) { if (j == null) bad(why) else finish(run, runCatching { Store.save(c, j, tags, run.eco) }.exceptionOrNull()?.let { "자료 모양이 다름" }) } }
      run.reader?.start()
    } catch (e: Exception) { bad(e.message ?: "화면 엔진을 열지 못함") }
  }

  private fun finish(run: Run, why: String?, brief: Boolean = false) {
    if (cur !== run) return
    val c = applicationContext; val id = run.p.jobId; cur = null; running = false; asked = false; cut = 0
    if (why != null && !brief) Store.fail(c, why)
    Draw.all(c); jobFinished(run.p, false)
    if (id == Plan.SLOT) Plan.slot(c)
    if (why != null && !brief) Plan.retry(c) else if (id != Plan.RETRY) Plan.done(c)
    if (why == null && !run.eco && Draw.eco(c)) Plan.now(c)   // 받는 사이에 종합·옵션 위젯을 붙였으면 옵션·경제까지 이어서 받는다
    else if (Draw.brief(c) && Issue.okAt(c) == 0L && Issue.failAt(c) == 0L) Plan.now(c)   // 받는 사이에 주간 브리핑 위젯을 붙였으면 그것도
  }

  /** 시스템이 중간에 멈추면(연결 끊김 등): 사용자가 누른 것이면 한 번은 이어서 받고, 그래도 안 되면 실패로 적고 나중에 다시 한다 */
  override fun onStopJob(p: JobParameters): Boolean {
    val run = cur; if (run == null || run.p.jobId != p.jobId) return false
    val c = applicationContext; val user = asked || p.jobId == Plan.NOW; cur = null; running = false; asked = false; run.reader?.stop()
    if (user && cut++ < 1 && Plan.again(c)) return false
    cut = 0; Store.fail(c, "중간에 멈춤"); Draw.all(c); if (p.jobId == Plan.NOW) Plan.retry(c)
    return p.jobId != Plan.NOW
  }

  companion object {
    var running = false
      private set
    /** 자동 확인이 도는 중에 사용자가 눌렀는지 */
    var asked = false
    private var cut = 0
    private val io = Executors.newCachedThreadPool()!!; private val main = Handler(Looper.getMainLooper())
  }
}
