package kr.jigeumini.widget

import android.app.Activity
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Executors
import org.json.JSONObject

/** 앱 안에서 새 버전으로 바꾸기. 앱 화면을 열었을 때만 새 버전이 있는지 물어보고(약 0.3KB), 설치는 단추를 눌렀을 때만 한다.
 *  받은 파일은 크기·지문(SHA-256)·앱 이름·버전·서명을 모두 확인하고, 하나라도 다르면 설치하지 않는다.
 *  마지막 확인은 안드로이드의 설치 창에서 사용자가 한다. 같은 서명으로 덮어쓰므로 붙인 위젯과 설정은 그대로다. */
object Renew {
  const val AT = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/claude/bear-market-winrate-analysis-2ysjph/widget/dist/"
  class New(val code: Long, val name: String, val file: String, val size: Int, val sha: String, val note: String)
  private const val MOST = 5_000_000
  private val io = Executors.newSingleThreadExecutor()!!; private val main = Handler(Looper.getMainLooper())
  @Volatile private var going = false

  /** 새 버전이 있으면 그 정보, 지금이 최신이면 null. 못 물어보면 예외 */
  private fun ask(): New? { val j = JSONObject(Net.text(AT + "latest.json")); val n = New(j.getLong("code"), j.getString("name"), j.getString("file"), j.getInt("size"), j.getString("sha256"), j.optString("note"))
    require(n.file.matches(Regex("[\\w.-]+\\.apk")) && n.size in 1..MOST) { "모르는 파일" }; return n.takeIf { it.code > BuildConfig.VERSION_CODE } }
  fun check(then: (New?, Boolean) -> Unit) = io.execute { val r = runCatching { ask() }; main.post { then(r.getOrNull(), r.isSuccess) } }

  private fun signs(p: PackageInfo?) = p?.signingInfo?.apkContentsSigners?.map { it.toCharsString() }?.toSet().orEmpty()
  /** 받아서 확인하고 설치 창을 띄운다. say = 화면에 적을 진행 상황 */
  fun go(a: Activity, n: New, say: (String) -> Unit) {
    if (!a.packageManager.canRequestPackageInstalls()) { say("‘이 출처 허용’을 한 번만 켜고 돌아와 다시 눌러 주세요"); runCatching { a.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${a.packageName}"))) }; return }
    if (going) return; going = true; say("새 버전을 받는 중이에요")
    val c = a.applicationContext; val f = File(c.cacheDir, "new.apk")
    io.execute {
      val e = runCatching {
        val b = Net.bytes(AT + n.file, MOST); val sha = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }
        check(b.size == n.size && sha.equals(n.sha, true)) { "받은 파일이 원본과 달라요" }
        f.writeBytes(b); val pm = c.packageManager; val fl = PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong())
        @Suppress("DEPRECATION") fun info(own: Boolean) = if (android.os.Build.VERSION.SDK_INT >= 33) (if (own) pm.getPackageInfo(c.packageName, fl) else pm.getPackageArchiveInfo(f.path, fl)) else if (own) pm.getPackageInfo(c.packageName, PackageManager.GET_SIGNING_CERTIFICATES) else pm.getPackageArchiveInfo(f.path, PackageManager.GET_SIGNING_CERTIFICATES)
        val x = info(false); val me = info(true)
        check(x != null && x.packageName == c.packageName && x.longVersionCode == n.code && n.code > BuildConfig.VERSION_CODE) { "이 앱의 새 버전이 아니에요" }
        check(signs(x).let { it.isEmpty() || it == signs(me) }) { "서명이 달라 설치하지 않았어요" }   // 받은 파일의 서명을 못 읽는 옛 안드로이드가 있다. 그때도 설치 창이 서명이 다른 파일은 받지 않는다
        val pi = pm.packageInstaller; val id = pi.createSession(PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply { setAppPackageName(c.packageName); setSize(n.size.toLong()) })
        pi.openSession(id).use { s -> s.openWrite("app", 0, n.size.toLong()).use { o -> o.write(b); s.fsync(o) }
          s.commit(PendingIntent.getBroadcast(c, 4, Intent(c, Tap::class.java).setAction("renew"), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE).intentSender) }
      }.exceptionOrNull()
      f.delete(); going = false; main.post { say(if (e == null) "설치 창에서 ‘업데이트’를 눌러 주세요" else "업데이트하지 못했어요 · ${if (e is IllegalStateException) e.message else "인터넷 연결을 확인해 주세요"}") }
    }
  }
  /** 설치 창을 띄우거나, 끝나지 않은 까닭을 적는다(이 앱 안에서만 받는 알림) */
  fun reply(c: Context, i: Intent) {
    val s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
    @Suppress("DEPRECATION") if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) { i.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)?.let { runCatching { c.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } }; return }
    if (s != PackageInstaller.STATUS_SUCCESS) Store.sp(c).edit().putString("renew", if (s == PackageInstaller.STATUS_FAILURE_ABORTED) "업데이트를 취소했어요" else "업데이트하지 못했어요 · 저장 공간을 확인해 주세요").apply()
  }
}
