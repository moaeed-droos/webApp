import { createClient } from 'npm:@supabase/supabase-js@2'
import { dailyParts } from './message.js'

Deno.serve(async request => {
  const secret = Deno.env.get('TELEGRAM_CRON_SECRET')
  if (request.method !== 'POST' || !secret || request.headers.get('Authorization') !== 'Bearer ' + secret)
    return new Response('Forbidden', { status: 403 })
  const { day } = await request.json()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return new Response('Invalid day', { status: 400 })
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN')
  const chat = Deno.env.get('TELEGRAM_CHAT_ID')
  if (!token || !chat) return new Response('Telegram secrets missing', { status: 503 })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const delivery = () => db.from('telegram_daily_delivery')
  let claimed = false
  let safeToRetry = true
  try {
    const { data: row } = await delivery().update({ status: 'sending' }).eq('day', day)
      .eq('status', 'pending').select('parts,next_part').maybeSingle().throwOnError()
    if (!row) return new Response(null, { status: 204 })
    claimed = true
    let parts = row.parts as string[] | null
    if (!parts) {
      const sessions = []
      for (let offset = 0; ; offset += 500) {
        const { data } = await db.from('sessions').select('*,rooms(name)').eq('session_date', day)
          .order('id').range(offset, offset + 499).throwOnError()
        sessions.push(...data!)
        if (data!.length < 500) break
      }
      parts = dailyParts(day, sessions)
      await delivery().update({ parts }).eq('day', day).throwOnError()
    }
    for (let index = row.next_part; index < parts.length; index++) {
      safeToRetry = false
      const response = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text: parts[index], link_preview_options: { is_disabled: true } }),
        signal: AbortSignal.timeout(15000),
      })
      const result = await response.json()
      if (!response.ok || !result.ok) {
        safeToRetry = result.ok === false
        throw new Error('Telegram rejected send')
      }
      await delivery().update({ next_part: index + 1 }).eq('day', day).throwOnError()
      safeToRetry = true
    }
    await delivery().update({ status: parts.length ? 'sent' : 'empty' }).eq('day', day).throwOnError()
    return new Response(null, { status: 204 })
  } catch {
    if (claimed && safeToRetry) await delivery().update({ status: 'pending' }).eq('day', day)
    console.error('Daily Telegram delivery failed for', day, safeToRetry ? '(retryable)' : '(check delivery before retry)')
    return new Response('Delivery failed', { status: 502 })
  }
})
