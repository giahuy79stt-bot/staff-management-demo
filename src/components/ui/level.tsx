import { cn } from "@/lib/format";
import { LEVEL_LABEL } from "@/domain/labels";
import { levelToRank } from "@/domain/ranking";

/** Thang màu tăng dần một sắc (xanh XP): level càng cao màu càng đậm. */
export const LEVEL_BG = ["", "bg-xp/12", "bg-xp/25", "bg-xp/45", "bg-xp/75 text-bg", "bg-xp text-bg"];

/** Thanh 5 nấc kèm chữ hạng D/C/B/A/S (dữ liệu vẫn là số 1–5). */
export function LevelPips({ level, max = 5 }: { level: number; max?: number }) {
  const rank = levelToRank(level);
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`Hạng ${rank ?? "–"}: ${LEVEL_LABEL[level] ?? ""}`} title={`${rank ?? "–"} · ${LEVEL_LABEL[level] ?? ""}`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={cn("h-2 w-3 rounded-sm", i < level ? "bg-xp" : "bg-surface-2")} />
      ))}
    </span>
  );
}
