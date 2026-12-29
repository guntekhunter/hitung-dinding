import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await req.json();

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (body.code !== undefined) updates.code = String(body.code).trim().toUpperCase();
    if (body.type !== undefined) {
      updates.type = String(body.type).toLowerCase() === "fixed" ? "fixed" : "percentage";
    }
    if (body.value !== undefined) {
      const value = Number(body.value);
      if (!Number.isFinite(value) || value <= 0) {
        return NextResponse.json({ error: "Invalid coupon value" }, { status: 400 });
      }
      updates.value = Math.round(value);
    }
    if (body.plan_id !== undefined) {
      updates.plan_id = body.plan_id && body.plan_id !== "all" ? String(body.plan_id) : null;
    }
    if (body.limit !== undefined || body.usage_limit !== undefined) {
      const limitRaw = body.limit ?? body.usage_limit;
      updates.usage_limit =
        limitRaw === "" || limitRaw === null
          ? null
          : Math.max(1, Math.round(Number(limitRaw)));
    }
    if (body.expires !== undefined) {
      updates.expires_at = body.expires
        ? new Date(`${body.expires}T23:59:59Z`).toISOString()
        : null;
    }
    if (body.status !== undefined) {
      updates.is_active = String(body.status).toLowerCase() === "active";
    } else if (body.is_active !== undefined) {
      updates.is_active = Boolean(body.is_active);
    }

    const { data, error } = await supabaseAdmin
      .from("coupons")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error || !data) {
      console.error("[PATCH /api/admin/coupons/[id]] error:", error);
      return NextResponse.json(
        {
          error:
            error?.code === "23505"
              ? "Coupon code already exists."
              : error?.message ?? "Failed to update coupon",
        },
        { status: error?.code === "23505" ? 409 : 500 },
      );
    }

    const isToggleOnly =
      Object.keys(body).length === 1 &&
      (body.status !== undefined || body.is_active !== undefined);

    await supabaseAdmin.from("subscription_logs").insert({
      action: isToggleOnly
        ? `Coupon ${data.is_active ? "active" : "inactive"}`
        : "Coupon updated",
      detail: isToggleOnly
        ? `${data.code} is ${data.is_active ? "active" : "inactive"}`
        : `${data.code} coupon updated`,
      category: "coupon",
      actor_label: "Admin",
    });

    return NextResponse.json({ coupon: data });
  } catch (err) {
    console.error("[PATCH /api/admin/coupons/[id]] Unexpected error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;

    const { data: existing } = await supabaseAdmin
      .from("coupons")
      .select("code")
      .eq("id", id)
      .maybeSingle();

    const { error } = await supabaseAdmin
      .from("coupons")
      .delete()
      .eq("id", id);

    if (error) {
      console.error("[DELETE /api/admin/coupons/[id]] error:", error);
      return NextResponse.json(
        { error: error.message ?? "Failed to delete coupon" },
        { status: 500 },
      );
    }

    await supabaseAdmin.from("subscription_logs").insert({
      action: "Coupon deleted",
      detail: `${existing?.code ?? id} removed`,
      category: "coupon",
      actor_label: "Admin",
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[DELETE /api/admin/coupons/[id]] Unexpected error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
