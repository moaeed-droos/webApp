import { formatWhatsAppDay } from '../../../src/whatsapp.js'

export function dailyParts(day, rows) {
  const date = new Date(day + 'T12:00:00Z')
  const name = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', timeZone: 'UTC' }).format(date)
  const sessions = rows.map(row => ({
    ...row, date: row.session_date, room: row.rooms?.name, link: row.meeting_url,
    start: row.start_time.slice(0, 5), end: row.end_time.slice(0, 5), endsNextDay: row.ends_next_day,
  }))
  let text = formatWhatsAppDay({ date, name, key: day }, sessions)
  const parts = []
  while (text.length > 4096) {
    let cut = text.lastIndexOf('\n', 4095) + 1 || 4096
    if (/[\uD800-\uDBFF]/.test(text[cut - 1])) cut--
    parts.push(text.slice(0, cut))
    text = text.slice(cut)
  }
  if (text) parts.push(text)
  return parts
}
