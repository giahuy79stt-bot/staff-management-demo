/** Xếp người vào ca và đề xuất của hệ thống. Tạo ca: work-shifts.ts; duyệt và công bố: transitions.ts. */
import "server-only";
import { repo } from "@/server/repositories";
import type { UserAccount } from "@/domain/types";
import { autofill } from "@/domain/scheduling/autofill";
import { hoursGaps } from "@/domain/scheduling/balance";
import { canWorkAt, checkHard, weeklyHours, type EngineContext } from "@/domain/scheduling/constraints";
import { laborNotices } from "@/domain/scheduling/labor";
import { hideCost, rankCandidates } from "@/domain/scheduling/scoring";
import { shiftHours } from "@/domain/scheduling/time";
import type { AssignmentSource, Shift } from "@/domain/scheduling/types";
import {
  assertStore, canEditShift, getEditableWorkShift, getSchedule, getShift, loadContext, logSchedule, SchedulingError, shiftLabel,
} from "./core";

const s = repo.scheduling;
const nowIso = () => new Date().toISOString();

/* ---------------- Xếp người ---------------- */

export const hasShift = (ctx: EngineContext, employeeId: string, shiftId: string) => (ctx.workload.get(employeeId) ?? []).some((x) => x.id === shiftId);

export async function addAssignment(user: UserAccount, ctx: EngineContext, shift: Shift, employeeId: string, source: AssignmentSource) {
  const created = await s.assignments.create({ shiftId: shift.id, employeeId, source, assignedBy: user.id, assignedAt: nowIso() });
  ctx.workload.set(employeeId, [...(ctx.workload.get(employeeId) ?? []), shift]);
  return created;
}

/** Từ chối nếu vướng bất kỳ điều kiện bắt buộc nào – kể cả khi OWNER thao tác. */
export function requireEligible(ctx: EngineContext, shift: Shift, employeeId: string, ignoreShiftIds: string[] = []) {
  const e = ctx.employees.find((x) => x.id === employeeId);
  if (!e || !canWorkAt(e, shift.storeId)) throw new SchedulingError("Nhân viên này chưa được phép làm tại cửa hàng.");
  if (hasShift(ctx, employeeId, shift.id)) throw new SchedulingError(`${e.fullName} đã có trong ca này.`);
  const problems = checkHard(ctx, e, shift, ignoreShiftIds);
  if (problems.length) throw new SchedulingError(`Không thể xếp ${e.fullName}: ${problems.map((p) => p.message).join("; ")}.`);
  return e;
}

export async function assignEmployee(user: UserAccount, shiftId: string, employeeId: string) {
  const shift = await getShift(shiftId);
  await getEditableWorkShift(user, shift.workShiftId);
  const { ctx } = await loadContext(shift.date);
  const e = requireEligible(ctx, shift, employeeId);
  await addAssignment(user, ctx, shift, employeeId, "MANUAL");
  await logSchedule(user, shift.scheduleId, "ASSIGN", `Xếp ${e.fullName} vào ${shiftLabel(shift)}`);
  return e.fullName;
}

export async function moveAssignment(user: UserAccount, assignmentId: string, toShiftId: string) {
  const assignment = await s.assignments.get(assignmentId);
  if (!assignment) throw new SchedulingError("Phân công này không còn tồn tại, vui lòng tải lại trang.");
  const [from, to] = [await getShift(assignment.shiftId), await getShift(toShiftId)];
  if (from.id === to.id) return;
  if (from.scheduleId !== to.scheduleId) throw new SchedulingError("Chỉ kéo được giữa các ca trong cùng một lịch.");
  for (const id of new Set([from.workShiftId, to.workShiftId])) await getEditableWorkShift(user, id);
  const { ctx } = await loadContext(to.date);
  const e = requireEligible(ctx, to, assignment.employeeId, [from.id]);
  await s.assignments.update(assignmentId, { shiftId: to.id, source: "MANUAL", assignedBy: user.id, assignedAt: nowIso() });
  await logSchedule(user, to.scheduleId, "MOVE", `Chuyển ${e.fullName}: ${shiftLabel(from)} → ${shiftLabel(to)}`);
}

/**
 * Đưa một người vào vị trí, có thể thay người đang đứng đó (replaceId).
 * Nếu người mới đang ở vị trí khác của CÙNG ca thì hai bên đổi chỗ. Kiểm tra đủ điều kiện trước, rồi mới ghi.
 */
