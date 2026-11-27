import { dateLabel, formatTime, hijriCalendar, roomUrl } from './calendar.js'

const academy = 'أكاديمية إلى الهدى ائتنا العالمية'
const verse = 'وَلَقَدْ يَسَّرْنَا الْقُرْآنَ لِلذِّكْرِ فَهَلْ مِنْ مُدَّكِرٍ'

function oneLine(value) {
  return (value || '').replace(/\s+/g, ' ').trim()
}

function bold(value) {
  return `*${oneLine(value).replace(/\*/g, '')}*`
}

function formatSession(session, link) {
  const teacher = oneLine(session.teacher)
  const coordinator = oneLine(session.coordinator)
  return [
    `▫️ ${bold(session.title)}`,
    `⏰ من ${formatTime(session.start)} إلى ${formatTime(session.end)}`,
    teacher && `المعلّمة · ${teacher}`,
    coordinator && `المشرفة · ${coordinator}`,
    link && `🔗 ${link}`,
  ].filter(Boolean).join('\n')
}

function formatRoom(name, sessions) {
  const links = sessions.map(session => roomUrl(session.link))
  const sharedLink = links.every(link => link === links[0]) ? links[0] : ''
  const header = [`🕌 ${bold(name || 'حلقات بدون غرفة محددة')}`, sharedLink && `🔗 ${sharedLink}`].filter(Boolean).join('\n')
  return [header, ...sessions.map((session, index) => formatSession(session, sharedLink ? '' : links[index]))].join('\n\n')
}

export function formatWhatsAppDay(day, schedule) {
  const sessions = schedule.filter(session => session.date === day.key)
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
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
    `🗓️ ${bold(day.name)} · ${dateLabel(day.date)}`,
    dateLabel(day.date, hijriCalendar),
  ].join('\n')

  return [header, ...names.map(name => formatRoom(name, rooms.get(name))), '🌷 بارك الله فيكنّ وفي أوقاتكنّ.'].join('\n\n')
}
