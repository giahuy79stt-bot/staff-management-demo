import "server-only";
import { repo } from "@/server/repositories";
import { can, storeScope } from "@/domain/permissions";
import type { UserAccount } from "@/domain/types";
import { localDate, addDaysIso } from "@/lib/format";

export async function getDashboard(user: UserAccount) {
  const scope = storeScope(user);
  const inScope = (storeId: string) => !scope || scope.includes(storeId);
  const today = localDate();
  const weekEnd = addDaysIso(today, 6);
  const [stores, employees, shifts, leaves, costs, positions] = await Promise.all([
    repo.stores.list(),
    repo.employees.list(),
    repo.shifts.listBetween(today, weekEnd),
    repo.leaveRequests.list(),
    repo.laborCosts.list(),
    repo.positions.list(),
  ]);
  const myStores = stores.filter((s) => inScope(s.id));
  const staff = employees.filter((e) => inScope(e.primaryStoreId) && e.status !== "RESIGNED");
  const myShifts = shifts.filter((s) => inScope(s.storeId));
  const todayShifts = myShifts.filter((s) => s.date === today);
  const empName = Object.fromEntries(employees.map((e) => [e.id, e.fullName]));
  const posName = Object.fromEntries(positions.map((p) => [p.id, p.name]));
  const storeName = Object.fromEntries(stores.map((s) => [s.id, s.name]));

  const decorate = (s: (typeof shifts)[number]) => ({
    ...s,
    employeeName: s.employeeId ? empName[s.employeeId] : undefined,
    positionName: posName[s.positionId],
    storeName: storeName[s.storeId],
  });

  return {
    today,
    totals: {
      employees: staff.length,
      active: staff.filter((e) => e.status === "ACTIVE").length,
      probation: staff.filter((e) => e.status === "PROBATION").length,
      onLeave: staff.filter((e) => e.status === "ON_LEAVE").length,
      todayShifts: todayShifts.length,
      todayFilled: todayShifts.filter((s) => s.employeeId).length,
      upcomingShifts: myShifts.filter((s) => s.date > today).length,
      pendingLeaves: leaves.filter((l) => l.status === "PENDING" && inScope(l.storeId)).length,
    },
    todayShifts: todayShifts.map(decorate).sort((a, b) => a.start.localeCompare(b.start)),
    shortages: myShifts.filter((s) => !s.employeeId && s.date <= addDaysIso(today, 3)).map(decorate).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)),
    pendingLeaves: leaves
      .filter((l) => l.status === "PENDING" && inScope(l.storeId))
      .map((l) => ({ ...l, employeeName: empName[l.employeeId], storeName: storeName[l.storeId] })),
    storeStats: myStores.map((s) => {
      const st = staff.filter((e) => e.primaryStoreId === s.id);
      const sh = myShifts.filter((x) => x.storeId === s.id);
      return {
        id: s.id,
        name: s.name,
        color: s.color,
        employees: st.length,
        active: st.filter((e) => e.status === "ACTIVE").length,
        probation: st.filter((e) => e.status === "PROBATION").length,
        onLeave: st.filter((e) => e.status === "ON_LEAVE").length,
        weekShifts: sh.length,
        weekUnfilled: sh.filter((x) => !x.employeeId).length,
      };
    }),
    /** Chi phí nhân sự MẪU – chỉ người được xem lương mới nhận dữ liệu này. */
    laborCost: can(user, "employee.viewSalary")
      ? Array.from(new Set(costs.map((c) => c.month))).map((month) => {
          const row: Record<string, number | string> = { month };
          for (const s of myStores) row[s.name] = costs.find((c) => c.month === month && c.storeId === s.id)?.amount ?? 0;
          return row;
        })
      : null,
  };
}

export async function getMyHome(user: UserAccount) {
  const today = localDate();
  const [shifts, employee, positions, stores] = await Promise.all([
    repo.shifts.listBetween(today, addDaysIso(today, 13)),
    user.employeeId ? repo.employees.get(user.employeeId) : Promise.resolve(undefined),
    repo.positions.list(),
    repo.stores.list(),
  ]);
  const posName = Object.fromEntries(positions.map((p) => [p.id, p.name]));
  const storeName = Object.fromEntries(stores.map((s) => [s.id, s.name]));
  return {
    employee,
    myShifts: shifts
      .filter((s) => s.employeeId && s.employeeId === user.employeeId && s.status === "PUBLISHED")
      .map((s) => ({ ...s, positionName: posName[s.positionId], storeName: storeName[s.storeId] }))
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)),
  };
}
