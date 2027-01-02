package kr.jigeumini.widget

import java.time.LocalDate
import org.json.JSONObject

/** 사이트의 네 신호. 표시 순서 = 사이트 순서.
 *  새 신호(예: 독립 검증을 통과해 정식 승인된 조합)는 여기 한 줄과 assets/read.js의 KO 한 칸만 더하면 위젯에 나온다. 승인 전에는 넣지 않는다. */
enum class Grade(val key: String, val full: String, val brief: String, val ink: Int, val bar: Int, val seg: Int) {
  GOLD("gold", "황금신호", "황금", R.color.gold, R.drawable.bar_gold, R.id.bar0),
  STRICT("strict", "기회신호", "기회", R.color.strict, R.drawable.bar_strict, R.id.bar1),
  MULTI("multi", "정밀신호", "정밀", R.color.multi, R.drawable.bar_multi, R.id.bar2),
  STRONG("strong", "매수신호", "매수", R.color.strong, R.drawable.bar_strong, R.id.bar3);

  companion object { fun of(k: String) = entries.firstOrNull { it.key == k } }
}

/** won = 사이트가 달러 가격 옆에 적는 원화(가격 날짜의 고시환율). 한국 종목이나 환율 미확인이면 null */
class Stock(val t: String, val name: String, val grade: Grade, val price: String, val chg: Double?, val won: String?) {
  /** 작은 칸용: 미국 종목은 티커, 한국 종목은 이름(숫자 코드는 알아보기 어려워서) */
  val short get() = if (t.all { it.isLetter() || it == '-' }) t else name
}
class Theme(val name: String, val pct: String)
class Pick(val signal: String, val names: List<String>, val days: Int?, val ret: Double?, val done: Boolean)
class Ai(val asof: String?, val rest: Boolean, val picks: List<String>, val top: List<String>, val from: String?, val weeks: Int, val last: Pick?, val hasLive: Boolean, val old: Boolean)
class Robot(val name: String, val live: Double?, val back: Double?, val held: Int)
/** 게이지 한 칸: 값 · 상태 · 그 값의 날짜. kind = 사이트 색 이름(f0 극단적 공포 … f4 극단적 탐욕 · g0…g4 긴장도 · l 마지막으로 받은 값) */
class Gauge(val name: String, val v: Int?, val word: String?, val kind: String?, val day: String?)
class Watch(val names: List<String>, val why: String?)
class News(val name: String, val x: Double)
/** 옵션·경제 초보자 화면의 요약 — 꽉 찬 위젯에만 쓴다 */
class Eco(val day: String?, val phase: String?, val tone: String?, val head: List<String>, val sub: String?, val good: Watch?, val bad: Watch?, val gauges: List<Gauge>, val facts: List<Triple<String, String, String?>>,
  val newsDay: String?, val world: List<News>, val us: List<News>, val old: Boolean)
/** 실적 발표 한 건. day = 미국 종목은 미국 날짜, 한국 종목은 한국 날짜 · time = BMO 장 시작 전, AMC 장 종료 후, 그 밖은 시간 미확인 · sure = 한국 종목의 확정일 */
class Earn(val t: String, val name: String, val day: LocalDate, val time: String, val kr: Boolean, val sure: Boolean, val hold: Boolean)
class Cal(val ok: Boolean, val list: List<Earn>)
class Robots(val from: String?, val year: Int, val list: List<Robot>, val qLive: Double?, val qBack: Double?, val old: Boolean)

/** 신호가 켜지고 5거래일 뒤 오른 비율(%) — 사이트 도움말과 같은 과거 기록. s = 황금 · 기회 · 정밀 · 매수 순서, n = 종목 수 */
class Hits(val n: Int, val s: List<Double?>)

