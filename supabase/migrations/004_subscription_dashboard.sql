-- ============================================================
-- Rapi Studio — Subscription Dashboard Migration
-- Run this in: Supabase Dashboard -> SQL Editor
-- ============================================================

-- ── 1. Add missing fields to existing subscription_plans ─────
alter table subscription_plans
  add column if not exists description text,
  add column if not exists updated_at  timestamptz default now();

-- Enable RLS if not already enabled (API routes use service_role key)
alter table subscription_plans enable row level security;

-- Public read access for active plans (used by pricing/checkout pages)
do $$
begin
  if not exists (
    select 1 from pg_policies
    where tablename = 'subscription_plans'
      and policyname = 'Anyone can view active subscription plans'
  ) then
    create policy "Anyone can view active subscription plans"
      on subscription_plans for select
      using (is_active = true);
  end if;
end $$;

-- ── 2. coupons ───────────────────────────────────────────────
create table if not exists coupons (
  id          uuid primary key default gen_random_uuid(),
  code        text unique not null,
  type        text not null check (type in ('percentage', 'fixed')),
  value       integer not null check (value > 0),
  plan_id     uuid references subscription_plans(id) on delete set null, -- NULL = all plans
  usage_count integer not null default 0 check (usage_count >= 0),
  usage_limit integer check (usage_limit is null or usage_limit > 0),   -- NULL = unlimited
  expires_at  timestamptz,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists idx_coupons_code on coupons(upper(code));
create index if not exists idx_coupons_plan_id on coupons(plan_id);
create index if not exists idx_coupons_is_active on coupons(is_active);

alter table coupons enable row level security;
-- No public select/write policies: validate & manage coupons only via server API routes (service_role).

-- ── 3. subscription_logs ─────────────────────────────────────
create table if not exists subscription_logs (
  id          uuid primary key default gen_random_uuid(),
  action      text not null,      -- e.g. 'plan.updated', 'coupon.created', 'subscription.activated'
  detail      text not null,
  category    text not null check (category in ('plan', 'coupon', 'subscription', 'payment')),
  actor_id    uuid,               -- admin user id (NULL for system/webhook)
  actor_label text not null default 'System',
  created_at  timestamptz not null default now()
);

create index if not exists idx_subscription_logs_created_at on subscription_logs(created_at desc);
create index if not exists idx_subscription_logs_category on subscription_logs(category);

alter table subscription_logs enable row level security;
-- Admin-only via server API routes (service_role).

-- ── 4. Optional columns on orders (payment snapshots) ────────
alter table orders
  add column if not exists plan_id         uuid references subscription_plans(id) on delete set null,
  add column if not exists coupon_id       uuid references coupons(id) on delete set null,
  add column if not exists subtotal_amount integer,
  add column if not exists discount_amount integer not null default 0;

create index if not exists idx_orders_plan_id on orders(plan_id);
create index if not exists idx_orders_coupon_id on orders(coupon_id);

-- ── 5. Optional columns on subscriptions ─────────────────────
alter table subscriptions
  add column if not exists status  text not null default 'active',
  add column if not exists plan_id uuid references subscription_plans(id) on delete set null;

create index if not exists idx_subscriptions_plan_id on subscriptions(plan_id);
create index if not exists idx_subscriptions_status on subscriptions(status);
