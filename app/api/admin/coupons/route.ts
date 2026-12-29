import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const code = String(body.code ?? "").trim().toUpperCase();
    const type = String(body.type ?? "percentage").toLowerCase() === "fixed" ? "fixed" : "percentage";
    const value = Number(body.value);
    const limitRaw = body.limit ?? body.usage_limit;
    const usageLimit =
      limitRaw === "" || limitRaw === null || limitRaw === undefined
        ? null
        : Number(limitRaw);
    const planId = body.plan_id && body.plan_id !== "all" ? String(body.plan_id) : null;
    const expiresAt = body.expires
      ? new Date(`${body.expires}T23:59:59Z`).toISOString()
      : null;

    if (!code || !Number.isFinite(value) || value <= 0) {
      return NextResponse.json(
        { error: "Invalid coupon code or value" },
        { status: 400 },
      );
    }

    if (type === "percentage" && value > 100) {
      return NextResponse.json(
        { error: "Percentage discount cannot exceed 100%" },
        { status: 400 },
      );
    }

    const { data, error } = await supabaseAdmin
      .from("coupons")
      .insert({
        code,
        type,
        value: Math.round(value),
        plan_id: planId,
        usage_count: 0,
        usage_limit: usageLimit && Number.isFinite(usageLimit) && usageLimit > 0 ? Math.round(usageLimit) : null,
        expires_at: expiresAt,
        is_active: true,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error || !data) {
      console.error("[POST /api/admin/coupons] error:", error);
      return NextResponse.json(
        {
          error:
            error?.code === "23505"
              ? "Coupon code already exists."
              : error?.message ?? "Failed to create coupon",
        },
        { status: error?.code === "23505" ? 409 : 500 },
      );
    }

    await supabaseAdmin.from("subscription_logs").insert({
      action: "Coupon created",
      detail: `${code} — ${
        type === "percentage"
          ? `${value}% discount`
          : `Rp${Math.round(value).toLocaleString("id-ID")} discount`
      }`,
      category: "coupon",
      actor_label: "Admin",
    });

    return NextResponse.json({ coupon: data });
  } catch (err) {
    console.error("[POST /api/admin/coupons] Unexpected error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
