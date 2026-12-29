"use server";

import { supabaseAdmin } from "@/lib/supabase-admin";

export async function getDashboardData(userId: string) {
    if (!userId) {
        throw new Error("Unauthorized");
    }

    // 1. Verify user is super admin
    const { data: user, error: userError } = await supabaseAdmin
        .from("users")
        .select("role")
        .eq("id", userId)
        .single();

    if (userError || !user || user.role !== "super admin") {
        throw new Error("Unauthorized");
    }

    // 2. Fetch subscriptions and join with users
    const { data: subscriptions, error: subError } = await supabaseAdmin
        .from("subscriptions")
        .select(`
            user_id,
            plan,
            status,
            expired_at,
            created_at,
            users (
                name,
                wa_number
            )
        `);

    if (subError) {
        throw new Error("Failed to fetch subscriptions: " + subError.message);
    }

    // 3. Fetch auth users to get emails
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.listUsers();
    
    if (authError) {
        throw new Error("Failed to fetch auth users: " + authError.message);
    }
    
    const authUsers = authData?.users || [];

    // map email to user_id
    const emailMap = new Map();
    authUsers.forEach(u => emailMap.set(u.id, u.email));

    // format data
    const payingCustomers = (subscriptions || []).map(sub => {
        // Handle array or object return from Supabase join
        const userData = Array.isArray(sub.users) ? sub.users[0] : sub.users;
        return {
            user_id: sub.user_id,
            plan: sub.plan || "PRO",
            status: sub.status || "active",
            expired_at: sub.expired_at,
            created_at: sub.created_at,
            name: userData?.name || "-",
            wa_number: userData?.wa_number || "-",
            email: emailMap.get(sub.user_id) || "-"
        };
    });

    return payingCustomers;
}

export async function sendResetPasswordEmail(adminUserId: string, targetEmail: string, origin?: string) {
    if (!adminUserId) {
        throw new Error("Unauthorized");
    }

    // 1. Verify caller is super admin
    const { data: user, error: userError } = await supabaseAdmin
        .from("users")
        .select("role")
        .eq("id", adminUserId)
        .single();

    if (userError || !user || user.role !== "super admin") {
        throw new Error("Unauthorized: only super admin can perform this action");
    }

    if (!targetEmail || targetEmail === "-") {
        throw new Error("Email address is invalid");
    }

    const redirectTo = `${origin || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/update-password`;

    const { error: resetError } = await supabaseAdmin.auth.resetPasswordForEmail(targetEmail, {
        redirectTo,
    });

    if (resetError) {
        throw new Error(resetError.message || "Failed to send reset password email");
    }

    return { success: true };
}

export async function updateSubscriptionExpiry(
    adminUserId: string,
    targetUserId: string,
    newDate: string,
) {
    if (!adminUserId) {
        throw new Error("Unauthorized");
    }

    const { data: user, error: userError } = await supabaseAdmin
        .from("users")
        .select("role")
        .eq("id", adminUserId)
        .single();

    if (userError || !user || user.role !== "super admin") {
        throw new Error("Unauthorized: only super admin can perform this action");
    }

    if (!targetUserId || !newDate) {
        throw new Error("Target user and expiration date are required");
    }

    const parsedDate = new Date(`${newDate}T23:59:59.000Z`);
    if (Number.isNaN(parsedDate.getTime())) {
        throw new Error("Invalid expiration date");
    }

    const isoDate = parsedDate.toISOString();
    const { error: updateError } = await supabaseAdmin
        .from("subscriptions")
        .update({
            expired_at: isoDate,
            updated_at: new Date().toISOString(),
        })
        .eq("user_id", targetUserId);

    if (updateError) {
        throw new Error(updateError.message || "Failed to update expiration date");
    }

    return { success: true, expired_at: isoDate };
}
