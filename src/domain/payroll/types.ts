/** TÍNH LƯƠNG – kiểu dữ liệu. Tiền là số nguyên đồng, thời gian là phút, hệ số là phần trăm nguyên (150 = 1,5). */
import type { PayType } from "@/domain/types";

export const TIME_KINDS = ["NORMAL", "OVERTIME", "REST_DAY", "REST_DAY_OVERTIME", "HOLIDAY", "HOLIDAY_OVERTIME"] as const;
export type PayTimeKind = (typeof TIME_KINDS)[number];
export const TIME_KIND_LABEL: Record<PayTimeKind, string> = {
  NORMAL: "Ngày thường", OVERTIME: "Tăng ca", REST_DAY: "Ngày nghỉ", REST_DAY_OVERTIME: "Tăng ca ngày nghỉ", HOLIDAY: "Ngày lễ, Tết", HOLIDAY_OVERTIME: "Tăng ca ngày lễ",
};
/** Mức tối thiểu tham khảo theo Điều 98 Bộ luật Lao động. Chỉ để cảnh báo, không tự áp dụng. */
export const LEGAL_MIN: Record<PayTimeKind, number> = { NORMAL: 100, OVERTIME: 150, REST_DAY: 200, REST_DAY_OVERTIME: 200, HOLIDAY: 300, HOLIDAY_OVERTIME: 300 };
export const LEGAL_MIN_NIGHT = 30;

export type OvertimeBasis = "NONE" | "OVER_DAILY_MINUTES" | "OUTSIDE_SHIFT";
export const OVERTIME_LABEL: Record<OvertimeBasis, string> = { NONE: "Không tính tăng ca", OVER_DAILY_MINUTES: "Quá số giờ mỗi ngày", OUTSIDE_SHIFT: "Ngoài khung giờ ca" };

