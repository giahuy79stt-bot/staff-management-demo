/**
 * DỮ LIỆU MẪU – hoàn toàn là tên và số liệu giả, KHÔNG phải nhân viên thật.
 * Dùng để chạy thử giao diện khi chưa kết nối database.
 */
import "server-only";
import { createPayrollSeed, type PayrollData } from "./seed-payroll";
import type { AccountCode, AccountSession } from "@/server/repositories/types";
import { DEFAULT_ATTENDANCE, type AttendanceEvent, type AttendanceQrSession, type AttendanceSettings } from "@/domain/attendance/types";
import type {
  AuditLogEntry,
  CardStat,
  CardTemplate,
  CardVersion,
  EmployeeBadge,
  EmployeeCard,
  EmployeeProgress,
  RankChange,
  StatProfile,
  Certification,
  Employee,
  LeaveRequest,
  MonthlyLaborCost,
  Position,
  Skill,
  SkillAssessment,
  SkillLevel,
  Store,
  UserAccount,
} from "@/domain/types";
import type { EmployeeChibi } from "@/domain/chibi";
import type { ImportImage, ScheduleImport } from "@/domain/ai-schedule/types";
import { traitsFor, type EmployeeTrait, type TraitId } from "@/domain/tactics/traits";
import { createSchedulingSeed, type SchedulingData } from "./seed-scheduling";

/** Bộ sinh số giả ngẫu nhiên cố định – mỗi lần chạy ra cùng một bộ dữ liệu. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

export interface Database {
  stores: Store[];
  positions: Position[];
  skills: Skill[];
  employees: Employee[];
  assessments: SkillAssessment[];
  certifications: Certification[];
  users: UserAccount[];
  scheduling: SchedulingData;
  auth: { credentials: Map<string, string>; /** Tài khoản còn dùng mật khẩu mẫu. */ demo: Set<string>; sessions: AccountSession[]; codes: Map<string, AccountCode>; attempts: { key: string; at: number; ticket: string }[] };
  payroll: PayrollData;
  attendance: { settings: AttendanceSettings[]; sessions: AttendanceQrSession[]; events: AttendanceEvent[] };
  leaveRequests: LeaveRequest[];
  laborCosts: MonthlyLaborCost[];
  auditLog: AuditLogEntry[];
  cardStats: CardStat[];
  statProfiles: StatProfile[];
  rankChanges: RankChange[];
  cardTemplates: CardTemplate[];
  cards: EmployeeCard[];
  cardVersions: CardVersion[];
  employeeBadges: EmployeeBadge[];
  progress: EmployeeProgress[];
  chibis: EmployeeChibi[];
  employeeTraits: EmployeeTrait[];
  /** Lịch từ ảnh (AI): lần nhập và ảnh gốc. */
  aiImports: { imports: ScheduleImport[]; images: ImportImage[] };
  counters: { employee: number; id: number };
}

