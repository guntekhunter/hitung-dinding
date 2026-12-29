import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

function parseDurationDays(duration: string | number | undefined): number | undefined {
  if (duration === undefined) return undefined;
  if (typeof duration === "number" && Number.isFinite(duration) && duration > 0) {
    return Math.round(duration);
  }
  const match = String(duration).match(/\d+/);
  const parsed = match ? Number(match[0]) : undefined;
  return parsed && Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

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

    if (body.name !== undefined) updates.name = String(body.name).trim();
    if (body.description !== undefined) updates.description = String(body.description).trim();
    if (body.price !== undefined) {
      const price = Number(body.price);
      if (!Number.isFinite(price) || price < 0) {
        return NextResponse.json({ error: "Invalid price" }, { status: 400 });
      }
      updates.price = price;
    }
    if (body.duration !== undefined || body.duration_days !== undefined) {
      const days = parseDurationDays(body.duration_days ?? body.duration);
      if (days) {
        updates.duration_days = days;
        updates.duration_label = String(body.duration ?? `${days} days`).trim();
      }
    }
    if (body.status !== undefined) {
      updates.is_active = String(body.status).toLowerCase() === "active";
    } else if (body.is_active !== undefined) {
      updates.is_active = Boolean(body.is_active);
    }

    const { data, error } = await supabaseAdmin
      .from("subscription_plans")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error || !data) {
      console.error("[PATCH /api/admin/plans/[id]] error:", error);
      return NextResponse.json(
        { error: error?.message ?? "Failed to update plan" },
        { status: 500 },
      );
    }

    const isToggleOnly =
      Object.keys(body).length === 1 &&
      (body.status !== undefined || body.is_active !== undefined);

    await supabaseAdmin.from("subscription_logs").insert({
      action: isToggleOnly
        ? `Plan ${data.is_active ? "active" : "inactive"}`
        : "Plan updated",
      detail: isToggleOnly
        ? `${data.name} subscription set to ${data.is_active ? "Active" : "Inactive"}`
        : `${data.name}: price set to Rp${Number(data.price ?? 0).toLocaleString("id-ID")}`,
      category: "plan",
      actor_label: "Admin",
    });

    return NextResponse.json({ plan: data });
  } catch (err) {
    console.error("[PATCH /api/admin/plans/[id]] Unexpected error:", err);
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
      .from("subscription_plans")
      .select("name")
      .eq("id", id)
      .maybeSingle();

    const { error } = await supabaseAdmin
      .from("subscription_plans")
      .delete()
      .eq("id", id);

    if (error) {
      console.error("[DELETE /api/admin/plans/[id]] error:", error);
      return NextResponse.json(
        { error: error.message ?? "Failed to delete plan" },
        { status: 500 },
      );
    }

    await supabaseAdmin.from("subscription_logs").insert({
      action: "Plan deleted",
      detail: `${existing?.name ?? id} subscription removed`,
      category: "plan",
      actor_label: "Admin",
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[DELETE /api/admin/plans/[id]] Unexpected error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
