"use client";
/** Chuông thông báo: tự cập nhật mỗi phút; có thể bật thông báo của trình duyệt khi đang mở ứng dụng. */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { cn } from "@/lib/format";
import { markReadAction } from "@/server/actions/scheduling";
import type { NotificationFeed } from "@/server/services/scheduling/notifications";

const POLL_MS = 60_000;
const noop = () => () => {};

export function NotificationBell({ initial }: { initial: NotificationFeed }) {
  const [polled, setPolled] = useState<{ base: NotificationFeed; feed: NotificationFeed } | null>(null);
  // Trang vừa tải lại thì dữ liệu từ máy chủ mới hơn bản thăm dò cũ.
  const feed = polled && polled.base === initial ? polled.feed : initial;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    const ids = feed.items.filter((n) => !n.read).map((n) => n.id);
    // Lần đầu chỉ ghi nhớ, không bật lên hàng loạt.
    if (seen.current && "Notification" in window && Notification.permission === "granted") {
      for (const n of feed.items) if (!n.read && !seen.current.has(n.id)) new Notification(n.title, { body: n.body, tag: n.id });
    }
    seen.current = new Set([...(seen.current ?? []), ...ids]);
  }, [feed]);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/thong-bao", { cache: "no-store" });
        if (res.ok) setPolled({ base: initial, feed: await res.json() });
      } catch {
        /* mất mạng tạm thời – lần sau thử lại */
      }
    };
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [initial]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={feed.unread ? `Thông báo, ${feed.unread} chưa đọc` : "Thông báo"} title="Thông báo" className="relative rounded-xl border border-border p-2 hover:bg-surface-2">
        <Bell className="size-4" aria-hidden />
        {feed.unread > 0 && <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-bold text-white">{feed.unread > 9 ? "9+" : feed.unread}</span>}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 z-40 rounded-2xl border border-border bg-surface shadow-card sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <p className="font-display font-semibold">Thông báo</p>
            {feed.unread > 0 && <button type="button" onClick={() => void markReadAction({})} className="text-xs font-semibold text-primary hover:underline">Đánh dấu đã đọc</button>}
          </div>
          {feed.items.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted">Chưa có thông báo</p> : (
            <ul className="max-h-96 divide-y divide-border overflow-auto">
              {feed.items.map((n) => (
                <li key={n.id}>
                  <Link href={n.href} onClick={() => { setOpen(false); if (!n.read) void markReadAction({ id: n.id }); }} className={cn("flex gap-3 px-4 py-3 text-sm hover:bg-surface-2/60", !n.read && "bg-primary/5")}>
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-border" : n.kind === "REMINDER" ? "bg-gold" : "bg-primary")} aria-hidden />
                    <span className="min-w-0">
                      <span className="font-medium">{n.title}</span>
                      <span className="block text-muted">{n.body}</span>
                      <span className="block text-xs text-muted">{new Date(n.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" })}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <BrowserPermission />
        </div>
      )}
    </div>
  );
}

function BrowserPermission() {
  const initial = useSyncExternalStore(noop, () => ("Notification" in window ? Notification.permission : "denied"), () => "denied");
  const [asked, setAsked] = useState<string | null>(null);
  const permission = asked ?? initial;
  if (permission !== "default") return null;
  return (
    <div className="border-t border-border px-4 py-3 text-xs">
      <button type="button" onClick={async () => setAsked(await Notification.requestPermission())} className="font-semibold text-primary hover:underline">Bật thông báo trên máy này</button>
      <p className="text-muted">Hiện thông báo khi ứng dụng đang mở, kể cả lúc bạn ở cửa sổ khác.</p>
    </div>
  );
}
