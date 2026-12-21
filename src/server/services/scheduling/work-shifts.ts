/** Tạo, sửa, sao chép, xóa ca làm. Mọi hàm đều tự kiểm tra quyền. */
import "server-only";
import { repo } from "@/server/repositories";
import { can, PermissionError } from "@/domain/permissions";
import type { UserAccount } from "@/domain/types";
import { checkHard } from "@/domain/scheduling/constraints";
import type { WorkShiftInput } from "@/domain/scheduling/schemas";
import { addDays, dayMonth, dayNumber, vnNow, weekDates, weekdayOf, weekStartOf } from "@/domain/scheduling/time";
import { sameSlot } from "@/domain/scheduling/work-shift";
import type { Schedule, Shift, WorkShift } from "@/domain/scheduling/types";
import { assertStore, canEditShift, getEditableWorkShift, loadContext, logSchedule, notify, publishSnapshot, scheduleLabel, SchedulingError, shiftLabel } from "./core";
import { addAssignment, hasShift } from "./schedules";

const s = repo.scheduling;
const nowIso = () => new Date().toISOString();

/** Lấy lịch của cửa hàng trong tuần; chưa có thì tạo mới. */
export async function ensureSchedule(user: UserAccount, storeId: string, weekStart: string): Promise<Schedule> {
  assertStore(user, storeId);
  const [existing] = await s.schedules.list({ storeId, weekStart });
  if (existing) return existing;
  if (addDays(weekStart, 6) < vnNow().date) throw new SchedulingError("Không thể tạo lịch cho tuần đã kết thúc.");
  const created = await s.schedules.create({ storeId, weekStart, revision: 0, createdAt: nowIso(), updatedAt: nowIso() });
  await logSchedule(user, created.id, "CREATE", `Tạo lịch nháp ${await scheduleLabel(created)}`);
  return created;
}

type Demand = { positionId: string; headcount: number }[];

export async function createWorkShift(schedule: Schedule, slot: Pick<WorkShift, "name" | "date" | "start" | "end" | "templateId">, demand: Demand) {
  const { name, date, start, end, templateId } = slot;
  const work = await s.workShifts.create({
    scheduleId: schedule.id, storeId: schedule.storeId, name, date, start, end, templateId, status: "DRAFT", revision: 0, createdAt: nowIso(), updatedAt: nowIso(),
  });
  for (const { positionId, headcount } of demand) await s.shifts.create({ workShiftId: work.id, positionId, headcount });
  return work;
}

/** Thêm các ca còn thiếu theo mẫu, từ hôm nay trở đi. Không xóa, không ghi đè ca đang có. */
export async function generateFromTemplates(user: UserAccount, storeId: string, weekStart: string) {
  const schedule = await ensureSchedule(user, storeId, weekStart);
  const [templates, existing] = await Promise.all([s.templates.list({ storeId, active: true }), s.workShifts.list({ scheduleId: schedule.id })]);
  if (!templates.length) throw new SchedulingError("Cửa hàng chưa có mẫu ca nào đang dùng. Hãy thêm trong Cấu hình xếp ca.");
  let added = 0;
  for (const date of weekDates(weekStart).filter((d) => d >= vnNow().date)) {
    for (const t of templates.filter((x) => x.weekdays.includes(weekdayOf(date)))) {
      const slot = { name: t.name, date, start: t.start, end: t.end, templateId: t.id };
      if (existing.some((x) => (x.date === date && x.templateId === t.id) || sameSlot(x, slot))) continue;
      existing.push(await createWorkShift(schedule, slot, t.demand));
      added++;
    }
  }
  if (added) await logSchedule(user, schedule.id, "GENERATE", `Tạo ${added} ca từ mẫu`);
  return added;
}

/**
 * Sao chép các ca sang ngày khác, có thể kèm người. Ca đích đã có thì giữ nguyên, chỉ điền chỗ trống khi còn sửa được.
 * Người không còn đủ điều kiện sẽ được bỏ trống chỗ.
 */
