/**
 * EMPLOYEE CARD STUDIO – quy tắc dùng chung cho giao diện và máy chủ.
 * Thẻ chỉ chứa thông tin KHÔNG nhạy cảm: không số điện thoại, địa chỉ, ngày sinh, lương, hợp đồng.
 */
import type { CardColorTheme, CardConfig, CardStyle, CardPattern } from "./types";

export interface BadgeDef {
  id: string;
  name: string;
  description: string;
  /** Tên biểu tượng lucide-react (xem components/cards/badge-icon.tsx) */
  icon: "flame" | "clock" | "shield" | "layers" | "award" | "users" | "star" | "zap";
}

/** Danh mục huy hiệu. Huy hiệu chỉ mang tính ghi nhận – không cộng XP, không ảnh hưởng lương hay hạng. */
export const BADGES: BadgeDef[] = [
  { id: "bd-ontime", name: "Đúng giờ", description: "Đi làm đúng giờ liên tục (dữ liệu mẫu)", icon: "clock" },
  { id: "bd-streak", name: "Chuỗi 30 ngày", description: "30 ngày làm việc liên tục (dữ liệu mẫu)", icon: "flame" },
  { id: "bd-cert", name: "Có chứng nhận", description: "Có chứng nhận đào tạo còn lưu hồ sơ", icon: "award" },
  { id: "bd-multi", name: "Đa cửa hàng", description: "Làm chéo được ở cửa hàng khác", icon: "layers" },
  { id: "bd-mentor", name: "Người hướng dẫn", description: "Kèm cặp nhân viên mới (dữ liệu mẫu)", icon: "users" },
  { id: "bd-safety", name: "An toàn vệ sinh", description: "Giữ khu vực làm việc chuẩn (dữ liệu mẫu)", icon: "shield" },
  { id: "bd-star", name: "Nhân viên của tháng", description: "Được bình chọn trong tháng (dữ liệu mẫu)", icon: "star" },
  { id: "bd-rush", name: "Chiến binh giờ cao điểm", description: "Hoàn thành tốt ca đông khách (dữ liệu mẫu)", icon: "zap" },
];
export const BADGE_BY_ID = Object.fromEntries(BADGES.map((b) => [b.id, b]));
export const MAX_CARD_BADGES = 3;

export const CARD_STYLE_LABEL: Record<CardStyle, string> = {
  prism: "Prism – kim loại cắt vát",
  aurora: "Aurora – ánh sáng cực quang",
  carbon: "Carbon – sợi carbon thể thao",
};
export const CARD_PATTERN_LABEL: Record<CardPattern, string> = {
  holo: "Holographic",
  hex: "Lục giác",
  lines: "Tia sáng",
  none: "Không họa tiết",
};
export const COLOR_THEME_LABEL: Record<CardColorTheme, string> = {
  AUTO: "Tự động theo hạng tổng thể",
  D: "D – Basic (bạc)",
  C: "C – Standard (xanh)",
  B: "B – Rare (vàng)",
  A: "A – Elite (tím)",
  S: "S – Legendary (vàng kim)",
};

/** Tên gọi ngắn để in lên thẻ: "Nguyễn Minh An" → "Minh An". */
export function shortName(fullName: string) {
  const parts = fullName.trim().split(/\s+/);
  return parts.length <= 2 ? fullName.trim() : parts.slice(-2).join(" ");
}

export function defaultCardConfig(fullName: string, templateId: string, earnedBadgeIds: string[]): CardConfig {
  return {
    templateId,
    colorTheme: "AUTO",
    displayName: shortName(fullName),
    tagline: "",
    showStore: true,
    showJobTitle: true,
    showXp: true,
    showLevel: true,
    showBadges: true,
    badgeIds: earnedBadgeIds.slice(0, MAX_CARD_BADGES),
  };
}

/** Viết tắt chức vụ in ở góc thẻ như vị trí cầu thủ: "Nhân viên phục vụ" → "NVPV". Tối đa 4 ký tự. */
export function roleAbbr(jobTitle: string) {
  const folded = jobTitle.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d");
  return folded
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase())
    .join("")
    .slice(0, 4);
}
