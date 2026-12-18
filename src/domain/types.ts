/**
 * Kiểu dữ liệu nghiệp vụ dùng chung cho toàn hệ thống.
 * Đây là "ngôn ngữ chung" giữa giao diện, lớp nghiệp vụ và database.
 * Khi kết nối PostgreSQL (Prisma), các bảng trong prisma/schema.prisma
 * phải khớp với các kiểu ở đây.
 */

export type Role = "OWNER" | "MANAGER" | "EMPLOYEE";

export type EmployeeStatus = "PROBATION" | "ACTIVE" | "ON_LEAVE" | "RESIGNED";
export type Gender = "MALE" | "FEMALE" | "OTHER";
export type ContractType = "FULL_TIME" | "PART_TIME" | "PROBATION" | "SEASONAL";
/** Mixed: lương giờ, lương tháng, hoặc kết hợp (đã chốt cho giai đoạn Payroll). */
export type PayType = "HOURLY" | "MONTHLY" | "MIXED";
export type StoreType = "RESTAURANT" | "PHOTOBOOTH" | "HEALTHY_PHOTOBOOTH" | "GAMING";
export type SkillLevel = 1 | 2 | 3 | 4 | 5;
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Thứ 2 ... 6 = Chủ nhật

export interface Store {
  id: string;
  code: string;
  name: string;
  type: StoreType;
  address: string;
  /** Màu nhận diện cửa hàng (chỉ dùng cho nhãn và lịch). */
  color: string;
  managerIds: string[];
  positionIds: string[];
  active: boolean;
}

export interface Position {
  id: string;
  name: string;
  description: string;
  /** Kỹ năng bắt buộc và cấp tối thiểu để đảm nhiệm vị trí. */
  requirements: { skillId: string; minLevel: SkillLevel }[];
  active: boolean;
}

export interface Skill {
  id: string;
  name: string;
  category: string;
  active: boolean;
}

export interface AvailabilitySlot {
  weekday: Weekday;
  from: string; // "08:00"
  to: string; // "14:00"
}

export interface ContractDocument {
  id: string;
  name: string;
  uploadedAt: string;
}

