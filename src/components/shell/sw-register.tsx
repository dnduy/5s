"use client";
import { useEffect } from "react";

/** Đăng ký service worker tối thiểu (cache app shell, không cache dữ liệu chấm). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
