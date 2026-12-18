/** Dữ liệu cho Staff Tactics và giao diện đơn giản: bảng lịch của tuần kèm nhận diện từng người. */
import "server-only";
import { repo } from "@/server/repositories";
import { assertCan, canViewEmployee } from "@/domain/permissions";
import { hourlyRate, shiftCost } from "@/domain/scheduling/cost";
import { weekStartOf } from "@/domain/scheduling/time";
import type { UserAccount } from "@/domain/types";
import { getFaces } from "../people";
import { getBoard } from "./board";
import { inScope, loadContext } from "./core";

export async function getTactics(user: UserAccount, date: string) {
  const board = await getBoard(user, weekStartOf(date));
  const [{ ctx, shifts }, stores, skills] = await Promise.all([loadContext(date), repo.stores.list(), repo.skills.list()]);
  const storeName = Object.fromEntries(stores.map((x) => [x.id, x.name]));
  const skillName = Object.fromEntries(skills.map((x) => [x.id, x.name]));
  // Ứng viên có thể gồm cả người đang tạm nghỉ, nên lấy mọi người còn trong danh sách ở cửa hàng được giao.
  const mine = new Set(board.stores.map((w) => w.store.id));
  const seated = new Set(board.stores.flatMap((w) => w.shifts.flatMap((x) => x.assigned.map((a) => a.employeeId))));
  const people = ctx.employees.filter((e) => seated.has(e.id) || (e.status !== "RESIGNED" && [e.primaryStoreId, ...e.crossStoreIds].some((x) => mine.has(x))));
  const faces = await getFaces(people.map((e) => e.id));
  const weekShifts = new Set(shifts.filter((x) => weekStartOf(x.date) === board.weekStart).map((x) => x.id));
  return {
    board,
    date,
    people: Object.fromEntries(
      people.map((e) => {
        const staff = board.staff.find((x) => x.id === e.id);
        return [e.id, {
          id: e.id, name: e.fullName, jobTitle: e.jobTitle, phone: canViewEmployee(user, e) ? e.phone : "", ...faces[e.id],
          positionIds: e.positionIds, stores: [e.primaryStoreId, ...e.crossStoreIds].map((x) => ({ id: x, name: storeName[x] ?? "" })),
          hours: staff?.hours ?? 0, declared: staff?.declared ?? false,
          skills: [...ctx.levels].flatMap(([key, level]) => {
            const [id, skillId, storeId] = key.split("|");
            return id === e.id && mine.has(storeId) ? [{ id: skillId, name: skillName[skillId] ?? "", storeId, level }] : [];
          }).sort((a, b) => b.level - a.level),
          /** Lịch cả tuần ở MỌI cửa hàng, để thấy trùng ca. */
          week: (ctx.workload.get(e.id) ?? []).filter((x) => weekShifts.has(x.id)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
            .map((x) => ({ id: x.id, date: x.date, start: x.start, end: x.end, storeName: storeName[x.storeId] ?? "", positionName: ctx.positions.get(x.positionId)?.name ?? "" })),
        }];
      }),
    ),
  };
}
export type Tactics = Awaited<ReturnType<typeof getTactics>>;
export type Person = Tactics["people"][string];

/**
 * Chi phí dự kiến từng ca trong ngày. Ca một người làm lộ mức lương của người đó,
 * nên chỉ trả khi người dùng bấm xem, và mỗi lần xem đều ghi vào nhật ký xem lương.
 */
export async function getDayCosts(user: UserAccount, date: string) {
  assertCan(user, "employee.viewSalary");
  const { ctx, shifts, assignments } = await loadContext(date);
  await repo.audit.add({ actorId: user.id, action: "VIEW_SALARY", entity: "salary", entityId: `cost:${date}`, summary: `Xem chi phí dự kiến từng ca ngày ${date.split("-").reverse().join("/")}` });
  const out: Record<string, { cost: number; unpaid: number }> = {};
  for (const shift of shifts.filter((x) => x.date === date && inScope(user, x.storeId))) {
    const row = (out[shift.workShiftId] ??= { cost: 0, unpaid: 0 });
    for (const a of assignments.filter((x) => x.shiftId === shift.id)) {
      const e = ctx.employees.find((x) => x.id === a.employeeId)!;
      row.cost += shiftCost(e, shift, ctx.rules);
      if (hourlyRate(e, ctx.rules) === null) row.unpaid++;
    }
  }
  return out;
}
export type DayCosts = Awaited<ReturnType<typeof getDayCosts>>;
