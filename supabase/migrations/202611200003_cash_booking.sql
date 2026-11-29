create or replace function public.expire_pending_bookings()
returns void
language sql
security definer
set search_path = public
as $$
  update public.bookings
  set status = 'EXPIRED'
  where status = 'PENDING'
    and expired_at is not null
    and expired_at <= now();
$$;

create or replace function public.is_seat_occupied(
  p_trip_id uuid,
  p_seat_code text
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.booking_seats bs
    join public.bookings b on b.id = bs.booking_id
    where bs.trip_id = p_trip_id
      and bs.seat_code = p_seat_code
      and (
        b.status in ('PAID','CHECKED_IN','CANCELLED_PENDING_REFUND')
        or (b.status = 'PENDING' and b.expired_at is not null and b.expired_at > now())
      )
  );
$$;

create or replace function public.create_pending_booking(
  p_trip_id uuid,
  p_seat_codes text[],
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_pickup_stop_id uuid default null,
  p_dropoff_stop_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_trip public.trips%rowtype;
  v_seat text;
  v_booking_id uuid;
  v_booking_code text;
  v_total numeric(12,2);
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_seat_codes is null or cardinality(p_seat_codes) = 0 then
    raise exception 'At least one seat is required';
  end if;
  if cardinality(p_seat_codes) > 5 then
    raise exception 'Maximum five seats per booking';
  end if;
  if length(trim(coalesce(p_customer_name, ''))) < 2 then
    raise exception 'Customer name is required';
  end if;
  if length(trim(coalesce(p_customer_phone, ''))) < 8 then
    raise exception 'Valid phone number is required';
  end if;
  if p_customer_email !~ '^[^@]+@[^@]+\.[^@]+$' then
    raise exception 'Valid email is required';
  end if;

  select *
  into v_trip
  from public.trips
  where id = p_trip_id
    and status in ('SCHEDULED', 'BOARDING')
  for update;

  if v_trip.id is null then
    raise exception 'Trip is unavailable';
  end if;

  foreach v_seat in array p_seat_codes loop
    if public.is_seat_occupied(p_trip_id, v_seat) then
      raise exception 'Seat % is no longer available', v_seat;
    end if;
  end loop;

  v_total := v_trip.ticket_price * cardinality(p_seat_codes);
  v_booking_code := 'VVC-' || to_char(now(), 'YYMMDD') || '-' ||
                    upper(substr(md5(random()::text), 1, 6));

  insert into public.bookings (
    booking_code, trip_id, user_id, customer_name, customer_phone,
    customer_email, pickup_stop_id, dropoff_stop_id, total_amount,
    status, expired_at
  )
  values (
    v_booking_code, p_trip_id, v_user_id, trim(p_customer_name),
    trim(p_customer_phone), lower(trim(p_customer_email)),
    p_pickup_stop_id, p_dropoff_stop_id, v_total, 'PENDING', null
  )
  returning id into v_booking_id;

  foreach v_seat in array p_seat_codes loop
    insert into public.booking_seats (booking_id, trip_id, seat_code, price)
    values (v_booking_id, p_trip_id, v_seat, v_trip.ticket_price);
  end loop;

  insert into public.payments (booking_id, provider, amount, status)
  values (v_booking_id, 'CASH', v_total, 'PENDING');

  return jsonb_build_object(
    'booking_id', v_booking_id,
    'booking_code', v_booking_code,
    'total_amount', v_total,
    'expires_at', null
  );
end;
$$;

grant execute on function public.create_pending_booking(
  uuid, text[], text, text, text, uuid, uuid
) to authenticated;

create or replace function public.confirm_cash_booking(p_booking_code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
  v_operator_id uuid;
begin
  select u.operator_id
  into v_operator_id
  from public.users u
  where u.id = auth.uid() and u.role = 'OPERATOR';

  if v_operator_id is null then
    raise exception 'Operator authorization required';
  end if;

  select b.*
  into v_booking
  from public.bookings b
  join public.trips t on t.id = b.trip_id
  join public.routes r on r.id = t.route_id
  where b.booking_code = p_booking_code
    and r.operator_id = v_operator_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Booking not found';
  end if;
  if v_booking.status <> 'PENDING' then
    raise exception 'Only unpaid pending bookings can be confirmed';
  end if;

  update public.bookings
  set status = 'PAID',
      qr_token = coalesce(qr_token, gen_random_uuid()::text),
      expired_at = null
  where id = v_booking.id;

  update public.payments
  set status = 'PAID',
      transaction_id = 'CASH-' ||
        upper(substr(md5(v_booking.id::text || now()::text), 1, 10)),
      paid_at = now()
  where booking_id = v_booking.id and provider = 'CASH';

  return 'confirmed';
end;
$$;

create or replace function public.reject_cash_booking(p_booking_code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
  v_operator_id uuid;
begin
  select u.operator_id
  into v_operator_id
  from public.users u
  where u.id = auth.uid() and u.role = 'OPERATOR';

  if v_operator_id is null then
    raise exception 'Operator authorization required';
  end if;

  select b.*
  into v_booking
  from public.bookings b
  join public.trips t on t.id = b.trip_id
  join public.routes r on r.id = t.route_id
  where b.booking_code = p_booking_code
    and r.operator_id = v_operator_id
  for update of b;

  if v_booking.id is null then
    raise exception 'Booking not found';
  end if;
  if v_booking.status <> 'PENDING' then
    raise exception 'Only unpaid pending bookings can be rejected';
  end if;

  update public.bookings
  set status = 'CANCELLED_UNPAID',
      qr_token = null,
      expired_at = null
  where id = v_booking.id;

  update public.payments
  set status = 'CANCELLED', paid_at = null
  where booking_id = v_booking.id and provider = 'CASH';

  delete from public.booking_seats
  where booking_id = v_booking.id;

  return 'rejected';
end;
$$;

grant execute on function public.confirm_cash_booking(text) to authenticated;
grant execute on function public.reject_cash_booking(text) to authenticated;
