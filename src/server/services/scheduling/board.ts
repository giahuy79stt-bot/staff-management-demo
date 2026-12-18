/** Dữ liệu cho bảng lịch. Tổng chi phí chỉ cho người được xem lương; ngân sách (cả số tiền lẫn mức đạt) chỉ cho người được xem báo cáo chi phí. */
import "server-only";
import { repo } from "@/server/repositories";
import { assertCan, can } from "@/domain/permissions";
import type { UserAccount } from "@/domain/types";
import { hoursGaps } from "@/domain/scheduling/balance";
import { canWorkAt, checkHard, limitsFor, weeklyHours } from "@/domain/scheduling/constraints";
import { budgetStatus, hourlyRate, shiftCost } from "@/domain/scheduling/cost";
import { laborNotices, proposalNotices } from "@/domain/scheduling/labor";
import { hideCost } from "@/domain/scheduling/scoring";
import { addDays, shiftHours, vnNow } from "@/domain/scheduling/time";
import { SCHEDULE_ACTIONS, TRANSITIONS } from "@/domain/scheduling/workflow";
import { canEditShift, inScope, isWorking, loadContext } from "./core";
import { shiftsFor } from "./transitions";

export async function getBoard(user: UserAccount, weekStart: string) {
  assertCan(user, "schedule.create");
  const s = repo.scheduling;
  const [{ ctx, shifts, assignments }, schedules, stores, proposals, submissions, users, workShifts] = await Promise.all([
    loadContext(weekStart), s.schedules.list({ weekStart }), repo.stores.list(), s.proposals.list({ status: "PENDING" }), s.submissions.list({ weekStart }), repo.users.list(), s.workShifts.list(),
  ]);
  const seesCost = can(user, "employee.viewSalary");
  const seesBudget = can(user, "finance.view");
  const ended = addDays(weekStart, 6) < vnNow().date;
  const employee = new Map(ctx.employees.map((e) => [e.id, e]));
  const actor = Object.fromEntries(users.map((u) => [u.id, u.displayName]));
  const myStores = stores.filter((x) => x.active && inScope(user, x.id));

  const storeWeeks = await Promise.all(
    myStores.map(async (store) => {
      const schedule = schedules.find((x) => x.storeId === store.id);
      const own = schedule ? shifts.filter((x) => x.scheduleId === schedule.id).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start) || a.positionId.localeCompare(b.positionId)) : [];
      let cost = 0;
      const unpaid = new Set<string>();
      const labor = new Map<string, { name: string; messages: Set<string> }>();
      const rows = own.map((shift) => {
        const assigned = assignments.filter((a) => a.shiftId === shift.id).map((a) => {
          const e = employee.get(a.employeeId)!;
          cost += shiftCost(e, shift, ctx.rules);
          if (hourlyRate(e, ctx.rules) === null) unpaid.add(e.id);
          const notices = laborNotices(ctx.workload.get(e.id) ?? [], shift, e.birthDate);
          if (notices.length) {
            const row = labor.get(e.id) ?? { name: e.fullName, messages: new Set<string>() };
            for (const x of notices) row.messages.add(x.message);
            labor.set(e.id, row);
          }
          return {
            id: a.id, employeeId: e.id, name: e.fullName, source: a.source, problems: ended ? [] : checkHard(ctx, e, shift).map((v) => v.message),
            notices: notices.filter((x) => x.scope === "SHIFT").map((x) => x.message),
          };
        });
        return {
          id: shift.id, workShiftId: shift.workShiftId, status: shift.status, editable: canEditShift(shift), name: shift.name, positionId: shift.positionId, positionName: ctx.positions.get(shift.positionId)?.name ?? "", date: shift.date, start: shift.start, end: shift.end,
          headcount: shift.headcount, hours: shiftHours(shift), assigned,
        };
      });
      const works = schedule ? workShifts.filter((w) => w.scheduleId === schedule.id).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)) : [];
      /** Thao tác dùng được ngay và số ca áp dụng. */
      const actionsOf = (list: typeof works) =>
        SCHEDULE_ACTIONS.filter((a) => can(user, TRANSITIONS[a].permission)).flatMap((action) => {
          const count = shiftsFor(action, list).length;
          return count ? [{ action, count }] : [];
        });
      const budget = ctx.rules.weeklyBudget[store.id];
      const proposal = schedule && proposals.find((p) => p.scheduleId === schedule.id);
      const name = (id: string) => employee.get(id)?.fullName ?? "";
      const items = (proposal?.items ?? []).filter((i) => employee.has(i.employeeId) && own.some((x) => x.id === i.shiftId));
      const itemNotices = proposalNotices(ctx.workload, items.map((i) => ({ employeeId: i.employeeId, shift: own.find((x) => x.id === i.shiftId)!, birthDate: employee.get(i.employeeId)!.birthDate })));
      /** Giờ cả tuần của từng người (mọi cửa hàng) trong nhóm đang có ca ở cửa hàng này, cộng thêm phần đề xuất nếu có. */
      const gaps = (extra: { employeeId: string; hours: number }[]) => {
        const ids = [...new Set([...rows.flatMap((r) => r.assigned.map((a) => a.employeeId)), ...extra.map((x) => x.employeeId)])];
        return hoursGaps(ids.map((id) => ({ id, target: ctx.targets.get(id), hours: extra.filter((x) => x.employeeId === id).reduce((n, x) => n + x.hours, weeklyHours(ctx.workload.get(id) ?? [], weekStart)) })), ctx.rules.hoursGapPercent)
          .map((x) => ({ ...x, name: name(x.id) }));
      };
      return {
        store: { id: store.id, name: store.name, color: store.color, positions: store.positionIds.map((id) => ({ id, name: ctx.positions.get(id)?.name ?? "" })) },
        schedule: schedule ? { id: schedule.id, status: schedule.status, revision: schedule.revision } : null,
        actions: actionsOf(works),
        workShifts: works.map((w) => ({ id: w.id, name: w.name, date: w.date, start: w.start, end: w.end, status: w.status, revision: w.revision, editable: canEditShift(w), actions: actionsOf([w]).map((x) => x.action) })),
        /** Tuần còn thêm được ca. Từng ca có cờ editable riêng. */
        editable: !ended,
        ended,
        need: rows.reduce((n, r) => n + r.headcount, 0),
        filled: rows.reduce((n, r) => n + Math.min(r.headcount, r.assigned.length), 0),
        over: rows.reduce((n, r) => n + Math.max(0, r.assigned.length - r.headcount), 0),
        problems: rows.reduce((n, r) => n + r.assigned.filter((a) => a.problems.length).length, 0),
        /** Quản lý không nhận mức Trong/Gần/Vượt: kết hợp với chi phí sẽ suy ra được số ngân sách. */
        budgetStatus: seesBudget ? budgetStatus(cost, budget, ctx.rules.budgetWarnPercent) : null,
        /** Người có giờ cao hơn đáng kể so với đồng nghiệp – để xem xét, không chặn. */
        hoursGaps: gaps([]),
        /** Điểm cần rà soát theo luật lao động – không chặn. */
        labor: [...labor].map(([id, x]) => ({ id, name: x.name, messages: [...x.messages] })),
        money: seesCost ? { cost, budget: seesBudget ? budget ?? 0 : null, unpaid: unpaid.size } : null,
        shifts: rows,
        proposal: proposal
          ? {
              id: proposal.id,
              hoursGaps: gaps(items.map((i) => ({ employeeId: i.employeeId, hours: shiftHours(own.find((x) => x.id === i.shiftId)!) }))),
              items: items.map((i, n) => ({ notices: itemNotices[n].map((x) => x.message), shiftId: i.shiftId, employeeId: i.employeeId, name: name(i.employeeId), reasons: i.reasons, score: Math.round(hideCost(i.breakdown, ctx.rules.weights).total) })),
              shortages: proposal.shortages.map((x) => ({ ...x, people: x.people.map((p) => ({ name: name(p.employeeId), messages: p.messages })) })),
            }
          : null,
        history: schedule ? (await repo.audit.listFor("schedule", schedule.id)).slice(0, 30).map((l) => ({ id: l.id, at: l.at, actor: actor[l.actorId] ?? "", summary: l.summary })) : [],
      };
    }),
  );

  return {
    weekStart,
    today: vnNow().date,
    stores: storeWeeks,
    staff: ctx.employees
      .filter((e) => isWorking(e) && myStores.some((x) => canWorkAt(e, x.id)))
      .map((e) => ({
        id: e.id, name: e.fullName, jobTitle: e.jobTitle, storeIds: [e.primaryStoreId, ...e.crossStoreIds],
        hours: weeklyHours(ctx.workload.get(e.id) ?? [], weekStart), targetHours: ctx.targets.get(e.id) ?? null,
        limitHours: limitsFor(ctx.rules, e).reduce<number | null>((min, l) => (l.maxHoursPerWeek === null ? min : Math.min(min ?? Infinity, l.maxHoursPerWeek)), null),
        declared: submissions.some((x) => x.employeeId === e.id),
      })),
  };
}
export type Board = Awaited<ReturnType<typeof getBoard>>;
export type StoreWeek = Board["stores"][number];
export type BoardShift = StoreWeek["shifts"][number];
export type BoardWorkShift = StoreWeek["workShifts"][number];

/** Tổng hợp theo ngày cho lịch tháng. */
export async function getMonth(user: UserAccount, from: string, to: string, filter: { storeId?: string; employeeId?: string }) {
  assertCan(user, "schedule.create");
  const [stores, shifts, assignments] = await Promise.all([repo.stores.list(), repo.scheduling.shifts.listBetween(from, to), repo.scheduling.assignments.list()]);
  const mine = stores.filter((x) => x.active && inScope(user, x.id) && (!filter.storeId || x.id === filter.storeId));
  const days: Record<string, { storeId: string; name: string; color: string; need: number; filled: number }[]> = {};
  for (const store of mine) {
    for (const shift of shifts.filter((x) => x.storeId === store.id)) {
      const people = assignments.filter((a) => a.shiftId === shift.id);
      if (filter.employeeId && !people.some((a) => a.employeeId === filter.employeeId)) continue;
      const list = (days[shift.date] ??= []);
      let row = list.find((x) => x.storeId === store.id);
      if (!row) list.push((row = { storeId: store.id, name: store.name, color: store.color, need: 0, filled: 0 }));
      row.need += shift.headcount;
      row.filled += Math.min(shift.headcount, people.length);
    }
  }
  return days;
}