export async function placeEmployee(user: UserAccount, input: { shiftId: string; employeeId: string; replaceId?: string }) {
  const shift = await getShift(input.shiftId);
  await getEditableWorkShift(user, shift.workShiftId);
  const { ctx, shifts, assignments } = await loadContext(shift.date);
  const occupant = input.replaceId ? assignments.find((a) => a.id === input.replaceId && a.shiftId === shift.id) : undefined;
  if (input.replaceId && !occupant) throw new SchedulingError("Vị trí này vừa thay đổi, vui lòng thử lại.");
  const rows = new Map(shifts.filter((x) => x.workShiftId === shift.workShiftId && x.id !== shift.id).map((x) => [x.id, x]));
  const current = assignments.find((a) => a.employeeId === input.employeeId && rows.has(a.shiftId));
  const e = requireEligible(ctx, shift, input.employeeId, current && [current.shiftId]);
  const other = occupant && ctx.employees.find((x) => x.id === occupant.employeeId);
  const stamp = { source: "MANUAL" as const, assignedBy: user.id, assignedAt: nowIso() };
  if (current) {
    const from = rows.get(current.shiftId)!;
    if (occupant) {
      requireEligible(ctx, from, occupant.employeeId, [shift.id]);
      await s.assignments.update(occupant.id, { shiftId: from.id, ...stamp });
    }
    await s.assignments.update(current.id, { shiftId: shift.id, ...stamp });
  } else {
    if (occupant) await s.assignments.remove(occupant.id);
    await addAssignment(user, ctx, shift, e.id, "MANUAL");
  }
  const what = !other ? `Xếp ${e.fullName} vào` : current ? `Đổi chỗ ${e.fullName} và ${other.fullName} trong` : `Thay ${other.fullName} bằng ${e.fullName} trong`;
  await logSchedule(user, shift.scheduleId, "ASSIGN", `${what} ${shiftLabel(shift)}`);
  return `Đã ${what[0].toLowerCase()}${what.slice(1).replace(/ (vào|trong)$/, "")}`;
}

export async function unassign(user: UserAccount, assignmentId: string) {
  const assignment = await s.assignments.get(assignmentId);
  if (!assignment) return;
  const shift = await getShift(assignment.shiftId);
  await getEditableWorkShift(user, shift.workShiftId);
  await s.assignments.remove(assignmentId);
  await logSchedule(user, shift.scheduleId, "UNASSIGN", `Bỏ ${(await repo.employees.get(assignment.employeeId))?.fullName ?? "nhân viên"} khỏi ${shiftLabel(shift)}`);
}

/**
 * Danh sách ứng viên cho một ca. Điểm chi phí suy ra từ mức lương nên bị loại với MỌI vai trò:
 * dữ liệu lương từng người chỉ đi qua services/salary.ts, nơi có ghi nhật ký.
 */
export async function getCandidates(user: UserAccount, shiftId: string) {
  const shift = await getShift(shiftId);
  assertStore(user, shift.storeId);
  const { ctx, shifts, assignments } = await loadContext(shift.date);
  const { eligible, blocked } = rankCandidates(ctx, shift);
  const own = new Set(shifts.filter((x) => x.scheduleId === shift.scheduleId).map((x) => x.id));
  const team = [...new Set(assignments.filter((a) => own.has(a.shiftId)).map((a) => a.employeeId))];
  const hoursOf = (id: string) => weeklyHours(ctx.workload.get(id) ?? [], shift.date);
  /** Nhận thêm ca này thì có nhiều giờ hơn hẳn đồng nghiệp không? */
  const gap = (id: string) =>
    hoursGaps([...team.filter((x) => x !== id).map((x) => ({ id: x, hours: hoursOf(x) })), { id, hours: hoursOf(id) + shiftHours(shift), target: ctx.targets.get(id) }], ctx.rules.hoursGapPercent)
      .filter((x) => x.id === id).map((x) => x.message);
  return {
    eligible: eligible
      .filter((c) => !hasShift(ctx, c.employee.id, shiftId))
      .map((c) => ({ id: c.employee.id, name: c.employee.fullName, jobTitle: c.employee.jobTitle, reasons: c.reasons,
        notices: [...laborNotices(ctx.workload.get(c.employee.id) ?? [], shift, c.employee.birthDate).map((x) => x.message), ...gap(c.employee.id)], breakdown: hideCost(c.breakdown, ctx.rules.weights) })),
    blocked: blocked
      .filter((b) => canWorkAt(b.employee, shift.storeId) && b.employee.status !== "RESIGNED" && !hasShift(ctx, b.employee.id, shiftId))
      .sort((a, b) => a.violations.length - b.violations.length)
      .map((b) => ({ id: b.employee.id, name: b.employee.fullName, messages: b.violations.map((v) => v.message) })),
  };
}

