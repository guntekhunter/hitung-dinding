"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Crown,
  CreditCard,
  History,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react";
import UpgradePaymentModal from "../components/reusable/modal/UpgradePaymentModal";
import { useAuthStore } from "../store/useAuthStore";
import type {
  CurrentSubscriptionDTO,
  SubscriptionPlanDTO,
  TransactionDTO,
} from "../api/subscription/route";

function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const PAYMENT_EXPIRY_MS = 60 * 60 * 1000; // 60 minutes (matches Duitku expiryPeriod)

function isOrderExpired(dateStr: string): boolean {
  const createdMs = new Date(dateStr).getTime();
  if (Number.isNaN(createdMs)) return false;
  return Date.now() - createdMs > PAYMENT_EXPIRY_MS;
}

function getStatusBadge(status: string) {
  const upper = status.toUpperCase();
  if (upper === "PAID") {
    return {
      label: "Berhasil",
      className: "bg-emerald-50 text-emerald-700",
    };
  }
  if (upper === "PENDING") {
    return {
      label: "Menunggu",
      className: "bg-amber-50 text-amber-700",
    };
  }
  if (upper === "EXPIRED") {
    return {
      label: "Kedaluwarsa",
      className: "bg-gray-100 text-gray-600",
    };
  }
  return {
    label: "Gagal",
    className: "bg-red-50 text-red-700",
  };
}