async function copyWorkShifts(user: UserAccount, schedule: Schedule, sources: WorkShift[], dayOffset: number, withPeople: boolean) {
  const existing = await s.workShifts.list({ scheduleId: schedule.id });
  const pairs: { from: Shift; to: Shift }[] = [];
  let added = 0;
  for (const source of sources) {
    const date = addDays(source.date, dayOffset);
    if (date < vnNow().date) continue;
    const rows = await s.shifts.list({ workShiftId: source.id });
    let target = existing.find((x) => sameSlot(x, { ...source, date }));
    if (!target) {
      target = await createWorkShift(schedule, { ...source, date }, rows);
      existing.push(target);
      added++;
    }
    if (!withPeople || !canEditShift(target)) continue;
    for (const to of await s.shifts.list({ workShiftId: target.id })) {
      const from = rows.find((x) => x.positionId === to.positionId);
      if (from) pairs.push({ from, to });
    }
  }
  let copied = 0;
  let skipped = 0;
  if (pairs.length) {
    const dates = pairs.flatMap((p) => [p.from.date, p.to.date]).sort();
    const { ctx, assignments } = await loadContext(dates[0], dates[dates.length - 1]);
    for (const { from, to } of pairs) {
      let count = assignments.filter((a) => a.shiftId === to.id).length;
      for (const a of assignments.filter((x) => x.shiftId === from.id)) {
        const e = ctx.employees.find((x) => x.id === a.employeeId);
        if (!e || hasShift(ctx, e.id, to.id)) continue;
        if (count >= to.headcount || checkHard(ctx, e, to).length) {
          skipped++;
          continue;
        }
        await addAssignment(user, ctx, to, e.id, "COPIED");
        count++;
        copied++;
      }
    }
  }
  return { added, copied, skipped };
}
const copyText = (r: { added: number; copied: number; skipped: number }) => `thêm ${r.added} ca, xếp ${r.copied} lượt, bỏ qua ${r.skipped} lượt không đủ điều kiện`;

export async function copyPreviousWeek(user: UserAccount, storeId: string, weekStart: string) {
  assertStore(user, storeId);
  const [previous] = await s.schedules.list({ storeId, weekStart: addDays(weekStart, -7) });
  const source = previous ? await s.workShifts.list({ scheduleId: previous.id }) : [];
  if (!source.length) throw new SchedulingError("Tuần trước chưa có ca nào để sao chép.");
  const schedule = await ensureSchedule(user, storeId, weekStart);
  const r = await copyWorkShifts(user, schedule, source, 7, true);
  await logSchedule(user, schedule.id, "COPY", `Sao chép tuần trước: ${copyText(r)}`);
  return r;
}

/** Sao chép mọi ca của một ngày sang ngày khác trong cùng cửa hàng. */
export async function copyDay(user: UserAccount, input: { storeId: string; from: string; to: string; withPeople: boolean }) {
  assertStore(user, input.storeId);
  if (input.from === input.to) throw new SchedulingError("Hãy chọn hai ngày khác nhau.");
  if (input.to < vnNow().date) throw new SchedulingError("Không thể tạo ca cho ngày đã qua.");
  const source = await s.workShifts.list({ storeId: input.storeId, date: input.from });
  if (!source.length) throw new SchedulingError(`Ngày ${dayMonth(input.from)} chưa có ca nào để sao chép.`);
  const schedule = await ensureSchedule(user, input.storeId, weekStartOf(input.to));
  const r = await copyWorkShifts(user, schedule, source, dayNumber(input.to) - dayNumber(input.from), input.withPeople);
  await logSchedule(user, schedule.id, "COPY", `Sao chép ngày ${dayMonth(input.from)} sang ${dayMonth(input.to)}: ${copyText(r)}`);
  return r;
}