/* ---------------- Hệ thống đề xuất ---------------- */

/** Đề xuất người cho mọi ca còn sửa được trong tuần, hoặc chỉ một ca. */
export async function createProposal(user: UserAccount, scheduleId: string, workShiftId?: string) {
  const schedule = await getSchedule(user, scheduleId);
  const { ctx, shifts, assignments } = await loadContext(schedule.weekStart);
  const own = shifts.filter((x) => x.scheduleId === scheduleId && canEditShift(x) && (!workShiftId || x.workShiftId === workShiftId));
  if (!own.length) throw new SchedulingError("Không có ca nào còn sửa được để đề xuất người.");
  const count = new Map(own.map((x) => [x.id, assignments.filter((a) => a.shiftId === x.id).length]));
  if (own.every((x) => count.get(x.id)! >= x.headcount)) throw new SchedulingError("Mọi ca đã đủ người, không cần đề xuất thêm.");
  const result = autofill(ctx, own, count);
  await discardPending(scheduleId);
  await s.proposals.create({ scheduleId, status: "PENDING", createdBy: user.id, createdAt: nowIso(), ...result });
  await logSchedule(user, scheduleId, "PROPOSE", `Hệ thống đề xuất ${result.items.length} lượt xếp, còn ${result.shortages.reduce((n, x) => n + x.missing, 0)} chỗ thiếu người`);
  return result.items.length;
}

export async function discardPending(scheduleId: string) {
  for (const p of await s.proposals.list({ scheduleId, status: "PENDING" })) await s.proposals.update(p.id, { status: "DISCARDED" });
}

/** Áp dụng các đề xuất quản lý đã chọn. Kiểm tra lại từng người vì dữ liệu có thể đã đổi. */
export async function applyProposal(user: UserAccount, proposalId: string, picks: { shiftId: string; employeeId: string }[]) {
  const proposal = await s.proposals.get(proposalId);
  if (!proposal || proposal.status !== "PENDING") throw new SchedulingError("Đề xuất này đã được xử lý. Hãy tạo đề xuất mới.");
  const schedule = await getSchedule(user, proposal.scheduleId);
  const { ctx, shifts } = await loadContext(schedule.weekStart);
  const touched = new Set<string>();
  let applied = 0;
  let skipped = 0;
  for (const item of proposal.items) {
    if (!picks.some((p) => p.shiftId === item.shiftId && p.employeeId === item.employeeId)) continue;
    const shift = shifts.find((x) => x.id === item.shiftId && x.scheduleId === schedule.id);
    const e = ctx.employees.find((x) => x.id === item.employeeId);
    const filled = shift ? [...ctx.workload.values()].filter((list) => list.some((x) => x.id === shift.id)).length : 0;
    if (!shift || !canEditShift(shift) || !e || filled >= shift.headcount || hasShift(ctx, e.id, shift.id) || checkHard(ctx, e, shift).length) {
      skipped++;
      continue;
    }
    await addAssignment(user, ctx, shift, e.id, "SUGGESTED");
    touched.add(shift.workShiftId);
    applied++;
  }
  await s.proposals.update(proposalId, { status: "APPLIED" });
  for (const id of touched) await s.workShifts.update(id, { status: "PROPOSED", updatedAt: nowIso() });
  await logSchedule(user, schedule.id, "APPLY", `Áp dụng ${applied} đề xuất${skipped ? `, bỏ qua ${skipped} lượt không còn phù hợp` : ""}`);
  return { applied, skipped };
}

export async function discardProposal(user: UserAccount, proposalId: string) {
  const proposal = await s.proposals.get(proposalId);
  if (!proposal) return;
  await getSchedule(user, proposal.scheduleId);
  if (proposal.status !== "PENDING") return;
  await s.proposals.update(proposalId, { status: "DISCARDED" });
  await logSchedule(user, proposal.scheduleId, "DISCARD", "Bỏ đề xuất của hệ thống");
}
