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
  | "employee.remove" // xóa (ẩn) và khôi phục nhân viên – chỉ OWNER
  | "employee.viewSensitive" // ngày sinh, địa chỉ, tài liệu hợp đồng
  | "employee.viewSalary" // xem mức lương của MỌI nhân viên, mọi cửa hàng (mỗi lần xem đều ghi nhật ký)
  | "employee.editSalary" // đặt hoặc sửa mức lương, hình thức trả lương (chỉ OWNER)
  | "finance.view" // ngân sách nhân sự và báo cáo chi phí tháng
  | "employee.viewInternalNotes"
  | "skill.view"
  | "skill.assess"
  | "store.view"
  | "store.manage"
  | "access.manage"
  | "account.manage" // tạo, khóa, cấp mã tài khoản nhân viên (quản lý: cửa hàng được giao)
  | "schedule.create"
  | "schedule.approve"
  | "schedule.policy" // quy định lao động, trọng số, ngân sách, giờ nhắc
  | "attendance.manage" // xem, sửa giờ chấm công và mở màn hình QR (quản lý: cửa hàng được giao)
  | "payroll.review" // xem bảng lương, cấu hình lương để rà soát và gửi ý kiến cho Chủ
  | "payroll.configure" // đặt hệ số, ngày lễ, quy tắc tính lương (chỉ Chủ)
  | "payroll.approve" // tạo kỳ, tính, duyệt, ghi nhận thanh toán (chỉ Chủ)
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
    "employee.remove",
    "employee.viewSensitive",
    "employee.viewSalary",
    "employee.editSalary",
    "finance.view",
    "employee.viewInternalNotes",
    "skill.view",
    "skill.assess",
    "store.view",
    "store.manage",
    "access.manage",
    "account.manage",
    "schedule.create",
    "schedule.approve",
    "schedule.policy",
    "attendance.manage",
    "payroll.review",
    "payroll.configure",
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
    // Chủ quyết định 18/12/2026: quản lý XEM được lương mọi nhân viên, không giới hạn cửa hàng.
    // Chỉ là quyền xem – không gồm sửa lương, phụ cấp, thưởng, khấu trừ hay bảng lương, và không mở thêm hồ sơ cá nhân ngoài cửa hàng được giao.
    "employee.viewSalary",
    "skill.view",
    "skill.assess",
    "store.view",
    "account.manage",
    "schedule.create",
    // Chủ quyết định 19/12/2026: quản lý tự sửa giờ chấm công, không cần chủ duyệt. Vẫn bắt buộc lý do và lưu lịch sử.
    "attendance.manage",
    "payroll.review",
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
  "employee.remove": "Xóa và khôi phục nhân viên",
  "employee.viewSensitive": "Xem thông tin cá nhân nhạy cảm",
  "employee.viewSalary": "Xem mức lương của mọi nhân viên (có ghi nhật ký)",
  "employee.editSalary": "Đặt và sửa mức lương, hình thức trả lương",
  "finance.view": "Xem ngân sách và biểu đồ chi phí tháng",
  "employee.viewInternalNotes": "Xem ghi chú nội bộ",
  "skill.view": "Xem Skill Matrix",
  "skill.assess": "Đánh giá kỹ năng",
  "store.view": "Xem cửa hàng",
  "store.manage": "Quản lý cửa hàng",
  "access.manage": "Đặt vai trò và phạm vi cửa hàng",
  "account.manage": "Tạo, khóa, cấp mã tài khoản nhân viên",
  "schedule.create": "Xếp lịch, xử lý đăng ký và đổi ca",
  "schedule.approve": "Duyệt và công bố lịch",
  "schedule.policy": "Quản lý chính sách xếp ca và giờ nhắc",
  "attendance.manage": "Xem, sửa chấm công và mở màn hình QR",
  "payroll.review": "Xem và rà soát bảng lương, cấu hình lương",
  "payroll.configure": "Đặt hệ số, ngày lễ, quy tắc tính lương",
  "payroll.approve": "Tính, duyệt lương và ghi nhận thanh toán",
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

/** Xem lương: chính mình, hoặc người có quyền (OWNER, MANAGER – mọi cửa hàng). Nhân viên không xem được của người khác. */
export function canViewSalary(user: Pick<UserAccount, "role" | "employeeId">, employeeId: string): boolean {
  return user.employeeId === employeeId || can(user, "employee.viewSalary");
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
