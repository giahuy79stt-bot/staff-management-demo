"use client";
/** Thành phần dùng chung cho các màn hình Xếp ca. */
import { useEffect, useRef, useState, useTransition } from "react";
import { AlertTriangle, X } from "lucide-react";
import { cn } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/states";
import { SCHEDULE_STATUS_LABEL } from "@/domain/labels";
import type { ScheduleStatus } from "@/domain/scheduling/types";
import type { ActionResult } from "@/server/actions/scheduling";

export const inputClass = "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm";
export const NETWORK_ERROR = "Mất kết nối tới máy chủ, vui lòng thử lại.";

/** Gọi một thao tác máy chủ, giữ trạng thái đang chạy và thông báo kết quả. */
export function useAction() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const run = (work: () => Promise<ActionResult>, onOk?: () => void) =>
    start(async () => {
      setResult(null);
      let r: ActionResult;
      try {
        r = await work();
      } catch {
        r = { ok: false, message: NETWORK_ERROR };
      }
      setResult({ ok: r.ok, message: r.message });
      if (r.ok) onOk?.();
    });
  return { pending, result, run, clear: () => setResult(null) };
}

export function Result({ result }: { result: { ok: boolean; message: string } | null }) {
  return result?.message ? <Notice tone={result.ok ? "success" : "error"}>{result.message}</Notice> : null;
}

/** Thông báo nổi ở góc dưới, tự ẩn khi thành công; lỗi giữ lại cho tới khi đóng. */
export function Toast({ result, onClose }: { result: { ok: boolean; message: string } | null; onClose: () => void }) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!result?.ok) return;
    const t = setTimeout(() => close.current(), 5000);
    return () => clearTimeout(t);
  }, [result]);
  if (!result?.message) return null;
  return (
    <div className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-xl items-start gap-3 rounded-xl border border-border bg-surface p-4 text-sm shadow-card" role={result.ok ? "status" : "alert"}>
      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", result.ok ? "bg-xp" : "bg-danger")} aria-hidden />
      <p className="flex-1">{result.message}</p>
      <button type="button" onClick={onClose} aria-label="Đóng thông báo" className="rounded-lg p-1 hover:bg-surface-2"><X className="size-4" aria-hidden /></button>
    </div>
  );
}

/** Bảng trượt từ bên phải (toàn màn hình trên điện thoại). Dùng <dialog> nên có sẵn bẫy tiêu điểm và phím Esc. */
export function Drawer({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-label={title}
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-md border-l border-border bg-surface p-0 text-text backdrop:bg-black/50"
    >
      <div className="flex min-h-full flex-col">
        <header className="sticky top-0 z-10 flex items-start gap-3 border-b border-border bg-surface px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-semibold">{title}</h2>
            {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
          </div>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Đóng" className="rounded-xl p-2 hover:bg-surface-2"><X className="size-5" aria-hidden /></button>
        </header>
        <div className="grid flex-1 content-start gap-5 p-5">{children}</div>
      </div>
    </dialog>
  );
}

/** Điểm cần rà soát về giờ làm: cảnh báo, không chặn. */
export function LaborNotes({ notes }: { notes: string[] }) {
  return notes.map((n) => <p key={n} className="flex items-start gap-1 text-xs text-warning"><AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden />{n}</p>);
}

/** Người có số giờ cao hơn đáng kể so với đồng nghiệp – chỉ nhắc Quản lý xem xét. */
export function HoursGapList({ gaps, title = "người nhiều giờ hơn hẳn đồng nghiệp", open }: { gaps: { id: string; name: string; message: string }[]; title?: string; open?: boolean }) {
  if (!gaps.length) return null;
  return (
    <details open={open} className="mb-2 rounded-xl bg-warning/10 p-3 text-sm">
      <summary className="cursor-pointer font-medium">{gaps.length} {title}</summary>
      <ul className="mt-2 grid gap-2">{gaps.map((g) => <li key={g.id}><b>{g.name}</b><LaborNotes notes={[g.message]} /></li>)}</ul>
      <p className="mt-2 text-xs text-muted">Để bạn xem xét. Hệ thống không tự loại ai.</p>
    </details>
  );
}

const STATUS_TONE: Record<ScheduleStatus, "neutral" | "primary" | "gold" | "xp" | "warning"> = {
  DRAFT: "neutral", PROPOSED: "primary", PENDING_APPROVAL: "gold", APPROVED: "warning", PUBLISHED: "xp",
};
export function ScheduleBadge({ status }: { status: ScheduleStatus | null }) {
  return status ? <Badge tone={STATUS_TONE[status]}>{SCHEDULE_STATUS_LABEL[status]}</Badge> : <Badge>Chưa tạo lịch</Badge>;
}

export function Tabs<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string, number?][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flex w-fit max-w-full shrink-0 overflow-x-auto rounded-xl border border-border p-1" role="tablist" aria-label={label}>
      {options.map(([k, text, count]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)} className={cn("flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium", value === k ? "bg-primary text-primary-fg" : "text-muted hover:text-text")}>
          {text}
          {!!count && <span className="rounded-full bg-gold px-1.5 text-[11px] font-bold text-black">{count}</span>}
        </button>
      ))}
    </div>
  );
}
