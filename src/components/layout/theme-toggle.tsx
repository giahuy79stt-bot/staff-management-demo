"use client";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  function toggle() {
    const dark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", dark);
    try {
      localStorage.setItem("theme", dark ? "dark" : "light");
    } catch {
      /* trình duyệt chặn lưu trữ – bỏ qua */
    }
  }
  return (
    <button type="button" onClick={toggle} className="rounded-xl border border-border p-2 hover:bg-surface-2" aria-label="Chuyển giao diện sáng / tối" title="Sáng / Tối">
      <Sun className="hidden size-4 dark:block" aria-hidden />
      <Moon className="size-4 dark:hidden" aria-hidden />
    </button>
  );
}
