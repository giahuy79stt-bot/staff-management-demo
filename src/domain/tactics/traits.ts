/**
 * TRAITS & SYNERGY – nhóm năng lực do QUẢN LÝ đánh giá.
 * Chỉ để tham khảo khi xếp đội: không cộng lương, kỹ năng, XP, và không có số "tăng năng suất" nào.
 */
export const TRAITS = {
  CHEF: { name: "Bếp", about: "Chế biến, sơ chế món" },
  SERVICE: { name: "Phục vụ", about: "Đón và chăm sóc khách" },
  CASHIER: { name: "Thu ngân", about: "Thu tiền, đối soát" },
  TECH: { name: "Kỹ thuật", about: "Máy móc, mạng, sự cố" },
  CREATOR: { name: "Hình ảnh", about: "Chụp, chỉnh và in ảnh" },
  OPERATIONS: { name: "Vận hành", about: "Đóng gói, kho, trật tự ca" },
  SPEED: { name: "Nhanh nhẹn", about: "Xử lý nhanh khi đông khách" },
  PRECISION: { name: "Cẩn thận", about: "Ít sai sót, đúng công thức" },
  FLEX: { name: "Linh hoạt", about: "Làm được nhiều vị trí" },
  LEADER: { name: "Dẫn dắt", about: "Điều phối, kèm người mới" },
  COMMUNICATION: { name: "Giao tiếp", about: "Nói chuyện tốt với khách và đồng đội" },
  CREATIVE: { name: "Sáng tạo", about: "Trang trí, ý tưởng mới" },
} as const;
export type TraitId = keyof typeof TRAITS;
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];

export interface EmployeeTrait {
  id: string;
  employeeId: string;
  trait: TraitId;
  assessedBy: string;
  assessedAt: string;
}

/** Vị trí nào cần nhóm năng lực nào: [chính, hỗ trợ]. Nhóm chính cần đủ theo số người, nhóm hỗ trợ cần ít nhất 1. */
const NEEDS: Record<string, [TraitId, TraitId]> = {
  "pos-kitchen": ["CHEF", "SPEED"],
  "pos-prep": ["CHEF", "PRECISION"],
  "pos-healthy": ["CHEF", "PRECISION"],
  "pos-yogurt": ["CHEF", "CREATIVE"],
  "pos-barista": ["SERVICE", "PRECISION"],
  "pos-server": ["SERVICE", "COMMUNICATION"],
  "pos-cashier": ["CASHIER", "PRECISION"],
  "pos-pack": ["OPERATIONS", "SPEED"],
  "pos-photobooth": ["CREATOR", "COMMUNICATION"],
  "pos-gaming": ["TECH", "COMMUNICATION"],
  "pos-shift-lead": ["LEADER", "COMMUNICATION"],
  "pos-store-manager": ["LEADER", "OPERATIONS"],
};
export const traitsFor = (positionId: string): TraitId[] => NEEDS[positionId] ?? [];

export interface Synergy {
  trait: TraitId;
  have: number;
  need: number;
  /** Tên những người trong ca có nhóm này. */
  who: string[];
  /** Vị trí cần nhóm này. */
  positions: string[];
}

/** Đếm nhóm năng lực của đội trong một ca so với nhu cầu của các vị trí trong ca. */
export function synergies(rows: { positionId: string; positionName: string; headcount: number }[], team: { id: string; name: string; traits: TraitId[] }[]): Synergy[] {
  const out = new Map<TraitId, Synergy>();
  for (const r of rows) {
    traitsFor(r.positionId).forEach((trait, i) => {
      const x = out.get(trait) ?? { trait, have: 0, need: 0, who: [], positions: [] };
      x.need = i === 0 ? x.need + r.headcount : Math.max(x.need, 1);
      if (!x.positions.includes(r.positionName)) x.positions.push(r.positionName);
      out.set(trait, x);
    });
  }
  const people = [...new Map(team.map((p) => [p.id, p])).values()];
  for (const x of out.values()) {
    x.who = people.filter((p) => p.traits.includes(x.trait)).map((p) => p.name);
    x.have = x.who.length;
  }
  return [...out.values()].sort((a, b) => Number(b.have < b.need) - Number(a.have < a.need) || b.need - a.need);
}
