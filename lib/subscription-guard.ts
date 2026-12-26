import { supabaseAdmin } from "@/lib/supabase-admin";

export async function hasActiveSubscription(userId: string): Promise<boolean> {
  if (!userId) return false;

  const { data: sub, error } = await supabaseAdmin
    .from("subscriptions")
    .select("status, expired_at")
    .eq("user_id", userId)
    .order("expired_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !sub) return false;

  const expiredAtMs = new Date(sub.expired_at).getTime();
  const notExpired = !Number.isNaN(expiredAtMs) && expiredAtMs > Date.now();
  const normalizedStatus = sub.status?.toLowerCase();

  if (normalizedStatus === "cancelled") return false;
  return notExpired;
}
