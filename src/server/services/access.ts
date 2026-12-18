import "server-only";
import { repo } from "@/server/repositories";
import { assertCan, PermissionError } from "@/domain/permissions";
import type { Role, UserAccount } from "@/domain/types";
import { revokeAccess } from "./accounts";

export async function listAccounts(user: UserAccount) {
  assertCan(user, "access.manage");
  const [users, stores, log] = await Promise.all([repo.users.list(), repo.stores.list(), repo.audit.list(500)]);
  const names = Object.fromEntries(users.map((u) => [u.id, u.displayName]));
  return { users, stores, log: log.filter((l) => l.entity !== "salary").slice(0, 20).map((l) => ({ ...l, actorName: names[l.actorId] ?? l.actorId })) };
}

export async function updateAccount(user: UserAccount, input: { userId: string; role: Role; storeIds: string[]; active: boolean; canApproveRanks?: boolean; simpleMode?: boolean }) {
  assertCan(user, "access.manage");
  if (input.userId === user.id && (input.role !== "OWNER" || !input.active)) {
    throw new PermissionError("Không thể tự hạ quyền hoặc khóa tài khoản của chính mình.");
  }
  const target = await repo.users.get(input.userId);
  if (input.active && target?.employeeId && (await repo.employees.get(target.employeeId))?.removal) throw new PermissionError("Nhân viên này đã bị xóa. Hãy khôi phục ở trang Nhân viên để mở lại tài khoản.");
  if (!target) throw new PermissionError("Không tìm thấy tài khoản.");
  if (input.role !== "OWNER" && !target.employeeId) throw new PermissionError("Tài khoản này chưa gắn với hồ sơ nhân viên nên chỉ dùng được cho Chủ doanh nghiệp.");
  const storeIds = input.role === "MANAGER" ? input.storeIds : [];
  // Quyền duyệt hạng chỉ có ý nghĩa với Quản lý (Chủ luôn có quyền này).
  const canApproveRanks = input.role === "MANAGER" && !!input.canApproveRanks;
  const updated = await repo.users.update(input.userId, { role: input.role, storeIds, active: input.active, canApproveRanks, simpleMode: input.role === "OWNER" && !!input.simpleMode });
  if (!updated.active) await revokeAccess(updated.id);
  const picked = (u: UserAccount) => ({ role: u.role, storeIds: u.storeIds, active: u.active, canApproveRanks: !!u.canApproveRanks });
  await repo.audit.add({ actorId: user.id, action: "ACCESS", entity: "user", entityId: updated.id, before: picked(target), after: picked(updated), summary: `Cập nhật quyền ${updated.displayName}: ${updated.role}${canApproveRanks ? " + duyệt hạng" : ""}${updated.active ? "" : " (đã khóa)"}` });
  return updated;
}
