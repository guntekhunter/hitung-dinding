"use client";

import { useState } from "react";
import { X } from "lucide-react";
import PaymentCard from "../PaymentCard";
import { useAuthStore } from "../../../store/useAuthStore";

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

  if (!isOpen) return null;

  const handleDirectCheckout = async (plan: "1month" | "3month") => {
    if (onUpdatePayment) {
      onUpdatePayment(plan);
    }

    if (!user?.id) {
      window.location.href = `/payment?plan=${plan}`;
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
              price="89.999"
              totalValue="Rp 299.000"
              todayPrice="Rp 89.999"
              discountText="HEMAT Rp209.001 (69,9%)"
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
              price="150.000"
              totalValue="Rp 697.500"
              todayPrice="Rp 150.000"
              discountText="HEMAT Rp747.000 (83,28%)"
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
