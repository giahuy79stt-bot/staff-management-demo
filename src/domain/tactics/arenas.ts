/** Ba bản đồ Staff Tactics. Mỗi bản đồ có khu vực và bố cục riêng; vị trí công việc nằm trong khu vực. */
export type ArenaId = "fire" | "garden" | "cyber";

export interface Zone {
  id: string;
  name: string;
  /** Tâm khu vực trên bản đồ, tính theo %. */
  x: number;
  y: number;
}

export interface Arena {
  id: ArenaId;
  storeId: string;
  title: string;
  tagline: string;
  zones: Zone[];
}

export const ARENAS: Arena[] = [
  {
    id: "fire", storeId: "st-chicken", title: "Fire Kitchen", tagline: "Bếp Hàn Quốc, gà rán và than hồng",
    zones: [
      { id: "prep", name: "Sơ chế", x: 17, y: 43 },
      { id: "fry", name: "Bếp chiên", x: 50, y: 43 },
      { id: "pack", name: "Đóng gói", x: 83, y: 43 },
      { id: "service", name: "Phục vụ", x: 34, y: 81 },
      { id: "cashier", name: "Thu ngân", x: 68, y: 81 },
    ],
  },
  {
    id: "garden", storeId: "st-lean", title: "Healthy Garden", tagline: "Sữa chua Hy Lạp, trái cây và Photobooth",
    zones: [
      { id: "fruit", name: "Sơ chế trái cây", x: 17, y: 46 },
      { id: "yogurt", name: "Chuẩn bị yogurt", x: 47, y: 42 },
      { id: "photo", name: "Photobooth", x: 84, y: 57 },
      { id: "pack", name: "Đóng gói", x: 31, y: 82 },
      { id: "cashier", name: "Thu ngân", x: 60, y: 82 },
    ],
  },
  {
    id: "cyber", storeId: "st-net", title: "Cyber Arena", tagline: "Phòng máy, giải đấu và công nghệ",
    zones: [
      { id: "lead", name: "Quản lý ca", x: 50, y: 34 },
      { id: "tech", name: "Kỹ thuật", x: 19, y: 60 },
      { id: "service", name: "Phục vụ", x: 81, y: 60 },
      { id: "cashier", name: "Thu ngân", x: 50, y: 78 },
    ],
  },
];

/** Vị trí công việc đứng ở khu nào trên từng bản đồ. Vị trí chưa khai báo thì đứng ở khu đầu tiên. */
const ZONE: Record<ArenaId, Record<string, string>> = {
  fire: { "pos-kitchen": "fry", "pos-prep": "prep", "pos-pack": "pack", "pos-server": "service", "pos-barista": "service", "pos-cashier": "cashier", "pos-shift-lead": "service", "pos-store-manager": "cashier" },
  garden: { "pos-yogurt": "yogurt", "pos-healthy": "fruit", "pos-photobooth": "photo", "pos-cashier": "cashier", "pos-shift-lead": "pack", "pos-store-manager": "pack" },
  cyber: { "pos-gaming": "tech", "pos-barista": "service", "pos-cashier": "cashier", "pos-shift-lead": "lead", "pos-store-manager": "lead" },
};
export const zoneOf = (arena: Arena, positionId: string) => ZONE[arena.id][positionId] ?? arena.zones[0].id;
