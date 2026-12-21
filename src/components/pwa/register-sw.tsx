"use client";
/** Đăng ký service worker (chỉ bản chạy thật) để ứng dụng cài được lên màn hình chính. Bản phát triển không đăng ký để tránh lưu code cũ. */
import { useEffect } from "react";

export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      /* Không đăng ký được (ví dụ trình duyệt chặn) thì web vẫn dùng bình thường. */
    });
  }, []);
  return null;
}
