"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import { useAuthStore } from "../store/useAuthStore";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function InstallAppButton() {
  const user = useAuthStore((state) => state.user);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true;
    setIsStandalone(standalone);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const ua = window.navigator.userAgent.toLowerCase();
    const iosDevice = /iphone|ipad|ipod/.test(ua);
    setIsIos(iosDevice);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt,
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  if (!user?.id || isStandalone || dismissed || (!deferredPrompt && !isIos)) {
    return null;
  }

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setDeferredPrompt(null);
      }
      return;
    }

    if (isIos) {
      setShowIosGuide(true);
    }
  };

  return (
    <div className="fixed bottom-4 left-4 right-4 z-50 md:left-auto md:right-6 md:w-80">
      {showIosGuide ? (
        <div className="relative rounded-2xl border border-violet-200 bg-white p-4 shadow-xl">
          <button
            type="button"
            onClick={() => setShowIosGuide(false)}
            aria-label="Tutup panduan"
            className="absolute right-3 top-3 rounded-full p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
          >
            <X size={16} />
          </button>
          <p className="pr-6 text-sm font-semibold text-gray-900">
            Install Rapi Studio di iPhone / iPad
          </p>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs leading-5 text-gray-600">
            Ketuk ikon <Share size={14} className="inline text-[#826DF8]" />{" "}
            <strong>Share</strong> di browser, lalu pilih{" "}
            <strong>Add to Home Screen</strong>.
          </p>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-violet-200 bg-white p-3 shadow-xl">
          <button
            type="button"
            onClick={handleInstallClick}
            className="flex flex-1 items-center gap-3 text-left"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#826DF8] text-white">
              <Download size={18} />
            </span>
            <span>
              <span className="block text-sm font-semibold text-gray-900">
                Install Rapi Studio
              </span>
              <span className="block text-xs text-gray-500">
                Buka lebih cepat sebagai aplikasi
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Tutup"
            className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
