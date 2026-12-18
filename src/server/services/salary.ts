/**
 * XEM LƯƠNG – cửa DUY NHẤT trả mức lương của từng người ra giao diện.
 * Luôn kiểm tra quyền trước, ghi nhật ký xong mới trả số liệu (không ghi được thì không trả).
 * Nhật ký chỉ ghi ai xem của ai, không ghi số tiền.
 */
import "server-only";
import { repo } from "@/server/repositories";
import { assertCan, canViewEmployee, canViewSalary, PermissionError } from "@/domain/permissions";
import type { UserAccount } from "@/domain/types";

const ENTITY = "salary";

export async function viewSalary(user: UserAccount, employeeId: string) {
  if (!canViewSalary(user, employeeId)) throw new PermissionError("Bạn không được xem lương của người khác.");
  const e = await repo.employees.get(employeeId);
  if (!e) return null;
  const summary = user.employeeId === employeeId ? "Xem lương của chính mình" : `Xem lương của ${e.code} – ${e.fullName}`;
  await repo.audit.add({ actorId: user.id, action: "VIEW_SALARY", entity: ENTITY, entityId: employeeId, summary });
  return { payType: e.payType, contractSalary: e.contractSalary };
}

/** Bảng lương hợp đồng của toàn bộ nhân viên ở cả 3 cửa hàng (Chủ, Quản lý). */
export async function listSalaries(user: UserAccount) {
  assertCan(user, "employee.viewSalary");
  const employees = (await repo.employees.list()).filter((e) => !e.removal);
  await repo.audit.add({ actorId: user.id, action: "VIEW_SALARY", entity: ENTITY, entityId: "all", summary: `Xem bảng lương của toàn bộ ${employees.length} nhân viên` });
  return employees.map((e) => ({
    id: e.id, code: e.code, fullName: e.fullName, avatarDataUrl: e.avatarDataUrl, jobTitle: e.jobTitle, primaryStoreId: e.primaryStoreId, contractType: e.contractType, status: e.status,
    payType: e.payType, contractSalary: e.contractSalary,
    /** Quản lý xem được lương mọi cửa hàng nhưng chỉ mở được hồ sơ trong cửa hàng được giao. */
    canOpen: canViewEmployee(user, e),
  }));
}
export type SalaryRow = Awaited<ReturnType<typeof listSalaries>>[number];

/** Ai đã xem lương của ai – chỉ Chủ xem được. */
export async function salaryViewLog(user: UserAccount) {
  assertCan(user, "access.manage");
  const [log, users] = await Promise.all([repo.audit.listFor(ENTITY), repo.users.list()]);
  return log.slice(0, 100).map((l) => ({ id: l.id, at: l.at, summary: l.summary, actorName: users.find((u) => u.id === l.actorId)?.displayName ?? l.actorId }));
}
