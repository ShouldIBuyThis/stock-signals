package kr.jigeumini.widget

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import org.json.JSONObject

/** 위젯을 누르면 열리는 사이트 화면. 사이트에는 화면별 주소가 없어서, 사이트를 연 뒤 사이트의 버튼·함수로 그 자리까지 데려간다. */
class SiteActivity : Activity() {
  private lateinit var box: FrameLayout; private var web: WebView? = null; private var at = 0L; private var ok = false; private var pick: ValueCallback<Array<Uri>>? = null

  override fun onCreate(b: Bundle?) {
    super.onCreate(b)
    box = FrameLayout(this).apply { setBackgroundColor(getColor(R.color.page)) }; setContentView(box)
    box.setOnApplyWindowInsetsListener { v, i -> val s = i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime()); v.setPadding(s.left, s.top, s.right, s.bottom); WindowInsets.CONSUMED }
    bars(); if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(0) { back() }
    open()
  }
  override fun onNewIntent(i: Intent) { super.onNewIntent(i); intent = i; if (web == null || !ok || SystemClock.elapsedRealtime() - at > HOUR / 2) open() else go() }
  override fun onConfigurationChanged(n: Configuration) { super.onConfigurationChanged(n); box.setBackgroundColor(getColor(R.color.page)); bars() }
  private fun bars() { val m = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS; window.insetsController?.setSystemBarsAppearance(if (resources.configuration.isNightModeActive) 0 else m, m) }

  @SuppressLint("SetJavaScriptEnabled") private fun open() {
    ok = false; at = SystemClock.elapsedRealtime(); box.removeAllViews(); web?.destroy()
    val w = WebView(this); web = w; w.setBackgroundColor(getColor(R.color.page))
    w.settings.apply { javaScriptEnabled = true; domStorageEnabled = true; mediaPlaybackRequiresUserGesture = true; allowFileAccess = false }
    w.webViewClient = object : WebViewClient() {
      override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? { val u = r.url.toString(); return if (BuildConfig.MIRROR.isEmpty()) null else if (u.startsWith(Net.SITE) || u.startsWith(Net.RAW)) Net.mirror(if (u.substringBefore('?') == Net.SITE) Net.SITE + "index.html" else u) else Net.res("text/plain", 403, ByteArray(0)) }
      override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean { if (r.url.toString().startsWith(Net.SITE)) return false; if (r.isForMainFrame) outside(r.url); return r.isForMainFrame }
      override fun onPageFinished(v: WebView, u: String) { if (!ok && web === v && u.startsWith(Net.SITE)) { ok = true; go() } }
      override fun onReceivedError(v: WebView, r: WebResourceRequest, e: WebResourceError) { if (r.isForMainFrame && web === v) failed() }
      override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean { if (web === v) { web = null; failed() }; return true }
    }
    w.webChromeClient = object : WebChromeClient() {
      override fun onShowFileChooser(v: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean { pick?.onReceiveValue(null); pick = cb; return try { @Suppress("DEPRECATION") startActivityForResult(p.createIntent(), 1); true } catch (e: Exception) { pick = null; false } }
    }
    box.addView(w, ViewGroup.LayoutParams(-1, -1)); w.loadUrl(Net.SITE)
  }
  @Deprecated("") override fun onActivityResult(q: Int, r: Int, d: Intent?) { if (q == 1) { pick?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(r, d)); pick = null } }

  private fun go() {
    val u = intent?.data; val to = u?.lastPathSegment ?: "home"
    val js = assets.open("go.js").bufferedReader().use { it.readText() }.replace("(GO, TK)", "(${JSONObject.quote(to)}, ${JSONObject.quote(u?.getQueryParameter("t") ?: "")})")
    web?.evaluateJavascript(js, null)
  }
  /** 사이트가 아닌 주소는 원래 쓰는 브라우저로 */
  private fun outside(u: Uri) { if (u.scheme == "https" || u.scheme == "http" || u.scheme == "mailto") runCatching { startActivity(Intent(Intent.ACTION_VIEW, u)) } }
  private fun failed() {
    ok = false; web?.let { box.removeView(it); it.destroy() }; web = null; box.removeAllViews()
    box.addView(TextView(this).apply { text = "사이트를 열지 못했어요\n인터넷 연결을 확인하고 눌러서 다시 시도해 주세요"; textSize = 15f; setLineSpacing(0f, 1.3f); setTextColor(getColor(R.color.sub)); gravity = android.view.Gravity.CENTER; setOnClickListener { open() } }, ViewGroup.LayoutParams(-1, -1))
  }
  private fun back() { val w = web; if (w != null && w.canGoBack()) w.goBack() else finish() }
  @Deprecated("") override fun onBackPressed() = back()
  override fun onPause() { web?.onPause(); super.onPause() }
  override fun onResume() { super.onResume(); web?.onResume() }
  override fun onDestroy() { box.removeAllViews(); web?.destroy(); web = null; super.onDestroy() }
}
