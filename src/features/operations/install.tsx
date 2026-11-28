"use client";

import { useEffect } from "react";

export function Install() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => {
        // The application still works when a browser blocks worker registration.
      });
    }
  }, []);
  return null;
}