export function createSeedDatabase(): Database {
  const rand = rng(20261217);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const skills: Skill[] = [
    ["sk-cash", "Thu ngân, thanh toán", "Quầy"],
    ["sk-service", "Phục vụ bàn", "Phục vụ"],
    ["sk-customer", "Chăm sóc khách hàng", "Phục vụ"],
    ["sk-drink", "Pha chế đồ uống", "Pha chế"],
    ["sk-grill", "Nướng gà, món chính", "Bếp"],
    ["sk-fry", "Chiên, sốt", "Bếp"],
    ["sk-prep", "Sơ chế nguyên liệu", "Bếp"],
    ["sk-food-safety", "Vệ sinh an toàn thực phẩm", "Bếp"],
    ["sk-pack", "Đóng gói giao hàng", "Quầy"],
    ["sk-camera", "Vận hành máy chụp, in ảnh", "Photobooth"],
    ["sk-photo-edit", "Chỉnh ảnh cơ bản", "Photobooth"],
    ["sk-pc", "Bảo trì máy tính, mạng", "Gaming"],
    ["sk-game", "Hỗ trợ game, giải đấu", "Gaming"],
    ["sk-lead", "Điều phối ca", "Quản lý"],
    ["sk-report", "Báo cáo, kiểm kê", "Quản lý"],
  ].map(([id, name, category]) => ({ id, name, category, active: true }));

  const req = (...pairs: [string, SkillLevel][]) => pairs.map(([skillId, minLevel]) => ({ skillId, minLevel }));
  const positions: Position[] = [
    { id: "pos-cashier", name: "Thu ngân", description: "Thu tiền, xuất hóa đơn, đối soát cuối ca", requirements: req(["sk-cash", 3], ["sk-customer", 2]) },
    { id: "pos-server", name: "Phục vụ", description: "Đón khách, ghi món, phục vụ bàn", requirements: req(["sk-service", 3], ["sk-customer", 2]) },
    { id: "pos-barista", name: "Pha chế", description: "Pha chế đồ uống theo công thức", requirements: req(["sk-drink", 3], ["sk-food-safety", 2]) },
    { id: "pos-kitchen", name: "Bếp", description: "Chế biến món chính", requirements: req(["sk-grill", 3], ["sk-fry", 2], ["sk-food-safety", 3]) },
    { id: "pos-prep", name: "Sơ chế", description: "Sơ chế, ướp, chuẩn bị nguyên liệu", requirements: req(["sk-prep", 3], ["sk-food-safety", 2]) },
    { id: "pos-pack", name: "Đóng gói", description: "Đóng gói đơn mang về và giao hàng", requirements: req(["sk-pack", 3]) },
    { id: "pos-shift-lead", name: "Quản lý ca", description: "Điều phối nhân sự trong ca", requirements: req(["sk-lead", 3], ["sk-customer", 3]) },
    { id: "pos-store-manager", name: "Quản lý cửa hàng", description: "Phụ trách vận hành toàn cửa hàng", requirements: req(["sk-lead", 4], ["sk-report", 4]) },
    { id: "pos-photobooth", name: "Nhân viên photobooth", description: "Hướng dẫn khách chụp, in ảnh", requirements: req(["sk-camera", 3], ["sk-customer", 2]) },
    { id: "pos-gaming", name: "Nhân viên gaming center", description: "Hỗ trợ khách chơi, xử lý sự cố máy", requirements: req(["sk-pc", 3], ["sk-game", 2]) },
  ].map((p) => ({ ...p, active: true }));

  const stores: Store[] = [
    {
      id: "st-chicken", code: "CT", name: "Chicken Talk", type: "RESTAURANT", address: "Địa chỉ mẫu – Quận 1",
      color: "#FF8A3D", managerIds: [], active: true,
      positionIds: ["pos-cashier", "pos-server", "pos-barista", "pos-kitchen", "pos-prep", "pos-pack", "pos-shift-lead", "pos-store-manager"],
    },
    {
      id: "st-lean", code: "LT", name: "Lean Talk", type: "PHOTOBOOTH", address: "Địa chỉ mẫu – Quận 3",
      color: "#FF5FA2", managerIds: [], active: true,
      positionIds: ["pos-cashier", "pos-photobooth", "pos-shift-lead", "pos-store-manager"],
    },
    {
      id: "st-net", code: "NT", name: "Net Talk", type: "GAMING", address: "Địa chỉ mẫu – Quận 10",
      color: "#3BC4FF", managerIds: [], active: true,
      positionIds: ["pos-cashier", "pos-barista", "pos-gaming", "pos-shift-lead", "pos-store-manager"],
    },
  ];

  const lastNames = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Võ", "Đặng", "Bùi", "Đỗ", "Phan"];
  const middle = ["Minh", "Thu", "Gia", "Ngọc", "Quốc", "Hải", "Bảo", "Khánh", "Thanh", "Anh"];
  const first = ["An", "Bình", "Chi", "Duy", "Giang", "Hân", "Khoa", "Linh", "My", "Nam", "Phúc", "Quân", "Tâm", "Trang", "Vy", "Yến", "Hiếu", "Ngân", "Tùng", "Thảo", "Long", "Mai", "Sơn", "Tiên"];

  // [cửa hàng chính, vị trí, chức vụ]
  const plan: [string, string[], string][] = [
    ["st-chicken", ["pos-store-manager", "pos-shift-lead"], "Quản lý cửa hàng"],
    ["st-lean", ["pos-store-manager", "pos-shift-lead"], "Quản lý cửa hàng"],
    ["st-chicken", ["pos-shift-lead", "pos-cashier"], "Trưởng ca"],
    ["st-chicken", ["pos-kitchen"], "Đầu bếp"],
    ["st-chicken", ["pos-kitchen", "pos-prep"], "Phụ bếp"],
    ["st-chicken", ["pos-prep"], "Nhân viên sơ chế"],
    ["st-chicken", ["pos-server"], "Nhân viên phục vụ"],
    ["st-chicken", ["pos-server", "pos-cashier"], "Nhân viên phục vụ"],
    ["st-chicken", ["pos-barista"], "Nhân viên pha chế"],
    ["st-chicken", ["pos-pack"], "Nhân viên đóng gói"],
    ["st-chicken", ["pos-server", "pos-pack"], "Nhân viên phục vụ"],
    ["st-chicken", ["pos-cashier"], "Thu ngân"],
    ["st-lean", ["pos-photobooth"], "Nhân viên photobooth"],
    ["st-lean", ["pos-photobooth", "pos-cashier"], "Nhân viên photobooth"],
    ["st-lean", ["pos-photobooth"], "Nhân viên photobooth"],
    ["st-lean", ["pos-cashier"], "Thu ngân"],
    ["st-net", ["pos-shift-lead", "pos-gaming"], "Trưởng ca"],
    ["st-net", ["pos-gaming"], "Nhân viên gaming"],
    ["st-net", ["pos-gaming", "pos-cashier"], "Nhân viên gaming"],
    ["st-net", ["pos-barista"], "Nhân viên pha chế"],
    ["st-net", ["pos-gaming"], "Nhân viên gaming"],
    ["st-net", ["pos-cashier", "pos-barista"], "Thu ngân"],
  ];

  const statuses = ["ACTIVE", "ACTIVE", "ACTIVE", "ACTIVE", "ACTIVE", "ACTIVE", "ACTIVE", "PROBATION", "PROBATION", "ON_LEAVE"] as const;
  const now = new Date().toISOString();
  const employees: Employee[] = plan.map(([storeId, positionIds, jobTitle], i) => {
    const n = i + 1;
    const isManager = i < 2;
    const fullTime = isManager || rand() < 0.4;
    const payType = isManager ? "MONTHLY" : fullTime ? (rand() < 0.5 ? "MIXED" : "MONTHLY") : "HOURLY";
    const others = stores.map((s) => s.id).filter((s) => s !== storeId);
    const crossStoreIds = rand() < 0.35 ? [pick(others)] : [];
    const start = addDays(today, -Math.floor(rand() * 900) - 20);
    const status = i === plan.length - 1 ? "RESIGNED" : isManager ? "ACTIVE" : pick([...statuses]);
    return {
      id: `emp-${pad(n, 3)}`,
      code: `NV${pad(n, 4)}`,
      fullName: `${pick(lastNames)} ${pick(middle)} ${first[i % first.length]}`,
      birthDate: iso(new Date(1990 + Math.floor(rand() * 15), Math.floor(rand() * 12), 1 + Math.floor(rand() * 27))),
      gender: rand() < 0.5 ? "FEMALE" : "MALE",
      phone: `09${String(10000000 + Math.floor(rand() * 89999999))}`,
      email: `nhanvien${pad(n, 2)}@vidu.test`,
      address: `Số ${1 + Math.floor(rand() * 200)} đường Mẫu, TP. Mẫu`,
      startDate: iso(start),
      primaryStoreId: storeId,
      crossStoreIds,
      jobTitle,
      positionIds,
      directManagerId: undefined,
      contractType: isManager ? "FULL_TIME" : status === "PROBATION" ? "PROBATION" : fullTime ? "FULL_TIME" : "PART_TIME",
      payType,
      contractSalary: payType === "HOURLY" ? 25000 + Math.floor(rand() * 6) * 1000 : 7000000 + Math.floor(rand() * 10) * 500000,
      status,
      availability: [0, 1, 2, 3, 4, 5, 6]
        .filter(() => rand() < 0.65)
        .map((weekday) => (rand() < 0.5 ? { weekday, from: "08:00", to: "14:00" } : { weekday, from: "14:00", to: "22:00" })) as Employee["availability"],
      preferredShifts: rand() < 0.5 ? "Ưu tiên ca tối" : "Ưu tiên ca sáng",
      documents: [{ id: `doc-${n}`, name: `Hop-dong-mau-NV${pad(n, 4)}.pdf`, uploadedAt: iso(start) }],
      internalNotes: rand() < 0.3 ? "Ghi chú mẫu: đang được đào tạo thêm." : "",
      createdAt: now,
      updatedAt: now,
    } satisfies Employee;
  });

  // Quản lý trực tiếp
  for (const e of employees) {
    if (e.id === "emp-001" || e.id === "emp-002") continue;
    e.directManagerId = e.primaryStoreId === "st-chicken" ? "emp-001" : "emp-002";
  }
  stores[0].managerIds = ["emp-001"];
  stores[1].managerIds = ["emp-002"];
  stores[2].managerIds = ["emp-002"];

  // Đánh giá kỹ năng: dựa trên yêu cầu của các vị trí nhân viên đảm nhiệm.
  const assessments: SkillAssessment[] = [];
  let aid = 1;
  for (const e of employees) {
    const skillIds = new Set<string>();
    for (const pid of e.positionIds) positions.find((p) => p.id === pid)?.requirements.forEach((r) => skillIds.add(r.skillId));
    if (rand() < 0.5) skillIds.add(pick(skills).id);
    for (const skillId of skillIds) {
      for (const storeId of [e.primaryStoreId, ...e.crossStoreIds]) {
        const history = storeId === e.primaryStoreId ? 1 + Math.floor(rand() * 3) : 1;
        let level = Math.max(1, Math.min(5, Math.round(1 + rand() * 2))) as SkillLevel;
        for (let h = 0; h < history; h++) {
          const at = addDays(today, -(history - h) * 45 - Math.floor(rand() * 20));
          assessments.push({
            id: `as-${aid++}`,
            employeeId: e.id,
            skillId,
            storeId,
            level,
            assessorId: e.primaryStoreId === "st-chicken" ? "u-manager-ct" : "u-manager-ln",
            assessedAt: iso(at),
            note: h === 0 ? "Đánh giá ban đầu" : "Đánh giá định kỳ",
          });
          level = Math.min(5, level + (rand() < 0.7 ? 1 : 0)) as SkillLevel;
        }
      }
    }
  }

  const certNames: [string, string][] = [
    ["Chứng nhận an toàn thực phẩm", "Đơn vị đào tạo mẫu"],
    ["Khóa pha chế cơ bản", "Trung tâm mẫu"],
    ["Khóa vận hành máy in ảnh", "Nhà cung cấp mẫu"],
    ["Kỹ năng chăm sóc khách hàng", "Đào tạo nội bộ"],
  ];
  const certifications: Certification[] = employees
    .filter(() => rand() < 0.45)
    .map((e, i) => {
      const [name, issuer] = pick(certNames);
      const issued = addDays(today, -Math.floor(rand() * 500));
      return { id: `cert-${i + 1}`, employeeId: e.id, name, issuer, issuedAt: iso(issued), expiresAt: rand() < 0.6 ? iso(addDays(issued, 365)) : undefined };
    });

  const users: UserAccount[] = [
    { id: "u-owner", username: "chu", activated: true, displayName: "Chủ doanh nghiệp (demo)", role: "OWNER", storeIds: [], active: true },
    { id: "u-owner-2", username: "dongchu", activated: true, displayName: "Đồng chủ (demo điện thoại)", role: "OWNER", storeIds: [], active: true, simpleMode: true },
    { id: "u-manager-ct", username: "nv0001", activated: true, displayName: employees[0].fullName, role: "MANAGER", employeeId: "emp-001", storeIds: ["st-chicken"], active: true },
    { id: "u-manager-ln", username: "nv0002", activated: true, displayName: employees[1].fullName, role: "MANAGER", employeeId: "emp-002", storeIds: ["st-lean", "st-net"], active: true },
    { id: "u-emp-7", username: "nv0007", activated: true, displayName: employees[6].fullName, role: "EMPLOYEE", employeeId: employees[6].id, storeIds: [], active: true },
    { id: "u-emp-13", username: "nv0013", activated: true, displayName: employees[12].fullName, role: "EMPLOYEE", employeeId: employees[12].id, storeIds: [], active: true },
    // Thêm ở Giai đoạn 2 để thử đổi ca giữa hai đồng nghiệp và ca đêm Net Talk.
    { id: "u-emp-8", username: "nv0008", activated: true, displayName: employees[7].fullName, role: "EMPLOYEE", employeeId: employees[7].id, storeIds: [], active: true },
    { id: "u-emp-18", username: "nv0018", activated: true, displayName: employees[17].fullName, role: "EMPLOYEE", employeeId: employees[17].id, storeIds: [], active: true },
  ];

  // Ca mẫu nay do seed-scheduling.ts tạo. Vòng lặp này chỉ giữ nguyên số lần gọi bộ sinh số,
  // để dữ liệu mẫu phía dưới (thẻ, hạng, huy hiệu) không đổi so với Giai đoạn 1.
  const working = employees.filter((e) => e.status === "ACTIVE" || e.status === "PROBATION");
  for (let d = 0; d < 7; d++) {
    for (const store of stores) {
      for (let half = 0; half < 2; half++) {
        for (const positionId of store.positionIds.filter((p) => p !== "pos-store-manager").slice(0, 3)) {
          const candidates = working.filter((e) => (e.primaryStoreId === store.id || e.crossStoreIds.includes(store.id)) && e.positionIds.includes(positionId));
          if (candidates.length > 0 && rand() < 0.85) pick(candidates);
        }
      }
    }
  }

  const leaveRequests: LeaveRequest[] = working.slice(2, 8).map((e, i) => ({
    id: `lv-${i + 1}`,
    employeeId: e.id,
    storeId: e.primaryStoreId,
    from: iso(addDays(today, 2 + i)),
    to: iso(addDays(today, 2 + i + (i % 2))),
    reason: pick(["Việc gia đình", "Đi khám sức khỏe", "Thi học kỳ", "Về quê"]),
    status: i < 4 ? "PENDING" : "APPROVED",
    createdAt: iso(addDays(today, -i)),
  }));

  const laborCosts: MonthlyLaborCost[] = [];
  for (let m = 5; m >= 0; m--) {
    const d = new Date(today.getFullYear(), today.getMonth() - m, 1);
    const month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    laborCosts.push({ month, storeId: "st-chicken", amount: Math.round((95 + rand() * 20) * 1_000_000) });
    laborCosts.push({ month, storeId: "st-lean", amount: Math.round((38 + rand() * 10) * 1_000_000) });
    laborCosts.push({ month, storeId: "st-net", amount: Math.round((52 + rand() * 12) * 1_000_000) });
  }

  /* ===== EMPLOYEE CARD STUDIO – dữ liệu mẫu ===== */
  const cardStats: CardStat[] = [
    ["cs-cooking", "COOKING", "Nấu ăn"],
    ["cs-speed", "SPEED", "Tốc độ"],
    ["cs-service", "SERVICE", "Phục vụ"],
    ["cs-teamwork", "TEAMWORK", "Làm việc nhóm"],
    ["cs-discipline", "DISCIPLINE", "Kỷ luật"],
    ["cs-clean", "CLEANLINESS", "Vệ sinh"],
    ["cs-foodprep", "FOOD PREP", "Sơ chế món"],
    ["cs-nutrition", "NUTRITION KNOWLEDGE", "Kiến thức dinh dưỡng"],
    ["cs-technical", "TECHNICAL", "Kỹ thuật"],
    ["cs-cs", "CUSTOMER SERVICE", "Chăm sóc khách hàng"],
    ["cs-problem", "PROBLEM SOLVING", "Xử lý sự cố"],
  ].map(([id, code, label]) => ({ id, code, label, active: true }));

  const stamp = now;
  const statProfiles: StatProfile[] = [
    { id: "sp-ct", storeId: "st-chicken", statIds: ["cs-cooking", "cs-speed", "cs-service", "cs-teamwork", "cs-discipline", "cs-clean"], updatedAt: stamp },
    { id: "sp-lt", storeId: "st-lean", statIds: ["cs-foodprep", "cs-nutrition", "cs-speed", "cs-service", "cs-teamwork", "cs-clean"], updatedAt: stamp },
    { id: "sp-nt", storeId: "st-net", statIds: ["cs-technical", "cs-cs", "cs-speed", "cs-teamwork", "cs-discipline", "cs-problem"], updatedAt: stamp },
    // Ví dụ bộ chỉ số riêng theo vị trí: Thu ngân tại Chicken Talk không chấm COOKING.
    { id: "sp-ct-cashier", storeId: "st-chicken", positionId: "pos-cashier", statIds: ["cs-cs", "cs-speed", "cs-service", "cs-teamwork", "cs-discipline", "cs-clean"], updatedAt: stamp },
  ];
  const profileFor = (e: Employee) =>
    e.positionIds.map((pid) => statProfiles.find((p) => p.storeId === e.primaryStoreId && p.positionId === pid)).find(Boolean) ??
    statProfiles.find((p) => p.storeId === e.primaryStoreId && !p.positionId)!;

  const rankChanges: RankChange[] = [];
  let rid = 1;
  const atIso = (d: Date, h = 9) => {
    const x = new Date(d);
    x.setHours(h, 0, 0, 0);
    return x.toISOString();
  };
  const assessorOf = (e: Employee) => (e.id === "emp-001" || e.id === "emp-002" ? "u-owner" : e.primaryStoreId === "st-chicken" ? "u-manager-ct" : "u-manager-ln");
  // Hạng tổng thể mẫu cho vài người để có đủ D → S.
  const overallFixed: Record<string, SkillLevel> = { "emp-001": 5, "emp-002": 4, "emp-003": 4, "emp-004": 3, "emp-017": 3, "emp-013": 2, "emp-007": 2, "emp-012": 1, "emp-016": 1 };
  for (const e of employees) {
    const proposer = assessorOf(e);
    const levels: SkillLevel[] = [];
    for (const statId of profileFor(e).statIds) {
      const base = overallFixed[e.id] ?? (1 + Math.floor(rand() * 3));
      let lv = Math.max(1, Math.min(5, base - 1 + Math.floor(rand() * 2))) as SkillLevel;
      const first = addDays(today, -120 - Math.floor(rand() * 40));
      rankChanges.push({ id: `rk-${rid++}`, employeeId: e.id, target: statId, toLevel: lv, note: "Đánh giá ban đầu", status: "APPROVED", proposedBy: proposer, proposedAt: atIso(first), reviewedBy: "u-owner", reviewedAt: atIso(first, 15) });
      if (rand() < 0.5) {
        const next = Math.min(5, lv + 1) as SkillLevel;
        const second = addDays(today, -30 - Math.floor(rand() * 30));
        rankChanges.push({ id: `rk-${rid++}`, employeeId: e.id, target: statId, fromLevel: lv, toLevel: next, note: "Đánh giá định kỳ – tiến bộ rõ", status: "APPROVED", proposedBy: proposer, proposedAt: atIso(second), reviewedBy: "u-owner", reviewedAt: atIso(second, 16) });
        lv = next;
      }
      levels.push(lv);
    }
    const overall = (overallFixed[e.id] ?? Math.max(1, Math.round(levels.reduce((a, b) => a + b, 0) / levels.length))) as SkillLevel;
    const d = addDays(today, -25 - Math.floor(rand() * 20));
    rankChanges.push({ id: `rk-${rid++}`, employeeId: e.id, target: "OVERALL", toLevel: overall, note: "Xếp hạng tổng thể kỳ này", status: "APPROVED", proposedBy: proposer, proposedAt: atIso(d), reviewedBy: "u-owner", reviewedAt: atIso(d, 17) });
  }
  // Đề xuất đang chờ chủ duyệt (quản lý chưa được cấp quyền duyệt).
  const pending: [string, string, SkillLevel, string][] = [
    ["emp-004", "OVERALL", 4, "Đứng bếp chính ổn định 3 tháng, đề xuất lên A"],
    ["emp-008", "cs-service", 3, "Khách khen nhiều lần trong tháng"],
    ["emp-018", "cs-technical", 4, "Tự xử lý sự cố mạng không cần hỗ trợ"],
  ];
  for (const [eid, target, toLevel, note] of pending) {
    const e = employees.find((x) => x.id === eid)!;
    const cur = [...rankChanges].reverse().find((r) => r.employeeId === eid && r.target === target && r.status === "APPROVED");
    rankChanges.push({ id: `rk-${rid++}`, employeeId: eid, target, fromLevel: cur?.toLevel, toLevel, note, status: "PENDING", proposedBy: assessorOf(e), proposedAt: atIso(addDays(today, -1), 10) });
  }

  const cardTemplates: CardTemplate[] = [
    { id: "tpl-prism", name: "Prism Premium", description: "Kim loại cắt vát, viền ánh kim – mẫu mặc định", style: "prism", pattern: "holo", active: true, createdAt: stamp },
    { id: "tpl-aurora", name: "Aurora Night", description: "Nền cực quang, ánh sáng mềm", style: "aurora", pattern: "lines", active: true, createdAt: stamp },
    { id: "tpl-carbon", name: "Carbon Pro", description: "Sợi carbon thể thao, họa tiết lục giác", style: "carbon", pattern: "hex", active: true, createdAt: stamp },
  ];

  const sampleBadges = ["bd-ontime", "bd-streak", "bd-mentor", "bd-safety", "bd-star", "bd-rush"];
  const employeeBadges: EmployeeBadge[] = employees.flatMap((e) =>
    sampleBadges.filter(() => rand() < 0.3).map((badgeId) => ({ employeeId: e.id, badgeId, awardedAt: iso(addDays(today, -Math.floor(rand() * 200))) })),
  );
  employeeBadges.push({ employeeId: "emp-001", badgeId: "bd-star", awardedAt: iso(addDays(today, -10)) }, { employeeId: "emp-001", badgeId: "bd-mentor", awardedAt: iso(addDays(today, -60)) });

  // XP / Level – SỐ MẪU, chưa có quy tắc XP chính thức. Không ảnh hưởng hạng.
  const progress: EmployeeProgress[] = employees.map((e) => {
    const xp = overallFixed[e.id] ? overallFixed[e.id] * 900 + Math.floor(rand() * 400) : 150 + Math.floor(rand() * 3200);
    return { employeeId: e.id, xp, level: 1 + Math.floor(xp / 400) };
  });

  const cards: EmployeeCard[] = [];
  const cardVersions: CardVersion[] = [];
  const nickname = (n: string) => n.split(" ").slice(-2).join(" ");
  const savedCards: [string, string, string, string][] = [
    ["emp-001", "tpl-prism", "Giữ lửa bếp, giữ nụ cười", "u-owner"],
    ["emp-002", "tpl-aurora", "Mỗi khung hình là một kỷ niệm", "u-owner"],
    ["emp-003", "tpl-prism", "Ca nào cũng chạy", "u-manager-ct"],
    ["emp-017", "tpl-carbon", "GG – Good Game, Good Service", "u-manager-ln"],
    ["emp-007", "tpl-carbon", "", "u-manager-ct"],
  ];
  let cvid = 1;
  for (const [eid, templateId, tagline, by] of savedCards) {
    const e = employees.find((x) => x.id === eid)!;
    const earned = employeeBadges.filter((b) => b.employeeId === eid).map((b) => b.badgeId);
    const config = {
      templateId, colorTheme: "AUTO" as const, displayName: nickname(e.fullName), tagline,
      showStore: true, showJobTitle: true, showXp: true, showLevel: true, showBadges: true, badgeIds: [...new Set(earned)].slice(0, 3),
    };
    const v1At = atIso(addDays(today, -20));
    cardVersions.push({ id: `cv-${cvid++}`, employeeId: eid, version: 1, config: { ...config, templateId: "tpl-prism", tagline: "" }, savedBy: by, savedAt: v1At, note: "Tạo thẻ lần đầu" });
    const v2At = atIso(addDays(today, -3));
    cardVersions.push({ id: `cv-${cvid++}`, employeeId: eid, version: 2, config, savedBy: by, savedAt: v2At, note: "Đổi mẫu thẻ và khẩu hiệu" });
    cards.push({ employeeId: eid, version: 2, config, updatedBy: by, updatedAt: v2At });
  }

  /* ===== LEAN TALK: sữa chua Hy Lạp, trái cây, đồ ăn healthy và Photobooth (Chủ xác nhận 18/12/2026) =====
     Đặt sau mọi lần gọi bộ sinh số để dữ liệu mẫu Giai đoạn 1 của các cửa hàng khác không đổi. */
  skills.push(
    ...[
      ["sk-yogurt", "Làm sữa chua Hy Lạp", "Đồ ăn healthy"],
      ["sk-fruit", "Sơ chế, bảo quản trái cây", "Đồ ăn healthy"],
      ["sk-healthy", "Chế biến món healthy", "Đồ ăn healthy"],
      ["sk-nutrition", "Tư vấn dinh dưỡng", "Đồ ăn healthy"],
    ].map(([id, name, category]) => ({ id, name, category, active: true })),
  );
  positions.push(
    { id: "pos-yogurt", name: "Quầy sữa chua, trái cây", description: "Làm sữa chua Hy Lạp, chuẩn bị trái cây và topping", requirements: req(["sk-yogurt", 3], ["sk-fruit", 2], ["sk-food-safety", 2]), active: true },
    { id: "pos-healthy", name: "Chế biến đồ ăn healthy", description: "Chế biến món healthy theo công thức", requirements: req(["sk-healthy", 3], ["sk-food-safety", 3]), active: true },
  );
  const lean = stores.find((s) => s.id === "st-lean")!;
  lean.type = "HEALTHY_PHOTOBOOTH";
  lean.positionIds = ["pos-cashier", "pos-yogurt", "pos-healthy", "pos-photobooth", "pos-shift-lead", "pos-store-manager"];
  const leanStaff: Record<string, [string[], string]> = {
    // Hai bạn đầu làm được cả khu đồ ăn và Photobooth (đã được đánh giá đủ kỹ năng ở cả hai).
    "emp-013": [["pos-photobooth", "pos-yogurt"], "Nhân viên đa khu vực"],
    "emp-014": [["pos-photobooth", "pos-cashier", "pos-yogurt"], "Nhân viên đa khu vực"],
    "emp-015": [["pos-healthy", "pos-yogurt"], "Nhân viên chế biến healthy"],
    "emp-016": [["pos-cashier", "pos-healthy"], "Thu ngân kiêm chế biến"],
  };
  for (const e of employees) if (leanStaff[e.id]) [e.positionIds, e.jobTitle] = leanStaff[e.id];

  // Nhóm năng lực mẫu: nhóm chính của vị trí đang giữ, vài người có thêm nhóm hỗ trợ. Người thật do quản lý đánh giá.
  const employeeTraits: EmployeeTrait[] = employees.flatMap((e, i) => {
    const ids = new Set<TraitId>(e.positionIds.map((p) => traitsFor(p)[0]));
    if (i % 3 === 0) ids.add(traitsFor(e.positionIds[0])[1]);
    if (e.positionIds.length > 2) ids.add("FLEX");
    return [...ids].map((trait) => ({ id: `tr-${e.id}-${trait}`, employeeId: e.id, trait, assessedBy: e.primaryStoreId === "st-chicken" ? "u-manager-ct" : "u-manager-ln", assessedAt: now }));
  });

  const scheduling = createSchedulingSeed({ stores, positions, skills, employees, assessments, leaveRequests });

  return {
    stores, positions, skills, employees, assessments, certifications, users, scheduling,
    attendance: { settings: stores.map((s) => ({ storeId: s.id, ...DEFAULT_ATTENDANCE })), sessions: [], events: [] },
    payroll: createPayrollSeed(employees),
    auth: { credentials: new Map(), demo: new Set(users.map((u) => u.id)), sessions: [], codes: new Map(), attempts: [] },
    leaveRequests, laborCosts,
    cardStats, statProfiles, rankChanges, cardTemplates, cards, cardVersions, employeeBadges, progress, chibis: [], employeeTraits,
    aiImports: { imports: [], images: [] },
    auditLog: [],
    counters: { employee: employees.length, id: 1000 },
  };
}
