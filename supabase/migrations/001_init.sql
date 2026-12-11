-- 001_sms_rentals.sql
-- SMS-driven car rental marketplace schema, atomic transitions, RLS, Realtime, and seed data

create extension if not exists "pgcrypto";

-- 1. Cars table
create table if not exists public.cars (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  daily_rate_cents integer not null check (daily_rate_cents > 0),
  pickup_zone text not null,
  status text not null default 'available' check (status in ('available', 'held', 'booked')),
  current_hold_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. SMS bookings / holds table
create table if not exists public.sms_bookings (
  id uuid primary key default gen_random_uuid(),
  car_id uuid not null references public.cars(id) on delete cascade,
  renter_phone_masked text not null,
  renter_phone_hash text not null,
  hours_requested integer not null check (hours_requested > 0 and hours_requested <= 168),
  status text not null default 'held' check (status in ('held', 'confirmed', 'cancelled')),
  twilio_message_sid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.cars
  drop constraint if exists cars_current_hold_id_fkey,
  add constraint cars_current_hold_id_fkey
    foreign key (current_hold_id) references public.sms_bookings(id) on delete set null;

-- Idempotency guard for retried SMS webhooks
create unique index if not exists sms_bookings_message_sid_uidx
  on public.sms_bookings (twilio_message_sid);

create index if not exists cars_code_idx on public.cars (code);
create index if not exists sms_bookings_car_id_idx on public.sms_bookings (car_id);

-- Remove earlier RPC signatures that did not bind a hold to its renter.
drop function if exists public.hold_car_sms(text, integer, text, text);
drop function if exists public.confirm_hold_sms(text, text);
drop function if exists public.cancel_hold_sms(text, text);

-- 3. Atomic SMS hold function (prevents concurrent double-booking)
create or replace function public.hold_car_sms(
  p_car_code text,
  p_hours integer,
  p_phone_masked text,
  p_phone_hash text,
  p_message_sid text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_booking public.sms_bookings%rowtype;
  v_car public.cars%rowtype;
  v_booking public.sms_bookings%rowtype;
begin
  -- Return prior result if Twilio/webhook retried the same MessageSid
  select *
    into v_existing_booking
    from public.sms_bookings
   where twilio_message_sid = p_message_sid;

  if found then
    select * into v_car from public.cars where id = v_existing_booking.car_id;
    return jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'booking_id', v_existing_booking.id,
      'short_code', upper(left(v_existing_booking.id::text, 6)),
      'car_code', v_car.code,
      'car_title', v_car.title,
      'hours', v_existing_booking.hours_requested,
      'status', v_existing_booking.status
    );
  end if;

  if p_hours is null or p_hours < 1 or p_hours > 168 then
    return jsonb_build_object(
      'ok', false,
      'error', 'INVALID_HOURS',
      'message', 'Hours must be between 1 and 168.'
    );
  end if;

  -- Lock the target car row so concurrent HOLD commands serialize cleanly
  select *
    into v_car
    from public.cars
   where upper(code) = upper(trim(p_car_code))
   for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'CAR_NOT_FOUND',
      'message', format('Car code %s not found.', upper(trim(p_car_code)))
    );
  end if;

  if v_car.status <> 'available' then
    return jsonb_build_object(
      'ok', false,
      'error', 'CAR_UNAVAILABLE',
      'car_code', v_car.code,
      'car_status', v_car.status,
      'message', format('Car %s is currently %s.', v_car.code, v_car.status)
    );
  end if;

  insert into public.sms_bookings (
    car_id,
    renter_phone_masked,
    renter_phone_hash,
    hours_requested,
    status,
    twilio_message_sid
  )
  values (
    v_car.id,
    p_phone_masked,
    p_phone_hash,
    p_hours,
    'held',
    p_message_sid
  )
  returning * into v_booking;

  update public.cars
     set status = 'held',
         current_hold_id = v_booking.id,
         updated_at = now()
   where id = v_car.id
     and status = 'available';

  return jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'booking_id', v_booking.id,
    'short_code', upper(left(v_booking.id::text, 6)),
    'car_code', v_car.code,
    'car_title', v_car.title,
    'hours', v_booking.hours_requested,
    'status', v_booking.status
  );
end;
$$;

