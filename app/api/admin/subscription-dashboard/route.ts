import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

function formatDurationLabel(days: number): string {
  if (days >= 365 && days % 365 === 0) {
    const years = days / 365;
    return years === 1 ? "365 days" : `${days} days`;
  }
  return `${days} days`;
}

export async function GET() {
  try {
    const [plansRes, couponsRes, logsRes, subsRes] = await Promise.all([
      supabaseAdmin
        .from("subscription_plans")
        .select(
          "id, name, description, price, old_price, duration_days, duration_label, period_label, features, is_active, sort_order, created_at",
        )
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabaseAdmin
        .from("coupons")
        .select(
          "id, code, type, value, plan_id, usage_count, usage_limit, expires_at, is_active, created_at",
        )
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("subscription_logs")
        .select("id, action, detail, category, actor_label, created_at")
        .order("created_at", { ascending: false })
        .limit(100),
      supabaseAdmin
        .from("subscriptions")
        .select("id, plan, plan_id, status, expired_at"),
    ]);

    if (plansRes.error) {
      console.error("[subscription-dashboard] plans error:", plansRes.error);
      return NextResponse.json(
        { error: "Failed to load subscription plans" },
        { status: 500 },
      );
    }

    if (couponsRes.error) {
      console.error("[subscription-dashboard] coupons error:", couponsRes.error);
      return NextResponse.json(
        { error: "Failed to load coupons" },
        { status: 500 },
      );
    }

    if (logsRes.error) {
      console.error("[subscription-dashboard] logs error:", logsRes.error);
      return NextResponse.json(
        { error: "Failed to load logs" },
        { status: 500 },
      );
    }

    const rawPlans = plansRes.data ?? [];
    const now = Date.now();
    const activeSubCountByPlanId = new Map<string, number>();

    for (const sub of subsRes.data ?? []) {
      const expiredAtMs = new Date(sub.expired_at).getTime();
      const notExpired = !Number.isNaN(expiredAtMs) && expiredAtMs > now;
      const isCancelled = sub.status?.toLowerCase() === "cancelled";
      if (!notExpired || isCancelled) continue;

      let matchedPlanId: string | undefined = sub.plan_id ?? undefined;
      if (!matchedPlanId && sub.plan) {
        const legacy = String(sub.plan).trim().toLowerCase();
        const found =
          legacy === "3month" || legacy === "3 bulan"
            ? rawPlans.find((p) => Number(p.duration_days) === 90)
            : legacy === "1month" || legacy === "1 bulan" || legacy === "pro"
              ? rawPlans.find((p) => Number(p.duration_days) === 30) ?? rawPlans[0]
              : rawPlans.find((p) => p.name?.trim().toLowerCase() === legacy);
        matchedPlanId = found?.id;
      }

      if (matchedPlanId) {
        activeSubCountByPlanId.set(
          matchedPlanId,
          (activeSubCountByPlanId.get(matchedPlanId) ?? 0) + 1,
        );
      }
    }

    const planNameMap = new Map(rawPlans.map((p) => [p.id, p.name ?? ""]));

    const plans = rawPlans.map((p) => ({
      id: p.id as string,
      name: p.name ?? "",
      description: p.description ?? "",
      price: Number(p.price ?? 0),
      duration: p.duration_label || formatDurationLabel(Number(p.duration_days ?? 30)),
      duration_days: Number(p.duration_days ?? 30),
      status: p.is_active ? ("Active" as const) : ("Inactive" as const),
      subscribers: activeSubCountByPlanId.get(p.id) ?? 0,
    }));

    const coupons = (couponsRes.data ?? []).map((c) => ({
      id: c.id as string,
      code: c.code,
      type: c.type === "fixed" ? ("Fixed" as const) : ("Percentage" as const),
      value: Number(c.value ?? 0),
      plan: c.plan_id ? planNameMap.get(c.plan_id) ?? "All plans" : "All plans",
      plan_id: c.plan_id as string | null,
      usage: Number(c.usage_count ?? 0),
      limit: Number(c.usage_limit ?? 0),
      expires: c.expires_at ? String(c.expires_at).slice(0, 10) : "",
      status: c.is_active ? ("Active" as const) : ("Inactive" as const),
    }));

    const logs = (logsRes.data ?? []).map((l) => {
      const cat = String(l.category ?? "plan").toLowerCase();
      const categoryLabel =
        cat === "coupon"
          ? "Coupon"
          : cat === "payment"
            ? "Price"
            : cat === "subscription"
              ? "Subscription"
              : "Plan";

      return {
        id: l.id as string,
        action: l.action,
        detail: l.detail,
        category: categoryLabel,
        date: l.created_at
          ? new Date(l.created_at).toLocaleString("sv-SE", { hour12: false }).slice(0, 16)
          : "",
        user: l.actor_label ?? "Admin",
      };
    });

    return NextResponse.json({ plans, coupons, logs });
  } catch (err) {
    console.error("[GET /api/admin/subscription-dashboard] Unexpected error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
