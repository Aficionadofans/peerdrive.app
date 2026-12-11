import { createClient } from "@supabase/supabase-js";
import LiveRentalBoard, {
  type CarRecord,
  type SmsBookingRecord,
} from "@/components/LiveRentalBoard";

export const dynamic = "force-dynamic";

function getPublicSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export default async function HomePage() {
  const supabase = getPublicSupabase();
  let initialCars: CarRecord[] = [];
  let initialBookings: SmsBookingRecord[] = [];
  let configError: string | null = null;

  if (!supabase) {
    configError = "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in environment.";
  } else {
    const [carsResult, bookingsResult] = await Promise.all([
      supabase.from("cars").select("id, code, title, daily_rate_cents, pickup_zone, status, current_hold_id, updated_at").order("code", { ascending: true }),
      supabase.from("sms_bookings").select("id, car_id, renter_phone_masked, hours_requested, status, created_at").order("created_at", { ascending: false }).limit(25),
    ]);
    if (carsResult.error) configError = `Failed to load cars: ${carsResult.error.message}`;
    else initialCars = (carsResult.data ?? []) as CarRecord[];
    if (!bookingsResult.error) initialBookings = (bookingsResult.data ?? []) as SmsBookingRecord[];
  }

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-8 flex flex-col gap-4 border-b border-neutral-800 pb-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">Zero-App-Install SMS Fleet Console</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-white">Text-to-Drive Car Rentals</h1>
            <p className="mt-2 max-w-2xl text-sm text-neutral-400">Renters browse, hold, confirm, or cancel vehicles by SMS with no app install. Every text mutates Postgres atomically and streams here via Supabase Realtime.</p>
          </div>
          <div className="rounded-lg border border-neutral-800 bg-neutral-900 px-4 py-3 text-xs text-neutral-300">
            <div className="font-semibold text-white">SMS Commands</div>
            <div className="mt-1 font-mono text-emerald-300">LIST · HOLD &lt;CODE&gt; &lt;HRS&gt; · CONFIRM &lt;ID&gt; · CANCEL &lt;ID&gt;</div>
          </div>
        </header>
        {configError ? (
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 text-sm text-amber-200">{configError}</div>
        ) : (
          <LiveRentalBoard initialCars={initialCars} initialBookings={initialBookings} />
        )}
      </div>
    </main>
  );
}
