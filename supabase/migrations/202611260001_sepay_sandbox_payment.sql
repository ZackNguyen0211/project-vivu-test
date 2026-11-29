create or replace function public.initialize_sepay_payment(
  p_booking_id uuid,
  p_amount numeric
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
  v_payment public.payments%rowtype;
begin
  select *
  into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if v_booking.id is null then
    raise exception 'Booking not found';
  end if;

  if v_booking.status <> 'PENDING'
    or v_booking.expired_at is null
    or v_booking.expired_at <= now()
  then
    raise exception 'Booking is not pending or has expired';
  end if;

  if v_booking.total_amount <> p_amount then
    raise exception 'Payment amount does not match booking total';
  end if;

  select *
  into v_payment
  from public.payments
  where booking_id = v_booking.id
    and provider = 'SEPAY_VIETQR'
  order by created_at desc
  limit 1
  for update;

  if v_payment.id is not null then
    if v_payment.amount <> p_amount or v_payment.status <> 'PENDING' then
      raise exception 'Existing SePay payment cannot be reused';
    end if;
    return v_payment.id;
  end if;

  insert into public.payments (booking_id, provider, amount, status)
  values (v_booking.id, 'SEPAY_VIETQR', p_amount, 'PENDING')
  returning * into v_payment;

  return v_payment.id;
end;
$$;

create or replace function public.confirm_sepay_payment(
  p_booking_code text,
  p_transaction_id text,
  p_amount numeric,
  p_raw_payload jsonb
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
  v_payment public.payments%rowtype;
begin
  if coalesce(trim(p_booking_code), '') = ''
    or coalesce(trim(p_transaction_id), '') = ''
    or p_amount <= 0
  then
    raise exception 'Invalid SePay payment details';
  end if;

  select *
  into v_booking
  from public.bookings
  where booking_code = p_booking_code
  for update;

  if v_booking.id is null then
    raise exception 'Booking not found';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_transaction_id, 0));

  select *
  into v_payment
  from public.payments
  where booking_id = v_booking.id
    and provider = 'SEPAY_VIETQR'
  order by created_at desc
  limit 1
  for update;

  if v_payment.id is null then
    raise exception 'SePay payment record not found';
  end if;

  if v_booking.total_amount <> p_amount or v_payment.amount <> p_amount then
    raise exception 'Payment amount does not match booking total';
  end if;

  if v_payment.transaction_id = p_transaction_id then
    return case when v_payment.status = 'PAID' then 'already_paid' else 'late' end;
  end if;

  if exists (
    select 1
    from public.payments
    where provider = 'SEPAY_VIETQR'
      and transaction_id = p_transaction_id
      and id <> v_payment.id
  ) then
    raise exception 'SePay transaction has already been applied';
  end if;

  if v_booking.status <> 'PENDING'
    or v_booking.expired_at is null
    or v_booking.expired_at <= now()
  then
    update public.bookings
    set status = case when status = 'PENDING' then 'EXPIRED' else status end
    where id = v_booking.id;

    update public.payments
    set status = 'LATE',
        transaction_id = p_transaction_id,
        paid_at = now(),
        raw_webhook_payload = p_raw_payload
    where id = v_payment.id;

    return 'late';
  end if;

  update public.bookings
  set status = 'PAID',
      qr_token = coalesce(qr_token, gen_random_uuid()::text),
      expired_at = null
  where id = v_booking.id;

  update public.payments
  set status = 'PAID',
      transaction_id = p_transaction_id,
      paid_at = now(),
      raw_webhook_payload = p_raw_payload
  where id = v_payment.id;

  return 'paid';
end;
$$;

revoke all on function public.initialize_sepay_payment(uuid, numeric) from public, anon, authenticated;
revoke all on function public.confirm_sepay_payment(text, text, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.initialize_sepay_payment(uuid, numeric) to service_role;
grant execute on function public.confirm_sepay_payment(text, text, numeric, jsonb) to service_role;
