/**
 * DỮ LIỆU MẪU CHO XẾP CA – tên và số liệu giả.
 * Tuần trước + tuần này: đã công bố. Tuần sau: Chicken Talk đang nháp (để thử đề xuất),
 * Lean Talk chờ duyệt (để thử duyệt), Net Talk chưa tạo lịch.
 */
import "server-only";
import type { Employee, LeaveRequest, Position, Skill, SkillAssessment, SkillLevel, Store } from "@/domain/types";
import { autofill } from "@/domain/scheduling/autofill";
import { buildWorkload, type EngineContext } from "@/domain/scheduling/constraints";
import { DEFAULT_RULES } from "@/domain/scheduling/defaults";
import { returnOptions, swapProblems } from "@/domain/scheduling/swap";
import { addDays, hasStarted, interval, vnNow, weekDates, weekdayOf, weekStartOf } from "@/domain/scheduling/time";
import { composeShifts } from "@/domain/scheduling/work-shift";
import { fromVnMinutes, shiftKey } from "@/domain/attendance/record";
import type { AttendanceAdjustment } from "@/domain/attendance/types";
import { levelMap } from "@/domain/skills";
import type {
  AppNotification, AvailabilityEntry, AvailabilitySubmission, SchedulePublication, ScheduleRow, ScheduleStatus, SchedulingProposal,
  SchedulingRules, ShiftAssignment, ShiftRequest, ShiftRow, ShiftSwapRequest, ShiftTemplate, WorkLimit, WorkPreference, WorkShift,
} from "@/domain/scheduling/types";

export interface SchedulingData {
  schedules: ScheduleRow[];
  workShifts: WorkShift[];
  shifts: ShiftRow[];
  assignments: ShiftAssignment[];
  templates: ShiftTemplate[];
  availability: AvailabilityEntry[];
  submissions: AvailabilitySubmission[];
  shiftRequests: ShiftRequest[];
  swapRequests: ShiftSwapRequest[];
  proposals: SchedulingProposal[];
  publications: SchedulePublication[];
  notifications: AppNotification[];
  preferences: WorkPreference[];
  /** Giờ tuần trước do quản lý nhập tay. Không tạo lần quét QR giả. */
  adjustments: AttendanceAdjustment[];
  rules: SchedulingRules;
}

interface Base {
  stores: Store[];
  positions: Position[];
  skills: Skill[];
  employees: Employee[];
  assessments: SkillAssessment[];
  leaveRequests: LeaveRequest[];
}

const CT = "st-chicken";
const LT = "st-lean";
const NT = "st-net";
const ALL = [0, 1, 2, 3, 4, 5, 6];

/** Nhân viên demo đã được đào tạo thêm để đủ hạng: [nhân viên, vị trí, cửa hàng]. */
const TRAINED: [string, string, string][] = [
  ["emp-003", "pos-cashier", CT], ["emp-003", "pos-cashier", NT],
  ["emp-012", "pos-cashier", CT], ["emp-012", "pos-cashier", NT],
  ["emp-005", "pos-kitchen", CT],
  ["emp-013", "pos-photobooth", LT], ["emp-013", "pos-yogurt", LT],
  ["emp-014", "pos-photobooth", LT], ["emp-014", "pos-cashier", LT], ["emp-014", "pos-yogurt", LT],
  ["emp-015", "pos-healthy", LT], ["emp-015", "pos-yogurt", LT],
  ["emp-016", "pos-cashier", LT], ["emp-016", "pos-healthy", LT], ["emp-016", "pos-cashier", NT],
  ["emp-017", "pos-gaming", NT],
  ["emp-019", "pos-cashier", NT],
];

const one = (...positionIds: string[]) => positionIds.map((positionId) => ({ positionId, headcount: 1 }));

