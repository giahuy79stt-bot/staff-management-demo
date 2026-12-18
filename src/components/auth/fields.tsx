"use client";
import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/format";

/** Chữ 16px để iPhone không tự phóng to trang khi bấm vào ô. */
export const bigInput = "w-full min-h-12 rounded-xl border border-border bg-surface px-4 text-base";

export function TextField({ label, hint, ...rest }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label className="grid gap-1.5 text-sm font-medium">{label}<input {...rest} className={cn(bigInput, rest.className)} />{hint && <span className="text-xs font-normal text-muted">{hint}</span>}</label>;
}

export function PasswordField({ label, hint, ...rest }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  const id = useId();
  return (
    <div className="grid gap-1.5 text-sm font-medium">
      <label htmlFor={id}>{label}</label>
      <span className="relative block">
        <input id={id} {...rest} type={show ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} className={cn(bigInput, "pr-13")} />
        <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"} aria-pressed={show} className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-xl text-muted hover:text-text">
          {show ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
        </button>
      </span>
      {hint && <span className="text-xs font-normal text-muted">{hint}</span>}
    </div>
  );
}