export default function SubscriptionPage() {
  const user = useAuthStore((state) => state.user);

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subscription, setSubscription] =
    useState<CurrentSubscriptionDTO | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlanDTO[]>([]);
  const [transactions, setTransactions] = useState<TransactionDTO[]>([]);

  const fetchSubscriptionData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = user?.id ? `?userId=${encodeURIComponent(user.id)}` : "";
      const res = await fetch(`/api/subscription${query}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error("Gagal memuat data langganan");
      }
      const data = await res.json();
      setSubscription(data.subscription ?? null);
      setPlans(data.plans ?? []);
      setTransactions(data.transactions ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Terjadi kesalahan saat memuat",
      );
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchSubscriptionData();
  }, [fetchSubscriptionData]);

  const isActive = subscription?.is_active ?? false;
  const expirationDate = subscription?.expired_at
    ? new Date(subscription.expired_at)
    : null;

  const formattedExpiration =
    expirationDate && !Number.isNaN(expirationDate.getTime())
      ? expirationDate.toLocaleDateString("id-ID", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : "-";

  const daysRemaining =
    expirationDate && !Number.isNaN(expirationDate.getTime())
      ? Math.max(
          0,
          Math.ceil(
            (expirationDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24),
          ),
        )
      : 0;

  const totalDays = subscription?.duration_days ?? 30;
  const modalCurrentPlan: "1month" | "3month" | undefined = subscription
    ? subscription.duration_days >= 90
      ? "3month"
      : "1month"
    : undefined;

  const isPendingPayment = (transaction: TransactionDTO) =>
    getStatusBadge(transaction.status).label === "Menunggu"; // same rule as the badge

  const resumePayment = (transaction: TransactionDTO) => {
    if (!isPendingPayment(transaction)) return;

    if (!transaction.payment_url) {
      console.log("Pending transaction without payment_url:", transaction);
      alert("Link pembayaran tidak tersedia.");
      return;
    }

    window.location.href = transaction.payment_url;
  };

  return (
    <main className="min-h-screen bg-[#F8F7FF] px-4 py-8 text-gray-900 sm:px-6 lg:px-10 lg:py-12">
      <div className="mx-auto max-w-6xl space-y-8">
        {/* Page heading */}
        <header className="space-y-2">
          <p className="text-sm font-semibold text-[#826DF8]">AKUN SAYA</p>

          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Langganan
          </h1>

          <p className="max-w-2xl text-sm leading-6 text-gray-500 sm:text-base">
            Kelola paket langganan dan pembayaran untuk menikmati semua fitur
            premium Rapi Studio.
          </p>
        </header>

        {loading ? (
          <div className="flex min-h-[260px] items-center justify-center rounded-2xl border border-violet-100 bg-white p-8 shadow-sm">
            <div className="flex items-center gap-3 text-sm font-medium text-gray-500">
              <Loader2 className="h-5 w-5 animate-spin text-[#826DF8]" />
              Memuat data langganan...
            </div>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-red-100 bg-white p-8 text-center shadow-sm">
            <XCircle className="h-8 w-8 text-red-400" />
            <div>
              <p className="font-semibold text-gray-800">{error}</p>
              <p className="mt-1 text-sm text-gray-500">
                Silakan coba muat ulang data langgananmu.
              </p>
            </div>
            <button
              type="button"
              onClick={fetchSubscriptionData}
              className="inline-flex items-center gap-2 rounded-xl bg-[#826DF8] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#7058E8]"
            >
              <RefreshCw size={16} />
              Coba Lagi
            </button>
          </div>
        ) : (
          <>
            {/* Current subscription */}
            <section className="rounded-2xl border border-violet-100 bg-white p-5 shadow-sm sm:p-7">
              <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-5">
                  <div>
                    <span
                      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${
                        isActive
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-red-50 text-red-700"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isActive ? "bg-emerald-500" : "bg-red-500"
                        }`}
                      />
                      {isActive ? "Langganan Aktif" : "Langganan Tidak Aktif"}
                    </span>
                  </div>

                  <div className="flex items-center gap-4 sm:gap-5">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#A18AFF] to-[#826DF8] text-white shadow-lg shadow-violet-200 sm:h-24 sm:w-24">
                      <Crown size={36} strokeWidth={1.7} />
                    </div>

                    <div className="space-y-2">
                      <h2 className="text-xl font-bold sm:text-2xl">
                        {subscription
                          ? `Paket ${subscription.plan_name}`
                          : "Belum Ada Paket Aktif"}
                      </h2>

                      <p className="flex items-center gap-2 text-sm text-gray-500 sm:text-base">
                        <CalendarDays size={18} className="shrink-0" />
                        {subscription
                          ? `Berlaku hingga ${formattedExpiration}`
                          : "Pilih paket di bawah untuk mulai berlangganan"}
                      </p>

                      {subscription && (
                        <p className="flex items-center gap-2 text-sm text-gray-500">
                          <Clock3 size={16} className="shrink-0" />
                          {daysRemaining > 0
                            ? `${daysRemaining} hari tersisa`
                            : "Masa langganan telah berakhir"}
                        </p>
                      )}
                    </div>
                  </div>

                  {subscription && (
                    <div className="h-2 w-full max-w-md overflow-hidden rounded-full bg-gray-100">
                      <div
                        className="h-full rounded-full bg-[#826DF8]"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(0, (daysRemaining / totalDays) * 100),
                          )}%`,
                        }}
                      />
                    </div>
                  )}
                </div>

                <div className="flex w-full flex-col gap-3 lg:w-64">
                  <button
                    type="button"
                    onClick={() => setShowPaymentModal(true)}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-[#826DF8] px-5 py-3 text-sm font-semibold text-[#7358EB] transition hover:bg-violet-50"
                  >
                    <RefreshCw size={17} />
                    {subscription ? "Perbarui Langganan" : "Aktifkan Paket"}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowPaymentModal(true)}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-gray-100 px-5 py-3 text-sm font-semibold text-gray-600 transition hover:bg-gray-200"
                  >
                    <CreditCard size={17} />
                    Ganti Paket
                  </button>
                </div>
              </div>
            </section>

            {/* Available plans */}
            <section className="space-y-5">
              <div>
                <h2 className="text-xl font-bold sm:text-2xl">
                  Pilihan Paket Langganan
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  Pilih paket yang sesuai dengan kebutuhan bisnismu.
                </p>
              </div>

              <div className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-2">
                {plans.map((plan) => {
                  const isCurrentPlan =
                    isActive &&
                    (subscription?.plan_id === plan.id ||
                      (!subscription?.plan_id &&
                        subscription?.plan_name.toLowerCase() ===
                          plan.name.toLowerCase()));

                  return (
                    <article
                      key={plan.id}
                      className={`relative flex flex-col rounded-2xl border bg-white p-5 transition sm:p-7 ${
                        isCurrentPlan
                          ? "border-2 border-[#826DF8] shadow-md shadow-violet-100"
                          : "border-gray-200 shadow-sm hover:border-violet-200"
                      }`}
                    >
                      {isCurrentPlan && (
                        <span className="absolute -top-3 left-6 rounded-full bg-[#826DF8] px-4 py-1.5 text-xs font-semibold text-white shadow-sm">
                          Paket Saat Ini
                        </span>
                      )}

                      <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-5 pt-2">
                        <div>
                          <h3 className="text-xl font-bold">{plan.name}</h3>
                          <p className="mt-2 text-sm text-gray-500">
                            {plan.duration_label}
                          </p>
                        </div>

                        <div className="shrink-0 text-right">
                          {plan.old_price > plan.price && (
                            <p className="text-xs text-gray-400 line-through">
                              {formatRupiah(plan.old_price)}
                            </p>
                          )}
                          <p className="text-2xl font-bold tracking-tight text-[#7358EB] sm:text-3xl">
                            {formatRupiah(plan.price)}
                          </p>
                          <p className="text-xs text-gray-500">
                            {plan.period_label}
                          </p>
                        </div>
                      </div>

                      <ul className="flex-1 space-y-4 py-6">
                        {plan.features.map((feature) => (
                          <li
                            key={feature}
                            className="flex items-start gap-3 text-sm leading-5 text-gray-600"
                          >
                            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-violet-100 text-[#826DF8]">
                              <Check size={13} strokeWidth={3} />
                            </span>
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>

                      <button
                        type="button"
                        disabled={isCurrentPlan}
                        onClick={() => setShowPaymentModal(true)}
                        className={`mt-auto flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition ${
                          isCurrentPlan
                            ? "cursor-default bg-violet-50 text-[#826DF8]"
                            : "bg-[#826DF8] text-white hover:bg-[#7058E8]"
                        }`}
                      >
                        {isCurrentPlan ? (
                          <>
                            <CheckCircle2 size={17} />
                            Paket Sedang Digunakan
                          </>
                        ) : (
                          <>
                            Pilih Paket {plan.name}
                            <ArrowRight size={17} />
                          </>
                        )}
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>

            {/* Transaction history */}
            <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
              <div className="flex flex-col gap-3 border-b border-gray-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-[#826DF8]">
                    <History size={21} />
                  </div>

                  <div>
                    <h2 className="text-lg font-bold">Riwayat Transaksi</h2>
                    <p className="text-xs text-gray-500">
                      Catatan pembayaran langgananmu
                    </p>
                  </div>
                </div>
              </div>

              {/* Responsive transaction list */}
              <div className="divide-y divide-gray-100 md:hidden">
                {transactions.map((transaction) => {
                  const isPending =
                    transaction.status.toUpperCase() === "PENDING";
                  const expired = isPending && isOrderExpired(transaction.date);
                  const badge = getStatusBadge(
                    expired ? "EXPIRED" : transaction.status,
                  );
                  const canResume =
                    isPending && !expired && Boolean(transaction.payment_url);
                  return (
                    <div
                      key={transaction.id}
                      onClick={() => resumePayment(transaction)}
                      className={`space-y-3 p-5 ${
                        canResume
                          ? "cursor-pointer transition hover:bg-amber-50/60"
                          : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold text-gray-900">
                            {transaction.plan_name}
                          </p>
                          <p className="mt-1 text-xs text-gray-500">
                            {formatDateTime(transaction.date)}
                          </p>
                        </div>

                        <span className="shrink-0 font-semibold text-gray-900">
                          {formatRupiah(transaction.amount)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-gray-400">
                          {transaction.id}
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${badge.className}`}
                          >
                            <CheckCircle2 size={14} />
                            {badge.label}
                          </span>
                          {canResume && (
                            <span className="rounded-md bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white">
                              Lanjut Bayar
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50/80 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-6 py-4">Tanggal</th>
                      <th className="px-6 py-4">Paket</th>
                      <th className="px-6 py-4">Jumlah</th>
                      <th className="px-6 py-4">Status</th>
                      <th className="px-6 py-4">ID Transaksi</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-gray-100">
                    {transactions.map((transaction) => {
                      const isPending =
                        transaction.status.toUpperCase() === "PENDING";
                      const expired =
                        isPending && isOrderExpired(transaction.date);
                      const badge = getStatusBadge(
                        expired ? "EXPIRED" : transaction.status,
                      );
                      const canResume =
                        isPending &&
                        !expired &&
                        Boolean(transaction.payment_url);
                      return (
                        <tr
                          key={transaction.id}
                          onClick={() => {
                            if (canResume && transaction.payment_url) {
                              window.location.href = transaction.payment_url;
                            }
                          }}
                          className={`transition ${
                            canResume
                              ? "cursor-pointer hover:bg-amber-50/60"
                              : "hover:bg-gray-50/70"
                          }`}
                        >
                          <td className="whitespace-nowrap px-6 py-4 text-gray-600">
                            {formatDateTime(transaction.date)}
                          </td>
                          <td className="px-6 py-4 font-medium text-gray-800">
                            {transaction.plan_name}
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 font-semibold text-gray-900">
                            {formatRupiah(transaction.amount)}
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${badge.className}`}
                              >
                                <CheckCircle2 size={14} />
                                {badge.label}
                              </span>
                              {canResume && (
                                <span className="rounded-md bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white">
                                  Lanjut Bayar
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-xs text-gray-400">
                            {transaction.id}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {transactions.length === 0 && (
                <div className="px-6 py-12 text-center">
                  <XCircle className="mx-auto mb-3 text-gray-300" size={32} />
                  <p className="font-medium text-gray-700">
                    Belum ada riwayat transaksi
                  </p>
                  <p className="mt-1 text-sm text-gray-500">
                    Transaksi langgananmu akan muncul di sini.
                  </p>
                </div>
              )}
            </section>
          </>
        )}

        <p className="pb-4 text-center text-xs leading-5 text-gray-400">
          Butuh bantuan terkait langganan? Hubungi tim dukungan Rapi Studio.
        </p>
      </div>

      <UpgradePaymentModal
        isOpen={showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        currentPlan={modalCurrentPlan}
        onUpdatePayment={(plan: "1month" | "3month") => {
          console.log("Selected subscription plan:", plan);
        }}
      />
    </main>
  );
}
