import "server-only";
import { repo } from "@/server/repositories";
import { storeScope } from "@/domain/permissions";
import type { UserAccount } from "@/domain/types";

/** Dữ liệu cho các ô chọn của form nhân viên, đã giới hạn theo phạm vi quyền. */
export async function getFormOptions(user: UserAccount) {
  const scope = storeScope(user);
  const [stores, positions, employees, users] = await Promise.all([repo.stores.list(), repo.positions.list(), repo.employees.list(), repo.users.list()]);
  const managerIds = new Set(users.filter((u) => u.role !== "EMPLOYEE" && u.employeeId).map((u) => u.employeeId));
  return {
    // Cửa hàng chính chỉ được chọn trong phạm vi; làm chéo hiển thị đủ để chọn
    primaryStores: stores.filter((s) => !scope || scope.includes(s.id)).map((s) => ({ id: s.id, name: s.name })),
    crossStores: stores.map((s) => ({ id: s.id, name: s.name })),
    positions: positions.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name })),
    managers: employees.filter((e) => managerIds.has(e.id) || e.positionIds.includes("pos-store-manager") || e.positionIds.includes("pos-shift-lead")).map((e) => ({ id: e.id, name: `${e.fullName} (${e.jobTitle})` })),
  };
}
