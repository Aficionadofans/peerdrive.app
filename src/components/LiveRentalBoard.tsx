"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, CarFront, Clock3, MapPin, Radio, RefreshCw, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export type CarRecord = {
  id: string;
  code: string;
  title: string;
  daily_rate_cents: number;
  pickup_zone: string;
  status: "available" | "held" | "booked";
  current_hold_id: string | null;
  updated_at: string;
};

export type SmsBookingRecord = {
  id: string;
  car_id: string;
  renter_phone_masked: string;
  hours_requested: number;
  status: "held" | "confirmed" | "cancelled";
  created_at: string;
};

const time = (value: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
const price = (cents: number) => `$${(cents / 100).toFixed(0)}`;
const statusStyle: Record<string, string> = {
  available: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
  held: "border-amber-500/25 bg-amber-500/10 text-amber-300",
  booked: "border-sky-500/25 bg-sky-500/10 text-sky-300",
  confirmed: "border-sky-500/25 bg-sky-500/10 text-sky-300",
  cancelled: "border-neutral-700 bg-neutral-800 text-neutral-400",
};

function Status({ value }: { value: string }) {
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider ${statusStyle[value] ?? statusStyle.cancelled}`}>{value}</span>;
}

export default function LiveRentalBoard({ initialCars, initialBookings, demoMode = false }: { initialCars: CarRecord[]; initialBookings: SmsBookingRecord[]; demoMode?: boolean }) {
  const [cars, setCars] = useState(initialCars);
  const [bookings, setBookings] = useState(initialBookings);
  const [connected, setConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(new Date());
  const carById = useMemo(() => new Map(cars.map((car) => [car.id, car])), [cars]);
  const activeBookings = bookings.filter((booking) => booking.status !== "cancelled").length;

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    const channel = supabase
      .channel("sms-rental-live-board")
      .on("postgres_changes", { event: "*", schema: "public", table: "cars" }, (payload) => {
        if (payload.eventType === "UPDATE") setCars((current) => current.map((car) => car.id === (payload.new as CarRecord).id ? { ...car, ...(payload.new as CarRecord) } : car));
        if (payload.eventType === "INSERT") setCars((current) => [payload.new as CarRecord, ...current]);
        setLastUpdate(new Date());
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "sms_bookings" }, (payload) => {
        if (payload.eventType === "INSERT") setBookings((current) => [payload.new as SmsBookingRecord, ...current].slice(0, 25));
        if (payload.eventType === "UPDATE") setBookings((current) => current.map((booking) => booking.id === (payload.new as SmsBookingRecord).id ? { ...booking, ...(payload.new as SmsBookingRecord) } : booking));
        setLastUpdate(new Date());
      })
      .subscribe((status) => setConnected(status === "SUBSCRIBED"));
    return () => { void supabase.removeChannel(channel); };
  }, []);

  const available = cars.filter((car) => car.status === "available").length;
  const held = cars.filter((car) => car.status === "held").length;
  const booked = cars.filter((car) => car.status === "booked").length;

  return (
    <div className="space-y-6">
      {demoMode && <div className="rounded-lg border border-violet-500/30 bg-violet-500/10 px-4 py-3 text-xs text-violet-200"><strong>DEMO MODE</strong><span className="ml-2 text-violet-200/70">Sample fleet and booking activity. Connect Supabase for live data and SMS commands.</span></div>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric icon={<CarFront size={17}/>} label="Fleet vehicles" value={cars.length} detail="Active in the marketplace" accent="text-neutral-200"/>
        <Metric icon={<Radio size={17}/>} label="Available now" value={available} detail="Ready to be held" accent="text-emerald-300"/>
        <Metric icon={<Clock3 size={17}/>} label="On hold" value={held} detail="Waiting for confirmation" accent="text-amber-300"/>
        <Metric icon={<Users size={17}/>} label="Active bookings" value={activeBookings} detail={`${booked} vehicle${booked === 1 ? "" : "s"} confirmed`} accent="text-sky-300"/>
      </div>

      <section className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/70">
        <div className="flex items-center justify-between gap-4 border-b border-neutral-800 px-5 py-4">
          <div><h2 className="font-semibold text-white">Live Fleet</h2><p className="mt-1 text-xs text-neutral-500">Atomic availability across all vehicles</p></div>
          <div className="flex items-center gap-2 rounded-full border border-neutral-800 bg-neutral-950 px-3 py-1.5 text-[10px] text-neutral-400"><span className={`h-1.5 w-1.5 rounded-full ${connected ? "animate-pulse bg-emerald-400" : "bg-neutral-600"}`}/>{connected ? "LIVE" : "CONNECTING"}</div>
        </div>
        {cars.length === 0 ? <Empty text="No vehicles found. Apply the Supabase migration to seed the sample fleet."/> : <div className="grid gap-px bg-neutral-800 sm:grid-cols-2 lg:grid-cols-4">{cars.map((car) => <article key={car.id} className="bg-neutral-900 p-4">
          <div className="flex items-start justify-between gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-neutral-800 text-emerald-300"><CarFront size={18}/></div><Status value={car.status}/></div>
          <p className="mt-4 font-mono text-[10px] tracking-widest text-neutral-500">{car.code}</p><h3 className="mt-1 min-h-10 text-sm font-semibold leading-5 text-neutral-100">{car.title}</h3>
          <div className="mt-4 flex items-center justify-between border-t border-neutral-800 pt-3 text-xs"><span className="flex items-center gap-1.5 text-neutral-400"><MapPin size={12}/>{car.pickup_zone}</span><span className="font-semibold text-white">{price(car.daily_rate_cents)}<span className="font-normal text-neutral-500">/day</span></span></div>
        </article>)}</div>}
      </section>

      <section className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/70">
        <div className="flex items-center justify-between border-b border-neutral-800 px-5 py-4"><div><h2 className="font-semibold text-white">Recent SMS Bookings</h2><p className="mt-1 text-xs text-neutral-500">The latest holds, confirmations, and cancellations</p></div><div className="flex items-center gap-2 text-[10px] text-neutral-500"><Activity size={13}/> Updated {time(lastUpdate.toISOString())}</div></div>
        {bookings.length === 0 ? <Empty text="No booking activity yet. Text HOLD <CODE> <HOURS> to create the first hold."/> : <div className="overflow-x-auto"><table className="w-full min-w-[660px] text-left"><thead><tr className="border-b border-neutral-800 text-[10px] uppercase tracking-wider text-neutral-500"><th className="px-5 py-3 font-medium">Renter</th><th className="px-4 py-3 font-medium">Vehicle</th><th className="px-4 py-3 font-medium">Duration</th><th className="px-4 py-3 font-medium">Status</th><th className="px-5 py-3 text-right font-medium">Received</th></tr></thead><tbody>{bookings.map((booking) => { const car = carById.get(booking.car_id); return <tr key={booking.id} className="border-b border-neutral-800/70 last:border-0"><td className="px-5 py-3.5 font-mono text-xs text-neutral-300">{booking.renter_phone_masked}</td><td className="px-4 py-3.5"><span className="font-mono text-[10px] text-emerald-300">{car?.code ?? "—"}</span><span className="ml-2 text-xs text-neutral-300">{car?.title ?? "Unknown vehicle"}</span></td><td className="px-4 py-3.5 text-xs text-neutral-300">{booking.hours_requested}h</td><td className="px-4 py-3.5"><Status value={booking.status}/></td><td className="px-5 py-3.5 text-right text-xs text-neutral-500">{time(booking.created_at)}</td></tr>; })}</tbody></table></div>}
      </section>

      <footer className="flex flex-col gap-2 px-1 text-[10px] text-neutral-600 sm:flex-row sm:items-center sm:justify-between"><span>Changes are serialized by Postgres transactions to prevent double-booking.</span><span className="flex items-center gap-1.5"><RefreshCw size={11}/>{connected ? "Listening for Supabase Realtime changes" : "Waiting for Supabase Realtime"}</span></footer>
    </div>
  );
}

function Metric({ icon, label, value, detail, accent }: { icon: React.ReactNode; label: string; value: number; detail: string; accent: string }) {
  return <div className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-4"><div className="flex items-center justify-between text-neutral-500"><span className="text-xs">{label}</span>{icon}</div><div className={`mt-4 text-3xl font-semibold tracking-tight ${accent}`}>{value}</div><div className="mt-1 text-[10px] text-neutral-500">{detail}</div></div>;
}

function Empty({ text }: { text: string }) {
  return <div className="px-5 py-10 text-center text-xs text-neutral-500">{text}</div>;
}
