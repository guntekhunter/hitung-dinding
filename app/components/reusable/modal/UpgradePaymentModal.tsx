"use client";

import { useState } from "react";
import { Tag, X } from "lucide-react";
import PaymentCard from "../PaymentCard";
import { useAuthStore } from "../../../store/useAuthStore";

interface AppliedCoupon {
  code: string;
  type: "percentage" | "fixed";
  value: number;
  restrictedPlanDays: number | null;
}

const PLAN_BASE_PRICES: Record<"1month" | "3month", number> = {
  "1month": 89999,
  "3month": 150000,
};

function formatRupiah(amount: number): string {
  return amount.toLocaleString("id-ID");
}

interface UpgradePaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUpdatePayment?: (plan: "1month" | "3month") => void;
  currentPlan?: "1month" | "3month";
}

export default function UpgradePaymentModal({
  isOpen,
  onClose,
  onUpdatePayment,
  currentPlan,
}: UpgradePaymentModalProps) {
  const user = useAuthStore((state) => state.user);
  const [loadingPlan, setLoadingPlan] = useState<"1month" | "3month" | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [couponInput, setCouponInput] = useState("");
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);

  if (!isOpen) return null;

  const getDiscountedPrice = (plan: "1month" | "3month"): number => {
    const base = PLAN_BASE_PRICES[plan];
    if (!appliedCoupon) return base;
    const planDays = plan === "3month" ? 90 : 30;
    if (
      appliedCoupon.restrictedPlanDays != null &&
      appliedCoupon.restrictedPlanDays !== planDays
    ) {
      return base;
    }
    const discount =
      appliedCoupon.type === "percentage"
        ? Math.round((base * appliedCoupon.value) / 100)
        : Math.min(base, Math.round(appliedCoupon.value));
    return Math.max(0, base - discount);
  };

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponError("Masukkan kode kupon terlebih dahulu.");
      return;
    }
    setCouponLoading(true);
    setCouponError(null);
    try {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, planMonths: 1 }),
      });
      const data = await res.json();
      if (!res.ok || !data.coupon) {
        // If rejected due to 3-month restriction, try validating against 3month
        const res3 = await fetch("/api/coupons/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, planMonths: 3 }),
        });
        const data3 = await res3.json();
        if (!res3.ok || !data3.coupon) {
          throw new Error(data.error || "Kode kupon tidak valid.");
        }
        setAppliedCoupon({
          code: data3.coupon.code,
          type: data3.coupon.type,
          value: data3.coupon.value,
          restrictedPlanDays: data3.coupon.restrictedPlanDays ?? null,
        });
      } else {
        setAppliedCoupon({
          code: data.coupon.code,
          type: data.coupon.type,
          value: data.coupon.value,
          restrictedPlanDays: data.coupon.restrictedPlanDays ?? null,
        });
      }
      setCouponInput("");
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(
        err instanceof Error ? err.message : "Gagal memvalidasi kupon.",
      );
    } finally {
      setCouponLoading(false);
    }
  };

  const handleDirectCheckout = async (plan: "1month" | "3month") => {
    if (onUpdatePayment) {
      onUpdatePayment(plan);
    }

    if (!user?.id) {
      const couponParam = appliedCoupon
        ? `&coupon=${encodeURIComponent(appliedCoupon.code)}`
        : "";
      window.location.href = `/payment?plan=${plan}${couponParam}`;
      return;
    }

    setLoadingPlan(plan);
    setError(null);
    try {
      const res = await fetch("/api/payment/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          planMonths: plan === "3month" ? 3 : 1,
          returnPath: window.location.pathname,
          couponCode: appliedCoupon?.code ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.paymentUrl) {
        throw new Error(data.error || "Gagal membuat transaksi pembayaran.");
      }
      window.location.href = data.paymentUrl;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Terjadi kesalahan pembayaran.",
      );
      setLoadingPlan(null);
    }
  };

  const price1Month = getDiscountedPrice("1month");
  const price3Month = getDiscountedPrice("3month");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upgrade-payment-title"
        className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl md:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="mx-auto mb-8 max-w-xl space-y-2 text-center">
          <h2
            id="upgrade-payment-title"
            className="text-2xl font-bold tracking-tight text-gray-900 md:text-3xl"
          >
            Perbarui Pembayaran
          </h2>

          <p className="text-sm leading-relaxed text-gray-500 md:text-base">
            Pilih paket berlangganan yang sesuai untuk melanjutkan akses penuh
            ke Rapi Studio.
          </p>
        </div>

        {/* Coupon Input */}
        <div className="mx-auto mb-6 max-w-3xl">
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-3.5 sm:p-4">
            <label
              htmlFor="upgrade-coupon-input"
              className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-600"
            >
              <Tag className="h-3.5 w-3.5 text-indigo-600" />
              Kode Kupon Diskon
            </label>
            {appliedCoupon ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                <span>
                  Kupon <strong>{appliedCoupon.code}</strong> diterapkan (
                  {appliedCoupon.type === "percentage"
                    ? `Diskon ${appliedCoupon.value}%`
                    : `Potongan Rp ${formatRupiah(appliedCoupon.value)}`}
                  )
                  {appliedCoupon.restrictedPlanDays !== null && (
                    <span className="ml-1 text-xs text-emerald-700">
                      • Khusus paket{" "}
                      {appliedCoupon.restrictedPlanDays === 90
                        ? "3 bulan"
                        : "1 bulan"}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAppliedCoupon(null);
                    setCouponError(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
                >
                  <X className="h-3.5 w-3.5" />
                  Hapus
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  id="upgrade-coupon-input"
                  type="text"
                  value={couponInput}
                  onChange={(e) => {
                    setCouponInput(e.target.value.toUpperCase());
                    if (couponError) setCouponError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleApplyCoupon();
                    }
                  }}
                  placeholder="Masukkan kode kupon (mis. WELCOME20)"
                  className="flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
                <button
                  type="button"
                  onClick={handleApplyCoupon}
                  disabled={couponLoading}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {couponLoading ? "Cek..." : "Terapkan"}
                </button>
              </div>
            )}
            {couponError && (
              <p className="mt-2 text-xs font-medium text-red-600">
                {couponError}
              </p>
            )}
          </div>
        </div>

        {/* Payment plans */}
        {error && (
          <div className="mx-auto mb-6 max-w-3xl rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-center text-sm text-red-700">
            {error}
          </div>
        )}
        <div className="mx-auto grid max-w-3xl grid-cols-1 items-stretch gap-6 md:grid-cols-2 md:gap-8">
          <div className="flex flex-col">
            {currentPlan === "1month" && (
              <div className="mb-3 text-center">
                <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600">
                  Paket saat ini
                </span>
              </div>
            )}

            <PaymentCard
              oldPrice="Rp 299.000"
              plan="1month"
              onSelect={() => handleDirectCheckout("1month")}
              loading={loadingPlan === "1month"}
              price={formatRupiah(price1Month)}
              totalValue="Rp 299.000"
              todayPrice={`Rp ${formatRupiah(price1Month)}`}
              discountText={`HEMAT Rp${formatRupiah(299000 - price1Month)} (${(((299000 - price1Month) / 299000) * 100).toFixed(1)}%)`}
              countdown="10:30:20"
              features={[
                {
                  title: "Selesaikan desain customer dalam 5 menit",
                },
                {
                  title: "Cetak proposal profesional siap kirim",
                  description: "",
                },
                {
                  title: "Tidak perlu lagi menghitung panel satu per satu",
                  description: "",
                },
                {
                  title:
                    "Respon customer lebih cepat dan tingkatkan peluang closing",
                  description: "",
                },
                {
                  title: "Akses penuh selama 1 bulan",
                  description: "",
                },
                {
                  title: "GRATIS E-Book",
                  description: "",
                },
              ]}
            />
          </div>

          <div className="flex flex-col">
            {currentPlan === "3month" && (
              <div className="mb-3 text-center">
                <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600">
                  Paket saat ini
                </span>
              </div>
            )}

            <PaymentCard
              oldPrice="Rp 897.000"
              plan="3month"
              onSelect={() => handleDirectCheckout("3month")}
              loading={loadingPlan === "3month"}
              price={formatRupiah(price3Month)}
              totalValue="Rp 697.500"
              todayPrice={`Rp ${formatRupiah(price3Month)}`}
              discountText={`HEMAT Rp${formatRupiah(897000 - price3Month)} (${(((897000 - price3Month) / 897000) * 100).toFixed(2)}%)`}
              countdown="10:30:20"
              features={[
                {
                  title: "Selesaikan desain customer dalam 5 menit",
                },
                {
                  title: "Cetak proposal profesional siap kirim",
                  description: "",
                },
                {
                  title: "Tidak perlu lagi menghitung panel satu per satu",
                  description: "",
                },
                {
                  title:
                    "Respon customer lebih cepat dan tingkatkan peluang closing",
                  description: "",
                },
                {
                  title: "Akses penuh selama 3 bulan",
                  description: "",
                },
                {
                  title: "GRATIS E-Book",
                  description: "",
                },
              ]}
            />
          </div>
        </div>

        {/* Footer */}
        <div className="mt-8 border-t border-gray-100 pt-5 text-center">
          <p className="text-xs leading-relaxed text-gray-400">
            Pilih paket untuk melanjutkan proses pembayaran. Paket baru akan
            mengikuti ketentuan pembayaran yang berlaku.
          </p>
        </div>
      </div>
    </div>
  );
}
