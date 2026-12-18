/**
 * CHIBI 2D của nhân viên. Một người một Chibi, dùng chung ở mọi cửa hàng; hệ thống không tự đổi đồ theo cửa hàng.
 * Nhân viên hạng B trở lên tự chỉnh Chibi của mình (quyết định của chủ 18/12/2026). Dưới hạng B dùng Chibi mặc định.
 */
import { z } from "zod";

export const CHIBI_OPTIONS = {
  skin: { light: "Sáng", warm: "Ấm", tan: "Ngăm", deep: "Nâu" },
  hair: { short: "Tóc ngắn", spiky: "Tóc dựng", bob: "Tóc bob", long: "Tóc dài", ponytail: "Đuôi ngựa", buns: "Hai búi" },
  hairColor: { black: "Đen", brown: "Nâu", chestnut: "Hạt dẻ", blonde: "Vàng", pink: "Hồng", blue: "Xanh dương", mint: "Bạc hà", silver: "Bạc" },
  eyes: { round: "Tròn", sparkle: "Long lanh", happy: "Cười tít", sleepy: "Lim dim" },
  mouth: { smile: "Mỉm cười", grin: "Cười tươi", cat: "Môi mèo" },
  outfit: { tee: "Áo thun", hoodie: "Áo hoodie", overalls: "Quần yếm", jacket: "Áo khoác", sweater: "Áo len" },
  outfitColor: { red: "Đỏ", orange: "Cam", yellow: "Vàng", green: "Xanh lá", blue: "Xanh dương", purple: "Tím", pink: "Hồng", navy: "Xanh đậm" },
  accessory: { none: "Không có", cap: "Mũ lưỡi trai", beanie: "Mũ len", headphones: "Tai nghe", glasses: "Kính", bow: "Nơ", sprout: "Mầm cây" },
} as const;
export type ChibiPart = keyof typeof CHIBI_OPTIONS;
export type ChibiConfig = { [P in ChibiPart]: keyof (typeof CHIBI_OPTIONS)[P] & string };
export const CHIBI_PARTS = Object.keys(CHIBI_OPTIONS) as ChibiPart[];
export const CHIBI_PART_LABEL: Record<ChibiPart, string> = {
  skin: "Màu da", hair: "Kiểu tóc", hairColor: "Màu tóc", eyes: "Mắt", mouth: "Miệng", outfit: "Trang phục", outfitColor: "Màu trang phục", accessory: "Phụ kiện",
};

const part = <P extends ChibiPart>(p: P) => z.enum(Object.keys(CHIBI_OPTIONS[p]) as [string, ...string[]], { error: `${CHIBI_PART_LABEL[p]} chưa hợp lệ.` });
export const chibiSchema = z.object({
  skin: part("skin"), hair: part("hair"), hairColor: part("hairColor"), eyes: part("eyes"), mouth: part("mouth"), outfit: part("outfit"), outfitColor: part("outfitColor"), accessory: part("accessory"),
});

export interface EmployeeChibi {
  id: string;
  employeeId: string;
  config: ChibiConfig;
  updatedAt: string;
}

/** Hạng B = cấp 3. */
export const CHIBI_MIN_LEVEL = 3;
export const canCustomizeChibi = (overall: number | null | undefined) => (overall ?? 0) >= CHIBI_MIN_LEVEL;

/** Chibi mặc định: cố định theo mã nhân viên nên mỗi người một vẻ và không đổi giữa các lần mở. */
export function defaultChibi(employeeId: string): ChibiConfig {
  let h = 2166136261;
  for (const c of employeeId) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const next = (n: number) => {
    h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    return (h >>> 8) % n;
  };
  const natural: ChibiConfig["hairColor"][] = ["black", "brown", "chestnut"];
  const pick = <P extends ChibiPart>(p: P) => Object.keys(CHIBI_OPTIONS[p])[next(Object.keys(CHIBI_OPTIONS[p]).length)] as ChibiConfig[P];
  return { skin: pick("skin"), hair: pick("hair"), hairColor: natural[next(3)], eyes: pick("eyes"), mouth: pick("mouth"), outfit: pick("outfit"), outfitColor: pick("outfitColor"), accessory: "none" };
}