-- 4. Atomic SMS confirm function (matches full UUID or first 6 hex chars)
create or replace function public.confirm_hold_sms(
  p_hold_ref text,
  p_phone_hash text,
  p_message_sid text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_ref text := lower(trim(p_hold_ref));
  v_booking public.sms_bookings%rowtype;
  v_car public.cars%rowtype;
begin
  select *
    into v_booking
    from public.sms_bookings
   where (id::text = v_clean_ref
      or left(replace(id::text, '-', ''), 6) = replace(v_clean_ref, '-', ''))
     and renter_phone_hash = p_phone_hash
   order by created_at desc
   limit 1
   for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'HOLD_NOT_FOUND',
      'message', format('Hold %s was not found.', upper(p_hold_ref))
    );
  end if;

  if v_booking.status = 'confirmed' then
    select * into v_car from public.cars where id = v_booking.car_id;
    return jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'booking_id', v_booking.id,
      'short_code', upper(left(v_booking.id::text, 6)),
      'car_code', v_car.code,
      'status', 'confirmed'
    );
  end if;

  if v_booking.status <> 'held' then
    return jsonb_build_object(
      'ok', false,
      'error', 'INVALID_STATE',
      'message', format('Hold %s cannot be confirmed from status %s.', upper(p_hold_ref), v_booking.status)
    );
  end if;

  select * into v_car from public.cars where id = v_booking.car_id for update;

  update public.sms_bookings
     set status = 'confirmed',
         updated_at = now()
   where id = v_booking.id;

  update public.cars
     set status = 'booked',
         current_hold_id = v_booking.id,
         updated_at = now()
   where id = v_car.id;

  return jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'booking_id', v_booking.id,
    'short_code', upper(left(v_booking.id::text, 6)),
    'car_code', v_car.code,
    'car_title', v_car.title,
    'hours', v_booking.hours_requested,
    'status', 'confirmed'
  );
end;
$$;

-- 5. Atomic SMS cancel function (releases held/booked car back to available)
create or replace function public.cancel_hold_sms(
  p_hold_ref text,
  p_phone_hash text,
  p_message_sid text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_ref text := lower(trim(p_hold_ref));
  v_booking public.sms_bookings%rowtype;
  v_car public.cars%rowtype;
begin
  select *
    into v_booking
    from public.sms_bookings
   where (id::text = v_clean_ref
      or left(replace(id::text, '-', ''), 6) = replace(v_clean_ref, '-', ''))
     and renter_phone_hash = p_phone_hash
   order by created_at desc
   limit 1
   for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'HOLD_NOT_FOUND',
      'message', format('Hold %s was not found.', upper(p_hold_ref))
    );
  end if;

  if v_booking.status = 'cancelled' then
    select * into v_car from public.cars where id = v_booking.car_id;
    return jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'booking_id', v_booking.id,
      'short_code', upper(left(v_booking.id::text, 6)),
      'car_code', v_car.code,
      'status', 'cancelled'
    );
  end if;

  select * into v_car from public.cars where id = v_booking.car_id for update;

  update public.sms_bookings
     set status = 'cancelled',
         updated_at = now()
   where id = v_booking.id;

  update public.cars
     set status = 'available',
         current_hold_id = null,
         updated_at = now()
   where id = v_car.id;

  return jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'booking_id', v_booking.id,
    'short_code', upper(left(v_booking.id::text, 6)),
    'car_code', v_car.code,
    'status', 'cancelled'
  );
end;
$$;

-- Restrict direct RPC execution to service_role (called from server/webhook route)
revoke all on function public.hold_car_sms(text, integer, text, text, text) from public, anon, authenticated;
revoke all on function public.confirm_hold_sms(text, text, text) from public, anon, authenticated;
revoke all on function public.cancel_hold_sms(text, text, text) from public, anon, authenticated;
grant execute on function public.hold_car_sms(text, integer, text, text, text) to service_role;
grant execute on function public.confirm_hold_sms(text, text, text) to service_role;
grant execute on function public.cancel_hold_sms(text, text, text) to service_role;

-- 6. Row Level Security (RLS)
alter table public.cars enable row level security;
alter table public.sms_bookings enable row level security;

drop policy if exists "Public read access to cars" on public.cars;
create policy "Public read access to cars"
  on public.cars
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Public read access to sms_bookings" on public.sms_bookings;

-- Direct client inserts/updates/deletes are denied; mutations run via service_role RPCs
drop policy if exists "Service role manages cars" on public.cars;
create policy "Service role manages cars"
  on public.cars
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists "Service role manages sms_bookings" on public.sms_bookings;
create policy "Service role manages sms_bookings"
  on public.sms_bookings
  for all
  to service_role
  using (true)
  with check (true);

-- 7. Enable Supabase Realtime (Postgres Changes)
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'cars'
  ) then
    alter publication supabase_realtime add table public.cars;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'sms_bookings'
  ) then
    alter publication supabase_realtime add table public.sms_bookings;
  end if;
end;
$$;

-- 8. Seed 4 sample cars
insert into public.cars (code, title, daily_rate_cents, pickup_zone, status)
values
  ('CRV1', 'Honda CR-V Hybrid AWD', 7900, 'SoMa / Caltrain', 'available'),
  ('M3P2', 'Tesla Model 3 Long Range', 8900, 'Mission Bay', 'available'),
  ('RAV4', 'Toyota RAV4 Adventure', 7500, 'Marina / Presidio', 'available'),
  ('CIV5', 'Honda Civic Sport Hatchback', 5900, 'Hayes Valley', 'available')
on conflict (code) do nothing;