/** Thêm hoặc sửa một ca cùng các vị trí của nó. Trả về mã ca. */
export async function saveWorkShift(user: UserAccount, input: WorkShiftInput): Promise<string> {
  assertStore(user, input.storeId);
  const store = await repo.stores.get(input.storeId);
  if (!store || input.demand.some((d) => !store.positionIds.includes(d.positionId))) throw new SchedulingError("Có vị trí không thuộc cửa hàng này.");
  if (input.date < vnNow().date) throw new SchedulingError("Không thể xếp ca cho ngày đã qua.");
  const before = input.id ? await getEditableWorkShift(user, input.id) : undefined;
  if (before && before.storeId !== input.storeId) throw new PermissionError();
  if (before && weekStartOf(before.date) !== weekStartOf(input.date)) throw new SchedulingError("Chỉ đổi được ngày trong cùng tuần. Muốn sang tuần khác hãy sao chép ca.");
  const schedule = await ensureSchedule(user, input.storeId, weekStartOf(input.date));
  const slot = { name: input.name, date: input.date, start: input.start, end: input.end };
  const label = shiftLabel(slot);
  const siblings = await s.workShifts.list({ scheduleId: schedule.id });
  if (siblings.some((x) => x.id !== input.id && sameSlot(x, slot))) throw new SchedulingError(`Đã có ${label}. Hãy đổi tên hoặc giờ.`);

  if (!before) {
    const work = await createWorkShift(schedule, slot, input.demand);
    await logSchedule(user, schedule.id, "SHIFT_ADD", `Thêm ${label}`, undefined, input);
    return work.id;
  }

  // Kiểm tra hết rồi mới ghi: người đã xếp phải còn hợp lệ với giờ mới, vị trí bị bỏ phải trống.
  const rows = await s.shifts.list({ workShiftId: before.id });
  const { ctx, assignments } = await loadContext(input.date);
  for (const row of rows) {
    const kept = input.demand.some((d) => d.positionId === row.positionId);
    for (const a of assignments.filter((x) => x.shiftId === row.id)) {
      const e = ctx.employees.find((x) => x.id === a.employeeId)!;
      if (!kept) throw new SchedulingError(`${e.fullName} đang ở vị trí ${ctx.positions.get(row.positionId)?.name}. Hãy bỏ người này khỏi ca trước khi bỏ vị trí.`);
      const [problem] = checkHard(ctx, e, { ...row, ...slot });
      if (problem) throw new SchedulingError(`${e.fullName} không đáp ứng ca mới: ${problem.message}. Hãy bỏ người này khỏi ca trước.`);
    }
  }
  // Ca đã đổi giờ không còn khớp mẫu cũ.
  const sameTime = before.start === slot.start && before.end === slot.end;
  await s.workShifts.update(before.id, { ...slot, templateId: sameTime ? before.templateId : undefined, updatedAt: nowIso() });
  for (const row of rows) {
    const d = input.demand.find((x) => x.positionId === row.positionId);
    if (!d) await s.shifts.remove(row.id);
    else if (d.headcount !== row.headcount) await s.shifts.update(row.id, { headcount: d.headcount });
  }
  for (const d of input.demand) if (!rows.some((r) => r.positionId === d.positionId)) await s.shifts.create({ workShiftId: before.id, ...d });
  await logSchedule(user, schedule.id, "SHIFT_EDIT", `Sửa ${shiftLabel(before)} → ${label}`, { ...before, demand: rows.map(({ positionId, headcount }) => ({ positionId, headcount })) }, input);
  return before.id;
}

/** Xóa ca. Ca nhân viên từng thấy thì chỉ người có quyền công bố được hủy, và hủy là báo ngay. */
export async function deleteWorkShift(user: UserAccount, id: string) {
  const work = await getEditableWorkShift(user, id);
  if (work.revision > 0 && !can(user, "schedule.approve")) throw new PermissionError("Ca này đã công bố cho nhân viên nên chỉ chủ doanh nghiệp được hủy.");
  const rows = await s.shifts.list({ workShiftId: id });
  const people = (await s.assignments.list()).filter((a) => rows.some((r) => r.id === a.shiftId));
  for (const a of people) await s.assignments.remove(a.id);
  for (const r of rows) await s.shifts.remove(r.id);
  await s.workShifts.remove(id);
  await logSchedule(user, work.scheduleId, "SHIFT_DELETE", `Xóa ${shiftLabel(work)}${people.length ? ` (đang có ${people.length} người)` : ""}`, { work, rows, employeeIds: people.map((a) => a.employeeId) });
  if (work.revision > 0) {
    const affected = await publishSnapshot(user, work.scheduleId, [id]);
    await notify(user, (u) => !!u.employeeId && affected.has(u.employeeId), { title: "Một ca đã bị hủy", body: shiftLabel(work), href: `/lich-cua-toi?tuan=${weekStartOf(work.date)}` });
  }
}
