import "server-only";
import { repo } from "@/server/repositories";
import { assertCan, storeScope } from "@/domain/permissions";
import type { UserAccount } from "@/domain/types";
import { toView } from "./employees";

export async function listStoresOverview(user: UserAccount) {
  assertCan(user, "store.view");
  const scope = storeScope(user);
  const [stores, employees, positions] = await Promise.all([repo.stores.list(), repo.employees.list(), repo.positions.list()]);
  return stores
    .filter((s) => !scope || scope.includes(s.id))
    .map((s) => {
      const staff = employees.filter((e) => e.primaryStoreId === s.id && e.status !== "RESIGNED");
      const cross = employees.filter((e) => e.crossStoreIds.includes(s.id) && e.status !== "RESIGNED");
      return {
        store: s,
        managers: employees.filter((e) => s.managerIds.includes(e.id)).map((e) => ({ id: e.id, fullName: e.fullName })),
        positions: positions.filter((p) => s.positionIds.includes(p.id)),
        staffCount: staff.length,
        activeCount: staff.filter((e) => e.status === "ACTIVE").length,
        probationCount: staff.filter((e) => e.status === "PROBATION").length,
        onLeaveCount: staff.filter((e) => e.status === "ON_LEAVE").length,
        crossCount: cross.length,
      };
    });
}

export async function getStoreDetail(user: UserAccount, id: string) {
  const all = await listStoresOverview(user);
  const found = all.find((s) => s.store.id === id);
  if (!found) return null;
  const employees = await repo.employees.list();
  const positions = await repo.positions.list();
  const staff = employees
    .filter((e) => (e.primaryStoreId === id || e.crossStoreIds.includes(id)) && e.status !== "RESIGNED")
    .map((e) => ({ ...toView(user, e), isCross: e.primaryStoreId !== id }));
  const byPosition = positions
    .filter((p) => found.store.positionIds.includes(p.id))
    .map((p) => ({ position: p, count: staff.filter((e) => e.positionIds.includes(p.id)).length }));
  return { ...found, staff, byPosition };
}
