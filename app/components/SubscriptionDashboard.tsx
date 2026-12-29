"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
  DollarSign,
  History,
  Layers3,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Tag,
  TicketPercent,
  Trash2,
  X,
  Zap,
} from "lucide-react";

type Plan = {
  id: string;
  name: string;
  description: string;
  price: number;
  duration: string;
  duration_days?: number;
  status: "Active" | "Inactive";
  subscribers: number;
};

type Coupon = {
  id: string;
  code: string;
  type: "Percentage" | "Fixed";
  value: number;
  plan: string;
  plan_id?: string | null;
  usage: number;
  limit: number;
  expires: string;
  status: "Active" | "Inactive";
};

type Log = {
  id: string;
  action: string;
  detail: string;
  category: string;
  date: string;
  user: string;
};

const currency = (value: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100";

const buttonPrimary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50";

export default function SubscriptionDashboard() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"Plans" | "Coupons" | "History">("Plans");
  const [search, setSearch] = useState("");
  const [historyFilter, setHistoryFilter] = useState("All");
  const [modal, setModal] = useState<"plan" | "coupon" | null>(null);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);
  const [planForm, setPlanForm] = useState({
    name: "",
    description: "",
    price: "25000",
    duration: "30 days",
  });
  const [couponForm, setCouponForm] = useState({
    code: "",
    type: "Percentage" as "Percentage" | "Fixed",
    value: "10",
    plan: "All plans",
    limit: "100",
    expires: "2027-03-31",
  });

  const fetchDashboard = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch("/api/admin/subscription-dashboard", {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load dashboard data");
      }
      setPlans(json.plans ?? []);
      setCoupons(json.coupons ?? []);
      setLogs(json.logs ?? []);
    } catch (err) {
      console.error("[SubscriptionDashboard] fetch error:", err);
      setError(err instanceof Error ? err.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const totalSubscribers = plans.reduce(
    (sum, plan) => sum + plan.subscribers,
    0,
  );

  const monthlyRevenue = plans
    .filter((plan) => plan.status === "Active")
    .reduce((sum, plan) => sum + plan.price * plan.subscribers, 0);

  const activeCoupons = coupons.filter(
    (coupon) => coupon.status === "Active",
  ).length;

  const filteredPlans = useMemo(
    () =>
      plans.filter((plan) =>
        `${plan.name} ${plan.description}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [plans, search],
  );

  const filteredCoupons = useMemo(
    () =>
      coupons.filter((coupon) =>
        `${coupon.code} ${coupon.plan}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [coupons, search],
  );

  const filteredLogs = logs.filter(
    (log) =>
      (historyFilter === "All" || log.category === historyFilter) &&
      `${log.action} ${log.detail} ${log.user}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );

  function addLog(action: string, detail: string, category: string) {
    setLogs((previous) => [
      {
        id: String(Date.now()),
        action,
        detail,
        category,
        date: new Date()
          .toLocaleString("sv-SE", {
            hour12: false,
          })
          .slice(0, 16),
        user: "Admin",
      },
      ...previous,
    ]);
  }

  function openNewPlan() {
    setEditingPlan(null);
    setPlanForm({
      name: "",
      description: "",
      price: "25000",
      duration: "30 days",
    });
    setModal("plan");
  }

  function openEditPlan(plan: Plan) {
    setEditingPlan(plan);
    setPlanForm({
      name: plan.name,
      description: plan.description,
      price: String(plan.price),
      duration: plan.duration,
    });
    setModal("plan");
  }

  async function savePlan(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const name = planForm.name.trim();
    const price = Number(planForm.price);

    if (!name || !Number.isFinite(price) || price < 0) return;

    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        editingPlan ? `/api/admin/plans/${editingPlan.id}` : "/api/admin/plans",
        {
          method: editingPlan ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            description: planForm.description,
            price,
            duration: planForm.duration,
          }),
        },
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to save plan");
      setModal(null);
      await fetchDashboard();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to save plan");
    } finally {
      setSaving(false);
    }
  }

  function openNewCoupon() {
    setEditingCoupon(null);
    setCouponForm({
      code: "",
      type: "Percentage",
      value: "10",
      plan: "All plans",
      limit: "100",
      expires: "2027-03-31",
    });
    setModal("coupon");
  }

  function openEditCoupon(coupon: Coupon) {
    setEditingCoupon(coupon);
    setCouponForm({
      code: coupon.code,
      type: coupon.type,
      value: String(coupon.value),
      plan: coupon.plan,
      limit: String(coupon.limit),
      expires: coupon.expires,
    });
    setModal("coupon");
  }

  async function saveCoupon(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const code = couponForm.code.trim().toUpperCase();
    const value = Number(couponForm.value);
    const limit = Number(couponForm.limit);

    if (
      !code ||
      !Number.isFinite(value) ||
      value <= 0 ||
      !Number.isFinite(limit) ||
      limit < 1 ||
      (couponForm.type === "Percentage" && value > 100)
    ) {
      return;
    }

    const matchedPlan =
      couponForm.plan === "All plans"
        ? null
        : plans.find((p) => p.name === couponForm.plan)?.id ?? null;

    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        editingCoupon
          ? `/api/admin/coupons/${editingCoupon.id}`
          : "/api/admin/coupons",
        {
          method: editingCoupon ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code,
            type: couponForm.type.toLowerCase(),
            value,
            plan_id: matchedPlan,
            limit,
            expires: couponForm.expires || null,
          }),
        },
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to save coupon");
      setModal(null);
      await fetchDashboard();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to save coupon");
    } finally {
      setSaving(false);
    }
  }

  async function togglePlan(plan: Plan) {
    const status = plan.status === "Active" ? "Inactive" : "Active";
    try {
      const res = await fetch(`/api/admin/plans/${plan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to update plan");
      await fetchDashboard();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update plan");
    }
  }

  async function toggleCoupon(coupon: Coupon) {
    const status = coupon.status === "Active" ? "Inactive" : "Active";
    try {
      const res = await fetch(`/api/admin/coupons/${coupon.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to update coupon");
      await fetchDashboard();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update coupon");
    }
  }

  async function deletePlan(plan: Plan) {
    if (!window.confirm(`Delete ${plan.name} subscription plan?`)) return;
    try {
      const res = await fetch(`/api/admin/plans/${plan.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to delete plan");
      await fetchDashboard();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete plan");
    }
  }

  async function deleteCoupon(coupon: Coupon) {
    if (!window.confirm(`Delete coupon ${coupon.code}?`)) return;
    try {
      const res = await fetch(`/api/admin/coupons/${coupon.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to delete coupon");
      await fetchDashboard();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete coupon");
    }
  }

  return (
    <div className="min-h-screen bg-slate-50/70">
      <div className="mx-auto max-w-7xl space-y-7 p-4 sm:p-6 lg:p-8">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm text-slate-500">
              <span>Dashboard</span>
              <span>/</span>
              <span className="text-indigo-600">Subscriptions</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Subscription Management
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Manage plans, pricing, coupons, and monitor every change.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={openNewCoupon}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              <TicketPercent className="h-4 w-4" />
              Create coupon
            </button>
            <button onClick={openNewPlan} className={buttonPrimary}>
              <Plus className="h-4 w-4" />
              Add subscription
            </button>
          </div>
        </div>

        {/* Overview */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            title="Total subscribers"
            value={totalSubscribers.toLocaleString("id-ID")}
            note="Across all subscription plans"
            icon={<Layers3 className="h-5 w-5" />}
            color="indigo"
          />
          <MetricCard
            title="Estimated monthly revenue"
            value={currency(monthlyRevenue)}
            note="Based on current plan prices"
            icon={<DollarSign className="h-5 w-5" />}
            color="emerald"
          />
          <MetricCard
            title="Active subscription plans"
            value={plans.filter((p) => p.status === "Active").length.toString()}
            note={`${plans.length} plans configured`}
            icon={<Zap className="h-5 w-5" />}
            color="blue"
          />
          <MetricCard
            title="Active coupon codes"
            value={activeCoupons.toString()}
            note={`${coupons.reduce((sum, c) => sum + c.usage, 0)} total redemptions`}
            icon={<TicketPercent className="h-5 w-5" />}
            color="amber"
          />
        </div>

        {/* Monitoring banner */}
        <div className="flex flex-col gap-3 rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-white p-2 text-indigo-600 shadow-sm">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold text-slate-900">
                Subscription change monitoring
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Review pricing updates, new plans, and coupon activity in one
                place.
              </p>
            </div>
          </div>
          <button
            onClick={() => setTab("History")}
            className="shrink-0 self-start rounded-lg border border-indigo-200 bg-white px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 sm:self-center"
          >
            View change history
          </button>
        </div>

        {/* Main panel */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex gap-1 overflow-x-auto">
              {(["Plans", "Coupons", "History"] as const).map((item) => (
                <button
                  key={item}
                  onClick={() => {
                    setTab(item);
                    setSearch("");
                  }}
                  className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition ${
                    tab === item
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                  }`}
                >
                  {item === "Plans"
                    ? "Subscription plans"
                    : item === "Coupons"
                      ? "Coupon codes"
                      : "Change history"}
                  {item === "History" && (
                    <span className="ml-2 rounded-full bg-slate-200 px-1.5 py-0.5 text-xs text-slate-600">
                      {logs.length}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              {tab === "History" && (
                <div className="relative">
                  <select
                    value={historyFilter}
                    onChange={(e) => setHistoryFilter(e.target.value)}
                    className={`${inputClass} min-w-32 appearance-none pr-8`}
                  >
                    <option>All</option>
                    <option>Plan</option>
                    <option>Price</option>
                    <option>Coupon</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-400" />
                </div>
              )}
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    tab === "Plans"
                      ? "Search plans..."
                      : tab === "Coupons"
                        ? "Search coupon codes..."
                        : "Search activity..."
                  }
                  className={`${inputClass} pl-9 sm:w-64`}
                />
              </div>
            </div>
          </div>

          {/* Subscription plans */}
          {tab === "Plans" && (
            <>
              <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2 xl:grid-cols-3">
                {filteredPlans.map((plan) => (
                  <div
                    key={plan.id}
                    className="flex flex-col rounded-xl border border-slate-200 p-5 transition hover:border-indigo-200 hover:shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="rounded-xl bg-indigo-50 p-3 text-indigo-600">
                          <Layers3 className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-semibold text-slate-900">
                            {plan.name}
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {plan.duration} billing period
                          </p>
                        </div>
                      </div>
                      <StatusBadge status={plan.status} />
                    </div>

                    <p className="mt-5 min-h-10 text-sm leading-5 text-slate-500">
                      {plan.description || "No description provided."}
                    </p>

                    <div className="mt-4 border-t border-slate-100 pt-4">
                      <p className="text-xs font-medium text-slate-500">
                        Subscription price
                      </p>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className="text-2xl font-bold tracking-tight text-slate-900">
                          {currency(plan.price)}
                        </span>
                        <span className="text-xs text-slate-400">
                          / {plan.duration}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between rounded-lg bg-slate-50 p-3">
                      <span className="text-sm text-slate-500">
                        Subscribers
                      </span>
                      <span className="font-semibold text-slate-900">
                        {plan.subscribers.toLocaleString("id-ID")}
                      </span>
                    </div>

                    <div className="mt-4 flex gap-2">
                      <button
                        onClick={() => openEditPlan(plan)}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit plan
                      </button>
                      <button
                        onClick={() => togglePlan(plan)}
                        className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                          plan.status === "Active"
                            ? "border-amber-200 text-amber-700 hover:bg-amber-50"
                            : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                        }`}
                      >
                        {plan.status === "Active" ? "Disable" : "Enable"}
                      </button>
                      <button
                        onClick={() => deletePlan(plan)}
                        title="Delete plan"
                        className="rounded-lg border border-slate-200 p-2 text-slate-400 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}

                <button
                  onClick={openNewPlan}
                  className="flex min-h-64 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 p-6 text-center transition hover:border-indigo-400 hover:bg-indigo-50/30"
                >
                  <div className="rounded-full bg-indigo-50 p-3 text-indigo-600">
                    <Plus className="h-5 w-5" />
                  </div>
                  <p className="mt-3 font-semibold text-slate-800">
                    Add a new subscription
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Configure a new plan and its price
                  </p>
                </button>
              </div>
              <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-3 text-xs text-slate-500">
                Showing {filteredPlans.length} of {plans.length} subscription
                plans
              </div>
            </>
          )}

          {/* Coupon codes */}
          {tab === "Coupons" && (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80">
                      <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Coupon
                      </th>
                      <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Discount
                      </th>
                      <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Applies to
                      </th>
                      <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Usage
                      </th>
                      <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Expiration
                      </th>
                      <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Status
                      </th>
                      <th className="px-5 py-3.5 text-right text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCoupons.map((coupon) => {
                      const usagePercent =
                        coupon.limit > 0
                          ? Math.min(100, (coupon.usage / coupon.limit) * 100)
                          : 0;

                      return (
                        <tr
                          key={coupon.id}
                          className="transition hover:bg-slate-50/70"
                        >
                          <td className="px-5 py-4">
                            <div className="flex items-center gap-3">
                              <div className="rounded-lg bg-amber-50 p-2.5 text-amber-600">
                                <Tag className="h-4 w-4" />
                              </div>
                              <div>
                                <p className="font-semibold text-slate-900">
                                  {coupon.code}
                                </p>
                                <p className="mt-1 text-xs text-slate-400">
                                  Coupon ID #{coupon.id}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-4">
                            <span className="font-semibold text-slate-900">
                              {coupon.type === "Percentage"
                                ? `${coupon.value}%`
                                : currency(coupon.value)}
                            </span>
                            <p className="mt-1 text-xs text-slate-400">
                              {coupon.type} discount
                            </p>
                          </td>
                          <td className="px-5 py-4 text-sm text-slate-600">
                            {coupon.plan}
                          </td>
                          <td className="px-5 py-4">
                            <div className="flex items-center justify-between gap-4 text-sm">
                              <span className="text-slate-700">
                                {coupon.usage}/{coupon.limit}
                              </span>
                              <span className="text-xs text-slate-400">
                                {Math.round(usagePercent)}%
                              </span>
                            </div>
                            <div className="mt-2 h-1.5 w-28 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-indigo-500"
                                style={{ width: `${usagePercent}%` }}
                              />
                            </div>
                          </td>
                          <td className="px-5 py-4 text-sm text-slate-500">
                            <span className="inline-flex items-center gap-1.5">
                              <CalendarDays className="h-3.5 w-3.5" />
                              {coupon.expires}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            <StatusBadge status={coupon.status} />
                          </td>
                          <td className="px-5 py-4">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => openEditCoupon(coupon)}
                                title="Edit coupon"
                                className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-indigo-600"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => toggleCoupon(coupon)}
                                className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                              >
                                {coupon.status === "Active"
                                  ? "Disable"
                                  : "Enable"}
                              </button>
                              <button
                                onClick={() => deleteCoupon(coupon)}
                                title="Delete coupon"
                                className="rounded-lg border border-slate-200 p-2 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredCoupons.length === 0 && (
                      <EmptyRow colSpan={7} text="No coupon codes found." />
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-3 sm:flex-row sm:items-center">
                <p className="text-xs text-slate-500">
                  Showing {filteredCoupons.length} of {coupons.length} coupon
                  codes
                </p>
                <button onClick={openNewCoupon} className={buttonPrimary}>
                  <Plus className="h-4 w-4" />
                  Create coupon code
                </button>
              </div>
            </>
          )}

          {/* Change history */}
          {tab === "History" && (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80">
                      <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Activity
                      </th>
                      <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Category
                      </th>
                      <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Performed by
                      </th>
                      <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Date & time
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLogs.map((log) => (
                      <tr
                        key={log.id}
                        className="transition hover:bg-slate-50/70"
                      >
                        <td className="px-5 py-4">
                          <div className="flex items-start gap-3">
                            <div
                              className={`mt-0.5 rounded-lg p-2 ${
                                log.category === "Price"
                                  ? "bg-blue-50 text-blue-600"
                                  : log.category === "Coupon"
                                    ? "bg-amber-50 text-amber-600"
                                    : "bg-indigo-50 text-indigo-600"
                              }`}
                            >
                              {log.category === "Coupon" ? (
                                <TicketPercent className="h-4 w-4" />
                              ) : log.category === "Price" ? (
                                <DollarSign className="h-4 w-4" />
                              ) : (
                                <Layers3 className="h-4 w-4" />
                              )}
                            </div>
                            <div>
                              <p className="font-medium text-slate-900">
                                {log.action}
                              </p>
                              <p className="mt-1 text-sm text-slate-500">
                                {log.detail}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                            {log.category}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-sm text-slate-600">
                          {log.user}
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2 text-sm text-slate-600">
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            {log.date}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredLogs.length === 0 && (
                      <EmptyRow
                        colSpan={4}
                        text="No matching activity found."
                      />
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3 text-xs text-slate-500">
                <History className="h-4 w-4" />
                Activity shown here is local demo history and resets on refresh.
              </div>
            </>
          )}
        </div>

        {/* Pricing summary */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-semibold text-slate-900">
                  Subscription pricing overview
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Compare the current prices of active plans.
                </p>
              </div>
              <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
                <DollarSign className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-5 space-y-4">
              {plans
                .filter((plan) => plan.status === "Active")
                .map((plan) => {
                  const maxPrice = Math.max(
                    1,
                    ...plans.map((item) => item.price),
                  );

                  return (
                    <div key={plan.id}>
                      <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                        <span className="font-medium text-slate-700">
                          {plan.name}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {currency(plan.price)}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-indigo-500 transition-all"
                          style={{
                            width: `${(plan.price / maxPrice) * 100}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              {plans.every((plan) => plan.status !== "Active") && (
                <p className="text-sm text-slate-500">
                  No active subscription plans.
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-semibold text-slate-900">Recent changes</h3>
                <p className="mt-1 text-sm text-slate-500">
                  The latest subscription management activities.
                </p>
              </div>
              <button
                onClick={() => setTab("History")}
                className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
              >
                View all
              </button>
            </div>

            <div className="mt-5 space-y-4">
              {logs.slice(0, 3).map((log, index) => (
                <div key={log.id} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span
                      className={`mt-1.5 h-2.5 w-2.5 rounded-full ${
                        index === 0 ? "bg-indigo-500" : "bg-slate-300"
                      }`}
                    />
                    {index < Math.min(logs.length, 3) - 1 && (
                      <span className="mt-1 w-px flex-1 bg-slate-200" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 pb-3">
                    <p className="text-sm font-medium text-slate-800">
                      {log.action}
                    </p>
                    <p className="mt-1 text-sm text-slate-500">{log.detail}</p>
                    <p className="mt-1.5 text-xs text-slate-400">{log.date}</p>
                  </div>
                </div>
              ))}
              {logs.length === 0 && (
                <p className="text-sm text-slate-500">
                  No changes recorded yet.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-400">
          <p>Subscription Management</p>
          <p>UI preview · Local demo data</p>
        </div>
      </div>

      {/* Create / edit modal */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4 backdrop-blur-[2px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setModal(null);
          }}
        >
          <div className="my-auto w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 sm:px-6">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {modal === "plan"
                    ? editingPlan
                      ? "Edit subscription plan"
                      : "Add subscription plan"
                    : editingCoupon
                      ? "Edit coupon code"
                      : "Create coupon code"}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {modal === "plan"
                    ? "Configure your subscription details and pricing."
                    : "Set up a discount and define its usage rules."}
                </p>
              </div>
              <button
                onClick={() => setModal(null)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modal === "plan" ? (
              <form onSubmit={savePlan} className="space-y-4 p-5 sm:p-6">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Plan name
                  </label>
                  <input
                    required
                    maxLength={50}
                    value={planForm.name}
                    onChange={(e) =>
                      setPlanForm({ ...planForm, name: e.target.value })
                    }
                    placeholder="e.g. Business"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    maxLength={200}
                    value={planForm.description}
                    onChange={(e) =>
                      setPlanForm({
                        ...planForm,
                        description: e.target.value,
                      })
                    }
                    placeholder="Describe what's included in this plan"
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Price (IDR)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-sm text-slate-400">
                        Rp
                      </span>
                      <input
                        required
                        type="number"
                        min="0"
                        step="1000"
                        value={planForm.price}
                        onChange={(e) =>
                          setPlanForm({
                            ...planForm,
                            price: e.target.value,
                          })
                        }
                        className={`${inputClass} pl-10`}
                      />
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400">
                      Preview: {currency(Number(planForm.price) || 0)}
                    </p>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Billing period
                    </label>
                    <select
                      value={planForm.duration}
                      onChange={(e) =>
                        setPlanForm({
                          ...planForm,
                          duration: e.target.value,
                        })
                      }
                      className={inputClass}
                    >
                      <option>7 days</option>
                      <option>30 days</option>
                      <option>90 days</option>
                      <option>180 days</option>
                      <option>365 days</option>
                    </select>
                  </div>
                </div>

                <div className="flex gap-3 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="flex-1 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button type="submit" className={`${buttonPrimary} flex-1`}>
                    <Check className="h-4 w-4" />
                    {editingPlan ? "Save changes" : "Create plan"}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={saveCoupon} className="space-y-4 p-5 sm:p-6">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Coupon code
                  </label>
                  <input
                    required
                    maxLength={30}
                    value={couponForm.code}
                    onChange={(e) =>
                      setCouponForm({
                        ...couponForm,
                        code: e.target.value.toUpperCase().replace(/\s/g, ""),
                      })
                    }
                    placeholder="e.g. RAMADAN20"
                    className={`${inputClass} font-mono uppercase`}
                  />
                  <p className="mt-1.5 text-xs text-slate-400">
                    Customers will enter this code at checkout.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Discount type
                    </label>
                    <select
                      value={couponForm.type}
                      onChange={(e) =>
                        setCouponForm({
                          ...couponForm,
                          type: e.target.value as "Percentage" | "Fixed",
                        })
                      }
                      className={inputClass}
                    >
                      <option value="Percentage">Percentage (%)</option>
                      <option value="Fixed">Fixed amount (IDR)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Discount value
                    </label>
                    <input
                      required
                      type="number"
                      min="1"
                      max={couponForm.type === "Percentage" ? 100 : undefined}
                      step="1"
                      value={couponForm.value}
                      onChange={(e) =>
                        setCouponForm({
                          ...couponForm,
                          value: e.target.value,
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Applicable subscription
                  </label>
                  <select
                    value={couponForm.plan}
                    onChange={(e) =>
                      setCouponForm({ ...couponForm, plan: e.target.value })
                    }
                    className={inputClass}
                  >
                    <option>All plans</option>
                    {plans.map((plan) => (
                      <option key={plan.id} value={plan.name}>
                        {plan.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Maximum redemptions
                    </label>
                    <input
                      required
                      type="number"
                      min="1"
                      step="1"
                      value={couponForm.limit}
                      onChange={(e) =>
                        setCouponForm({
                          ...couponForm,
                          limit: e.target.value,
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Expiration date
                    </label>
                    <input
                      required
                      type="date"
                      value={couponForm.expires}
                      onChange={(e) =>
                        setCouponForm({
                          ...couponForm,
                          expires: e.target.value,
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-amber-100 bg-amber-50/70 p-3">
                  <p className="text-sm font-medium text-slate-800">
                    Discount preview
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {couponForm.type === "Percentage"
                      ? `${Number(couponForm.value) || 0}% off`
                      : `${currency(Number(couponForm.value) || 0)} off`}
                    {" · "}
                    {couponForm.plan}
                    {" · "}
                    Up to {Number(couponForm.limit) || 0} redemptions
                  </p>
                </div>

                <div className="flex gap-3 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="flex-1 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button type="submit" className={`${buttonPrimary} flex-1`}>
                    <Check className="h-4 w-4" />
                    {editingCoupon ? "Save changes" : "Create coupon"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({
  title,
  value,
  note,
  icon,
  color,
}: {
  title: string;
  value: string;
  note: string;
  icon: React.ReactNode;
  color: "indigo" | "emerald" | "blue" | "amber";
}) {
  const colors = {
    indigo: "bg-indigo-50 text-indigo-600",
    emerald: "bg-emerald-50 text-emerald-600",
    blue: "bg-blue-50 text-blue-600",
    amber: "bg-amber-50 text-amber-600",
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-500">{title}</p>
          <p className="mt-3 break-words text-2xl font-bold tracking-tight text-slate-900">
            {value}
          </p>
        </div>
        <div className={`shrink-0 rounded-xl p-3 ${colors[color]}`}>{icon}</div>
      </div>
      <p className="mt-3 text-xs text-slate-400">{note}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: "Active" | "Inactive" }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${
        status === "Active"
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : "border-slate-200 bg-slate-100 text-slate-500"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === "Active" ? "bg-emerald-500" : "bg-slate-400"
        }`}
      />
      {status}
    </span>
  );
}

function EmptyRow({ colSpan, text }: { colSpan: number; text: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-5 py-14 text-center">
        <div className="mx-auto flex max-w-sm flex-col items-center">
          <div className="rounded-full bg-slate-100 p-3 text-slate-400">
            <Search className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-medium text-slate-700">{text}</p>
          <p className="mt-1 text-sm text-slate-400">
            Try changing your search or filters.
          </p>
        </div>
      </td>
    </tr>
  );
}
