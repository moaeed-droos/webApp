import { compareSessionTimes, dateLabel, hasAssignedTeacher, hijriCalendar, roomUrl, sessionEndsNextDay, toClockTime } from './calendar.js'

const academy = 'أكاديمية إلى الهدى ائتنا العالمية'
const verse = 'وَلَقَدْ يَسَّرْنَا الْقُرْآنَ لِلذِّكْرِ فَهَلْ مِنْ مُدَّكِرٍ'
const sessionDivider = '\n\n──────────\n\n'
const roomDivider = '\n\n◆━━━━━━━━━━◆\n\n'

function oneLine(value) {
  return (value || '').replace(/\s+/g, ' ').trim()
}

function bold(value) {
  return `*${oneLine(value).replace(/\*/g, '')}*`
}

function formatMessageTime(time) {
  const { hour, minute } = toClockTime(time)
  const hourOfDay = Number(time.split(':')[0]) % 24
  const clock = `${hour}:${minute}`
  if (hourOfDay === 0 && minute === '00') return `${clock} منتصف الليل`
  if (hourOfDay < 6) return `${clock} فجرًا`
  if (hourOfDay < 12) return `${clock} صباحًا`
  if (hourOfDay < 14) return `${clock} ظهرًا`
  if (hourOfDay < 17) return `${clock} عصرًا`
  return `${clock} مساءً`
}

function formatSession(session, link) {
  const teacher = oneLine(session.teacher)
  const coordinator = oneLine(session.coordinator)
  const nextDay = sessionEndsNextDay(session) ? ' (اليوم التالي)' : ''
  return [
    `▫️ ${bold(session.title)}`,
    `⏰ من ${formatMessageTime(session.start)} إلى ${formatMessageTime(session.end)}${nextDay}`,
    `🌸 المعلّمة · ${teacher}`,
    coordinator && `🌷 المشرفة · ${coordinator}`,
    link && `🔗 ${link}`,
  ].filter(Boolean).join('\n')
}

function formatRoom(name, sessions) {
  const links = sessions.map(session => roomUrl(session.link))
  const sharedLink = links.every(link => link === links[0]) ? links[0] : ''
  const header = [`🕌 ${bold(name || 'حلقات بدون غرفة محددة')}`, sharedLink && `🔗 ${sharedLink}`].filter(Boolean).join('\n')
  const sessionList = sessions.map((session, index) => formatSession(session, sharedLink ? '' : links[index])).join(sessionDivider)
  return `${header}\n\n${sessionList}`
}

export function formatWhatsAppDay(day, schedule) {
  const sessions = schedule.filter(session => session.date === day.key && hasAssignedTeacher(session))
    .sort(compareSessionTimes)
  if (!sessions.length) return ''

  const rooms = new Map()
  for (const session of sessions) {
    const name = oneLine(session.room)
    if (!rooms.has(name)) rooms.set(name, [])
    rooms.get(name).push(session)
  }
  const names = [...rooms.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b, 'ar', { numeric: true }))
  if (rooms.has('')) names.push('')

  const header = [
    `🌿 ${bold(verse)}`,
    '',
    `🌸 ${bold(academy)}`,
    bold('جدول حلقات القرآن الكريم'),
    `🗓️ ${bold(day.name)} · ${dateLabel(day.date, hijriCalendar)}`,
    dateLabel(day.date),
  ].join('\n')

  const roomList = names.map(name => formatRoom(name, rooms.get(name))).join(roomDivider)
  return [header, roomList, '🌷 بارك الله فيكنّ وفي أوقاتكنّ.'].join('\n\n')
}
