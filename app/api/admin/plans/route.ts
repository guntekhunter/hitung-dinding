import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

function parseDurationDays(duration: string | number | undefined): number {
  if (typeof duration === "number" && Number.isFinite(duration) && duration > 0) {
    return Math.round(duration);
  }
  const match = String(duration ?? "").match(/\d+/);
  const parsed = match ? Number(match[0]) : 30;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const name = String(body.name ?? "").trim();
    const description = String(body.description ?? "").trim();
    const price = Number(body.price);
    const durationDays = parseDurationDays(body.duration_days ?? body.duration);
    const durationLabel = String(body.duration ?? `${durationDays} days`).trim();

    if (!name || !Number.isFinite(price) || price < 0) {
      return NextResponse.json(
        { error: "Invalid plan name or price" },
        { status: 400 },
      );
    }

    const { data, error } = await supabaseAdmin
      .from("subscription_plans")
      .insert({
        name,
        description,
        price,
        old_price: price,
        duration_days: durationDays,
        duration_label: durationLabel,
        period_label: durationDays === 30 ? "/bulan" : `/${durationDays} hari`,
        features: [],
        is_active: true,
        sort_order: 99,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error || !data) {
      console.error("[POST /api/admin/plans] error:", error);
      return NextResponse.json(
        { error: error?.message ?? "Failed to create plan" },
        { status: 500 },
      );
    }

    await supabaseAdmin.from("subscription_logs").insert({
      action: "Plan created",
      detail: `${name} subscription added at Rp${price.toLocaleString("id-ID")}`,
      category: "plan",
      actor_label: "Admin",
    });

    return NextResponse.json({
      plan: {
        id: data.id,
        name: data.name,
        description: data.description ?? "",
        price: Number(data.price ?? 0),
        duration: data.duration_label ?? `${durationDays} days`,
        duration_days: Number(data.duration_days ?? durationDays),
        status: data.is_active ? "Active" : "Inactive",
        subscribers: 0,
      },
    });
  } catch (err) {
    console.error("[POST /api/admin/plans] Unexpected error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
