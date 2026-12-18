/** Phần dùng chung của nghiệp vụ Xếp ca: phạm vi cửa hàng, ngữ cảnh kiểm tra, nhật ký, thông báo. */
import "server-only";
import { repo } from "@/server/repositories";
import { assertCan, PermissionError, storeScope, type Permission } from "@/domain/permissions";
import type { Employee, UserAccount } from "@/domain/types";
import { buildWorkload, type EngineContext } from "@/domain/scheduling/constraints";
import { addDays, dayMonth, hasStarted, vnNow, weekStartOf, weekText } from "@/domain/scheduling/time";
import { isEditable } from "@/domain/scheduling/workflow";
import type { Schedule, SchedulePublication, Shift, WorkShift } from "@/domain/scheduling/types";
import { levelMap } from "@/domain/skills";

/** Lỗi nghiệp vụ – thông báo tiếng Việt được hiển thị thẳng cho người dùng. */
export class SchedulingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SchedulingError";
  }
}

export const isWorking = (e: Employee) => e.status === "ACTIVE" || e.status === "PROBATION";
export const inScope = (user: UserAccount, storeId: string) => {
  const scope = storeScope(user);
  return !scope || scope.includes(storeId);
};

/** Vừa đúng quyền, vừa đúng cửa hàng được giao. */
export function assertStore(user: UserAccount, storeId: string, permission: Permission = "schedule.create") {
  assertCan(user, permission);
  if (!inScope(user, storeId)) throw new PermissionError("Bạn chỉ thao tác được trên cửa hàng được giao.");
}

export async function myEmployee(user: UserAccount): Promise<Employee> {
  const e = user.employeeId ? await repo.employees.get(user.employeeId) : undefined;
  if (!e) throw new PermissionError("Tài khoản chưa gắn với hồ sơ nhân viên.");
  return e;
}

/** Nạp mọi dữ liệu cần để kiểm tra điều kiện cho khoảng ngày (nới 7 ngày hai đầu để xét nghỉ giữa ca). */
export async function loadContext(from: string, to: string = from) {
  const lo = addDays(weekStartOf(from), -7);
  const hi = addDays(weekStartOf(to), 13);
  const s = repo.scheduling;
  const [employees, positions, skills, assessments, leaves, availability, requests, shifts, assignments, preferences, rules] = await Promise.all([
    repo.employees.list(),
    repo.positions.list(),
    repo.skills.list(),
    repo.assessments.list(),
    repo.leaveRequests.list(),
    s.availability.list(),
    s.shiftRequests.list(),
    s.shifts.listBetween(lo, hi),
    s.assignments.list(),
    s.preferences.list(),
    s.rules.get(),
  ]);
  const ids = new Set(shifts.map((x) => x.id));
  const live = assignments.filter((a) => ids.has(a.shiftId));
  const ctx: EngineContext = {
    employees,
    positions: new Map(positions.map((p) => [p.id, p])),
    skillNames: new Map(skills.map((x) => [x.id, x.name])),
    levels: levelMap(assessments),
    approvedLeaves: leaves.filter((l) => l.status === "APPROVED"),
    availability,
    requests,
    workload: buildWorkload(shifts, live),
    targets: new Map(preferences.flatMap((p): [string, number][] => (p.targetHours ? [[p.employeeId, p.targetHours]] : []))),
    rules,
  };
  return { ctx, shifts, assignments: live };
}

export async function getSchedule(user: UserAccount, id: string, permission: Permission = "schedule.create"): Promise<Schedule> {
  const schedule = await repo.scheduling.schedules.get(id);
  if (!schedule) throw new SchedulingError("Không tìm thấy lịch.");
  assertStore(user, schedule.storeId, permission);
  return schedule;
}

export async function getWorkShift(user: UserAccount, id: string, permission: Permission = "schedule.create"): Promise<WorkShift> {
  const work = await repo.scheduling.workShifts.get(id);
  if (!work) throw new SchedulingError("Ca này không còn tồn tại, vui lòng tải lại trang.");
  assertStore(user, work.storeId, permission);
  return work;
}

/** Ca còn sửa được: đang nháp và chưa qua ngày. */
export const canEditShift = (w: Pick<WorkShift, "status" | "date">) => isEditable(w.status) && w.date >= vnNow().date;

export async function getEditableWorkShift(user: UserAccount, id: string): Promise<WorkShift> {
  const work = await getWorkShift(user, id);
  if (!isEditable(work.status)) throw new SchedulingError("Ca đã gửi duyệt hoặc đã duyệt nên không sửa được. Hãy rút lại hoặc mở lại ca trước.");
  if (!canEditShift(work)) throw new SchedulingError("Ca này đã qua ngày, không thể sửa.");
  return work;
}

export async function getShift(id: string): Promise<Shift> {
  const shift = await repo.scheduling.shifts.get(id);
  if (!shift) throw new SchedulingError("Ca này không còn tồn tại, vui lòng tải lại trang.");
  return shift;
}

/** "Chicken Talk, tuần 21/12 – 27/12" */
export async function scheduleLabel(schedule: Pick<Schedule, "storeId" | "weekStart">) {
  return `${(await repo.stores.get(schedule.storeId))?.name ?? "Cửa hàng"}, tuần ${weekText(schedule.weekStart)}`;
}

