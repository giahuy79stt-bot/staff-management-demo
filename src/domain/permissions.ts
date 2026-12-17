/**
 * PHÂN QUYỀN – nguồn sự thật duy nhất.
 * Mọi kiểm tra quyền phía máy chủ đều đi qua file này.
 * Giao diện chỉ dùng để ẩn/hiện nút; máy chủ vẫn kiểm tra lại.
 */
import type { Role, UserAccount, Employee } from "./types";

export type Permission =
  | "dashboard.view"
  | "employee.viewAll" // xem nhân viên mọi cửa hàng
  | "employee.viewStore" // xem nhân viên cửa hàng được giao
  | "employee.create"
  | "employee.update"
  | "employee.viewSensitive" // ngày sinh, địa chỉ, tài liệu hợp đồng
  | "employee.viewSalary" // mức lương hợp đồng
  | "employee.viewInternalNotes"
  | "skill.view"
  | "skill.assess"
  | "store.view"
  | "store.manage"
  | "access.manage"
  | "schedule.create"
  | "schedule.approve"
  | "payroll.propose"
  | "payroll.approve"
  | "card.view" // xem Employee Card của mọi nhân viên (chỉ thông tin không nhạy cảm)
  | "card.edit" // tạo, sửa thẻ (trong phạm vi cửa hàng)
  | "card.manage" // quản lý mẫu thẻ và bộ chỉ số
  | "rank.propose" // đề xuất/đánh giá hạng D–S
  | "rank.approve"; // duyệt thay đổi hạng

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  OWNER: [
    "dashboard.view",
    "employee.viewAll",
    "employee.viewStore",
    "employee.create",
    "employee.update",
    "employee.viewSensitive",
    "employee.viewSalary",
    "employee.viewInternalNotes",
    "skill.view",
    "skill.assess",
    "store.view",
    "store.manage",
    "access.manage",
    "schedule.create",
    "schedule.approve",
    "payroll.propose",
    "payroll.approve",
    "card.view",
    "card.edit",
    "card.manage",
    "rank.propose",
    "rank.approve",
  ],
  MANAGER: [
    "dashboard.view",
    "employee.viewStore",
    "employee.create",
    "employee.update",
    "employee.viewSensitive",
    "employee.viewInternalNotes",
    // Chưa có quyết định của chủ: quản lý KHÔNG xem mức lương (mặc định an toàn).
    "skill.view",
    "skill.assess",
    "store.view",
    "schedule.create",
    "payroll.propose",
    "card.view",
    "card.edit",
    "rank.propose",
    // "rank.approve": chỉ khi chủ bật canApproveRanks cho tài khoản (xem canApproveRank).
  ],
  EMPLOYEE: ["skill.view", "card.view"],
};

export const PERMISSION_LABEL: Record<Permission, string> = {
  "dashboard.view": "Xem bảng điều khiển",
  "employee.viewAll": "Xem nhân viên tất cả cửa hàng",
  "employee.viewStore": "Xem nhân viên cửa hàng được giao",
  "employee.create": "Thêm nhân viên",
  "employee.update": "Sửa hồ sơ nhân viên",
  "employee.viewSensitive": "Xem thông tin cá nhân nhạy cảm",
  "employee.viewSalary": "Xem mức lương hợp đồng",
  "employee.viewInternalNotes": "Xem ghi chú nội bộ",
  "skill.view": "Xem Skill Matrix",
  "skill.assess": "Đánh giá kỹ năng",
  "store.view": "Xem cửa hàng",
  "store.manage": "Quản lý cửa hàng",
  "access.manage": "Quản lý tài khoản và phân quyền",
  "schedule.create": "Xếp lịch (giai đoạn sau)",
  "schedule.approve": "Duyệt lịch (giai đoạn sau)",
  "payroll.propose": "Đề xuất bảng lương (giai đoạn sau)",
  "payroll.approve": "Duyệt bảng lương (giai đoạn sau)",
  "card.view": "Xem Employee Card",
  "card.edit": "Tạo, sửa Employee Card",
  "card.manage": "Quản lý mẫu thẻ và bộ chỉ số",
  "rank.propose": "Đề xuất hạng D/C/B/A/S",
  "rank.approve": "Duyệt thay đổi hạng",
};

export function can(user: Pick<UserAccount, "role">, permission: Permission): boolean {
  return ROLE_PERMISSIONS[user.role].includes(permission);
}

/** Người dùng có được xem hồ sơ nhân viên này không? */
export function canViewEmployee(user: UserAccount, employee: Employee): boolean {
  if (can(user, "employee.viewAll")) return true;
  if (user.employeeId === employee.id) return true;
  if (can(user, "employee.viewStore")) {
    const stores = [employee.primaryStoreId, ...employee.crossStoreIds];
    return stores.some((s) => user.storeIds.includes(s));
  }
  return false;
}

/** Sửa hồ sơ: OWNER mọi người; MANAGER chỉ nhân viên có cửa hàng chính thuộc phạm vi. */
export function canEditEmployee(user: UserAccount, employee: Employee): boolean {
  if (!can(user, "employee.update")) return false;
  if (can(user, "employee.viewAll")) return true;
  return user.storeIds.includes(employee.primaryStoreId);
}

/** Tạo/sửa thẻ: OWNER mọi người; MANAGER nhân viên có cửa hàng chính thuộc phạm vi. Nhân viên: không. */
export function canEditCard(user: UserAccount, employee: Pick<Employee, "primaryStoreId">): boolean {
  if (!can(user, "card.edit")) return false;
  if (user.role === "OWNER") return true;
  return user.storeIds.includes(employee.primaryStoreId);
}

/** Đề xuất hạng: cùng phạm vi như sửa thẻ, và KHÔNG được đề xuất cho chính mình. */
export function canProposeRank(user: UserAccount, employee: Pick<Employee, "id" | "primaryStoreId">): boolean {
  if (user.employeeId === employee.id) return false;
  if (!can(user, "rank.propose")) return false;
  return user.role === "OWNER" || user.storeIds.includes(employee.primaryStoreId);
}

/**
 * Duyệt hạng: OWNER luôn được; MANAGER chỉ khi được chủ cấp quyền (canApproveRanks)
 * và nhân viên thuộc cửa hàng được giao. Không ai duyệt hạng của chính mình.
 */
export function canApproveRank(user: UserAccount, employee: Pick<Employee, "id" | "primaryStoreId">): boolean {
  if (user.employeeId === employee.id) return false;
  if (can(user, "rank.approve")) return true;
  return user.role === "MANAGER" && !!user.canApproveRanks && user.storeIds.includes(employee.primaryStoreId);
}

/** Cửa hàng mà người dùng được phép thao tác. `null` = tất cả. */
export function storeScope(user: UserAccount): string[] | null {
  if (user.role === "OWNER") return null;
  return user.storeIds;
}

export class PermissionError extends Error {
  constructor(message = "Bạn không có quyền thực hiện thao tác này.") {
    super(message);
    this.name = "PermissionError";
  }
}

export function assertCan(user: UserAccount, permission: Permission) {
  if (!can(user, permission)) throw new PermissionError();
}
