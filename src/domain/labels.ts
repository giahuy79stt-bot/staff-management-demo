/** Toàn bộ nhãn tiếng Việt cho các giá trị nghiệp vụ – sửa ở một nơi duy nhất. */
import type {
  ContractType,
  EmployeeStatus,
  Gender,
  LeaveStatus,
  PayType,
  Role,
  ShiftStatus,
  StoreType,
} from "./types";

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
  GAMING: "Gaming center",
};

export const SHIFT_STATUS_LABEL: Record<ShiftStatus, string> = {
  DRAFT: "Nháp",
  PENDING_APPROVAL: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  PUBLISHED: "Đã công bố",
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
