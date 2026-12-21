/**
 * LỚP KẾT NỐI DỮ LIỆU (Repository)
 * Giao diện và lớp nghiệp vụ chỉ làm việc với interface này.
 * Có hai bản cùng interface: PostgreSQL (postgres.ts) khi đặt DATABASE_URL, và bộ nhớ tạm (memory.ts) khi không đặt.
 */
import type { AttendanceAdjustment, AttendanceEvent, AttendanceQrSession, AttendanceSettings } from "@/domain/attendance/types";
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
  Store,
  UserAccount,
} from "@/domain/types";
import type {
  AppNotification,
  AvailabilityEntry,
  AvailabilitySubmission,
  Schedule,
  ScheduleRow,
  SchedulePublication,
  SchedulingProposal,
  SchedulingRules,
  Shift,
  ShiftRow,
  ShiftAssignment,
  ShiftRequest,
  ShiftSwapRequest,
  ShiftTemplate,
  WorkPreference,
  WorkShift,
} from "@/domain/scheduling/types";

import type { PayHoliday, PayProfile, PayrollApproval, PayrollEntry, PayrollPayment, PayrollPeriod, PayrollPolicy, PayrollRun, RateConfig } from "@/domain/payroll/types";
import type { EmployeeChibi } from "@/domain/chibi";
import type { EmployeeTrait } from "@/domain/tactics/traits";
import type { ImportImage, ScheduleImport } from "@/domain/ai-schedule/types";

export type NewEmployee = Omit<Employee, "id" | "code" | "createdAt" | "updatedAt">;

/** Thao tác chuẩn cho một bảng – bản Prisma ánh xạ 1-1 sang findMany/create/update/delete. */
export interface Collection<T extends { id: string }> {
  /** Lọc theo các trường bằng nhau; bỏ trống = tất cả. */
  list(where?: Partial<T>): Promise<T[]>;
  get(id: string): Promise<T | undefined>;
  create(data: Omit<T, "id">): Promise<T>;
  /** Trường có giá trị undefined sẽ bị xóa trắng. */
  update(id: string, data: Partial<Omit<T, "id">>): Promise<T>;
  remove(id: string): Promise<void>;
}

/** Bảng đọc ra kèm thông tin của bảng liên quan, nhưng chỉ ghi được các cột của chính nó. */
export interface Composed<View extends { id: string }, Row extends { id: string }> extends Pick<Collection<View>, "list" | "get" | "remove"> {
  create(data: Omit<Row, "id">): Promise<View>;
  update(id: string, data: Partial<Omit<Row, "id">>): Promise<View>;
}

export interface SchedulingRepository {
  /** Trạng thái trả về được suy ra từ các ca trong tuần. */
  schedules: Composed<Schedule, ScheduleRow>;
  workShifts: Collection<WorkShift>;
  /** Dòng vị trí, đọc ra đã kèm tên, ngày, giờ, trạng thái của ca làm. */
  shifts: Composed<Shift, ShiftRow> & { listBetween(from: string, to: string): Promise<Shift[]> };
  assignments: Collection<ShiftAssignment>;
  templates: Collection<ShiftTemplate>;
  availability: Collection<AvailabilityEntry>;
  submissions: Collection<AvailabilitySubmission>;
  shiftRequests: Collection<ShiftRequest>;
  swapRequests: Collection<ShiftSwapRequest>;
  proposals: Collection<SchedulingProposal>;
  publications: Collection<SchedulePublication>;
  notifications: Collection<AppNotification>;
  preferences: Collection<WorkPreference>;
  rules: { get(): Promise<SchedulingRules>; save(rules: SchedulingRules): Promise<void> };
}

/** Hệ số, quy tắc, hồ sơ lương và bảng lương: chỉ thêm dòng mới; `update` chỉ dùng để đổi trạng thái hoặc đánh dấu đã thay. */
export interface PayrollRepository {
  rates: Pick<Collection<RateConfig>, "list" | "get" | "create"> & { update(id: string, data: Pick<RateConfig, "replacedAt">): Promise<RateConfig> };
  holidays: Collection<PayHoliday>;
  policies: Pick<Collection<PayrollPolicy>, "list" | "create">;
  profiles: Pick<Collection<PayProfile>, "list" | "create">;
  periods: Pick<Collection<PayrollPeriod>, "list" | "get" | "create"> & { update(id: string, data: Pick<PayrollPeriod, "status">): Promise<PayrollPeriod> };
  entries: Pick<Collection<PayrollEntry>, "list" | "get" | "create"> & { update(id: string, data: Pick<PayrollEntry, "voidedAt" | "voidedBy">): Promise<PayrollEntry> };
  runs: Pick<Collection<PayrollRun>, "list" | "get" | "create"> & { update(id: string, data: Pick<PayrollRun, "status">): Promise<PayrollRun> };
  approvals: Pick<Collection<PayrollApproval>, "list" | "create">;
  /** Trả về null nếu người này đã được ghi nhận trả ở bảng lương đó. */
  payments: Pick<Collection<PayrollPayment>, "list"> & { add(data: Omit<PayrollPayment, "id">): Promise<PayrollPayment | null> };
}

