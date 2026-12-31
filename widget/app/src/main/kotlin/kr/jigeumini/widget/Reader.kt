package kr.jigeumini.widget

import android.annotation.SuppressLint
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import org.json.JSONTokener

/** 보이지 않는 창에서 사이트를 그대로 연다 → 사이트가 스스로 계산해 그린 값을 read.js가 옮겨 적는다 → 창을 닫는다.
 *  신호 산식을 앱에 다시 만들지 않으므로 사이트와 값이 어긋날 수 없다. 사이트와 GitHub 원본 말고는 모두 막는다(접속 집계·광고 분석 포함). */
class Reader(private val c: Context, html: String, eco: Boolean, private val done: (JSONObject?, String) -> Unit) {
  private val main = Handler(Looper.getMainLooper()); private var web: WebView? = null; private val t0 = SystemClock.elapsedRealtime()
  private val asset = { n: String -> c.assets.open(n).bufferedReader().use { it.readText() } }
  private val page: ByteArray = run {
    val i = html.indexOf("<head>", ignoreCase = true); require(i in 0..4000) { "사이트 첫 화면을 읽지 못함" }
    (html.substring(0, i + 6) + (if (eco) "<script>window.__jgEco=1</script>" else "") + "<script>" + asset("head.js") + "</script><script>" + asset("read.js") + "</script>" + html.substring(i + 6)).toByteArray()
  }

  @SuppressLint("SetJavaScriptEnabled") fun start() {
    val w = WebView(c); web = w
    w.settings.apply { javaScriptEnabled = true; domStorageEnabled = true; blockNetworkImage = true; loadsImagesAutomatically = false; allowFileAccess = false; allowContentAccess = false }
    w.webViewClient = object : WebViewClient() {
      override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? {
        val u = r.url.toString(); val ext = r.url.path.orEmpty().substringAfterLast('.')
        return when {
          r.isForMainFrame -> Net.res("text/html", 200, page)
          !(u.startsWith(Net.SITE) || u.startsWith(Net.RAW)) || ext !in KEEP -> Net.res("text/plain", 403, ByteArray(0))
          BuildConfig.MIRROR.isNotEmpty() -> Net.mirror(u)
          else -> null
        }
      }
      override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = true
      override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean { end(null, "화면 처리 중단"); return true }
    }
    w.loadUrl(Net.SITE); main.postDelayed(::poll, 1200)
  }

  private fun poll() {
    val w = web ?: return
    if (SystemClock.elapsedRealtime() - t0 > 65_000) return end(null, "시간 초과")
    w.evaluateJavascript("window.__jg||''") { r ->
      val s = runCatching { JSONTokener(r).nextValue() as? String }.getOrNull().orEmpty()
      if (web == null) return@evaluateJavascript
      if (s.isEmpty()) main.postDelayed(::poll, 400)
      else { val j = runCatching { JSONObject(s) }.getOrNull(); if (j != null && j.optInt("ok") == 1) end(j, "") else end(null, j?.optString("e") ?: "자료 모양이 다름") }
    }
  }

  fun stop() = end(null, "")
  private fun end(j: JSONObject?, why: String) { val w = web ?: return; web = null; main.removeCallbacksAndMessages(null); w.stopLoading(); w.destroy(); done(j, why) }

  private companion object { val KEEP = setOf("js", "json", "css", "html", "csv", "txt") }
}
