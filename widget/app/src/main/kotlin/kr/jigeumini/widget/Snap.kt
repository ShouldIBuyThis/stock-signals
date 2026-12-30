package kr.jigeumini.widget

import org.json.JSONObject

/** 사이트의 네 매수 신호. 표시 순서 = 사이트 순서.
 *  새 신호(예: 독립 검증을 통과해 정식 승인된 조합)는 여기 한 줄과 assets/read.js의 KO 한 칸만 더하면 위젯에 나온다. 승인 전에는 넣지 않는다. */
enum class Grade(val key: String, val full: String, val brief: String, val ink: Int, val bar: Int, val seg: Int) {
  GOLD("gold", "황금신호", "황금", R.color.gold, R.drawable.bar_gold, R.id.bar0),
  STRICT("strict", "강한다중", "강한다중", R.color.strict, R.drawable.bar_strict, R.id.bar1),
  MULTI("multi", "다중신호", "다중", R.color.multi, R.drawable.bar_multi, R.id.bar2),
  STRONG("strong", "강한매수", "강한매수", R.color.strong, R.drawable.bar_strong, R.id.bar3);

  companion object { fun of(k: String) = entries.firstOrNull { it.key == k } }
}

class Stock(val t: String, val name: String, val grade: Grade, val price: String, val chg: Double?)
class Theme(val name: String, val pct: String)
class Pick(val signal: String, val names: List<String>, val days: Int?, val ret: Double?, val done: Boolean)
class Ai(val asof: String?, val rest: Boolean, val picks: List<String>, val top: List<String>, val from: String?, val weeks: Int, val last: Pick?, val hasLive: Boolean, val old: Boolean)
class Robot(val name: String, val live: Double?, val back: Double?, val held: Int)
class Robots(val from: String?, val year: Int, val list: List<Robot>, val qLive: Double?, val qBack: Double?, val old: Boolean)

/** 마지막으로 정상 수신한 사이트 값. 여기서 계산하는 것은 없다 — read.js가 옮겨 적은 그대로다. */
class Snap(j: JSONObject) {
  val gen: String = j.optString("gen")
  private val n = j.getJSONObject("n")
  val all = n.optInt("all")
  fun count(g: Grade) = n.optInt(g.key)
  val stocks = j.getJSONArray("st").objs().mapNotNull { s -> Grade.of(s.optString("k"))?.let { Stock(s.getString("t"), s.getString("n"), it, s.optString("p"), s.num("c")) } }
  val us = j.optJSONObject("rg")?.str("us"); val kr = j.optJSONObject("rg")?.str("kr")
  val baseUs = j.optJSONObject("base")?.str("us"); val baseKr = j.optJSONObject("base")?.str("kr")
  val say = j.str("say")
  val themeUs = themes(j, "us"); val themeKr = themes(j, "kr")
  val ai: Ai? = j.optJSONObject("ai")?.let { a ->
    val v = a.optJSONObject("live"); val l = a.optJSONObject("last")
    Ai(a.str("asof"), a.optBoolean("rest"), a.strs("picks"), a.strs("top"), v?.str("from"), v?.optInt("weeks") ?: 0,
      l?.let { Pick(it.optString("signal"), it.strs("picks"), it.num("n")?.toInt(), it.num("ret"), it.optBoolean("done")) }, v != null, j.optBoolean("aiOld"))
  }
  val rb: Robots? = j.optJSONObject("rb")?.let { r ->
    Robots(r.str("from"), r.optInt("year"), r.getJSONArray("list").objs().map { Robot(it.getString("n"), it.num("live"), it.num("back"), it.optJSONArray("held")?.length() ?: 0) }, r.num("qlive"), r.num("qback"), j.optBoolean("rbOld"))
  }

  private fun themes(j: JSONObject, k: String): List<Theme> { val a = j.optJSONObject("th")?.optJSONArray(k) ?: return emptyList(); return (0 until a.length()).map { a.getJSONArray(it) }.map { Theme(it.getString(0), it.getString(1)) } }
}

internal fun org.json.JSONArray.objs() = (0 until length()).map { getJSONObject(it) }
internal fun JSONObject.str(k: String): String? = if (isNull(k)) null else optString(k).ifEmpty { null }
internal fun JSONObject.num(k: String): Double? = if (isNull(k)) null else optDouble(k).takeIf { !it.isNaN() }
internal fun JSONObject.strs(k: String): List<String> { val a = optJSONArray(k) ?: return emptyList(); return (0 until a.length()).map { a.getString(it) } }
