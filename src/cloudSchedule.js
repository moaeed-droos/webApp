import { createClient } from '@supabase/supabase-js'
import { normalizeSessionColor, roomUrl } from './calendar.js'

const url = import.meta.env?.VITE_SUPABASE_URL?.trim()
const key = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

export const cloudConfigured = Boolean(url || key)
export const supabase = connect()

function connect() {
  if (!url || !key) return null
  try {
    return createClient(url, key)
  } catch {
    return null
  }
}

async function result(request) {
  const { data, error } = await request
  if (error) throw error
  return data
}

function sessionFields(session) {
  return {
    id: session.id,
    title: session.title,
    session_date: session.date,
    start_time: session.start,
    end_time: session.end,
    ends_next_day: session.endsNextDay ?? false,
    teacher: session.teacher,
    coordinator: session.coordinator || '',
    meeting_url: roomUrl(session.link),
    demo: Boolean(session.demo),
    color: normalizeSessionColor(session.color),
  }
}

export async function readSchedule() {
  const { rooms, sessions } = await result(supabase.rpc('get_schedule'))
  const names = new Map(rooms.map(room => [room.id, room.name]))

  return {
    rooms: rooms.map(room => room.name),
    roomIds: new Map(rooms.map(room => [room.name, room.id])),
    sessions: sessions.map(session => ({
      id: session.id,
      title: session.title,
      date: session.session_date,
      start: session.start_time.slice(0, 5),
      end: session.end_time.slice(0, 5),
      endsNextDay: session.ends_next_day ?? false,
      teacher: session.teacher,
      coordinator: session.coordinator,
      room: names.get(session.room_id) ?? '',
      link: session.meeting_url,
      demo: session.demo,
      color: normalizeSessionColor(session.color),
    })),
  }
}

export async function readScheduleMembership() {
  return await result(supabase.rpc('is_schedule_member')) === true
}

export function writeSession(session, roomId, { updating = false } = {}) {
  const fields = { ...sessionFields(session), room_id: roomId }
  const table = supabase.from('sessions')
  if (updating) return result(table.update(fields).eq('id', session.id).select('id').single())
  return result(table.insert(fields))
}

export function writeSessionCopies(sessions, roomIds) {
  const rows = sessions.map(session => ({ ...sessionFields(session), room_id: roomIds.get(session.room) ?? null }))
  return result(supabase.from('sessions').upsert(rows, { onConflict: 'id', ignoreDuplicates: true }))
}

export function deleteSession(id) {
  return result(supabase.from('sessions').delete().eq('id', id).select('id').single())
}

export function replaceWeek(source, target, expectedIds) {
  return result(supabase.rpc('replace_schedule_week', {
    p_source: source, p_target: target, p_expected_ids: expectedIds,
  }))
}

export function deleteSessionsOnDate(date) {
  return result(supabase.from('sessions').delete().eq('session_date', date))
}

export function deleteExamples() {
  return result(supabase.from('sessions').delete().eq('demo', true))
}

export function createRoom(name) {
  return result(supabase.from('rooms').insert({ name }))
}

export function changeRoom(id, name) {
  const table = supabase.from('rooms')
  const request = name ? table.update({ name }) : table.delete()
  return result(request.eq('id', id).select('id').single())
}

export function importSchedule(schedule) {
  return result(supabase.rpc('import_schedule', {
    p_rooms: schedule.rooms,
    p_sessions: schedule.sessions.map(session => ({ ...sessionFields(session), room: session.room || '' })),
  }))
}
