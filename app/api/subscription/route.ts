import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export interface SubscriptionPlanDTO {
  id: string;
  name: string;
  duration_days: number;
  duration_label: string;
  old_price: number;
  price: number;
  period_label: string;
  features: string[];
  sort_order: number;
}

export interface CurrentSubscriptionDTO {
  id: string;
  plan_id: string | null;
  plan_name: string;
  duration_days: number;
  status: "active" | "expired" | "cancelled";
  is_active: boolean;
  expired_at: string;
}

export interface TransactionDTO {
  id: string;
  merchant_order_id: string | null;
  date: string;
  plan_name: string;
  amount: number;
  status: string;
  payment_method: string | null;
  payment_url: string | null;
}

function resolveLegacyPlanMatch(
  legacyPlan: string | null | undefined,
  plans: SubscriptionPlanDTO[],
): SubscriptionPlanDTO | undefined {
  if (!legacyPlan) return undefined;
  const normalized = legacyPlan.trim().toLowerCase();

  if (normalized === "1month" || normalized === "1 bulan") {
    return plans.find((p) => Number(p.duration_days) === 30) ?? plans[0];
  }
  if (normalized === "3month" || normalized === "3 bulan") {
    return plans.find((p) => Number(p.duration_days) === 90) ?? plans[1];
  }
  if (normalized === "pro") {
    return plans.find((p) => Number(p.duration_days) === 30) ?? plans[0];
  }

  return plans.find((p) => p.name.trim().toLowerCase() === normalized);
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");

    // 1. Fetch active subscription plans
    const { data: rawPlans, error: plansError } = await supabaseAdmin
      .from("subscription_plans")
      .select(
        "id, name, duration_days, duration_label, old_price, price, period_label, features, sort_order",
      )
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (plansError) {
      console.error("[GET /api/subscription] plansError:", plansError);
      return NextResponse.json(
        { error: "Failed to load subscription plans" },
        { status: 500 },
      );
    }

    const plans: SubscriptionPlanDTO[] = (rawPlans ?? []).map((p) => ({
      id: p.id,
      name: p.name ?? "",
      duration_days: Number(p.duration_days ?? 30),
      duration_label: p.duration_label ?? "",
      old_price: Number(p.old_price ?? 0),
      price: Number(p.price ?? 0),
      period_label: p.period_label ?? "",
      features: Array.isArray(p.features) ? p.features : [],
      sort_order: Number(p.sort_order ?? 0),
    }));

    if (!userId) {
      return NextResponse.json({
        subscription: null,
        plans,
        transactions: [],
      });
    }

    // 2. Fetch user's latest subscription (supports both new plan_id/status and legacy plan/expired_at)
    const { data: rawSub, error: subError } = await supabaseAdmin
      .from("subscriptions")
      .select("id, user_id, plan, plan_id, status, expired_at, created_at")
      .eq("user_id", userId)
      .order("expired_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (subError) {
      console.error("[GET /api/subscription] subError:", subError);
      return NextResponse.json(
        { error: "Failed to load subscription" },
        { status: 500 },
      );
    }

    let subscription: CurrentSubscriptionDTO | null = null;
    if (rawSub) {
      const matchedPlan =
        (rawSub.plan_id
          ? plans.find((p) => p.id === rawSub.plan_id)
          : undefined) ?? resolveLegacyPlanMatch(rawSub.plan, plans);

      const expiredAtMs = new Date(rawSub.expired_at).getTime();
      const notExpired = !Number.isNaN(expiredAtMs) && expiredAtMs > Date.now();
      const normalizedStatus = rawSub.status?.toLowerCase();
      const isActive =
        normalizedStatus === "cancelled"
          ? false
          : normalizedStatus === "active"
            ? notExpired
            : notExpired;

      subscription = {
        id: rawSub.id,
        plan_id: matchedPlan?.id ?? rawSub.plan_id ?? null,
        plan_name: matchedPlan?.name ?? rawSub.plan ?? "PRO",
        duration_days: matchedPlan?.duration_days ?? 30,
        status:
          normalizedStatus === "cancelled"
            ? "cancelled"
            : isActive
              ? "active"
              : "expired",
        is_active: isActive,
        expired_at: rawSub.expired_at,
      };
    }

    // 3. Fetch user's order / transaction history
    const { data: rawOrders, error: ordersError } = await supabaseAdmin
      .from("orders")
      .select(
        "id, merchant_order_id, amount, status, payment_method, payment_url, created_at, plan_id",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20);

    if (ordersError) {
      console.error("[GET /api/subscription] ordersError:", ordersError);
      return NextResponse.json(
        { error: "Failed to load transactions" },
        { status: 500 },
      );
    }

    const planMap = new Map(plans.map((p) => [p.id, p.name]));
    const transactions: TransactionDTO[] = (rawOrders ?? []).map((o) => ({
      id: o.merchant_order_id ?? o.id,
      merchant_order_id: o.merchant_order_id,
      date: o.created_at,
      plan_name:
        (o.plan_id ? planMap.get(o.plan_id) : undefined) ?? "Paket Langganan",
      amount: Number(o.amount ?? 0),
      status: o.status ?? "PENDING",
      payment_method: o.payment_method,
      payment_url: o.payment_url ?? null,
    }));

    return NextResponse.json({
      subscription,
      plans,
      transactions,
    });
  } catch (err) {
    console.error("[GET /api/subscription] Unexpected error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
