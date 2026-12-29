import { NextResponse } from "next/server";
import { createSignature } from "@/lib/duitku";
import { supabaseAdmin } from "@/lib/supabase-admin";

const DUITKU_BASE_URL =
  process.env.DUITKU_BASE_URL ??
  "https://passport.duitku.com/webapi/api/merchant";
// const PAYMENT_METHOD = "VA"; // virtual acount
const PAYMENT_METHOD = "QA"; // QRIS

// Valid plans
const VALID_PLANS: Record<number, { price: number; label: string }> = {
  1: { price: 89999, label: "1 Bulan" },
  3: { price: 150000, label: "3 Bulan" },
};

export async function POST(req: Request) {
  try {
    const body = await req.json();

    // ── Authenticated renewal/upgrade flow (no user form needed) ─────────────
    if (body.userId) {
      const { userId, planMonths, returnPath, couponCode } = body;
      const safeReturnPath =
        typeof returnPath === "string" && returnPath.startsWith("/")
          ? returnPath
          : "/kelola-langganan";
      const months: number = VALID_PLANS[planMonths] ? Number(planMonths) : 3;
      const plan = VALID_PLANS[months];

      // Server-side coupon validation (never trust client-sent discount/price)
      let appliedCouponId: string | null = null;
      let discountAmount = 0;
      const normalizedCode =
        typeof couponCode === "string" ? couponCode.trim().toUpperCase() : "";

      if (normalizedCode) {
        const { data: coupon } = await supabaseAdmin
          .from("coupons")
          .select(
            "id, code, type, value, plan_id, usage_count, usage_limit, expires_at, is_active",
          )
          .ilike("code", normalizedCode)
          .maybeSingle();

        if (!coupon || !coupon.is_active) {
          return NextResponse.json(
            { error: "Kode kupon tidak valid atau tidak aktif." },
            { status: 400 },
          );
        }
        if (
          coupon.expires_at &&
          new Date(coupon.expires_at).getTime() < Date.now()
        ) {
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
        if (coupon.plan_id) {
          const { data: restrictedPlan } = await supabaseAdmin
            .from("subscription_plans")
            .select("name, duration_days")
            .eq("id", coupon.plan_id)
            .maybeSingle();
          const expectedDays = months === 3 ? 90 : 30;
          if (
            restrictedPlan &&
            Number(restrictedPlan.duration_days) !== expectedDays
          ) {
            return NextResponse.json(
              {
                error: `Kupon ini hanya berlaku untuk paket ${restrictedPlan.name}.`,
              },
              { status: 400 },
            );
          }
        }

        appliedCouponId = coupon.id;
        discountAmount =
          coupon.type === "percentage"
            ? Math.round((plan.price * Number(coupon.value)) / 100)
            : Math.min(plan.price, Math.round(Number(coupon.value)));
      }

      const finalAmount = Math.max(0, plan.price - discountAmount);

      const { data: authUserData, error: authUserError } =
        await supabaseAdmin.auth.admin.getUserById(userId);

      if (authUserError || !authUserData?.user?.email) {
        return NextResponse.json(
          { error: "User tidak ditemukan." },
          { status: 404 },
        );
      }

      const email = authUserData.user.email;
      const adminName =
        (authUserData.user.user_metadata?.name as string | undefined) ??
        email.split("@")[0];

      const timestamp = Date.now();
      const slugEmail = email
        .replace(/[^a-z0-9]/gi, "")
        .slice(0, 8)
        .toUpperCase();
      const merchantOrderId = `ORD-${slugEmail}-${timestamp}`;

      const merchantCode = process.env.DUITKU_MERCHANT_CODE!;
      const apiKey = process.env.DUITKU_API_KEY!;
      const appUrl = process.env.NEXT_PUBLIC_APP_URL!;

      const signature = createSignature(
        merchantCode,
        merchantOrderId,
        finalAmount,
        apiKey,
      );

      await supabaseAdmin.from("orders").insert({
        merchant_order_id: merchantOrderId,
        user_id: userId,
        amount: finalAmount,
        subtotal_amount: plan.price,
        discount_amount: discountAmount,
        coupon_id: appliedCouponId,
        status: "PENDING",
        payment_method: PAYMENT_METHOD,
      });

      const duitkuRes = await fetch(`${DUITKU_BASE_URL}/v2/inquiry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchantCode,
          paymentAmount: finalAmount,
          paymentMethod: PAYMENT_METHOD,
          merchantOrderId,
          productDetails: `Langganan Rapi Studio (${plan.label})`,
          email,
          customerVaName: adminName,
          callbackUrl: `${appUrl}/api/payment/duitku/callback`,
          returnUrl: `${appUrl}${safeReturnPath}`,
          signature,
          expiryPeriod: 60,
        }),
      });

      const duitkuData = await duitkuRes.json();
      if (!duitkuRes.ok || duitkuData.statusCode !== "00") {
        return NextResponse.json(
          { error: duitkuData.statusMessage || "Gagal membuat pembayaran." },
          { status: 502 },
        );
      }

      await supabaseAdmin
        .from("orders")
        .update({ payment_url: duitkuData.paymentUrl })
        .eq("merchant_order_id", merchantOrderId);

      return NextResponse.json({
        paymentUrl: duitkuData.paymentUrl,
        merchantOrderId,
      });
    }

    // ── Pre-registration flow (from /payment page) ───────────────────────────
    const { companyName, adminName, email, waNumber, planMonths } = body;

    if (!adminName || !email || !waNumber) {
      return NextResponse.json(
        { error: "Semua field wajib diisi." },
        { status: 400 },
      );
    }

    // Resolve plan — default to 3-month if not provided or invalid
    const months: number = VALID_PLANS[planMonths] ? Number(planMonths) : 3;
    const plan = VALID_PLANS[months];

    // ── 1. Cek apakah email sudah terdaftar di Supabase Auth ─────────────────
    const { data: existingUsers } = await supabaseAdmin.auth.admin.listUsers();
    const emailTaken = existingUsers?.users?.some(
      (u) => u.email?.toLowerCase() === email.toLowerCase(),
    );
    if (emailTaken) {
      return NextResponse.json(
        {
          error:
            "Email sudah terdaftar. Silakan login atau gunakan email lain.",
        },
        { status: 409 },
      );
    }

    // ── 2. Generate Order ID unik ────────────────────────────────────────────
    const timestamp = Date.now();
    const slugEmail = email
      .replace(/[^a-z0-9]/gi, "")
      .slice(0, 8)
      .toUpperCase();
    const merchantOrderId = `ORD-${slugEmail}-${timestamp}`;

    const merchantCode = process.env.DUITKU_MERCHANT_CODE!;
    const apiKey = process.env.DUITKU_API_KEY!;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL!;

    const signature = createSignature(
      merchantCode,
      merchantOrderId,
      plan.price,
      apiKey,
    );

    // ── 3. Simpan pending registration (data akun sementara) ─────────────────
    const { error: pendingError } = await supabaseAdmin
      .from("pending_registrations")
      .insert({
        merchant_order_id: merchantOrderId,
        company_name: companyName || "Perusahaan Saya",
        admin_name: adminName,
        email: email.toLowerCase(),
        wa_number: waNumber,
        password_plain: "", // temporary password generated upon successful payment
        plan_months: months, // store plan duration
      });

    if (pendingError) {
      console.error(
        "[create] pending_registrations insert error:",
        pendingError,
      );
      return NextResponse.json(
        { error: "Gagal menyimpan data. Coba lagi." },
        { status: 500 },
      );
    }

    // ── 4. Simpan order ke Supabase (PENDING, user_id null dulu) ─────────────
    const { error: insertError } = await supabaseAdmin.from("orders").insert({
      merchant_order_id: merchantOrderId,
      user_id: null, // akan diisi setelah akun dibuat di callback
      amount: plan.price,
      status: "PENDING",
      payment_method: PAYMENT_METHOD,
    });

    if (insertError) {
      console.error("[create] insert order error:", insertError);
      return NextResponse.json(
        { error: "Gagal menyimpan order." },
        { status: 500 },
      );
    }

    // ── 5. Request ke Duitku ─────────────────────────────────────────────────
    const duitkuPayload = {
      merchantCode,
      paymentAmount: plan.price,
      paymentMethod: PAYMENT_METHOD, // SQ = Nusapay QRIS
      merchantOrderId,
      productDetails: `Rapi Studio PRO — Akses ${plan.label}`,
      customerVaName: adminName,
      email: email.toLowerCase(),
      phoneNumber: waNumber,
      additionalParam: "",
      merchantUserInfo: merchantOrderId, // pakai order ID sebagai referensi
      customerDetail: {
        firstName: adminName,
        lastName: "",
        email: email.toLowerCase(),
        phoneNumber: waNumber,
      },
      callbackUrl: `${appUrl}/api/payment/duitku/callback`,
      returnUrl: `${appUrl}/payment/result?id=${merchantOrderId}`,
      signature,
      expiryPeriod: 1440, // 24 jam
    };

    const duitkuRes = await fetch(`${DUITKU_BASE_URL}/v2/inquiry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(duitkuPayload),
    });

    const duitkuData = await duitkuRes.json();

    if (!duitkuRes.ok || !duitkuData.paymentUrl) {
      console.error("[create] duitku error:", duitkuData);
      await supabaseAdmin
        .from("orders")
        .update({ status: "FAILED" })
        .eq("merchant_order_id", merchantOrderId);

      // Provide a user-friendly message for common Duitku errors
      const rawMessage: string = duitkuData.Message ?? "";
      const userMessage = rawMessage.toLowerCase().includes("not available")
        ? "Metode pembayaran Nusapay QRIS (SQ) belum diaktifkan di akun Duitku. Silakan aktifkan di dashboard Duitku → Payment Channel."
        : rawMessage || "Gagal membuat pembayaran. Silakan coba lagi.";

      return NextResponse.json(
        { error: userMessage, raw: rawMessage },
        { status: 502 },
      );
    }

    return NextResponse.json({
      paymentUrl: duitkuData.paymentUrl,
      merchantOrderId,
      reference: duitkuData.reference ?? null,
    });
  } catch (err) {
    console.error("[create] unexpected error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
