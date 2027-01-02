package kr.jigeumini.widget

import android.content.Context
import org.json.JSONObject

/** 휴대전화 안에만 저장한다: 마지막 정상 자료, 확인 시각, 위젯별 모양. 개인 정보는 없다. */
class St(val snap: Snap?, val okAt: Long, val failAt: Long, val busyAt: Long, private val block: String?) {
  private val now = System.currentTimeMillis()
  val busy = busyAt > maxOf(okAt, failAt) && now - busyAt < 90_000
  val failed = failAt > okAt
  /** 실패했을 때 이 앱의 인터넷이 막혀 있었으면 그 까닭(절전모드 등) */
  val held = if (failed) block else null
  /** 12시간 넘게 확인하지 못했거나, 사이트 자료 자체가 나흘 넘게 그대로일 때(주말·연휴보다 긴 기간) */
  val late = snap != null && (now - okAt > 12 * HOUR || now - (Clock.gen(snap.gen) ?: now) > 96 * HOUR)
  val old = snap != null && (failed || late)
}

const val HOUR = 3_600_000L

object Store {
  fun sp(c: Context) = c.getSharedPreferences("w", Context.MODE_PRIVATE)!!

  fun state(c: Context): St {
    val p = sp(c)
    return St(p.getString("snap", null)?.let { s -> runCatching { Snap(JSONObject(s)) }.getOrNull() }, p.getLong("ok", 0), p.getLong("fail", 0), p.getLong("busy", 0), p.getString("block", null))
  }

  fun busy(c: Context) = sp(c).edit().putLong("busy", System.currentTimeMillis()).commit()

  /** 받지 못했을 때: 저장된 정상 자료는 그대로 두고 실패한 시각만 적는다. */
  fun fail(c: Context, why: String) = sp(c).edit().putLong("fail", System.currentTimeMillis()).putString("why", why.take(120)).putString("block", Net.blocked(c)).putInt("tries", sp(c).getInt("tries", 0) + 1).commit()

  /** 바뀐 것이 없음을 확인함 */
  fun same(c: Context) = sp(c).edit().putLong("ok", System.currentTimeMillis()).putInt("tries", 0).commit()

  /** 새 자료를 저장한다. 일부 자료(브리핑·AI·로봇·테마·옵션·경제)만 못 받았으면 그 칸은 전에 받은 값을 남기고 '이전'이라고 표시한다. */
  fun save(c: Context, j: JSONObject, tags: String, eco: Boolean) {
    Snap(j)   // 모양이 맞지 않으면 여기서 예외 — 저장하지 않는다
    val p = sp(c); val b = p.getString("snap", null)?.let { runCatching { JSONObject(it) }.getOrNull() }
    if (b != null) {
      if (b.optString("gen") > j.optString("gen")) { same(c); return }   // 중간 서버가 옛 사본을 준 경우
      fun keep(flag: String?, vararg k: String) { if (k.all { j.isNull(it) || (j.opt(it) as? JSONObject)?.length() == 0 }) { var hit = false; k.forEach { if (!b.isNull(it)) { j.put(it, b.get(it)); hit = true } }; if (hit && flag != null) j.put(flag, true) } }
      keep("aiOld", "ai"); keep("rbOld", "rb"); keep(null, "say"); keep(null, "th"); keep(null, "hr"); if (eco) keep("ecoOld", "eco")
    }
    val part = j.isNull("ai") || j.isNull("rb") || j.optBoolean("aiOld") || j.optBoolean("rbOld") || eco && (j.isNull("eco") || j.optBoolean("ecoOld"))
    val now = System.currentTimeMillis()
    p.edit().putString("snap", j.toString()).putString("tags", if (part) "" else tags).putLong("ok", now).putLong("read", now).putInt("tries", 0).commit()
    Hook.after(c, b, j)
  }

  fun list(c: Context, id: Int) = sp(c).getBoolean("l$id", false)
  fun list(c: Context, id: Int, on: Boolean) = sp(c).edit().putBoolean("l$id", on).commit()
  /** 실적 달력에서 고른 날짜(위젯마다) */
  fun day(c: Context, id: Int) = sp(c).getString("d$id", null)
  fun day(c: Context, id: Int, d: String?) = sp(c).edit().apply { if (d == null) remove("d$id") else putString("d$id", d) }.commit()
  /** 신호 위젯이 보여 줄 적중률의 나라(위젯마다). 고르지 않았으면 미국 */
  fun land(c: Context, id: Int) = if (sp(c).getString("h$id", null) == "kr") "kr" else "us"
  fun land(c: Context, id: Int, v: String) = sp(c).edit().apply { if (v == "kr") putString("h$id", v) else remove("h$id") }.commit()
  fun drop(c: Context, ids: IntArray) { val e = sp(c).edit(); ids.forEach { e.remove("l$it"); e.remove("d$it"); e.remove("h$it") }; e.apply() }
}

/** 나중에 정식 승인된 신호를 알림으로 보낼 때 쓸 자리. 지금은 아무 일도 하지 않고, 알림 권한도 요청하지 않는다. */
object Hook { fun after(c: Context, before: JSONObject?, now: JSONObject) = Unit }
