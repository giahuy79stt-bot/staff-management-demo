/**
 * LỚP 1 – ĐIỀU KIỆN BẮT BUỘC (Hard Constraints).
 * Áp dụng như nhau cho máy đề xuất, xếp tay, sao chép và đổi ca. Không có ngoại lệ.
 *
 * Luôn kiểm tra: trạng thái, cửa hàng, vị trí, kỹ năng, nghỉ phép, báo bận, trùng ca.
 * Giờ làm, giờ nghỉ, ngày nghỉ: CHỈ kiểm tra khi OWNER đã tạo giới hạn riêng cho người đó (rules.limits).
 */
import type { Employee, LeaveRequest, Position } from "@/domain/types";
import { levelToRank } from "@/domain/ranking";
import { addDays, dayMonth, dayNumber, hoursText, interval, isOvernight, overlaps, shiftHours, toMinutes, weekStartOf } from "./time";
import type { AvailabilityEntry, SchedulingRules, Shift, ShiftAssignment, ShiftRequest, WorkLimit } from "./types";

export type ViolationCode =
  | "STATUS" | "STORE" | "POSITION" | "SKILL" | "LEAVE" | "UNAVAILABLE"
  | "OVERLAP" | "DAILY_HOURS" | "WEEKLY_HOURS" | "REST" | "DAY_OFF";

export interface Violation {
  code: ViolationCode;
  message: string;
}

export const VIOLATION_SUMMARY: Record<ViolationCode, string> = {
  STATUS: "không ở trạng thái đi làm",
  STORE: "chưa được phép làm tại cửa hàng này",
  POSITION: "không phụ trách vị trí này",
  SKILL: "chưa đủ hạng kỹ năng",
  LEAVE: "đang nghỉ phép",
  UNAVAILABLE: "báo bận",
  OVERLAP: "trùng giờ với ca khác",
  DAILY_HOURS: "vượt giới hạn riêng về giờ trong ngày",
  WEEKLY_HOURS: "vượt giới hạn riêng về giờ trong tuần",
  REST: "chưa đủ giờ nghỉ theo giới hạn riêng",
  DAY_OFF: "hết ngày nghỉ theo giới hạn riêng",
};

export interface EngineContext {
  employees: Employee[];
  positions: Map<string, Position>;
  skillNames: Map<string, string>;
  /** Cấp kỹ năng hiện tại: khóa "nhânviên|kỹnăng|cửahàng". */
  levels: Map<string, number>;
  approvedLeaves: LeaveRequest[];
  availability: AvailabilityEntry[];
  requests: ShiftRequest[];
  /** Mọi ca từng người đang được xếp, Ở TẤT CẢ cửa hàng. */
  workload: Map<string, Shift[]>;
  /** Số giờ/tuần từng người mong muốn. Không có = người đó chưa nêu. */
  targets: Map<string, number>;
  rules: SchedulingRules;
}

/** Các giới hạn riêng đang áp dụng cho một người. */
export const limitsFor = (rules: Pick<SchedulingRules, "limits">, e: Pick<Employee, "id" | "contractType">): WorkLimit[] =>
  rules.limits.filter((l) => l.employeeIds.includes(e.id) || l.contractTypes.includes(e.contractType));

export function buildWorkload(shifts: Shift[], assignments: Pick<ShiftAssignment, "shiftId" | "employeeId">[]) {
  const byId = new Map(shifts.map((s) => [s.id, s]));
  const out = new Map<string, Shift[]>();
  for (const a of assignments) {
    const s = byId.get(a.shiftId);
    if (s) out.set(a.employeeId, [...(out.get(a.employeeId) ?? []), s]);
  }
  return out;
}

export const canWorkAt = (e: Pick<Employee, "primaryStoreId" | "crossStoreIds">, storeId: string) =>
  e.primaryStoreId === storeId || e.crossStoreIds.includes(storeId);

export const weeklyHours = (shifts: Shift[], date: string) => {
  const week = weekStartOf(date);
  return shifts.filter((s) => weekStartOf(s.date) === week).reduce((sum, s) => sum + shiftHours(s), 0);
};

const entryInterval = (a: AvailabilityEntry): [number, number] => {
  const base = dayNumber(a.date) * 1440;
  return [base + toMinutes(a.from), base + toMinutes(a.to)];
};

