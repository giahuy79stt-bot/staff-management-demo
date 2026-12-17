/**
 * XẾP HẠNG KỸ NĂNG D / C / B / A / S
 * Dữ liệu vẫn lưu SỐ 1–5 (giữ nguyên dữ liệu cũ). File này chỉ đổi cách HIỂN THỊ.
 *   1 → D (Cơ bản) · 2 → C (Khá) · 3 → B (Tốt) · 4 → A (Xuất sắc) · 5 → S (Ưu tú)
 * Hạng chỉ thay đổi khi con người đánh giá/duyệt. XP không tự nâng hạng, AI không tự xếp hạng.
 */
import type { SkillLevel } from "./types";

export type Rank = "D" | "C" | "B" | "A" | "S";
export const RANKS: Rank[] = ["D", "C", "B", "A", "S"];

export interface RankMeta {
  rank: Rank;
  level: SkillLevel;
  /** Ý nghĩa tiếng Việt */
  label: string;
  /** Tên bậc thẻ */
  tier: "Basic" | "Standard" | "Rare" | "Elite" | "Legendary";
  /** Màu chính cho chip/nhãn hạng */
  color: string;
}

export const RANK_META: Record<Rank, RankMeta> = {
  D: { rank: "D", level: 1, label: "Cơ bản", tier: "Basic", color: "#9AA3B2" },
  C: { rank: "C", level: 2, label: "Khá", tier: "Standard", color: "#3BA7FF" },
  B: { rank: "B", level: 3, label: "Tốt", tier: "Rare", color: "#E8B530" },
  A: { rank: "A", level: 4, label: "Xuất sắc", tier: "Elite", color: "#A06BFF" },
  S: { rank: "S", level: 5, label: "Ưu tú", tier: "Legendary", color: "#FFC93C" },
};

export function levelToRank(level: number): Rank | null {
  if (!Number.isInteger(level) || level < 1 || level > 5) return null;
  return RANKS[level - 1];
}

export function rankToLevel(rank: Rank): SkillLevel {
  return RANK_META[rank].level;
}

/** "B · Tốt" – dùng cho tooltip, select. */
export function rankText(level: number) {
  const r = levelToRank(level);
  return r ? `${r} · ${RANK_META[r].label}` : "Chưa đánh giá";
}

export const isRank = (v: string): v is Rank => (RANKS as string[]).includes(v);