const TEMPLATES: ShiftTemplate[] = [
  { id: "tp-ct-1", storeId: CT, name: "Ca sáng", kind: "MORNING", start: "08:00", end: "14:00", weekdays: ALL, demand: one("pos-kitchen", "pos-server", "pos-cashier"), active: true },
  { id: "tp-ct-2", storeId: CT, name: "Ca chiều", kind: "AFTERNOON", start: "14:00", end: "18:00", weekdays: ALL, demand: one("pos-kitchen", "pos-server", "pos-cashier"), active: true },
  { id: "tp-ct-3", storeId: CT, name: "Ca tối", kind: "EVENING", start: "18:00", end: "22:00", weekdays: [0, 1, 2, 3], demand: one("pos-kitchen", "pos-server", "pos-cashier"), active: true },
  { id: "tp-ct-4", storeId: CT, name: "Ca tối cuối tuần", kind: "CUSTOM", start: "18:00", end: "22:00", weekdays: [4, 5, 6], demand: [{ positionId: "pos-kitchen", headcount: 1 }, { positionId: "pos-server", headcount: 2 }, { positionId: "pos-cashier", headcount: 1 }], active: true },
  { id: "tp-lt-1", storeId: LT, name: "Ca sáng", kind: "MORNING", start: "09:00", end: "14:00", weekdays: ALL, demand: one("pos-healthy", "pos-yogurt"), active: true },
  { id: "tp-lt-2", storeId: LT, name: "Ca chiều", kind: "AFTERNOON", start: "14:00", end: "18:00", weekdays: ALL, demand: one("pos-photobooth", "pos-yogurt", "pos-cashier"), active: true },
  { id: "tp-lt-3", storeId: LT, name: "Ca tối", kind: "EVENING", start: "18:00", end: "22:00", weekdays: ALL, demand: one("pos-photobooth", "pos-cashier"), active: true },
  { id: "tp-nt-1", storeId: NT, name: "Ca sáng", kind: "MORNING", start: "08:00", end: "14:00", weekdays: ALL, demand: one("pos-gaming", "pos-cashier"), active: true },
  { id: "tp-nt-2", storeId: NT, name: "Ca chiều", kind: "AFTERNOON", start: "14:00", end: "22:00", weekdays: ALL, demand: one("pos-gaming", "pos-barista"), active: true },
  { id: "tp-nt-3", storeId: NT, name: "Ca đêm", kind: "CUSTOM", start: "22:00", end: "06:00", weekdays: [4, 5], demand: one("pos-gaming"), active: true },
];

