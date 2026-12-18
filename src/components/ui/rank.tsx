import { cn } from "@/lib/format";
import { levelToRank, RANK_META } from "@/domain/ranking";

/** Chip hạng D/C/B/A/S – thay cho hiển thị số 1–5. */
export function RankChip({ level, size = "md", withLabel = false, className, color }: { level: number | null | undefined; size?: "sm" | "md" | "lg"; withLabel?: boolean; className?: string; /** Thay màu hạng mặc định (Staff Tactics có bộ màu riêng). */ color?: string }) {
  const r = level ? levelToRank(level) : null;
  const dim = { sm: "h-5 min-w-5 text-[11px]", md: "h-7 min-w-7 text-sm", lg: "h-10 min-w-10 text-xl" }[size];
  if (!r) {
    return <span className={cn("inline-grid place-items-center rounded-md bg-surface-2 px-1 font-display font-bold text-muted", dim, className)} title="Chưa đánh giá">–</span>;
  }
  const m = RANK_META[r];
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)} title={`Hạng ${r} · ${m.label}`}>
      <span
        className={cn("inline-grid place-items-center rounded-md px-1 font-display font-bold text-white shadow-sm", dim)}
        style={{ background: `linear-gradient(135deg, ${color ?? m.color}, color-mix(in srgb, ${color ?? m.color} 55%, black))` }}
      >
        {r}
      </span>
      {withLabel && <span className="text-xs text-muted">{m.label}</span>}
    </span>
  );
}
