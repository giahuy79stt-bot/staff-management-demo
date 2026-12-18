"use client";
/** Hiện mã kích hoạt đúng một lần cho người cấp. Máy chủ chỉ giữ mã băm nên không xem lại được. */
import { useRef, useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { IssuedCode } from "@/server/services/accounts";

const until = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
const message = (c: IssuedCode) => `${c.name}\nMở trang: ${location.origin}/kich-hoat?tk=${encodeURIComponent(c.username)}\nTên đăng nhập: ${c.username}\nMã: ${c.code} (dùng một lần, đến ${until(c.expiresAt)})`;

export function IssuedCodes({ codes }: { codes: IssuedCode[] }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState("");
  if (!codes.length) return null;
  const copy = async () => {
    const text = codes.map(message).join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied("Đã sao chép. Dán vào tin nhắn riêng cho từng người.");
    } catch {
      // Trình duyệt chặn sao chép khi chạy trong mạng Wi-Fi không có HTTPS: hiện sẵn nội dung để giữ và chép.
      setCopied("Trình duyệt không cho sao chép tự động. Hãy chép nội dung trong khung dưới.");
      if (box.current) { box.current.hidden = false; box.current.value = text; box.current.focus(); box.current.select(); }
    }
  };
  return (
    <section className="grid gap-3 rounded-xl border-2 border-primary p-4" aria-label="Mã vừa cấp">
      <p className="font-semibold">Mã chỉ hiện lần này. Hãy đưa tận tay hoặc nhắn riêng cho đúng người.</p>
      <ul className="grid max-h-80 gap-2 overflow-y-auto">
        {codes.map((c) => (
          <li key={c.accountId} className="flex flex-wrap items-center justify-between gap-x-4 rounded-lg bg-surface-2 px-3 py-2">
            <span><b className="block text-base">{c.name}</b><span className="text-sm text-muted">{c.username}, đến {until(c.expiresAt)}</span></span>
            <b className="font-display text-2xl tracking-widest">{c.code}</b>
          </li>
        ))}
      </ul>
      <Button type="button" variant="secondary" className="min-h-11 justify-self-start" onClick={copy}><Copy className="size-4" aria-hidden />Sao chép lời nhắn</Button>
      {copied && <p role="status" className="text-sm text-muted">{copied}</p>}
      <textarea ref={box} hidden readOnly rows={6} aria-label="Nội dung để sao chép" className="w-full rounded-lg border border-border bg-surface p-2 text-base" />
    </section>
  );
}