export interface AccountSession { id: string; accountId: string; tokenHash: string; createdAt: string; expiresAt: string; device: string }
export interface AccountCode { hash: string; expiresAt: string; tries: number; createdBy: string }
/** Dữ liệu bí mật của tài khoản, tách khỏi `users` để không lọt ra giao diện. Chỉ chứa mã băm. */
export interface AuthRepository {
  /** Tài khoản MẪU còn dùng mật khẩu mẫu. Kho dữ liệu thật luôn trả về rỗng. */
  demoIds(): Promise<string[]>;
  credentials: { get(accountId: string): Promise<string | undefined>; set(accountId: string, hash: string): Promise<void> };
  sessions: Pick<Collection<AccountSession>, "list" | "create"> & { /** Thu hồi phiên theo tài khoản hoặc theo mã; `except` giữ lại một phiên. */ revoke(match: { accountId?: string; tokenHash?: string; except?: string }): Promise<void>; removeExpired(now: number): Promise<void> };
  /** Mỗi tài khoản tối đa một mã còn hiệu lực. `take` xóa và cho biết có lấy được không. */
  codes: { get(accountId: string): Promise<AccountCode | undefined>; set(accountId: string, code: AccountCode): Promise<void>; countTry(accountId: string): Promise<void>; take(accountId: string, hash: string): Promise<boolean>; remove(accountId: string): Promise<void> };
  /** `begin` trả về null nếu một khóa đã đủ số lượt sai trong khoảng thời gian. */
  attempts: { begin(keys: [key: string, max: number][], now: number, windowMs: number): Promise<string | null>; succeed(ticket: string, clearKey: string): Promise<void> };
}

export interface AttendanceRepository {
  settings: { list(): Promise<AttendanceSettings[]>; get(storeId: string): Promise<AttendanceSettings>; save(data: AttendanceSettings): Promise<void> };
  sessions: Collection<AttendanceQrSession>;
  /** Chỉ thêm. `add` trả về null nếu trùng: một lượt chỉ một lần vào, một lần ra; mỗi người dùng một mã đúng một lần. */
  events: Pick<Collection<AttendanceEvent>, "list"> & { add(data: Omit<AttendanceEvent, "id">): Promise<AttendanceEvent | null> };
  /** Chỉ thêm. Dòng mới nhất của một lượt là dòng có hiệu lực. */
  adjustments: Pick<Collection<AttendanceAdjustment>, "list" | "create">;
}

/** Lịch từ ảnh (AI). Ảnh gốc tách riêng để danh sách không phải tải nội dung ảnh. */
export interface AiImportRepository {
  imports: Collection<ScheduleImport>;
  images: {
    create(data: Omit<ImportImage, "id">): Promise<ImportImage>;
    /** Kèm nội dung ảnh (nếu chưa bị xóa). */
    get(id: string): Promise<ImportImage | undefined>;
    /** Không kèm nội dung ảnh. */
    list(importId: string): Promise<ImportImage[]>;
    /** Xóa nội dung mọi ảnh của một lần nhập, giữ lại thông tin mô tả. Trả về số ảnh đã xóa. */
    purge(importId: string, at: string): Promise<number>;
  };
}

export interface Repository {
  /** Chạy trọn gói: lỗi giữa chừng thì không ghi gì. Hai thao tác cùng lúc không chen vào nhau. */
  atomic<T>(work: () => Promise<T>): Promise<T>;
  /** Chỉ có tác dụng ở bản xem thử trên web: lấy và lưu dữ liệu mẫu dùng chung giữa các máy chủ. PostgreSQL không cần. */
  refresh(): Promise<void>;
  flush(): Promise<void>;
  stores: {
    list(): Promise<Store[]>;
    get(id: string): Promise<Store | undefined>;
    setPositions(id: string, positionIds: string[]): Promise<void>;
  };
  positions: { list(): Promise<Position[]>; create(data: Omit<Position, "id">): Promise<Position> };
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
    /** Không đổi tên đăng nhập ở đây; dùng `rename` để luôn kiểm tra trùng. */
    update(id: string, data: Partial<Omit<UserAccount, "id" | "username">>): Promise<UserAccount>;
    /** Trả về lý do nếu trùng tên đăng nhập, hoặc nhân viên đã có tài khoản. */
    create(data: Omit<UserAccount, "id">): Promise<UserAccount | "USERNAME" | "EMPLOYEE">;
    rename(id: string, username: string): Promise<boolean>;
  };
  scheduling: SchedulingRepository;
  attendance: AttendanceRepository;
  auth: AuthRepository;
  payroll: PayrollRepository;
  aiImports: AiImportRepository;
  leaveRequests: Collection<LeaveRequest>;
  laborCosts: { list(): Promise<MonthlyLaborCost[]> };
  audit: {
    add(entry: Omit<AuditLogEntry, "id" | "at">): Promise<void>;
    list(limit?: number): Promise<AuditLogEntry[]>;
    /** Bỏ trống entityId = mọi bản ghi của loại này. Mới nhất trước. */
    listFor(entity: string, entityId?: string): Promise<AuditLogEntry[]>;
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
  /* ----- Staff Tactics ----- */
  chibis: Collection<EmployeeChibi>;
  employeeTraits: Collection<EmployeeTrait>;
}
