/** Toàn bộ nhãn tiếng Việt cho các giá trị nghiệp vụ – sửa ở một nơi duy nhất. */
import type {
  ContractType,
  EmployeeStatus,
  Gender,
  LeaveStatus,
  PayType,
  Role,
  StoreType,
} from "./types";
import type { AssignmentSource, RequestStatus, ScheduleStatus, ShiftKind, SwapStatus } from "./scheduling/types";
import type { BudgetStatus } from "./scheduling/cost";

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Chủ doanh nghiệp",
  MANAGER: "Quản lý",
  EMPLOYEE: "Nhân viên",
};

export const STATUS_LABEL: Record<EmployeeStatus, string> = {
  PROBATION: "Thử việc",
  ACTIVE: "Đang làm",
  ON_LEAVE: "Tạm nghỉ",
  RESIGNED: "Đã nghỉ",
};

export const GENDER_LABEL: Record<Gender, string> = {
  MALE: "Nam",
  FEMALE: "Nữ",
  OTHER: "Khác",
};

export const CONTRACT_LABEL: Record<ContractType, string> = {
  FULL_TIME: "Toàn thời gian",
  PART_TIME: "Bán thời gian",
  PROBATION: "Hợp đồng thử việc",
  SEASONAL: "Thời vụ",
};

export const PAY_TYPE_LABEL: Record<PayType, string> = {
  HOURLY: "Lương theo giờ",
  MONTHLY: "Lương tháng",
  MIXED: "Lương kết hợp",
};

export const STORE_TYPE_LABEL: Record<StoreType, string> = {
  RESTAURANT: "Nhà hàng",
  PHOTOBOOTH: "Photobooth",
  HEALTHY_PHOTOBOOTH: "Sữa chua Hy Lạp, đồ ăn healthy & Photobooth",
  GAMING: "Gaming center",
};

export const SCHEDULE_STATUS_LABEL: Record<ScheduleStatus, string> = {
  DRAFT: "Nháp",
  PROPOSED: "Đề xuất",
  PENDING_APPROVAL: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  PUBLISHED: "Đã công bố",
};

export const SHIFT_KIND_LABEL: Record<ShiftKind, string> = {
  MORNING: "Ca sáng",
  AFTERNOON: "Ca chiều",
  EVENING: "Ca tối",
  CUSTOM: "Ca tùy chỉnh",
};

export const SOURCE_LABEL: Record<AssignmentSource, string> = {
  SUGGESTED: "Hệ thống đề xuất",
  MANUAL: "Xếp tay",
  COPIED: "Sao chép tuần trước",
  SWAP: "Đổi ca",
};

export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Từ chối",
  CANCELLED: "Đã hủy",
};

export const SWAP_STATUS_LABEL: Record<SwapStatus, string> = {
  PENDING_PEER: "Chờ đồng nghiệp",
  PENDING_MANAGER: "Chờ quản lý duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Quản lý từ chối",
  DECLINED: "Đồng nghiệp từ chối",
  CANCELLED: "Đã hủy",
};

export const BUDGET_LABEL: Record<BudgetStatus, string> = {
  NONE: "Chưa đặt ngân sách",
  WITHIN: "Trong ngân sách",
  NEAR: "Gần chạm ngân sách",
  OVER: "Vượt ngân sách",
};

export const LEAVE_STATUS_LABEL: Record<LeaveStatus, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Từ chối",
};

export const WEEKDAY_LABEL = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];

/** Ý nghĩa từng cấp – hiển thị dạng hạng D/C/B/A/S (xem domain/ranking.ts). Dữ liệu vẫn lưu số 1–5. */
export const LEVEL_LABEL: Record<number, string> = {
  1: "Cơ bản",
  2: "Khá",
  3: "Tốt",
  4: "Xuất sắc",
  5: "Ưu tú",
};

export const RANK_CHANGE_STATUS_LABEL = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Từ chối",
} as const;
