/** CHẤM CÔNG – lần quét gốc và điều chỉnh. Hai bảng này chỉ thêm, không sửa, không xóa. */
export interface AttendanceSettings {
  storeId: string;
  /** Bao lâu đổi mã QR một lần (giây). */
  qrSeconds: number;
  /** Quét trước giờ ca tối đa bao nhiêu phút thì vẫn tính là vào ca đó. Sớm hơn thì ghi là ngoài lịch. */
  earlyOpenMinutes: number;
  /** Trễ hoặc về sớm quá số phút này mới bị đánh dấu. Không ảnh hưởng số giờ được tính. */
  graceMinutes: number;
}
export const DEFAULT_ATTENDANCE: Omit<AttendanceSettings, "storeId"> = { qrSeconds: 30, earlyOpenMinutes: 120, graceMinutes: 5 };

/** Một lần quản lý mở màn hình QR ở cửa hàng. Đóng thì mọi mã của lần mở đó hết hiệu lực. */
export interface AttendanceQrSession {
  id: string;
  storeId: string;
  qrSeconds: number;
  openedBy: string;
  openedAt: string;
  expiresAt: string;
  closedAt?: string;
}

export type AttendanceKind = "CHECK_IN" | "CHECK_OUT";

export interface AttendanceEvent {
  id: string;
  /** Lượt làm việc mà lần quét thuộc về. Mỗi lượt chỉ có một lần vào và một lần ra. */
  recordKey: string;
  employeeId: string;
  storeId: string;
  kind: AttendanceKind;
  /** Giờ máy chủ (ISO). */
  serverTime: string;
  /** Trống = ngoài lịch. */
  shiftId?: string;
  shiftName?: string;
  /** Giờ theo lịch tại lúc quét, để sau này lịch đổi vẫn đối chiếu được. */
  plannedStart?: string;
  plannedEnd?: string;
  qrSessionId: string;
  tokenHash: string;
  /** Chỉ loại thiết bị, ví dụ "iPhone, Safari". */
  device: string;
}

export interface AttendanceAdjustment {
  id: string;
  recordKey: string;
  employeeId: string;
  storeId: string;
  shiftId?: string;
  workDate: string;
  /** Vắng hoặc không tính lượt này. */
  absent: boolean;
  beforeIn?: string;
  beforeOut?: string;
  afterIn?: string;
  afterOut?: string;
  reason: string;
  by: string;
  at: string;
}

export type AttendanceStatus = "NOT_IN" | "IN" | "DONE" | "LATE" | "EARLY" | "MISSING_IN" | "MISSING_OUT" | "OFF_SCHEDULE" | "ABSENT" | "NEEDS_CHECK";
export const ATTENDANCE_STATUS: Record<AttendanceStatus, { label: string; tone: "neutral" | "primary" | "xp" | "gold" | "danger" | "warning" }> = {
  NOT_IN: { label: "Chưa vào ca", tone: "neutral" },
  IN: { label: "Đã vào ca", tone: "primary" },
  DONE: { label: "Đã tan ca", tone: "xp" },
  LATE: { label: "Đi trễ", tone: "warning" },
  EARLY: { label: "Về sớm", tone: "warning" },
  MISSING_IN: { label: "Thiếu check-in", tone: "danger" },
  MISSING_OUT: { label: "Thiếu check-out", tone: "danger" },
  OFF_SCHEDULE: { label: "Ngoài lịch", tone: "gold" },
  ABSENT: { label: "Vắng, không tính", tone: "neutral" },
  NEEDS_CHECK: { label: "Cần xác nhận", tone: "danger" },
};
