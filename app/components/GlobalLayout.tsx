"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Sidebar from "./Sidebar";
import UpgradePaymentModal from "./reusable/modal/UpgradePaymentModal";
import { useAuthStore } from "../store/useAuthStore";

export default function GlobalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const user = useAuthStore((state) => state.user);
  const [isExpired, setIsExpired] = useState(false);

  const isExcluded = [
    "/",
    "/register",
    "/login",
    "/coloring",
    "/home",
    "/payment",
    "/mockup",
    "/wall-editor",
    "/privacy-policy",
    "/forgot-password",
    "/update-password",
  ].includes(pathname);

  const isSubscriptionPage = pathname === "/kelola-langganan";

  useEffect(() => {
    if (isExcluded || !user?.id) {
      setIsExpired(false);
      return;
    }

    let isMounted = true;

    const checkSubscription = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const merchantOrderId = params.get("merchantOrderId") || params.get("id");
        const resultCode = params.get("resultCode");
        const reference = params.get("reference") ?? "";

        if (merchantOrderId && resultCode) {
          await fetch(
            `/api/payment/status?id=${encodeURIComponent(merchantOrderId)}&resultCode=${encodeURIComponent(resultCode)}&reference=${encodeURIComponent(reference)}`,
            { cache: "no-store" },
          );
          window.history.replaceState({}, "", pathname);
        }

        const res = await fetch(
          `/api/subscription?userId=${encodeURIComponent(user.id)}`,
          { cache: "no-store" },
        );
        if (!res.ok) return;
        const data = await res.json();
        if (isMounted) {
          setIsExpired(!data.subscription?.is_active);
        }
      } catch {
        // Ignore transient network errors in global layout check
      }
    };

    checkSubscription();

    return () => {
      isMounted = false;
    };
  }, [isExcluded, pathname, user?.id]);

  if (isExcluded) {
    return <>{children}</>;
  }

  const blockAccess = isExpired && !isSubscriptionPage;

  return (
    <div className="min-h-screen bg-white flex flex-col md:flex-row font-mona-sans">
      <Sidebar />
      <div className="flex-1 bg-white h-screen overflow-y-auto pt-[60px] md:pt-0">
        {blockAccess ? null : children}
      </div>
      <UpgradePaymentModal
        isOpen={blockAccess}
        onClose={() => {}}
      />
    </div>
  );
}