export function createSchedulingSeed(base: Base): SchedulingData {
  const now = vnNow();
  const thisWeek = weekStartOf(now.date);
  const nextWeek = addDays(thisWeek, 7);
  const stamp = new Date().toISOString();

  // Hai bạn phục vụ demo quay lại làm việc để đủ người xếp ca.
  for (const e of base.employees) if (e.id === "emp-007" || e.id === "emp-011") e.status = "ACTIVE";

  const before = levelMap(base.assessments);
  let aid = 0;
  for (const [employeeId, positionId, storeId] of TRAINED) {
    for (const r of base.positions.find((p) => p.id === positionId)!.requirements) {
      if ((before.get(`${employeeId}|${r.skillId}|${storeId}`) ?? 0) >= r.minLevel) continue;
      base.assessments.push({
        id: `as-x${++aid}`, employeeId, skillId: r.skillId, storeId, level: r.minLevel as SkillLevel,
        assessorId: storeId === CT ? "u-manager-ct" : "u-manager-ln", assessedAt: addDays(now.date, -20), note: "Đạt sau khóa đào tạo bổ sung (dữ liệu mẫu)",
      });
    }
  }

  const rules: SchedulingRules = { ...structuredClone(DEFAULT_RULES), weeklyBudget: { [CT]: 13_000_000, [LT]: 8_000_000, [NT]: 9_000_000 } };
  const data: SchedulingData = {
    schedules: [], workShifts: [], shifts: [], assignments: [], templates: structuredClone(TEMPLATES), availability: [], submissions: [],
    shiftRequests: [], swapRequests: [], proposals: [], publications: [], notifications: [], preferences: [], adjustments: [], rules,
  };

  let id = 0;
  const nid = (prefix: string) => `${prefix}-d${++id}`;

  /* Khai báo lịch tuần sau: vài người đã khai báo, số còn lại để thử nhắc nhở. */
  const day = (n: number) => addDays(nextWeek, n);
  for (const employeeId of ["emp-005", "emp-008", "emp-012", "emp-013", "emp-014", "emp-018"]) {
    data.submissions.push({ id: nid("sub"), employeeId, weekStart: nextWeek, submittedAt: stamp });
  }
  const avail = (employeeId: string, n: number, kind: AvailabilityEntry["kind"], from = "00:00", to = "24:00", note = "") =>
    data.availability.push({ id: nid("av"), employeeId, date: day(n), kind, from, to, note });
  for (const n of [0, 1, 2, 3]) avail("emp-008", n, "AVAILABLE", "14:00", "22:00");
  avail("emp-008", 5, "UNAVAILABLE", "00:00", "24:00", "Việc gia đình");
  for (const n of [0, 2, 4]) avail("emp-012", n, "AVAILABLE", "08:00", "18:00");
  avail("emp-012", 6, "UNAVAILABLE", "00:00", "24:00", "Đi học");
  avail("emp-005", 1, "UNAVAILABLE", "08:00", "14:00", "Khám sức khỏe");
  for (const n of [0, 1, 2, 3, 4]) avail("emp-013", n, "AVAILABLE");
  avail("emp-014", 3, "UNAVAILABLE", "00:00", "24:00", "Thi học kỳ");
  avail("emp-018", 5, "AVAILABLE", "18:00", "24:00");

  const request = (employeeId: string, storeId: string, templateId: string, n: number, status: ShiftRequest["status"], note = "") =>
    data.shiftRequests.push({ id: nid("rq"), employeeId, storeId, templateId, date: day(n), status, note, createdAt: stamp });
  request("emp-008", CT, "tp-ct-3", 1, "PENDING", "Em rảnh buổi tối");
  request("emp-012", CT, "tp-ct-1", 2, "PENDING");
  request("emp-013", LT, "tp-lt-2", 0, "APPROVED");
  request("emp-018", NT, "tp-nt-3", 5, "PENDING", "Em muốn làm ca đêm cuối tuần");

  // Giờ làm linh hoạt: mỗi người một mức mong muốn khác nhau, có người chưa nêu.
  for (const [employeeId, targetHours] of [["emp-008", 24], ["emp-012", 30], ["emp-013", 40], ["emp-014", 20]] as const) data.preferences.push({ id: nid("pf"), employeeId, targetHours, updatedAt: stamp });

  const context = (): EngineContext => ({
    employees: base.employees,
    positions: new Map(base.positions.map((p) => [p.id, p])),
    skillNames: new Map(base.skills.map((s) => [s.id, s.name])),
    levels: levelMap(base.assessments),
    approvedLeaves: base.leaveRequests.filter((l) => l.status === "APPROVED"),
    availability: data.availability,
    requests: data.shiftRequests,
    workload: buildWorkload(composeShifts(data.workShifts, data.shifts), data.assignments),
    targets: new Map(data.preferences.flatMap((p): [string, number][] => (p.targetHours ? [[p.employeeId, p.targetHours]] : []))),
    rules,
  });

  const build = (storeId: string, weekStart: string, status: ScheduleStatus, fill: boolean) => {
    const by = storeId === CT ? "u-manager-ct" : "u-manager-ln";
    const published = status === "PUBLISHED";
    const schedule: ScheduleRow = { id: nid("sc"), storeId, weekStart, revision: published ? 1 : 0, createdAt: stamp, updatedAt: stamp };
    data.schedules.push(schedule);
    const blocks: WorkShift[] = [];
    const rows: ShiftRow[] = [];
    for (const date of weekDates(weekStart)) {
      for (const t of data.templates.filter((x) => x.storeId === storeId && x.weekdays.includes(weekdayOf(date)))) {
        const block: WorkShift = {
          id: nid("ws"), scheduleId: schedule.id, storeId, templateId: t.id, name: t.name, date, start: t.start, end: t.end, status, revision: published ? 1 : 0, createdAt: stamp, updatedAt: stamp,
          ...(status !== "DRAFT" && { submittedBy: by, submittedAt: stamp }),
          ...(published && { approvedBy: "u-owner", approvedAt: stamp, publishedBy: "u-owner", publishedAt: stamp }),
        };
        blocks.push(block);
        rows.push(...t.demand.map((d) => ({ id: nid("sh"), workShiftId: block.id, ...d })));
      }
    }
    data.workShifts.push(...blocks);
    data.shifts.push(...rows);
    const shifts = composeShifts(blocks, rows);
    if (fill) {
      // CHỈ để dựng lịch MẪU trông như quản lý đã xếp cẩn thận. Không phải chính sách, không lưu vào rules.
      const careful: WorkLimit = { id: "mau", name: "Dựng lịch mẫu", basis: "LEGAL", contractTypes: ["FULL_TIME", "PART_TIME", "PROBATION", "SEASONAL"], employeeIds: [], maxHoursPerDay: 8, maxHoursPerWeek: 48, minRestHours: 12, minDaysOffPerWeek: 1 };
      for (const item of autofill({ ...context(), rules: { ...rules, limits: [careful] } }, shifts, new Map()).items) {
        data.assignments.push({ id: nid("asg"), shiftId: item.shiftId, employeeId: item.employeeId, source: "SUGGESTED", assignedBy: by, assignedAt: stamp });
      }
    }
    if (published) {
      data.publications.push({
        id: nid("pub"), scheduleId: schedule.id, storeId, weekStart, revision: 1, publishedBy: "u-owner", publishedAt: stamp,
        shifts: shifts.map((s) => ({
          id: s.id, workShiftId: s.workShiftId, storeId: s.storeId, positionId: s.positionId, templateId: s.templateId, name: s.name, date: s.date, start: s.start, end: s.end, headcount: s.headcount,
          employeeIds: data.assignments.filter((a) => a.shiftId === s.id).map((a) => a.employeeId),
        })),
      });
    }
  };
  for (const week of [addDays(thisWeek, -7), thisWeek]) for (const s of [CT, LT, NT]) build(s, week, "PUBLISHED", true);
  build(CT, nextWeek, "DRAFT", false);
  build(LT, nextWeek, "PENDING_APPROVAL", true);

  /* Giờ thực tế tuần trước: phần lớn đã xác nhận, chừa vài ca để thử. */
  const last = composeShifts(data.workShifts, data.shifts).filter((s) => s.date < thisWeek);
  data.assignments.filter((a) => last.some((s) => s.id === a.shiftId)).forEach((a, i) => {
    if (i % 6 === 0) return;
    const s = last.find((x) => x.id === a.shiftId)!;
    const late = i % 7 === 0;
    const [from, to] = interval(s);
    data.adjustments.push({
      id: nid("adj"), recordKey: shiftKey(s.id, a.employeeId), employeeId: a.employeeId, storeId: s.storeId, shiftId: s.id, workDate: s.date, absent: false,
      afterIn: fromVnMinutes(from + (late ? 15 : 0)), afterOut: fromVnMinutes(to), reason: late ? "Dữ liệu mẫu: vào trễ 15 phút" : "Dữ liệu mẫu", by: "u-owner", at: stamp,
    });
  });

  /* Yêu cầu đổi ca mẫu – chỉ tạo khi tuần này còn ca phù hợp. */
  const ctx = context();
  const person = (id: string) => base.employees.find((e) => e.id === id)!;
  const upcoming = (id: string, storeId: string) =>
    (ctx.workload.get(id) ?? []).filter((s) => s.storeId === storeId && weekStartOf(s.date) === thisWeek && !hasStarted(s, now));
  const swap = (storeId: string, pairs: [string, string][], status: ShiftSwapRequest["status"], reason: string) => {
    for (const [requesterId, peerId] of pairs) {
      for (const shift of upcoming(requesterId, storeId)) {
        const plan = { requester: person(requesterId), peer: person(peerId), shift };
        const direct = swapProblems(ctx, plan).length === 0;
        const back = direct ? undefined : returnOptions(ctx, plan, upcoming(peerId, storeId))[0];
        if (!direct && !back) continue;
        data.swapRequests.push({
          id: nid("sw"), storeId, shiftId: shift.id, requesterId, peerId, allowExchange: true, reason, status, createdAt: stamp,
          returnShiftId: status === "PENDING_MANAGER" ? back?.id : undefined,
        });
        return;
      }
    }
  };
  const staffOf = (storeId: string) => base.employees.filter((e) => upcoming(e.id, storeId).length > 0).map((e) => e.id);
  const pairs = (from: string[], to: string[]) => to.flatMap((p) => from.filter((r) => r !== p).map((r): [string, string] => [r, p]));
  // Người nhận yêu cầu có tài khoản demo để đăng nhập thử.
  swap(CT, pairs(["emp-008", ...staffOf(CT)], ["emp-007", "emp-008"]), "PENDING_PEER", "Em có việc gia đình đột xuất");
  for (const storeId of [LT, NT, CT]) {
    if (!data.swapRequests.some((r) => r.status === "PENDING_MANAGER")) swap(storeId, pairs(staffOf(storeId), staffOf(storeId)), "PENDING_MANAGER", "Em trùng lịch học");
  }

  return data;
}