/** Một bộ hệ số trong một khoảng ngày. Đã lưu thì không sửa: mỗi lần đổi tạo dòng mới, dòng cũ được đánh dấu đã thay. */
export interface RateConfig {
  id: string;
  /** Trống = dùng chung. */
  storeId?: string;
  name: string;
  from: string;
  to?: string;
  overtimeBasis: OvertimeBasis;
  overtimeAfter?: number;
  /** 0 = Thứ 2 … 6 = Chủ nhật. */
  restWeekdays: number[];
  nightPercent?: number;
  nightFrom?: string;
  nightTo?: string;
  values: Record<PayTimeKind, number>;
  replacesId?: string;
  replacedAt?: string;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface PayHoliday {
  id: string;
  date: string;
  name: string;
  /** Lương ngày lễ người lương giờ được hưởng dù không đi làm (phút). */
  paidMinutes: number;
  createdBy: string;
  createdAt: string;
}

export type Proration = "CALENDAR_DAYS" | "STANDARD_DAYS";
export const PRORATION_LABEL: Record<Proration, string> = { CALENDAR_DAYS: "Theo số ngày có hiệu lực trong kỳ", STANDARD_DAYS: "Theo số ngày công thực tế" };
/** Quy tắc chung. Mỗi lần lưu là một phiên bản mới; phiên bản mới nhất được dùng cho lần tính kế tiếp. */
export interface PayrollPolicy {
  id: string;
  version: number;
  proration: Proration;
  /** Số ngày công đủ lương, bắt buộc khi tính theo ngày công. */
  standardDays?: number;
  /** Số giờ chuẩn mỗi tháng để quy lương tháng ra lương giờ khi tính tăng ca, ngày lễ. */
  standardHours?: number;
  /** Làm tròn số phút mỗi lượt về bội số này. 1 = không làm tròn. */
  roundTo: number;
  /** Trừ nghỉ giữa ca cho lượt làm dài từ `breakOver` phút trở lên. */
  breakMinutes: number;
  breakOver: number;
  createdBy: string;
  createdAt: string;
}

export type ComponentKind = "ALLOWANCE" | "BONUS" | "DEDUCTION";
export const COMPONENT_LABEL: Record<ComponentKind, string> = { ALLOWANCE: "Phụ cấp", BONUS: "Thưởng", DEDUCTION: "Khấu trừ" };
export type ComponentBasis = "PER_MONTH" | "PER_SHIFT" | "PER_HOUR";
export const BASIS_LABEL: Record<ComponentBasis, string> = { PER_MONTH: "mỗi kỳ", PER_SHIFT: "mỗi ca", PER_HOUR: "mỗi giờ" };
export interface PayComponent { kind: ComponentKind; name: string; basis: ComponentBasis; amount: number }

/** Hồ sơ lương, mỗi lần đổi là một phiên bản có ngày hiệu lực. */
export interface PayProfile {
  id: string;
  employeeId: string;
  version: number;
  payType: PayType;
  from: string;
  hourlyRate?: number;
  monthlySalary?: number;
  /** Số giờ ngày thường đã nằm trong lương cố định (bắt buộc với MIXED). */
  includedHours?: number;
  components: PayComponent[];
  note: string;
  createdBy: string;
  createdAt: string;
}

export const PAYROLL_STATUSES = ["DRAFT", "CALCULATED", "MANAGER_REVIEW", "OWNER_APPROVED", "PAID"] as const;
export type PayrollStatus = (typeof PAYROLL_STATUSES)[number];
export const PAYROLL_STATUS: Record<PayrollStatus, { label: string; tone: "neutral" | "primary" | "gold" | "xp" | "warning" }> = {
  DRAFT: { label: "Nháp", tone: "neutral" },
  CALCULATED: { label: "Đã tính", tone: "primary" },
  MANAGER_REVIEW: { label: "Quản lý kiểm tra", tone: "gold" },
  OWNER_APPROVED: { label: "Chủ đã duyệt", tone: "warning" },
  PAID: { label: "Đã thanh toán", tone: "xp" },
};

export interface PayrollPeriod { id: string; name: string; from: string; to: string; status: PayrollStatus; createdBy: string; createdAt: string }

/** Khoản phát sinh một lần trong kỳ. Bỏ thì đánh dấu, không xóa. */
export interface PayrollEntry { id: string; periodId: string; employeeId: string; kind: ComponentKind; name: string; amount: number; reason: string; createdBy: string; createdAt: string; voidedAt?: string; voidedBy?: string }

export type PayLineKind = "BASE" | "HOURLY" | "HOLIDAY_PAY" | "NIGHT" | ComponentKind | "CORRECTION";
/** Một dòng trong phiếu lương, truy ngược được về nguồn. */
export interface PayLine {
  kind: PayLineKind;
  label: string;
  /** Cửa hàng chịu chi phí. Trống = chia theo giờ làm. */
  storeId?: string;
  timeKind?: PayTimeKind;
  minutes?: number;
  rate?: number;
  percent?: number;
  amount: number;
  formula: string;
  source: "SHIFT" | "PROFILE" | "COMPONENT" | "ENTRY" | "HOLIDAY" | "RUN";
  sourceId: string;
  /** Giờ theo lịch, giờ vào ra tại lúc tính. */
  evidence?: string;
}
export interface Payslip {
  employeeId: string;
  code: string;
  name: string;
  payType: PayType;
  actualMinutes: number;
  paidMinutes: number;
  gross: number;
  deductions: number;
  net: number;
  lines: PayLine[];
  /** Chi phí (tổng thu nhập) chia theo cửa hàng; tổng luôn bằng `gross`. */
  byStore: Record<string, number>;
}
export interface PayProblem { employeeId: string; name: string; message: string }

/** Một lần tính. Không bao giờ sửa phiếu bên trong; tính lại là phiên bản mới. */
export interface PayrollRun {
  id: string;
  periodId: string;
  version: number;
  status: Exclude<PayrollStatus, "DRAFT">;
  /** Có giá trị = phiên bản điều chỉnh sau duyệt, chỉ chứa phần chênh lệch. */
  correctsRunId?: string;
  reason: string;
  inputHash: string;
  calculatedBy: string;
  calculatedAt: string;
  slips: Payslip[];
  problems: PayProblem[];
}
export interface PayrollApproval { id: string; runId: string; step: "CALCULATE" | "SEND" | "REVIEW_OK" | "REVIEW_ISSUE" | "APPROVE" | "RETURN" | "PAID"; actorId: string; storeIds: string[]; note: string; at: string }
export interface PayrollPayment { id: string; runId: string; employeeId: string; amount: number; paidOn: string; method: "CASH" | "TRANSFER"; reference: string; recordedBy: string; recordedAt: string }