export const shiftLabel = (s: Pick<Shift, "name" | "date" | "start" | "end">) => `${s.name} ${dayMonth(s.date)} (${s.start}–${s.end})`;

export async function logSchedule(user: UserAccount, scheduleId: string, action: string, summary: string, before?: unknown, after?: unknown) {
  await repo.audit.add({ actorId: user.id, action, entity: "schedule", entityId: scheduleId, summary, before, after });
  await repo.scheduling.schedules.update(scheduleId, { updatedAt: new Date().toISOString() });
}

/** Gửi thông báo sự kiện cho một nhóm tài khoản (bỏ qua người thực hiện và tài khoản đã khóa). */
export async function notify(actor: UserAccount, pick: (u: UserAccount) => boolean, message: { title: string; body: string; href: string }) {
  const users = (await repo.users.list()).filter((u) => u.active && u.id !== actor.id && pick(u));
  const createdAt = new Date().toISOString();
  await Promise.all(users.map((u) => repo.scheduling.notifications.create({ userId: u.id, kind: "EVENT", dedupeKey: crypto.randomUUID(), createdAt, ...message })));
  return users.length;
}
export const isOwner = (u: UserAccount) => u.role === "OWNER";
export const isManagerOf = (storeId: string) => (u: UserAccount) => u.role === "MANAGER" && u.storeIds.includes(storeId);

/** Bản công bố mới nhất của từng lịch – đây là lịch chính thức của nhân viên. */
export async function latestPublications(): Promise<SchedulePublication[]> {
  const latest = new Map<string, SchedulePublication>();
  for (const p of await repo.scheduling.publications.list()) {
    const prev = latest.get(p.scheduleId);
    if (!prev || p.revision > prev.revision) latest.set(p.scheduleId, p);
  }
  return [...latest.values()];
}

/** Ca chính thức (đã công bố) của một nhân viên. */
export async function officialShifts(employeeId: string, from: string, to: string) {
  return (await latestPublications())
    .flatMap((p) => p.shifts)
    .filter((s) => s.date >= from && s.date <= to && s.employeeIds.includes(employeeId))
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

async function writePublication(user: UserAccount, schedule: Pick<Schedule, "id" | "storeId" | "weekStart" | "revision">, shifts: SchedulePublication["shifts"]) {
  const revision = schedule.revision + 1;
  await repo.scheduling.publications.create({ scheduleId: schedule.id, storeId: schedule.storeId, weekStart: schedule.weekStart, revision, publishedBy: user.id, publishedAt: new Date().toISOString(), shifts });
  await repo.scheduling.schedules.update(schedule.id, { revision });
}

/** Gỡ một người khỏi các ca chính thức chưa bắt đầu. Không đụng tới phần khác nên không lộ ca đang nháp. */
export async function withdrawFromPublications(user: UserAccount, employeeId: string) {
  const now = vnNow();
  const leaving = (x: SchedulePublication["shifts"][number]) => x.employeeIds.includes(employeeId) && !hasStarted(x, now);
  for (const p of await latestPublications()) {
    if (!p.shifts.some(leaving)) continue;
    await writePublication(user, (await repo.scheduling.schedules.get(p.scheduleId))!, p.shifts.map((x) => (leaving(x) ? { ...x, employeeIds: x.employeeIds.filter((id) => id !== employeeId) } : x)));
  }
}

/**
 * Tạo bản công bố mới cho ĐÚNG các ca được chọn; ca khác giữ nguyên như nhân viên đang thấy,
 * nên ca còn nháp không bao giờ lộ ra ngoài. Ca đã bị xóa thì biến mất khỏi bản mới.
 * Trả về những nhân viên có mặt trong các ca này trước hoặc sau khi công bố – để báo tin.
 */
export async function publishSnapshot(user: UserAccount, scheduleId: string, workShiftIds: string[]): Promise<Set<string>> {
  const s = repo.scheduling;
  const schedule = (await s.schedules.get(scheduleId))!;
  const [all, assignments, previous] = await Promise.all([s.shifts.list({ scheduleId }), s.assignments.list(), latestPublications()]);
  const chosen = (x: { workShiftId: string }) => workShiftIds.includes(x.workShiftId);
  const shifts = all.filter(chosen);
  const old = previous.find((p) => p.scheduleId === scheduleId)?.shifts ?? [];
  await writePublication(user, schedule, [...old.filter((x) => !chosen(x)), ...shifts.map((x) => ({
    id: x.id, workShiftId: x.workShiftId, storeId: x.storeId, positionId: x.positionId, templateId: x.templateId, name: x.name, date: x.date, start: x.start, end: x.end, headcount: x.headcount,
    employeeIds: assignments.filter((a) => a.shiftId === x.id).map((a) => a.employeeId),
  }))]);
  for (const id of workShiftIds) {
    const work = await s.workShifts.get(id);
    if (work) await s.workShifts.update(id, { revision: work.revision + 1 });
  }
  const now = new Set(shifts.map((x) => x.id));
  return new Set([...old.filter(chosen).flatMap((x) => x.employeeIds), ...assignments.filter((a) => now.has(a.shiftId)).map((a) => a.employeeId)]);
}
