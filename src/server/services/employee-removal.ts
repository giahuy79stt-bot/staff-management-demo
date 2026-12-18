/**
 * XÓA NHÂN VIÊN = ẨN, KHÔI PHỤC ĐƯỢC (quyết định của chủ 18/12/2026). Chỉ chủ doanh nghiệp thực hiện.
 * Người bị xóa biến mất khỏi danh sách và các ca CHƯA bắt đầu, tài khoản bị khóa.
 * Ca đã làm, giờ làm, kỹ năng, thẻ và nhật ký giữ nguyên.
 */
import "server-only";
import { repo } from "@/server/repositories";
import { assertCan, PermissionError } from "@/domain/permissions";
import type { UserAccount } from "@/domain/types";
import { hasStarted, vnNow } from "@/domain/scheduling/time";
import { revokeAccess } from "./accounts";
import { isManagerOf, logSchedule, notify, SchedulingError, shiftLabel, withdrawFromPublications } from "./scheduling/core";

const s = repo.scheduling;

/** Các lượt phân công chưa bắt đầu của một người. */
async function upcoming(employeeId: string) {
  const now = vnNow();
  const rows = await Promise.all((await s.assignments.list({ employeeId })).map(async (a) => ({ a, shift: await s.shifts.get(a.shiftId) })));
  return rows.flatMap(({ a, shift }) => (shift && !hasStarted(shift, now) ? [{ a, shift }] : []));
}

async function load(user: UserAccount, id: string) {
  assertCan(user, "employee.remove");
  const employee = await repo.employees.get(id);
  if (!employee) throw new SchedulingError("Không tìm thấy nhân viên.");
  return { employee, account: (await repo.users.list()).find((u) => u.employeeId === id) };
}

/** Báo trước hậu quả để người xóa cân nhắc. */
export async function removalImpact(user: UserAccount, id: string) {
  await load(user, id);
  return { shifts: (await upcoming(id)).length };
}

export async function removeEmployee(user: UserAccount, id: string) {
  const { employee, account } = await load(user, id);
  if (employee.removal) throw new SchedulingError("Nhân viên này đã được xóa trước đó.");
  if (user.employeeId === id) throw new PermissionError("Không thể xóa hồ sơ của chính mình.");
  if (account?.role === "OWNER") throw new PermissionError("Đây là hồ sơ của một chủ doanh nghiệp. Hãy đổi vai trò tài khoản trước.");
  const at = new Date().toISOString();
  const freed = await upcoming(id);

  await repo.employees.update(id, {
    status: "RESIGNED",
    removal: { at, by: user.id, previousStatus: employee.status, lockedAccountId: account?.active ? account.id : undefined },
  });
  if (account?.active) await repo.users.update(account.id, { active: false });
  if (account) await revokeAccess(account.id);

  for (const { a, shift } of freed) {
    await s.assignments.remove(a.id);
    await logSchedule(user, shift.scheduleId, "UNASSIGN", `Bỏ ${employee.fullName} khỏi ${shiftLabel(shift)} vì đã xóa nhân viên`);
  }
  await withdrawFromPublications(user, id);

  const decided = { decidedBy: user.id, decidedAt: at };
  for (const r of await s.shiftRequests.list({ employeeId: id })) if (r.status === "PENDING" || r.status === "APPROVED") await s.shiftRequests.update(r.id, { status: "CANCELLED", ...decided });
  for (const r of await s.swapRequests.list()) if (r.status.startsWith("PENDING") && (r.requesterId === id || r.peerId === id)) await s.swapRequests.update(r.id, { status: "CANCELLED", ...decided });
  for (const l of await repo.leaveRequests.list({ employeeId: id, status: "PENDING" })) await repo.leaveRequests.update(l.id, { status: "REJECTED", ...decided });

  await repo.audit.add({
    actorId: user.id, action: "REMOVE", entity: "employee", entityId: id, summary: `Xóa nhân viên ${employee.code} – ${employee.fullName}${freed.length ? `, bỏ khỏi ${freed.length} ca sắp tới` : ""}`,
    before: { status: employee.status, assignments: freed.map(({ a }) => a) },
  });
  for (const storeId of new Set(freed.map(({ shift }) => shift.storeId))) {
    const n = freed.filter(({ shift }) => shift.storeId === storeId).length;
    await notify(user, isManagerOf(storeId), { title: `${employee.fullName} đã nghỉ`, body: `${n} ca sắp tới vừa trống chỗ, hãy xếp người thay.`, href: `/lich-lam-viec?ch=${storeId}` });
  }
  return { name: employee.fullName, freed: freed.length };
}

/** Khôi phục hồ sơ và tài khoản. Ca cũ không tự quay lại vì có thể đã có người khác làm. */
export async function restoreEmployee(user: UserAccount, id: string) {
  const { employee } = await load(user, id);
  if (!employee.removal) throw new SchedulingError("Nhân viên này chưa bị xóa.");
  const { previousStatus, lockedAccountId } = employee.removal;
  await repo.employees.update(id, { status: previousStatus, removal: undefined });
  if (lockedAccountId) await repo.users.update(lockedAccountId, { active: true });
  await repo.audit.add({ actorId: user.id, action: "RESTORE", entity: "employee", entityId: id, summary: `Khôi phục nhân viên ${employee.code} – ${employee.fullName}` });
  return employee.fullName;
}

export async function listRemoved(user: UserAccount) {
  assertCan(user, "employee.remove");
  return (await repo.employees.list())
    .flatMap((e) => (e.removal ? [{ id: e.id, code: e.code, name: e.fullName, jobTitle: e.jobTitle, at: e.removal.at }] : []))
    .sort((a, b) => b.at.localeCompare(a.at));
}
