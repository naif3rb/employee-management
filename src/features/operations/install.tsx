"use client";

import { Download, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let wasInstalled = false;

function isInstalled() {
  return wasInstalled || (typeof window !== "undefined" && (
    window.matchMedia("(display-mode: standalone)").matches
    || ("standalone" in navigator && navigator.standalone === true)
  ));
}

function subscribeInstalled(onChange: () => void) {
  const media = window.matchMedia("(display-mode: standalone)");
  const notify = () => {
    wasInstalled = isInstalled();
    onChange();
  };
  media.addEventListener("change", notify);
  window.addEventListener("appinstalled", notify);
  return () => {
    media.removeEventListener("change", notify);
    window.removeEventListener("appinstalled", notify);
  };
}

export function Install() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const installed = useSyncExternalStore(subscribeInstalled, isInstalled, () => false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
    };
  }, []);

  if (installed) return null;

  async function install() {
    if (!prompt) {
      setShowHelp((current) => !current);
      return;
    }
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") wasInstalled = true;
    setPrompt(null);
  }

  return <aside className="pwa-install" aria-label="تثبيت تطبيق ميدان">
    {showHelp && <p className="pwa-install-help">من قائمة المتصفح اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</p>}
    <button type="button" className="pwa-install-button" onClick={install}>
      {showHelp ? <X size={17} /> : <Download size={17} />}
      {showHelp ? "إغلاق" : "تثبيت ميدان"}
    </button>
  </aside>;
}
