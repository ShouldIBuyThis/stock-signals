package kr.jigeumini.widget

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.PowerManager
import java.io.ByteArrayInputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** 공개된 사이트 파일만 읽는다. 보내는 것은 없고, 키·계정·개인 정보도 쓰지 않는다. */
object Net {
  const val SITE = "https://shouldibuythis.github.io/stock-signals/"
  const val RAW = "https://raw.githubusercontent.com/ShouldIBuyThis/stock-signals/main/"
  private val WATCH = listOf(SITE + "signals.json", SITE + "index.html", RAW + "backtest/econ_dash.json", RAW + "backtest/robot-forward.json", RAW + "backtest/fx.json")

  /** 옵션·경제 요약이 있는 위젯을 붙였을 때만 더 보는 파일(뉴스) */
  private const val NEWS = RAW + "backtest/market_banner.json"

  private fun cm(c: Context) = c.getSystemService(ConnectivityManager::class.java)!!
  /** 전화기에 인터넷이 있는지. 절전모드는 뒤에 있는 앱의 연결만 막는데, 그때 activeNetwork는 '연결 없음'과 똑같이 비어 보인다 → 연결 목록으로 본다. */
  @Suppress("DEPRECATION") fun online(c: Context) = cm(c).allNetworks.any { cm(c).getNetworkCapabilities(it)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true }
  /** 전화기에는 인터넷이 있는데 이 앱만 막혀 있을 때 그 까닭. 막히지 않았으면 null */
  fun blocked(c: Context) = if (cm(c).activeNetwork != null || !online(c)) null else if (c.getSystemService(PowerManager::class.java)!!.isPowerSaveMode) "절전모드" else "연결 제한"

  /** 시험판에서만 시험 서버로 바꾼다. 배포판은 MIRROR가 비어 있어 항상 실제 사이트다. */
  private fun open(u: String): HttpURLConnection {
    val m = BuildConfig.MIRROR; val a = if (m.isEmpty()) u else u.replace(SITE, m).replace(RAW, m).replace(Renew.AT, m + "dist/")
    return (URL(a).openConnection() as HttpURLConnection).apply { connectTimeout = 10_000; readTimeout = 25_000 }
  }

  /** 파일이 바뀌었는지 표시(ETag)만 물어본다 — 약 2KB. 앱이 새 버전이면 새로 읽는 값이 있을 수 있어 앱 번호도 함께 적는다. 사이트 두 파일은 꼭 확인돼야 하고, 나머지는 못 물어보면 비워 둔다. */
  fun tags(eco: Boolean): String = "${BuildConfig.VERSION_CODE}|" + (if (eco) WATCH + NEWS else WATCH).mapIndexed { i, u ->
    try { val h = open(u); h.requestMethod = "HEAD"; try { if (h.responseCode != 200) throw IOException("HTTP ${h.responseCode}"); (h.getHeaderField("ETag") ?: h.getHeaderField("Last-Modified") ?: "").removePrefix("W/") } finally { h.disconnect() } }
    catch (e: IOException) { if (i < 2) throw e; "?" }
  }.joinToString("|")

  fun bytes(u: String, most: Int): ByteArray { val h = open(u); try { if (h.responseCode != 200) throw IOException("HTTP ${h.responseCode}"); val o = java.io.ByteArrayOutputStream(); h.inputStream.use { s -> val b = ByteArray(16384); while (o.size() <= most) { val n = s.read(b); if (n < 0) break; o.write(b, 0, n) } }; return o.toByteArray() } finally { h.disconnect() } }
  fun text(u: String): String { val h = open(u); try { if (h.responseCode != 200) throw IOException("HTTP ${h.responseCode}"); return h.inputStream.bufferedReader().use { it.readText() } } finally { h.disconnect() } }

  /** 시험판: 숨은 창의 요청을 시험 서버로 넘긴다 */
  fun mirror(u: String): android.webkit.WebResourceResponse {
    val p = u.substringBefore('?'); val t = when (p.substringAfterLast('.')) { "js" -> "text/javascript"; "json" -> "application/json"; "css" -> "text/css"; "html" -> "text/html"; else -> "text/plain" }
    return try { val h = open(u); val b = if (h.responseCode == 200) h.inputStream.readBytes() else ByteArray(0); res(t, h.responseCode, b) } catch (e: IOException) { res(t, 502, ByteArray(0)) }
  }
  fun res(type: String, code: Int, body: ByteArray) = android.webkit.WebResourceResponse(type, "utf-8", code, if (code == 200) "OK" else "Blocked", mapOf("Access-Control-Allow-Origin" to "*"), ByteArrayInputStream(body))
}
