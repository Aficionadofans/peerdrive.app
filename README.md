# Peerdrive

A San Francisco car sharing MVP. The fleet page shows nearby cars, lets renters place a short hold, and receives live status changes from Supabase Realtime. The `/api/sms` route accepts `LIST`, `HOLD`, `CONFIRM`, and `CANCEL` commands and returns TwiML.

## Local setup

1. Install dependencies with `npm install` and copy `.env.example` to `.env.local`.
2. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` from your Supabase project. Keep the service role key server-side.
3. Apply `supabase/migrations/001_init.sql` in the Supabase SQL editor or through the Supabase CLI.
4. Start the app with `npm run dev`.

The home page has sample fleet data until Supabase is configured. To receive SMS commands, point your Twilio number's incoming message webhook to `https://<your-domain>/api/sms` with HTTP POST. The browser hold form creates a database hold; inbound SMS commands handle listing, confirmation, and cancellation.

## Commands

- `LIST`
- `HOLD CRV1 4`
- `CONFIRM A1B2C3`
- `CANCEL A1B2C3`

Run `npm run build` before deploying.
