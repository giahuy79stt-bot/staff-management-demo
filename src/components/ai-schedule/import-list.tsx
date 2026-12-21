import Link from "next/link";
import { ChevronRight, ImageOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { IMPORT_STATUS_LABEL, type ImportStatus } from "@/domain/ai-schedule/types";
import type { ImportListItem } from "@/server/services/ai-schedule/imports";

const TONE: Record<ImportStatus, "xp" | "warning" | "danger" | "neutral" | "primary"> = { CONFIRMED: "xp", NEEDS_REVIEW: "warning", FAILED: "danger", DISCARDED: "neutral", ANALYZING: "primary" };

/** Danh sách lần nhập dạng thẻ – dễ bấm trên điện thoại, vẫn gọn trên máy tính. */
export function ImportList({ items }: { items: ImportListItem[] }) {
  return (
    <ul className="grid gap-2">
      {items.map((x) => (
        <li key={x.id}>
          <Link href={`/lich-tu-anh/${x.id}`} className="flex min-h-16 items-center gap-3 rounded-2xl border border-border bg-surface p-4 transition hover:bg-surface-2">
            <div className="grid min-w-0 flex-1 gap-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={TONE[x.status]}>{IMPORT_STATUS_LABEL[x.status]}</Badge>
                <Badge>{{ ai: "AI", text: "Dán chữ", manual: "Tự nhập" }[x.source]}</Badge>
                {x.shifts && <Badge tone={x.shifts === "Đã công bố" ? "xp" : "primary"}>Lịch: {x.shifts}</Badge>}
                {x.review > 0 && x.status === "NEEDS_REVIEW" && <Badge tone="warning">{x.review} dòng cần xác nhận</Badge>}
                {x.imagesGone && <Badge><ImageOff className="size-3" aria-hidden />Đã xóa ảnh</Badge>}
              </div>
              <p className="truncate font-semibold">
                {x.dates || "Chưa có ngày"} · {x.stores.join(", ") || "Chưa rõ cửa hàng"} · {x.rows} người
              </p>
              <p className="truncate text-xs text-muted">
                {x.createdBy} tải lên {new Date(x.createdAt).toLocaleString("vi-VN")}
                {x.confirmedBy ? ` · ${x.confirmedBy} duyệt` : ""}
                {x.error ? ` · ${x.error}` : ""}
              </p>
            </div>
            <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
