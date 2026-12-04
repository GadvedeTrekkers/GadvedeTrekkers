-- ============================================================
-- Migration 025: optional pricing_unit + units_count on payment_registrations
-- Pratik t145u: camping stays can be priced per person, per tent, per room or per unit.
-- Per-unit stays are multiplied by the number of units, not by the number of guests.
--
-- NOT RUN. Does not need to be applied for the feature to work: the chosen unit and
-- unit count are already written into price_option_label
-- (e.g. "Swiss Cottage — Sleeps 3 · 2 × ₹4,999 per room") and the server already
-- computes total_amount from units (or from guests, for per-person stays).
-- These columns are only a later convenience for admin filters and reports.
--
-- Needs Pratik's OK. Run once in the Supabase SQL editor (project qgiqkxxwoyqffozgvbvi)
-- if/when you want the dedicated columns. Safe to re-run.
-- Creates only new nullable columns. Changes no existing row. Deletes nothing.
-- ============================================================

alter table public.payment_registrations
  add column if not exists pricing_unit text,
  add column if not exists units_count  integer;

comment on column public.payment_registrations.pricing_unit is
  'person | tent | room | unit. How the chosen stay / package was priced (t145u). Optional until this migration is applied.';
comment on column public.payment_registrations.units_count is
  'Number of tents / rooms / units booked, when pricing_unit is not person. Null for per-person pricing.';
