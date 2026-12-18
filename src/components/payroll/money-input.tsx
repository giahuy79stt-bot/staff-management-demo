"use client";
import { useState } from "react";
import { inputClass } from "@/components/scheduling/ui";

/** Ô nhập tiền: hiện dấu chấm phân cách hàng nghìn. */
export function MoneyInput({ label, value, onChange, required, hint }: { label: string; value: number | undefined; onChange: (n: number | undefined) => void; required?: boolean; hint?: string }) {
  return (
    <label className="grid content-start gap-1">{label}
      <input inputMode="numeric" required={required} value={value ? value.toLocaleString("vi-VN") : ""} onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "").slice(0, 10)) || undefined)} className={inputClass} />
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}
export function useMoney(initial?: number) { return useState<number | undefined>(initial); }
