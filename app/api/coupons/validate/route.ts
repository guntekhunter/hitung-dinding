import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

const PLAN_PRICES: Record<number, number> = {
  1: 89999,
  3: 150000,
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const code = String(body.code ?? "").trim().toUpperCase();
    const planMonths = Number(body.planMonths) === 3 ? 3 : 1;

    if (!code) {
      return NextResponse.json(
        { error: "Masukkan kode kupon terlebih dahulu." },
        { status: 400 },
      );
    }

    const { data: coupon, error } = await supabaseAdmin
      .from("coupons")
      .select(
        "id, code, type, value, plan_id, usage_count, usage_limit, expires_at, is_active",
      )
      .ilike("code", code)
      .maybeSingle();

    if (error || !coupon) {
      return NextResponse.json(
        { error: "Kode kupon tidak ditemukan." },
        { status: 404 },
      );
    }

    if (!coupon.is_active) {
      return NextResponse.json(
        { error: "Kode kupon sudah tidak aktif." },
        { status: 400 },
      );
    }

    if (coupon.expires_at && new Date(coupon.expires_at).getTime() < Date.now()) {
      return NextResponse.json(
        { error: "Kode kupon sudah kedaluwarsa." },
        { status: 400 },
      );
    }

    if (
      coupon.usage_limit !== null &&
      Number(coupon.usage_count ?? 0) >= Number(coupon.usage_limit)
    ) {
      return NextResponse.json(
        { error: "Kuota penggunaan kupon sudah habis." },
        { status: 400 },
      );
    }

    // Check plan restriction if coupon is tied to a specific plan
    let restrictedPlanDays: number | null = null;
    if (coupon.plan_id) {
      const { data: plan } = await supabaseAdmin
        .from("subscription_plans")
        .select("id, name, duration_days")
        .eq("id", coupon.plan_id)
        .maybeSingle();

      if (plan) {
        restrictedPlanDays = Number(plan.duration_days ?? 30);
        const expectedDays = planMonths === 3 ? 90 : 30;
        if (restrictedPlanDays !== expectedDays) {
          return NextResponse.json(
            { error: `Kupon ini hanya berlaku untuk paket ${plan.name}.` },
            { status: 400 },
          );
        }
      }
    }

    const basePrice = PLAN_PRICES[planMonths];
    const discountAmount =
      coupon.type === "percentage"
        ? Math.round((basePrice * Number(coupon.value)) / 100)
        : Math.min(basePrice, Math.round(Number(coupon.value)));
    const finalPrice = Math.max(0, basePrice - discountAmount);

    return NextResponse.json({
      coupon: {
        id: coupon.id,
        code: coupon.code,
        type: coupon.type,
        value: Number(coupon.value),
        plan_id: coupon.plan_id,
        restrictedPlanDays,
      },
      basePrice,
      discountAmount,
      finalPrice,
    });
  } catch (err) {
    console.error("[POST /api/coupons/validate] error:", err);
    return NextResponse.json(
      { error: "Gagal memvalidasi kode kupon." },
      { status: 500 },
    );
  }
}
