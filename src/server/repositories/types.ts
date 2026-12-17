/**
 * LỚP KẾT NỐI DỮ LIỆU (Repository)
 * Giao diện và lớp nghiệp vụ chỉ làm việc với interface này.
 * Hiện tại: bản "mock" lưu trong bộ nhớ (src/server/repositories/memory.ts).
 * Khi có PostgreSQL: viết thêm bản Prisma cùng interface, đổi ở index.ts – không phải sửa giao diện.
 */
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
  Shift,
  Skill,
  SkillAssessment,
  Store,
  UserAccount,
} from "@/domain/types";

export type NewEmployee = Omit<Employee, "id" | "code" | "createdAt" | "updatedAt">;

export interface Repository {
  stores: {
    list(): Promise<Store[]>;
    get(id: string): Promise<Store | undefined>;
  };
  positions: { list(): Promise<Position[]> };
  skills: { list(): Promise<Skill[]> };
  employees: {
    list(): Promise<Employee[]>;
    get(id: string): Promise<Employee | undefined>;
    create(data: NewEmployee): Promise<Employee>;
    update(id: string, data: Partial<NewEmployee>): Promise<Employee>;
  };
  assessments: {
    list(filter?: { employeeId?: string }): Promise<SkillAssessment[]>;
    create(data: Omit<SkillAssessment, "id">): Promise<SkillAssessment>;
  };
  certifications: { list(filter?: { employeeId?: string }): Promise<Certification[]> };
  users: {
    list(): Promise<UserAccount[]>;
    get(id: string): Promise<UserAccount | undefined>;
    update(id: string, data: Partial<Omit<UserAccount, "id">>): Promise<UserAccount>;
  };
  shifts: { listBetween(from: string, to: string): Promise<Shift[]> };
  leaveRequests: { list(): Promise<LeaveRequest[]> };
  laborCosts: { list(): Promise<MonthlyLaborCost[]> };
  audit: {
    add(entry: Omit<AuditLogEntry, "id" | "at">): Promise<void>;
    list(limit?: number): Promise<AuditLogEntry[]>;
  };
  /* ----- Employee Card Studio ----- */
  cardStats: { list(): Promise<CardStat[]> };
  statProfiles: {
    list(): Promise<StatProfile[]>;
    /** Tạo mới hoặc thay bộ chỉ số cho (cửa hàng, vị trí). */
    upsert(data: Omit<StatProfile, "id" | "updatedAt">): Promise<StatProfile>;
    remove(id: string): Promise<void>;
  };
  rankChanges: {
    list(filter?: { employeeId?: string; status?: RankChange["status"] }): Promise<RankChange[]>;
    get(id: string): Promise<RankChange | undefined>;
    create(data: Omit<RankChange, "id">): Promise<RankChange>;
    update(id: string, data: Partial<Omit<RankChange, "id" | "employeeId" | "target">>): Promise<RankChange>;
  };
  cardTemplates: {
    list(): Promise<CardTemplate[]>;
    create(data: Omit<CardTemplate, "id" | "createdAt">): Promise<CardTemplate>;
    update(id: string, data: Partial<Omit<CardTemplate, "id" | "createdAt">>): Promise<CardTemplate>;
  };
  cards: {
    list(): Promise<EmployeeCard[]>;
    get(employeeId: string): Promise<EmployeeCard | undefined>;
    /** Lưu thẻ và ghi thêm một phiên bản vào lịch sử (không xóa phiên bản cũ). */
    save(card: Omit<EmployeeCard, "version">, note: string): Promise<EmployeeCard>;
  };
  cardVersions: { list(employeeId: string): Promise<CardVersion[]> };
  badges: { list(filter?: { employeeId?: string }): Promise<EmployeeBadge[]> };
  progress: { list(): Promise<EmployeeProgress[]> };
}