/** 마지막으로 정상 수신한 사이트 값. 여기서 계산하는 것은 없다 — read.js가 옮겨 적은 그대로다. */
class Snap(j: JSONObject) {
  val gen: String = j.optString("gen")
  private val n = j.getJSONObject("n")
  val all = n.optInt("all")
  fun count(g: Grade) = n.optInt(g.key)
  val stocks = j.getJSONArray("st").objs().mapNotNull { s -> Grade.of(s.optString("k"))?.let { Stock(s.getString("t"), s.getString("n"), it, s.optString("p"), s.num("c"), s.str("w")) } }.sortedBy { it.grade }   // 황금 → 기회 → 정밀 → 매수, 같은 등급 안에서는 사이트 순서
  val us = j.optJSONObject("rg")?.str("us"); val kr = j.optJSONObject("rg")?.str("kr")
  val baseUs = j.optJSONObject("base")?.str("us"); val baseKr = j.optJSONObject("base")?.str("kr")
  val say = j.str("say")
  /** 원화에 쓴 환율: 날짜(YYYY-MM-DD)와 1달러의 원. 환율을 못 받았으면 fxNo */
  val fxDay = j.optJSONObject("fx")?.str("d"); val fxRate = j.optJSONObject("fx")?.num("r"); val fxNo = !j.isNull("fx") && fxDay == null
  val themeUs = themes(j, "us"); val themeKr = themes(j, "kr")
  val ai: Ai? = j.optJSONObject("ai")?.let { a ->
    val v = a.optJSONObject("live"); val l = a.optJSONObject("last")
    Ai(a.str("asof"), a.optBoolean("rest"), a.strs("picks"), a.strs("top"), v?.str("from"), v?.optInt("weeks") ?: 0,
      l?.let { Pick(it.optString("signal"), it.strs("picks"), it.num("n")?.toInt(), it.num("ret"), it.optBoolean("done")) }, v != null, j.optBoolean("aiOld"))
  }
  val rb: Robots? = j.optJSONObject("rb")?.let { r ->
    Robots(r.str("from"), r.optInt("year"), r.getJSONArray("list").objs().map { Robot(it.getString("n"), it.num("live"), it.num("back"), it.optJSONArray("held")?.length() ?: 0) }, r.num("qlive"), r.num("qback"), j.optBoolean("rbOld"))
  }

  val cal: Cal? = j.optJSONObject("cal")?.let { a -> Cal(a.optBoolean("ok"), a.getJSONArray("l").objs().mapNotNull { e -> runCatching { Earn(e.getString("t"), e.getString("n"), LocalDate.parse(e.getString("d")), e.optString("w"), e.optBoolean("kr"), e.optBoolean("s"), e.optBoolean("h")) }.getOrNull() }) }
  val eco: Eco? = j.optJSONObject("eco")?.let { e ->
    fun ob(k: String) = e.optJSONObject(k)?.let { Watch(it.strs("n"), it.str("w")) }
    val w = e.optJSONObject("nw"); fun news(k: String) = w?.optJSONArray(k)?.let { a -> (0 until a.length()).map { a.getJSONArray(it) }.map { News(it.getString(0), it.getDouble(1)) } }.orEmpty()
    Eco(e.str("d"), e.str("rg"), e.str("rt"), e.strs("h"), e.str("p"), ob("up"), ob("dn"), e.optJSONArray("g")?.objs().orEmpty().map { Gauge(it.getString("n"), it.num("v")?.toInt(), it.str("s"), it.str("c"), it.str("d")) },
      e.optJSONArray("f")?.objs().orEmpty().map { Triple(it.getString("n"), it.optString("v"), it.str("s")) }, w?.str("d"), news("g"), news("m"), j.optBoolean("ecoOld"))
  }

  /** 나라별 적중률. 못 받았으면 null — 추정해 채우지 않는다 */
  private val hr = j.optJSONObject("hr")
  fun hits(land: String): Hits? = hr?.optJSONObject(land)?.let { a -> a.optJSONArray("s")?.let { s -> Hits(a.optInt("n"), (0 until s.length()).map { i -> s.optJSONArray(i)?.let { if (it.isNull(0)) null else it.optDouble(0) } }) } }?.takeIf { it.s.size == 4 && it.s.any { v -> v != null } }

  private fun themes(j: JSONObject, k: String): List<Theme> { val a = j.optJSONObject("th")?.optJSONArray(k) ?: return emptyList(); return (0 until a.length()).map { a.getJSONArray(it) }.map { Theme(it.getString(0), it.getString(1)) } }
}

internal fun org.json.JSONArray.objs() = (0 until length()).map { getJSONObject(it) }
internal fun JSONObject.str(k: String): String? = if (isNull(k)) null else optString(k).ifEmpty { null }
internal fun JSONObject.num(k: String): Double? = if (isNull(k)) null else optDouble(k).takeIf { !it.isNaN() }
internal fun JSONObject.strs(k: String): List<String> { val a = optJSONArray(k) ?: return emptyList(); return (0 until a.length()).map { a.getString(it) } }
