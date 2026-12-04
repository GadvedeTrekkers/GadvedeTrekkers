-- Admin-managed date availability on products (t143u / t144s1037).
-- availability_mode = specific_dates (default, use product_batches / nextDates)
--                  or daily (public date picker between available_from and available_until).
-- Do not hard-code camp slugs in site code; set the range from Admin → Camping.
-- This file is not applied automatically; run it only after an explicit live OK.

alter table public.products
  add column if not exists availability_mode text not null default 'specific_dates',
  add column if not exists available_from date,
  add column if not exists available_until date,
  add column if not exists daily_capacity integer;

alter table public.products
  drop constraint if exists products_availability_mode_check;

alter table public.products
  add constraint products_availability_mode_check
  check (availability_mode = any (array['specific_dates'::text, 'daily'::text]));

alter table public.products
  drop constraint if exists products_daily_capacity_check;

alter table public.products
  add constraint products_daily_capacity_check
  check (daily_capacity is null or daily_capacity >= 0);

comment on column public.products.availability_mode is 'specific_dates = listed batches; daily = available every day between available_from and available_until.';
comment on column public.products.available_from is 'First date a daily-availability product can be booked (inclusive).';
comment on column public.products.available_until is 'Last date a daily-availability product can be booked (inclusive).';
comment on column public.products.daily_capacity is 'Optional daily seat cap for a later seat check; unused when null.';
