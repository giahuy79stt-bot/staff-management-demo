import "server-only";
import { repo } from "@/server/repositories";
import { assertCan, PermissionError } from "@/domain/permissions";
import type { Role, UserAccount } from "@/domain/types";

export async function listAccounts(user: UserAccount) {
  assertCan(user, "access.manage");
  const [users, stores, log] = await Promise.all([repo.users.list(), repo.stores.list(), repo.audit.list(20)]);
  const names = Object.fromEntries(users.map((u) => [u.id, u.displayName]));
  return { users, stores, log: log.map((l) => ({ ...l, actorName: names[l.actorId] ?? l.actorId })) };
}

export async function updateAccount(user: UserAccount, input: { userId: string; role: Role; storeIds: string[]; active: boolean; canApproveRanks?: boolean }) {
  assertCan(user, "access.manage");
  if (input.userId === user.id && (input.role !== "OWNER" || !input.active)) {
    throw new PermissionError("Không thể tự hạ quyền hoặc khóa tài khoản của chính mình.");
  }
  const storeIds = input.role === "MANAGER" ? input.storeIds : [];
  // Quyền duyệt hạng chỉ có ý nghĩa với Quản lý (Chủ luôn có quyền này).
  const canApproveRanks = input.role === "MANAGER" && !!input.canApproveRanks;
  const updated = await repo.users.update(input.userId, { role: input.role, storeIds, active: input.active, canApproveRanks });
  await repo.audit.add({ actorId: user.id, action: "ACCESS", entity: "user", entityId: updated.id, summary: `Cập nhật quyền ${updated.displayName}: ${updated.role}${canApproveRanks ? " + duyệt hạng" : ""}${updated.active ? "" : " (đã khóa)"}` });
  return updated;
}