export interface Employee {
  id: string;
  code: string; // NV0001 – tự động
  fullName: string;
  avatarDataUrl?: string;
  birthDate: string; // YYYY-MM-DD
  gender: Gender;
  phone: string;
  email: string;
  address: string;
  startDate: string;
  primaryStoreId: string;
  crossStoreIds: string[];
  jobTitle: string; // Chức vụ
  positionIds: string[]; // Vị trí công việc
  directManagerId?: string;
  contractType: ContractType;
  payType: PayType;
  /** Mức lương theo hợp đồng (VND). Dữ liệu nhạy cảm – chỉ OWNER xem. */
  contractSalary: number;
  status: EmployeeStatus;
  /** Có giá trị = đã xóa khỏi danh sách. Giữ lại để lịch sử vẫn đúng tên và để khôi phục. */
  removal?: { at: string; by: string; previousStatus: EmployeeStatus; lockedAccountId?: string };
  availability: AvailabilitySlot[];
  preferredShifts: string;
  documents: ContractDocument[];
  /** Ghi chú nội bộ – không hiển thị cho nhân viên. */
  internalNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SkillAssessment {
  id: string;
  employeeId: string;
  skillId: string;
  storeId: string;
  level: SkillLevel;
  assessorId: string;
  assessedAt: string;
  note: string;
}

export interface Certification {
  id: string;
  employeeId: string;
  name: string;
  issuer: string;
  issuedAt: string;
  expiresAt?: string;
}

export interface UserAccount {
  id: string;
  /** Duy nhất, chữ thường. Thường là mã nhân viên hoặc số điện thoại. Mật khẩu KHÔNG nằm ở đây. */
  username: string;
  /** Đã tự đặt mật khẩu lần đầu. */
  activated: boolean;
  lastLoginAt?: string;
  /** Đang chờ người quản lý cấp mã đặt lại mật khẩu. */
  resetRequestedAt?: string;
  displayName: string;
  role: Role;
  /** Hồ sơ nhân viên gắn với tài khoản (nếu có). */
  employeeId?: string;
  /** Cửa hàng được giao (MANAGER). OWNER thấy tất cả. */
  storeIds: string[];
  /** Quản lý được chủ cấp quyền duyệt hạng D/C/B/A/S (trong cửa hàng được giao). */
  canApproveRanks?: boolean;
  active: boolean;
  /** Mở giao diện đơn giản (ưu tiên điện thoại) thay cho trang Tổng quan. */
  simpleMode?: boolean;
}

/* ----- Nghỉ phép, chi phí, nhật ký (kiểu của module Xếp ca: src/domain/scheduling/types.ts) ----- */

export type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface LeaveRequest {
  id: string;
  employeeId: string;
  storeId: string;
  from: string;
  to: string;
  reason: string;
  status: LeaveStatus;
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
}

export interface MonthlyLaborCost {
  month: string; // YYYY-MM
  storeId: string;
  amount: number; // VND – dữ liệu mẫu
}

export interface AuditLogEntry {
  id: string;
  at: string;
  actorId: string;
  action: string;
  entity: string;
  entityId: string;
  summary: string;
  /** Giá trị trước và sau khi thay đổi (nếu có). */
  before?: unknown;
  after?: unknown;
}

/* ----- EMPLOYEE CARD STUDIO + XẾP HẠNG D/C/B/A/S ----- */

/** Chỉ số hiển thị trên thẻ (COOKING, SPEED…). Khác với kỹ năng chi tiết của Skill Matrix. */
export interface CardStat {
  id: string;
  code: string; // "COOKING" – hiển thị trên thẻ
  label: string; // "Nấu ăn" – tiếng Việt
  active: boolean;
}

/**
 * Bộ chỉ số áp dụng cho thẻ.
 * positionId rỗng = bộ mặc định của cửa hàng; có positionId = bộ riêng cho vị trí tại cửa hàng đó.
 */
export interface StatProfile {
  id: string;
  storeId: string;
  positionId?: string;
  statIds: string[];
  updatedAt: string;
}

/** "OVERALL" = hạng tổng thể; còn lại là id của CardStat. */
export type RankTarget = string;
export const OVERALL: RankTarget = "OVERALL";

export type RankChangeStatus = "PENDING" | "APPROVED" | "REJECTED";

/**
 * Mỗi lần đề xuất/đánh giá hạng là một dòng mới – không ghi đè (lịch sử đầy đủ).
 * Hạng hiện tại = dòng APPROVED mới nhất của (nhân viên, mục).
 */
export interface RankChange {
  id: string;
  employeeId: string;
  target: RankTarget;
  /** Cấp cũ (1–5) tại thời điểm đề xuất; không có = chưa từng đánh giá. */
  fromLevel?: SkillLevel;
  toLevel: SkillLevel;
  note: string;
  status: RankChangeStatus;
  proposedBy: string; // UserAccount.id
  proposedAt: string; // ISO datetime
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export type CardStyle = "prism" | "aurora" | "carbon";
export type CardPattern = "holo" | "hex" | "lines" | "none";

/** Mẫu thẻ – chủ doanh nghiệp quản lý. */
export interface CardTemplate {
  id: string;
  name: string;
  description: string;
  style: CardStyle;
  pattern: CardPattern;
  active: boolean;
  createdAt: string;
}

/** "AUTO" = màu theo hạng tổng thể; hoặc chọn bảng màu của một hạng. */
export type CardColorTheme = "AUTO" | "D" | "C" | "B" | "A" | "S";

/** Những gì được phép chỉnh trên thẻ – KHÔNG có dữ liệu nhạy cảm. */
export interface CardConfig {
  templateId: string;
  colorTheme: CardColorTheme;
  /** Ảnh riêng cho thẻ (data URL). Không có = dùng ảnh hồ sơ. */
  avatarDataUrl?: string;
  /** Tên hiển thị trên thẻ (mặc định = tên gọi). */
  displayName: string;
  /** Câu khẩu hiệu ngắn. */
  tagline: string;
  showStore: boolean;
  showJobTitle: boolean;
  showXp: boolean;
  showLevel: boolean;
  showBadges: boolean;
  /** Huy hiệu được chọn hiển thị (tối đa 3). */
  badgeIds: string[];
}

/** Thẻ đang dùng – gắn vào hồ sơ nhân viên. */
export interface EmployeeCard {
  employeeId: string;
  version: number;
  config: CardConfig;
  updatedBy: string;
  updatedAt: string;
}

/** Lịch sử phiên bản thẻ. */
export interface CardVersion {
  id: string;
  employeeId: string;
  version: number;
  config: CardConfig;
  savedBy: string;
  savedAt: string;
  note: string;
}

/** Huy hiệu thành tích đã đạt (dữ liệu mẫu cho tới khi có module Chấm công/XP). */
export interface EmployeeBadge {
  employeeId: string;
  badgeId: string;
  awardedAt: string;
}

/** XP và Level – DỮ LIỆU MẪU, chờ chủ chốt quy tắc XP. Không ảnh hưởng hạng. */
export interface EmployeeProgress {
  employeeId: string;
  xp: number;
  level: number;
}
