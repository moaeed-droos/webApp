# Daily Telegram schedule

1. In Telegram, create a bot using `/newbot` in the verified @BotFather chat. Open a private chat with the new bot and send `/start`.
2. On your own machine, use Telegram's `getUpdates` Bot API method with the bot token. Find your private message and copy its numeric `message.chat.id`.

`$secret = Read-Host "Paste your Telegram bot token" -AsSecureString
$token = [System.Net.NetworkCredential]::new('', $secret).Password
$updates = Invoke-RestMethod -Uri "https://api.telegram.org/bot$token/getUpdates"
$updates.result |
  Where-Object { $_.message.chat.type -eq 'private' } |
  ForEach-Object {
    [PSCustomObject]@{
      Name   = $_.message.chat.first_name
      ChatID = $_.message.chat.id
      Text   = $_.message.text
    }
  }`

3. In the Supabase project’s Edge Function secrets, set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, and `TELEGRAM_CRON_SECRET` (a generated random secret). Keep these values out of source control and frontend environment variables.
4. Link the Supabase CLI to the schedule project. From the repository root run `supabase functions deploy daily-telegram --no-verify-jwt`. The function checks its own cron secret.
5. Review pending migrations with `supabase migration list`, then apply them with `supabase db push`. In Supabase Vault create `telegram_function_url` with value `https://<project-ref>.supabase.co/functions/v1/daily-telegram` and `telegram_cron_secret` with the same random value used in step 3.

The job starts at the beginning of each Cairo calendar day. It sends the app’s Arabic WhatsApp text as plain text for copying, in multiple messages when needed. A day with no sessions with assigned teachers produces zero Telegram messages.

Check `public.telegram_daily_delivery` for the date. The status is `sent` after all parts are accepted or `empty` for a silent skip. Known failures retry during the first hour. If a delivery stays in `sending` after a timeout, inspect the chat and function logs before retrying. Telegram may already have accepted that part. The zero-based `next_part` records the first unconfirmed part.
