# Peerdrive

A San Francisco SMS car rental console. The dashboard shows current fleet status and recent bookings using Supabase Realtime. The `/api/sms` route accepts `LIST`, `HOLD`, `CONFIRM`, and `CANCEL` commands and returns TwiML.

## Demo

The app opens in demo mode when Supabase keys are absent, using sample fleet and booking activity. Start it with:

```sh
npm install
npm run dev
```

Open `http://localhost:3000`. The dashboard is presentation-ready, but demo data is read-only.

## Live setup

1. Install dependencies with `npm install` and copy `.env.example` to `.env.local`.
2. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` from your Supabase project. Keep the service role key server-side.
3. Set `PHONE_HASH_SECRET` to a long random secret, plus `ADMIN_DASHBOARD_USER` and a strong `ADMIN_DASHBOARD_PASSWORD`. Live dashboard reads are protected by HTTP Basic Auth, and the service role reads booking rows only on the server.
4. Apply `supabase/migrations/001_init.sql` in the Supabase SQL editor or through the Supabase CLI.
5. Set `TWILIO_AUTH_TOKEN` and `TWILIO_WEBHOOK_URL` to validate Twilio webhook signatures, then point your Twilio number's incoming message webhook at that URL. For local curl checks only, `SMS_WEBHOOK_SKIP_SIGNATURE_VALIDATION=true` bypasses signature validation outside production.
6. Start the app with `npm run dev`.

With Supabase keys configured, the home page switches to live fleet and booking data. The dashboard requires the configured Basic Auth credentials. Fleet status uses Supabase Realtime; booking activity refreshes every 10 seconds through the authenticated server page. Confirmation and cancellation commands must come from the phone number that placed the hold; a keyed hash of that number is stored in the database. Incoming SMS commands are accepted only when the request signature matches the configured Twilio auth token in production. Set `BASE_URL=http://localhost:3000` to use the sample webhook commands locally; the SQL migration must be applied first, and the service role key and phone hash secret must be configured for SMS mutations.

## Commands

- `LIST`
- `HOLD CRV1 4`
- `CONFIRM A1B2C3`
- `CANCEL A1B2C3`

Local signed-command bypass checks (set `BASE_URL=http://localhost:3000`):

```sh
curl -s -X POST "$BASE_URL/api/sms/webhook" -H "Content-Type: application/x-www-form-urlencoded" \
  --data-urlencode "From=+14155550101" --data-urlencode "Body=LIST" --data-urlencode "MessageSid=SM_TEST_LIST_001"

curl -s -X POST "$BASE_URL/api/sms/webhook" -H "Content-Type: application/x-www-form-urlencoded" \
  --data-urlencode "From=+14155550101" --data-urlencode "Body=HOLD CRV1 4" --data-urlencode "MessageSid=SM_TEST_HOLD_001"

curl -s -X POST "$BASE_URL/api/sms/webhook" -H "Content-Type: application/x-www-form-urlencoded" \
  --data-urlencode "From=+14155550301" --data-urlencode "Body=HOLD M3P2 3" --data-urlencode "MessageSid=SM_RACE_A" &
curl -s -X POST "$BASE_URL/api/sms/webhook" -H "Content-Type: application/x-www-form-urlencoded" \
  --data-urlencode "From=+14155550302" --data-urlencode "Body=HOLD M3P2 3" --data-urlencode "MessageSid=SM_RACE_B" &
wait
```

The concurrent hold check requires the `M3P2` car to be available before it runs; exactly one request should hold it.

Run `npm run build` before deploying.
