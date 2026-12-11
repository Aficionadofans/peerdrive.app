"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, CarFront, Check, ChevronDown, Clock3, MapPin, Menu, MessageSquareText, ShieldCheck, Sparkles, X } from "lucide-react";
import type { Car } from "@/lib/cars";
import { holdCar } from "@/app/actions";
import { createClient } from "@/lib/supabase/client";

const art: Record<string, { type: string; color: string; tag: string; icon: string }> = {
  CRV1: { type: "suv", color: "sage", tag: "ALL-WHEEL DRIVE", icon: "◢" },
  M3P2: { type: "sedan", color: "silver", tag: "ELECTRIC", icon: "ϟ" },
  RAV4: { type: "suv", color: "sand", tag: "WEEKEND READY", icon: "◢" },
  CIV5: { type: "hatch", color: "blue", tag: "CITY FAVORITE", icon: "◆" },
};
const money = (cents: number) => `$${Math.round(cents / 100)}`;

export default function Fleet({ initialCars }: { initialCars: Car[] }) {
  const [cars, setCars] = useState(initialCars);
  const [selected, setSelected] = useState<Car | null>(null);
  const [duration, setDuration] = useState(24);
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [holdCode, setHoldCode] = useState("");
  const [filter, setFilter] = useState("All cars");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    const channel = supabase.channel("fleet-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "cars" }, (payload) => {
        if (payload.eventType === "UPDATE") setCars((current) => current.map((car) => car.id === (payload.new as Car).id ? { ...car, ...(payload.new as Car) } : car));
        if (payload.eventType === "INSERT") setCars((current) => [...current, payload.new as Car]);
      }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, []);

  const filteredCars = useMemo(() => filter === "All cars" ? cars : cars.filter((car) => filter === "Available" ? car.status === "available" : filter === "Electric" ? car.code === "M3P2" : car.title.toLowerCase().includes(filter.toLowerCase())), [cars, filter]);
  function submitHold(formData: FormData) {
    startTransition(async () => {
      const result = await holdCar(formData);
      setMessage(result.message);
      if (result.ok) setHoldCode(result.shortCode ?? "");
    });
  }

  return (
    <main className="site-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Peerdrive home"><span className="brand-mark"><CarFront size={18} strokeWidth={2.1}/></span><span>peer<span className="brand-light">drive</span></span></a>
        <nav className="desktop-nav" aria-label="Main navigation"><a className="active" href="#cars">Find a car</a><a href="#how">How it works</a><a href="#neighborhoods">Neighborhoods</a></nav>
        <a className="host-link" href="sms:+14155550144?body=HOST">List your car <ArrowUpRight size={14}/></a>
        <button className="mobile-menu" aria-label="Open menu"><Menu size={20}/></button>
      </header>

      <section className="hero" id="top">
        <div className="hero-copy">
          <div className="eyebrow"><span className="live-dot"/> THE CITY IS YOURS</div>
          <h1>Good cars.<br/><em>Good to go.</em></h1>
          <p className="hero-description">The keys to your next San Francisco day are just a text away.</p>
          <a className="hero-cta" href="#cars">Find your ride <ArrowDownRight size={17}/></a>
          <div className="hero-note"><span className="note-line"/> Local cars, shared by your neighbors.</div>
        </div>
        <div className="hero-visual" aria-label="A car ready for a San Francisco drive">
          <div className="sun-disc"/><div className="hero-slope slope-back"/><div className="hero-slope slope-front"/>
          <div className="hero-road"><span className="road-stripe"/></div>
          <div className="hero-car"><div className="hero-car-roof"/><div className="hero-car-body"><span/><i/></div><div className="hero-wheel wheel-left"/><div className="hero-wheel wheel-right"/></div>
          <div className="hero-location"><span><MapPin size={14}/></span><div><b>San Francisco, CA</b><small>4 cars near you</small></div><ArrowUpRight size={14}/></div>
          <div className="hero-coordinate">37°46′49″N &nbsp; 122°25′09″W</div>
          <div className="hero-stamp"><Sparkles size={13}/> YOUR CITY, YOUR PACE</div>
        </div>
        <div className="hero-number">01 <span>— 04</span></div>
      </section>

      <section className="proof-row" aria-label="Peerdrive benefits"><div><ShieldCheck size={17}/><span>Neighbor-to-neighbor trusted</span></div><i/><div><Clock3 size={17}/><span>Book by the hour or day</span></div><i/><div><MessageSquareText size={17}/><span>No app. Just text.</span></div><div className="proof-caption">BUILT FOR THE WAY SF MOVES</div></section>

      <section className="fleet-section" id="cars">
        <div className="section-heading"><div><div className="eyebrow section-eyebrow">THE NEIGHBORHOOD FLEET <span>·</span> SAN FRANCISCO</div><h2>A little freedom<br/><em>looks good on you.</em></h2></div><p>Pick a set of keys. We’ll take it from here.<br/>Every car is parked close and ready to roll.</p></div>
        <div className="fleet-toolbar"><div className="fleet-count"><span className="count-dot"/> {cars.filter((car) => car.status === "available").length} CARS READY TO ROLL</div><div className="filters" aria-label="Filter cars">{["All cars", "Available", "SUV", "Electric"].map((item) => <button key={item} onClick={() => setFilter(item)} className={filter === item ? "filter active-filter" : "filter"}>{item}</button>)}</div><button className="sort-button" onClick={() => setCars([...cars].sort((a, b) => a.daily_rate_cents - b.daily_rate_cents))}>Price: low to high <ChevronDown size={14}/></button></div>
        <div className="car-grid">
          {filteredCars.map((car, index) => {
            const visual = art[car.code] ?? { type: "sedan", color: "sage", tag: "NEIGHBOR FAVORITE", icon: "◆" };
            const available = car.status === "available";
            return <article className="car-card" key={car.id}>
              <div className={`car-art ${visual.color}`}>
                <div className="art-topline"><span>{visual.tag}</span><span className="art-index">0{index + 1} <i> / 04</i></span></div>
                <div className="art-sun"/><div className="art-hill hill-one"/><div className="art-hill hill-two"/>
                <div className={`mini-car ${visual.type}`}><div className="mini-roof"/><div className="mini-body"><span className="window-one"/><span className="window-two"/></div><div className="mini-wheel left-wheel"/><div className="mini-wheel right-wheel"/></div>
                <span className="art-symbol">{visual.icon}</span><span className="art-ground"/>
                {!available && <div className="unavailable-label">{car.status === "held" ? "ON HOLD" : "OUT FOR A DRIVE"}</div>}
              </div>
              <div className="car-card-body"><div className="car-heading"><div><p className="car-class">{visual.type.toUpperCase()} <span>·</span> {car.code}</p><h3>{car.title}</h3></div><div className="price">{money(car.daily_rate_cents)}<small>/ day</small></div></div><div className="car-foot"><span><MapPin size={13}/>{car.pickup_zone}</span><button disabled={!available} onClick={() => { setSelected(car); setMessage(""); setHoldCode(""); }} className="reserve-button">{available ? <>Hold this car <ArrowRight size={15}/></> : "Unavailable"}</button></div></div>
            </article>;
          })}
        </div>
        <div className="fleet-bottom"><span>MORE NEIGHBORHOODS COMING SOON</span><div/><a id="neighborhoods" href="sms:+14155550144?body=NEIGHBORHOOD">Bring Peerdrive to your block <ArrowUpRight size={14}/></a></div>
      </section>

      <section className="how-section" id="how"><div className="how-intro"><div className="eyebrow">NO DOWNLOAD. NO DETOUR.</div><h2>Your next ride,<br/><em>one text away.</em></h2><p>Pick a car, text us, and get moving. Real people are here if you need a hand.</p></div><div className="steps"><div className="step"><span>01</span><div><h3>Choose your car</h3><p>Find the right ride for the day and the right corner of the city.</p></div><CarFront size={20}/></div><div className="step"><span>02</span><div><h3>Send a quick text</h3><p>We’ll hold your car while you confirm your plans.</p></div><MessageSquareText size={20}/></div><div className="step"><span>03</span><div><h3>Meet. Drive. Enjoy.</h3><p>Pick up nearby and take the long way home.</p></div><ArrowUpRight size={20}/></div></div></section>
      <footer className="footer"><a className="brand footer-brand" href="#top"><span className="brand-mark"><CarFront size={18}/></span><span>peer<span className="brand-light">drive</span></span></a><span>Made for getting out there. San Francisco, CA.</span><a href="sms:+14155550144">Questions? Send us a text <ArrowUpRight size={13}/></a><small>© 2025 PEERDRIVE</small></footer>

      {selected && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}><section className="hold-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close" onClick={() => setSelected(null)} aria-label="Close"><X size={18}/></button>{holdCode ? <><div className="success-icon"><Check size={24}/></div><div className="eyebrow">YOU’RE ALL SET</div><h2 id="modal-title">The keys are<br/><em>almost yours.</em></h2><p className="modal-lede">We’re holding the {selected.title} for you. Keep this code handy when you reach out to confirm your pickup.</p><div className="hold-code-label">YOUR HOLD CODE</div><div className="hold-code">{holdCode}</div><p className="modal-note">A neighbor will help coordinate your pickup.</p><button className="modal-submit" onClick={() => setSelected(null)}>Sounds good <ArrowRight size={16}/></button></> : <><div className="eyebrow">A GOOD DAY STARTS HERE</div><h2 id="modal-title">Hold this<br/><em>neighborhood ride.</em></h2><div className="modal-car"><span><CarFront size={18}/></span><div><b>{selected.title}</b><small>{selected.pickup_zone} · {money(selected.daily_rate_cents)}/day</small></div></div><form action={submitHold}><input type="hidden" name="car_code" value={selected.code}/><label htmlFor="duration">How long do you need it?</label><div className="duration-control"><select id="duration" name="hours" value={duration} onChange={(event) => setDuration(Number(event.target.value))}>{[2,4,6,8,12,24,36,48,72,96,120,168].map((hours) => <option key={hours} value={hours}>{hours < 24 ? `${hours} hours` : `${hours / 24} day${hours > 24 ? "s" : ""}`}</option>)}</select><ChevronDown size={16}/></div><label htmlFor="phone">Your mobile number</label><input className="phone-input" id="phone" name="phone" type="tel" autoComplete="tel" placeholder="(415) 555-0123" value={phone} onChange={(event) => setPhone(event.target.value)} required/><p className="modal-note">Your number stays private. Keep your hold code to confirm pickup with a neighbor.</p>{message && <p className="form-error" role="alert">{message}</p>}<button disabled={pending} className="modal-submit" type="submit">{pending ? "Holding your car…" : "Place a hold"} <ArrowRight size={16}/></button><p className="terms-note">No charge until you confirm. Up to 7 days.</p></form></>}</section></div>}
    </main>
  );
}