/**
 * Kiểm tra một người có được làm một ca không. Trả về TẤT CẢ lý do vướng (rỗng = đủ điều kiện).
 * `ignoreShiftIds`: các ca coi như người này sẽ nhả ra (dùng khi đổi/chuyển ca).
 */
export function checkHard(ctx: EngineContext, e: Employee, shift: Shift, ignoreShiftIds: string[] = []): Violation[] {
  const out: Violation[] = [];
  const add = (code: ViolationCode, message: string) => out.push({ code, message });
  const span = interval(shift);
  const lastDate = isOvernight(shift) && toMinutes(shift.end) > 0 ? addDays(shift.date, 1) : shift.date;

  if (e.status !== "ACTIVE" && e.status !== "PROBATION") add("STATUS", "Đang tạm nghỉ hoặc đã nghỉ việc");
  else if (e.startDate > shift.date) add("STATUS", "Chưa tới ngày bắt đầu làm việc");

  if (!canWorkAt(e, shift.storeId)) add("STORE", "Chưa được phép làm tại cửa hàng này");

  const position = ctx.positions.get(shift.positionId);
  if (!position || !e.positionIds.includes(shift.positionId)) {
    add("POSITION", `Không phụ trách vị trí ${position?.name ?? "này"}`);
  }
  for (const r of position?.requirements ?? []) {
    const level = ctx.levels.get(`${e.id}|${r.skillId}|${shift.storeId}`) ?? 0;
    if (level < r.minLevel) {
      add("SKILL", `${ctx.skillNames.get(r.skillId) ?? "Kỹ năng"}: ${level ? `hạng ${levelToRank(level)}` : "chưa đánh giá tại cửa hàng"}, cần hạng ${levelToRank(r.minLevel)}`);
    }
  }

  if (ctx.approvedLeaves.some((l) => l.employeeId === e.id && l.from <= lastDate && l.to >= shift.date)) {
    add("LEAVE", "Đang nghỉ phép đã được duyệt");
  }
  if (ctx.availability.some((a) => a.employeeId === e.id && a.kind === "UNAVAILABLE" && overlaps(entryInterval(a), span))) {
    add("UNAVAILABLE", "Đã báo bận trong khung giờ này");
  }

  const others = (ctx.workload.get(e.id) ?? []).filter((s) => s.id !== shift.id && !ignoreShiftIds.includes(s.id));
  const clash = others.find((s) => overlaps(interval(s), span));
  if (clash) add("OVERLAP", `Trùng giờ với ca ${clash.start}–${clash.end}`);

  const limits = limitsFor(ctx.rules, e);
  if (!limits.length) return out;
  const hours = shiftHours(shift);
  const dayTotal = others.filter((s) => s.date === shift.date).reduce((n, s) => n + shiftHours(s), hours);
  const weekTotal = weeklyHours(others, shift.date) + hours;
  const week = weekStartOf(shift.date);
  const days = new Set([shift.date, ...others.filter((s) => weekStartOf(s.date) === week).map((s) => s.date)]);

  for (const { name, maxHoursPerDay, maxHoursPerWeek, minRestHours, minDaysOffPerWeek } of limits) {
    if (maxHoursPerDay !== null && dayTotal > maxHoursPerDay) add("DAILY_HOURS", `Sẽ làm ${hoursText(dayTotal)}/ngày, “${name}” giới hạn ${hoursText(maxHoursPerDay)}`);
    if (maxHoursPerWeek !== null && weekTotal > maxHoursPerWeek) add("WEEKLY_HOURS", `Sẽ làm ${hoursText(weekTotal)}/tuần, “${name}” giới hạn ${hoursText(maxHoursPerWeek)}`);
    if (minRestHours !== null) {
      const tight = others.find((s) => {
        if (s.date === shift.date || overlaps(interval(s), span)) return false;
        const [a, b] = interval(s);
        const gap = a >= span[1] ? a - span[1] : span[0] - b;
        return gap < minRestHours * 60;
      });
      if (tight) add("REST", `Nghỉ chưa đủ ${hoursText(minRestHours)} theo “${name}” so với ca ${tight.start}–${tight.end} ngày ${dayMonth(tight.date)}`);
    }
    if (minDaysOffPerWeek !== null && days.size > 7 - minDaysOffPerWeek) add("DAY_OFF", `Cần ít nhất ${minDaysOffPerWeek} ngày nghỉ trong tuần theo “${name}”`);
  }

  return out;
}
