package kr.jigeumini.widget

import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

object Clock {
  val KST: ZoneId = ZoneId.of("Asia/Seoul"); private val IN = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"); private val HM = DateTimeFormatter.ofPattern("HH:mm")

  /** "2026-12-30 07:16 KST" → 밀리초 */
  fun gen(s: String) = runCatching { LocalDateTime.parse(s.take(16), IN).atZone(KST).toInstant().toEpochMilli() }.getOrNull()
  /** "2026-12-30 07:16 KST" → "12.30 07:16" */
  fun data(s: String) = if (s.length >= 16) s.substring(5, 16).replace('-', '.') else s
  /** 좁은 위젯용: 오늘 자료면 시각만, 아니면 날짜만 */
  fun brief(s: String) = if (s.length < 16) s else if (s.startsWith(LocalDate.now(KST).toString())) s.substring(11, 16) else md(s)
  /** "2026-12-30" → "12.30" */
  fun md(s: String?) = s?.takeIf { it.length >= 10 }?.substring(5, 10)?.replace('-', '.') ?: ""
  fun at(ms: Long): String { val z = Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault()); return (if (z.toLocalDate() == LocalDate.now()) "" else "${z.monthValue}.${z.dayOfMonth} ") + z.format(HM) }

  /** 사이트 자료가 바뀌는 때 — 미국장 뒤(화~토 아침)와 한국장 뒤(월~금 오후). 늦어질 때를 위해 세 번 본다. */
  private val US = listOf(7 to 20, 7 to 50, 8 to 30); private val KR = listOf(16 to 20, 16 to 50, 17 to 40)
  fun next(from: ZonedDateTime = ZonedDateTime.now(KST)): Long {
    for (d in 0L..4L) { val day = from.toLocalDate().plusDays(d); val w = day.dayOfWeek
      val t = (if (w != DayOfWeek.SUNDAY && w != DayOfWeek.MONDAY) US else emptyList()) + (if (w != DayOfWeek.SATURDAY && w != DayOfWeek.SUNDAY) KR else emptyList())
      t.map { day.atTime(it.first, it.second).atZone(KST) }.firstOrNull { it.isAfter(from.plusMinutes(3)) }?.let { return it.toInstant().toEpochMilli() - from.toInstant().toEpochMilli() } }
    return 12 * HOUR
  }
}
