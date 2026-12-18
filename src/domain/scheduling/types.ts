/** Kiểu dữ liệu của module Xếp ca (Smart Scheduling). Khớp với prisma/schema.prisma. */
import type { ContractType } from "@/domain/types";

export type ScheduleStatus = "DRAFT" | "PROPOSED" | "PENDING_APPROVAL" | "APPROVED" | "PUBLISHED";

/** Lịch của MỘT cửa hàng trong MỘT tuần (bắt đầu Thứ 2). */
export interface Schedule {
  id: string;
  storeId: string;
  weekStart: string; // YYYY-MM-DD, luôn là Thứ 2
  /** Suy ra từ trạng thái các ca trong tuần (rollupStatus), không lưu riêng. */
  status: ScheduleStatus;
  /** Số bản công bố của tuần này. */
  revision: number;
  createdAt: string;
  updatedAt: string;
}
export type ScheduleRow = Omit<Schedule, "status">;

/** Một ca làm của một cửa hàng. end <= start nghĩa là ca qua đêm, kết thúc ngày hôm sau. */
export interface WorkShift {
  id: string;
  scheduleId: string;
  storeId: string;
  templateId?: string;
  name: string;
  date: string;
  start: string; // HH:mm
  end: string;
  status: ScheduleStatus;
  /** Số lần ca này đã công bố. > 0 nghĩa là nhân viên đang thấy ca này. */
  revision: number;
  submittedBy?: string;
  submittedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  publishedBy?: string;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

/** Một vị trí cần người trong ca làm. */
export interface ShiftRow {
  id: string;
  workShiftId: string;
  positionId: string;
  headcount: number;
}

/** Dòng vị trí kèm thông tin của ca làm chứa nó. */
export interface Shift extends ShiftRow, Pick<WorkShift, "scheduleId" | "storeId" | "templateId" | "name" | "date" | "start" | "end" | "status"> {}

export type AssignmentSource = "SUGGESTED" | "MANUAL" | "COPIED" | "SWAP";

export interface ShiftAssignment {
  id: string;
  shiftId: string;
  employeeId: string;
  source: AssignmentSource;
  assignedBy: string;
  assignedAt: string;
}

export type ShiftKind = "MORNING" | "AFTERNOON" | "EVENING" | "CUSTOM";

export interface ShiftTemplate {
  id: string;
  storeId: string;
  name: string;
  kind: ShiftKind;
  start: string;
  end: string;
  weekdays: number[]; // 0 = Thứ 2 ... 6 = Chủ nhật
  demand: { positionId: string; headcount: number }[];
  active: boolean;
}

export type AvailabilityKind = "AVAILABLE" | "UNAVAILABLE";

/** Khai báo rảnh/bận cho một ngày cụ thể. Cả ngày = 00:00–24:00. */
export interface AvailabilityEntry {
  id: string;
  employeeId: string;
  date: string;
  kind: AvailabilityKind;
  from: string;
  to: string;
  note: string;
}

/** Đánh dấu nhân viên đã khai báo xong cho một tuần (dùng để nhắc nhở). */
export interface AvailabilitySubmission {
  id: string;
  employeeId: string;
  weekStart: string;
  submittedAt: string;
}

export type RequestStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

/** Đăng ký ca mong muốn (trước khi có lịch chính thức). */
export interface ShiftRequest {
  id: string;
  employeeId: string;
  storeId: string;
  templateId: string;
  date: string;
  status: RequestStatus;
  note: string;
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
}

export type SwapStatus = "PENDING_PEER" | "PENDING_MANAGER" | "APPROVED" | "REJECTED" | "DECLINED" | "CANCELLED";

export interface ShiftSwapRequest {
  id: string;
  storeId: string;
  shiftId: string;
  requesterId: string; // Employee.id
  peerId: string; // Employee.id
  /** Người gửi sẵn sàng nhận lại một ca của đồng nghiệp. */
  allowExchange: boolean;
  /** Ca đồng nghiệp chọn đổi lại (nếu có). */
  returnShiftId?: string;
  reason: string;
  status: SwapStatus;
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
}

export interface ScoreWeights {
  skill: number;
  availability: number;
  balance: number;
  cost: number;
  continuity: number;
  preference: number;
}

export interface ReminderSettings {
  enabled: boolean;
  /** Các mốc đều nằm trong tuần NGAY TRƯỚC tuần cần xếp. 0 = Thứ 2. */
  openWeekday: number;
  openTime: string;
  deadlineWeekday: number;
  deadlineTime: string;
  lastCallHours: number;
  managerDeadlineWeekday: number;
  managerDeadlineTime: string;
}

/**
 * Giới hạn giờ làm do OWNER tạo riêng, chỉ áp dụng cho đúng loại hợp đồng hoặc đúng người đã chọn.
 * Hệ thống KHÔNG có giới hạn mặc định. null = giới hạn này không quy định mục đó.
 */
export interface WorkLimit {
  id: string;
  name: string;
  basis: "LEGAL" | "CONTRACT";
  contractTypes: ContractType[];
  employeeIds: string[];
  maxHoursPerDay: number | null;
  maxHoursPerWeek: number | null;
  minRestHours: number | null;
  minDaysOffPerWeek: number | null;
}

/** Nguyện vọng của từng người về số giờ mỗi tuần – không bắt buộc, không phải giới hạn. */
export interface WorkPreference {
  id: string;
  employeeId: string;
  targetHours: number | null;
  updatedAt: string;
}

/** Chính sách xếp ca – chỉ OWNER sửa. */
export interface SchedulingRules {
  weights: ScoreWeights;
  /** Rỗng = giờ làm linh hoạt, không chặn theo số giờ. */
  limits: WorkLimit[];
  /** Cảnh báo khi một người nhiều giờ hơn mức giữa của đồng nghiệp từ bao nhiêu %. Không chặn ai. */
  hoursGapPercent: number;
  /** Số giờ quy đổi lương tháng ra lương giờ (chỉ để ước tính). */
  monthlyHours: number;
  weeklyBudget: Record<string, number>;
  budgetWarnPercent: number;
  reminders: ReminderSettings;
}

export interface ScoreBreakdown extends ScoreWeights {
  total: number; // 0..100
}

export interface ProposalItem {
  shiftId: string;
  employeeId: string;
  breakdown: ScoreBreakdown;
  reasons: string[];
}

export interface Shortage {
  shiftId: string;
  missing: number;
  /** Nguyên nhân gộp, ví dụ "3 người chưa đủ hạng kỹ năng". */
  summary: string[];
  people: { employeeId: string; messages: string[] }[];
}

/** Một lần máy đề xuất – chưa có tác dụng cho tới khi quản lý bấm áp dụng. */
export interface SchedulingProposal {
  id: string;
  scheduleId: string;
  status: "PENDING" | "APPLIED" | "DISCARDED";
  createdBy: string;
  createdAt: string;
  items: ProposalItem[];
  shortages: Shortage[];
}

export interface PublishedShift extends Omit<Shift, "scheduleId" | "status"> {
  employeeIds: string[];
}

/** Bản lịch chính thức nhân viên nhìn thấy – mỗi lần công bố là một bản mới. */
export interface SchedulePublication {
  id: string;
  scheduleId: string;
  storeId: string;
  weekStart: string;
  revision: number;
  publishedBy: string;
  publishedAt: string;
  shifts: PublishedShift[];
}

export interface AppNotification {
  id: string;
  userId: string;
  /** Khóa chống gửi trùng cùng một lời nhắc. */
  dedupeKey: string;
  kind: "REMINDER" | "EVENT";
  title: string;
  body: string;
  href: string;
  createdAt: string;
  readAt?: string;
}
