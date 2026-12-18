import { test } from "node:test";
import assert from "node:assert/strict";
import { checkHard, buildWorkload, type EngineContext } from "@/domain/scheduling/constraints";
import { rankCandidates, hideCost } from "@/domain/scheduling/scoring";
import { autofill } from "@/domain/scheduling/autofill";
import { budgetStatus, hourlyRate } from "@/domain/scheduling/cost";
import { DEFAULT_RULES } from "@/domain/scheduling/defaults";
import { dueReminders, reminderWindow } from "@/domain/scheduling/reminders";
import { SCHEDULE_ACTIONS, TRANSITIONS } from "@/domain/scheduling/workflow";
import type { Permission } from "@/domain/permissions";
import type { ScheduleStatus } from "@/domain/scheduling/types";
import { can } from "@/domain/permissions";
import { addDays, shiftHours, vnNow, weekStartOf, weekdayOf } from "@/domain/scheduling/time";
import type { Employee, Position } from "@/domain/types";
import type { Shift, WorkLimit } from "@/domain/scheduling/types";
import { laborNotices, proposalNotices } from "@/domain/scheduling/labor";
import { rulesSchema } from "@/domain/scheduling/schemas";
import { hoursGaps } from "@/domain/scheduling/balance";

const MON = "2026-12-21";
const pos: Position = { id: "p", name: "Bếp", description: "", active: true, requirements: [{ skillId: "k", minLevel: 3 }] };
const emp = (id: string, over: Partial<Employee> = {}): Employee => ({
  id, code: id, fullName: id, birthDate: "2000-01-01", gender: "OTHER", phone: "", email: "", address: "", startDate: "2020-01-01",
  primaryStoreId: "s1", crossStoreIds: [], jobTitle: "", positionIds: ["p"], contractType: "FULL_TIME", payType: "HOURLY", contractSalary: 30000,
  status: "ACTIVE", availability: [], preferredShifts: "", documents: [], internalNotes: "", createdAt: "", updatedAt: "", ...over,
});
let n = 0;
const shift = (date: string, start: string, end: string, over: Partial<Shift> = {}): Shift => ({
  id: `x${++n}`, workShiftId: `w${n}`, status: "DRAFT", scheduleId: "sc", storeId: "s1", positionId: "p", templateId: "t", name: "Ca", date, start, end, headcount: 1, ...over,
});
const ctx = (employees: Employee[], busy: [string, Shift][] = [], over: Partial<EngineContext> = {}): EngineContext => ({
  employees,
  positions: new Map([["p", pos]]),
  skillNames: new Map([["k", "Nướng"]]),
  levels: new Map(employees.flatMap((e): [string, number][] => [[`${e.id}|k|s1`, 3], [`${e.id}|k|s2`, 3]])),
  approvedLeaves: [], availability: [], requests: [],
  targets: new Map(),
  rules: structuredClone(DEFAULT_RULES),
  workload: buildWorkload(busy.map((b) => b[1]), busy.map(([employeeId, s]) => ({ employeeId, shiftId: s.id }))),
  ...over,
});
const limit = (over: Partial<WorkLimit>): Partial<EngineContext> => ({
  rules: { ...structuredClone(DEFAULT_RULES), limits: [{ id: "g", name: "Hợp đồng A", basis: "CONTRACT", contractTypes: ["FULL_TIME"], employeeIds: [], maxHoursPerDay: null, maxHoursPerWeek: null, minRestHours: null, minDaysOffPerWeek: null, ...over }] },
});
const availableActions = (status: ScheduleStatus, has: (p: Permission) => boolean) => SCHEDULE_ACTIONS.filter((a) => TRANSITIONS[a].from.includes(status) && has(TRANSITIONS[a].permission));
const codes = (c: EngineContext, e: Employee, s: Shift, ignore?: string[]) => checkHard(c, e, s, ignore).map((v) => v.code);

test("thời gian: tuần bắt đầu Thứ 2, ca qua đêm, giờ Việt Nam", () => {
  assert.equal(weekdayOf(MON), 0);
  assert.equal(weekStartOf("2026-12-27"), MON);
  assert.equal(shiftHours({ start: "22:00", end: "06:00" }), 8);
  assert.deepEqual(vnNow(new Date("2026-12-20T18:30:00Z")), { date: MON, time: "01:30" });
});

test("đủ điều kiện thì không vướng gì", () => {
  const a = emp("a");
  assert.deepEqual(codes(ctx([a]), a, shift(MON, "08:00", "14:00")), []);
});

test("trạng thái, cửa hàng, vị trí, kỹ năng đúng cửa hàng", () => {
  const s = shift(MON, "08:00", "14:00");
  const cases: [Partial<Employee>, string][] = [
    [{ status: "ON_LEAVE" }, "STATUS"],
    [{ startDate: "2027-01-01" }, "STATUS"],
    [{ primaryStoreId: "s2" }, "STORE"],
    [{ positionIds: [] }, "POSITION"],
  ];
  for (const [over, code] of cases) {
    const e = emp("a", over);
    assert.deepEqual(codes(ctx([e]), e, s), [code]);
  }
  const a = emp("a");
  // Giỏi ở cửa hàng khác không được tính cho cửa hàng này.
  assert.deepEqual(codes(ctx([a], [], { levels: new Map([["a|k|s2", 5], ["a|k|s1", 2]]) }), a, s), ["SKILL"]);
});

test("trùng ca giữa hai cửa hàng bị chặn", () => {
  const a = emp("a", { crossStoreIds: ["s2"] });
  assert.ok(codes(ctx([a], [["a", shift(MON, "10:00", "15:00", { storeId: "s2" })]]), a, shift(MON, "14:00", "18:00")).includes("OVERLAP"));
});

test("mặc định không có giới hạn giờ: 14 giờ/ngày, 7 ngày liền, nghỉ 4 giờ đều không bị chặn", () => {
  const a = emp("a");
  assert.deepEqual(DEFAULT_RULES.limits, []);
  const week = Array.from({ length: 6 }, (_, i): [string, Shift] => ["a", shift(addDays(MON, i), "08:00", "22:00")]);
  assert.deepEqual(codes(ctx([a], week), a, shift("2026-12-27", "02:00", "12:00")), []);
  assert.deepEqual(codes(ctx([a], week), a, shift("2026-12-26", "21:00", "23:00")), ["OVERLAP"]);
});

test("giới hạn riêng chỉ áp dụng đúng loại hợp đồng hoặc đúng người", () => {
  const full = emp("a"), part = emp("b", { contractType: "PART_TIME" });
  const day: [string, Shift][] = [["a", shift(MON, "08:00", "14:00")], ["b", shift(MON, "08:00", "14:00")]];
  const next = shift(MON, "14:00", "18:00");
  const byType = ctx([full, part], day, limit({ maxHoursPerDay: 8 }));
  assert.deepEqual([codes(byType, full, next), codes(byType, part, next)], [["DAILY_HOURS"], []]);
  const byPerson = ctx([full, part], day, limit({ maxHoursPerDay: 8, contractTypes: [], employeeIds: ["b"] }));
  assert.deepEqual([codes(byPerson, full, next), codes(byPerson, part, next)], [[], ["DAILY_HOURS"]]);
  assert.match(checkHard(byType, full, next)[0].message, /Hợp đồng A/);
});

test("giới hạn rỗng hoặc không chọn đối tượng thì không lưu được", () => {
  const ok = limit({ maxHoursPerDay: 8 }).rules!;
  assert.equal(rulesSchema.safeParse(ok).success, true);
  assert.equal(rulesSchema.safeParse({ ...ok, limits: [{ ...ok.limits[0], contractTypes: [] }] }).success, false);
  assert.equal(rulesSchema.safeParse({ ...ok, limits: [{ ...ok.limits[0], maxHoursPerDay: null }] }).success, false);
});

test("cảnh báo lao động: đúng ngưỡng, không chặn, không đổi điểm", () => {
  const born = "2000-01-01";
  const at = (load: Shift[], s: Shift, b = born) => laborNotices(load, s, b).map((x) => x.message).join("|");
  assert.equal(at([], shift(MON, "08:00", "16:00")), "");
  assert.match(at([], shift(MON, "08:00", "17:00")), /Điều 105, 107/);
  assert.match(at([shift(MON, "06:00", "14:00")], shift(MON, "14:00", "19:00")), /vượt 12 giờ/);
  assert.equal(at([shift("2026-12-20", "14:00", "20:00")], shift(MON, "08:00", "14:00")), "");
  assert.match(at([shift("2026-12-20", "14:00", "20:30")], shift(MON, "08:00", "14:00")), /Điều 110/);
  const seven = Array.from({ length: 6 }, (_, i) => shift(addDays(MON, i), "08:00", "12:00"));
  assert.match(at(seven, shift("2026-12-27", "08:00", "12:00")), /Điều 111/);
  assert.equal(at(seven.slice(0, 5), shift("2026-12-26", "08:00", "12:00")), "");
  assert.match(at(seven.map((s) => ({ ...s, end: "16:30" })), shift("2026-12-26", "08:00", "09:00")), /trên 48 giờ|trong tuần/);
  assert.match(at([], shift(MON, "08:00", "12:00"), "2008-12-22"), /Chưa đủ 18/);
  assert.equal(at([], shift("2026-12-22", "08:00", "12:00"), "2008-12-22"), "");
  // Cộng dồn theo thứ tự đề xuất: lượt đầu sạch, lượt sau mới vượt.
  const [x, y] = proposalNotices(new Map(), [["08:00", "14:00"], ["14:00", "18:00"]].map(([s, e]) => ({ employeeId: "a", shift: shift(MON, s, e), birthDate: born })));
  assert.deepEqual([x.length, y.length], [0, 1]);
});

test("phân bổ giờ: theo mức từng người mong muốn, không chia đều", () => {
  const a = emp("a"), b = emp("b");
  const busy: [string, Shift][] = [["a", shift("2026-12-22", "08:00", "18:00")], ["b", shift("2026-12-22", "08:00", "14:00")]];
  const s = shift(MON, "08:00", "14:00");
  const balance = (c: EngineContext) => { c.rules.weights = { skill: 0, availability: 0, balance: 100, cost: 0, continuity: 0, preference: 0 }; return rankCandidates(c, s).eligible; };
  // Chưa ai nêu: người ít giờ hơn đứng trước.
  assert.equal(balance(ctx([a, b], busy))[0].employee.id, "b");
  // a muốn 40 giờ (mới 10), b muốn 6 giờ (đã đủ): a đứng trước dù đang nhiều giờ hơn, b vẫn đủ điều kiện.
  const r = balance(ctx([a, b], busy, { targets: new Map([["a", 40], ["b", 6]]) }));
  assert.deepEqual(r.map((x) => x.employee.id), ["a", "b"]);
  assert.equal(r[1].breakdown.balance, 0);
});

test("ca nối liền không bị coi là trùng; giới hạn riêng 8 giờ/ngày chặn phần vượt", () => {
  const ctx8 = (es: Employee[], busy: [string, Shift][]) => ctx(es, busy, limit({ maxHoursPerDay: 8 }));
  const a = emp("a");
  assert.deepEqual(codes(ctx([a], [["a", shift(MON, "14:00", "18:00")]]), a, shift(MON, "18:00", "22:00")), []);
  assert.deepEqual(codes(ctx8([a], [["a", shift(MON, "08:00", "14:00")]]), a, shift(MON, "14:00", "18:00")), ["DAILY_HOURS"]);
});

test("giới hạn riêng nghỉ 12 giờ giữa hai ngày, kể cả qua tuần và ca đêm", () => {
  const rest = limit({ minRestHours: 12 });
  const a = emp("a");
  const night = shift(MON, "22:00", "06:00");
  assert.deepEqual(codes(ctx([a], [["a", shift("2026-12-20", "18:00", "22:00")]], rest), a, shift(MON, "08:00", "14:00")), ["REST"]);
  assert.deepEqual(codes(ctx([a], [["a", night]], rest), a, shift("2026-12-22", "14:00", "18:00")), ["REST"]);
  assert.deepEqual(codes(ctx([a], [["a", night]], rest), a, shift("2026-12-22", "18:00", "22:00")), []);
  assert.ok(codes(ctx([a], [["a", night]], rest), a, shift("2026-12-22", "05:00", "09:00")).includes("OVERLAP"));
});

test("giới hạn riêng 48 giờ/tuần và một ngày nghỉ", () => {
  const both = limit({ maxHoursPerWeek: 48, minDaysOffPerWeek: 1 });
  const a = emp("a");
  const six = Array.from({ length: 6 }, (_, i): [string, Shift] => ["a", shift(`2026-12-${21 + i}`, "14:00", "22:00")]);
  const sunday = shift("2026-12-27", "14:00", "18:00");
  assert.deepEqual(codes(ctx([a], six, both), a, sunday).sort(), ["DAY_OFF", "WEEKLY_HOURS"]);
  assert.deepEqual(codes(ctx([a], six, both), a, sunday, [six[0][1].id]), []);
});

test("nghỉ phép đã duyệt và báo bận, kể cả phần sau nửa đêm", () => {
  const a = emp("a");
  const night = shift(MON, "22:00", "06:00");
  const leave = { id: "l", employeeId: "a", storeId: "s1", from: "2026-12-22", to: "2026-12-22", reason: "", status: "APPROVED" as const, createdAt: "" };
  assert.deepEqual(codes(ctx([a], [], { approvedLeaves: [leave] }), a, night), ["LEAVE"]);
  const busy = { id: "b", employeeId: "a", date: "2026-12-22", kind: "UNAVAILABLE" as const, from: "00:00", to: "24:00", note: "" };
  assert.deepEqual(codes(ctx([a], [], { availability: [busy] }), a, night), ["UNAVAILABLE"]);
  assert.deepEqual(codes(ctx([a], [], { availability: [busy] }), a, shift(MON, "18:00", "22:00")), []);
});

test("chấm điểm: rẻ hơn, rảnh hơn xếp trước; trọng số cấu hình được", () => {
  const cheap = emp("cheap", { contractSalary: 25000 });
  const free = emp("free", { contractSalary: 35000, availability: [{ weekday: 0, from: "08:00", to: "14:00" }] });
  const c = ctx([cheap, free]);
  const s = shift(MON, "08:00", "14:00");
  c.rules.weights = { skill: 0, availability: 100, balance: 0, cost: 0, continuity: 0, preference: 0 };
  assert.equal(rankCandidates(c, s).eligible[0].employee.id, "free");
  c.rules.weights = { skill: 0, availability: 0, balance: 0, cost: 100, continuity: 0, preference: 0 };
  assert.equal(rankCandidates(c, s).eligible[0].employee.id, "cheap");
});

test("bản điểm cho quản lý không chứa và không phụ thuộc chi phí", () => {
  const w = DEFAULT_RULES.weights;
  const b = { skill: 1, availability: 1, balance: 1, continuity: 1, preference: 1 };
  const x = hideCost({ ...b, cost: 0, total: 85 }, w);
  assert.equal("cost" in x, false);
  assert.deepEqual(x, hideCost({ ...b, cost: 1, total: 100 }, w));
});

test("đề xuất: không ai bị trùng; thiếu người có giải thích", () => {
  const a = emp("a");
  const b = emp("b", { status: "ON_LEAVE" });
  const r = autofill(ctx([a, b]), [shift(MON, "08:00", "14:00"), shift(MON, "10:00", "16:00")], new Map());
  assert.equal(r.items.length, 1);
  assert.equal(r.shortages.length, 1);
  assert.match(r.shortages[0].summary.join(), /trùng giờ/);
  assert.equal(r.shortages[0].people.length, 2);
});

test("đề xuất: một người không chiếm hai chỗ của cùng ca; ca khó được ưu tiên", () => {
  const a = emp("a");
  assert.equal(autofill(ctx([a]), [shift(MON, "08:00", "14:00", { headcount: 2 })], new Map()).items.length, 1);
  const z = emp("z", { primaryStoreId: "s2", crossStoreIds: ["s1"] });
  const r = autofill(ctx([a, z]), [shift(MON, "08:00", "14:00"), shift(MON, "08:00", "14:00", { storeId: "s2" })], new Map());
  assert.equal(r.shortages.length, 0);
});

test("đề xuất: đăng ký đã duyệt được xếp trước", () => {
  const a = emp("a", { contractSalary: 90000 });
  const req = { id: "r", employeeId: "a", storeId: "s1", templateId: "t", date: MON, status: "APPROVED" as const, note: "", createdAt: "" };
  assert.equal(autofill(ctx([a, emp("b")], [], { requests: [req] }), [shift(MON, "08:00", "14:00")], new Map()).items[0].employeeId, "a");
});

test("chi phí và ngân sách", () => {
  assert.equal(hourlyRate({ payType: "MONTHLY", contractSalary: 10_400_000 }, DEFAULT_RULES), 50_000);
  assert.equal(hourlyRate({ payType: "HOURLY", contractSalary: 0 }, DEFAULT_RULES), null);
  assert.deepEqual([budgetStatus(50, 100, 90), budgetStatus(90, 100, 90), budgetStatus(101, 100, 90), budgetStatus(5, 0, 90)], ["WITHIN", "NEAR", "OVER", "NONE"]);
});

test("quy trình: quản lý không bao giờ có nút duyệt hoặc công bố", () => {
  const as = (role: "OWNER" | "MANAGER" | "EMPLOYEE") => (p: Parameters<typeof can>[1]) => can({ role }, p);
  assert.deepEqual(availableActions("PENDING_APPROVAL", as("MANAGER")), ["WITHDRAW"]);
  assert.deepEqual(availableActions("APPROVED", as("MANAGER")), ["REOPEN"]);
  assert.deepEqual(availableActions("APPROVED", as("OWNER")), ["PUBLISH", "REOPEN"]);
  assert.deepEqual(availableActions("DRAFT", as("EMPLOYEE")), []);
});

test("nhắc nhở: đúng mốc giờ, dừng khi đã khai báo, tắt được", () => {
  const settings = DEFAULT_RULES.reminders;
  const at = (date: string, time: string) => reminderWindow({ date, time }, settings).phase;
  assert.equal(at("2026-12-17", "08:59"), "BEFORE");
  assert.equal(at("2026-12-17", "09:00"), "OPEN");
  assert.equal(at("2026-12-18", "17:00"), "LAST_CALL");
  assert.equal(at("2026-12-18", "20:00"), "OVERDUE");
  const base = { now: { date: "2026-12-18", time: "10:00" }, settings, mustDeclare: true, hasDeclared: false };
  assert.equal(dueReminders(base)[0].href, `/dang-ky-lich?tuan=${MON}`);
  assert.deepEqual(dueReminders({ ...base, hasDeclared: true }), []);
  assert.deepEqual(dueReminders({ ...base, settings: { ...settings, enabled: false } }), []);
  const manager = { missing: 2, unsentStores: [{ id: "s1", name: "A" }] };
  assert.equal(dueReminders({ ...base, mustDeclare: false, manager }).length, 1);
  assert.equal(dueReminders({ ...base, mustDeclare: false, manager, now: { date: "2026-12-18", time: "20:00" } }).length, 2);
});

test("đề xuất: thiếu người thì rải đều, không dồn hết vào Chủ nhật", () => {
  const a = emp("a"), b = emp("b");
  // Hai ca trùng giờ mỗi ngày, hai người, mỗi người phải nghỉ một ngày: thiếu 2 chỗ, nhưng không ngày nào trống hẳn.
  const week = Array.from({ length: 7 }, (_, i) => addDays(MON, i));
  const shifts = week.flatMap((d) => [shift(d, "08:00", "14:00"), shift(d, "08:00", "14:00")]);
  const r = autofill(ctx([a, b], [], limit({ minDaysOffPerWeek: 1 })), shifts, new Map());
  assert.equal(r.items.length, 12);
  for (const d of week) assert.ok(r.items.some((i) => shifts.find((s) => s.id === i.shiftId)!.date === d), `ngày ${d} không có ai`);
});

test("ưu tiên người không vướng giờ làm, nhưng không loại người có cảnh báo", () => {
  const a = emp("a", { contractSalary: 20000 }), b = emp("b", { contractSalary: 90000 });
  const long = Array.from({ length: 5 }, (_, i): [string, Shift] => ["a", shift(addDays(MON, i), "08:00", "18:00")]);
  const s = shift("2026-12-26", "08:00", "14:00");
  // a rẻ hơn và quen ca nhưng sẽ làm 56 giờ → đứng sau, vẫn còn trong danh sách.
  const { eligible, blocked } = rankCandidates(ctx([a, b], long), s);
  assert.deepEqual(eligible.map((c) => [c.employee.id, c.caution]), [["b", false], ["a", true]]);
  assert.equal(blocked.length, 0);
  // Chỉ còn mình a đủ điều kiện thì máy vẫn đề xuất a.
  assert.deepEqual(autofill(ctx([a], long), [s], new Map()).items.map((i) => i.employeeId), ["a"]);
});

test("san giờ: không dồn ca vào một người khi người khác cũng làm được", () => {
  const people = [emp("a", { contractSalary: 10000 }), emp("b", { contractSalary: 90000 }), emp("c", { contractSalary: 90000 })];
  const shifts = Array.from({ length: 6 }, (_, i) => shift(addDays(MON, i), "08:00", "14:00"));
  const c = ctx(people);
  c.levels.set("a|k|s1", 5);
  const { items } = autofill(c, shifts, new Map());
  const hours = people.map((e) => items.filter((i) => i.employeeId === e.id).length * 6);
  assert.equal(items.length, 6);
  assert.ok(Math.max(...hours) - Math.min(...hours) <= 6, hours.join());
});

test("san giờ tôn trọng giờ mong muốn và ca đăng ký đã duyệt, không phá điều kiện bắt buộc", () => {
  const people = [emp("a"), emp("b")];
  const shifts = Array.from({ length: 6 }, (_, i) => shift(addDays(MON, i), "08:00", "14:00"));
  const count = (items: { employeeId: string }[], id: string) => items.filter((i) => i.employeeId === id).length;
  // a giỏi hơn nên được chọn trước; b chỉ nhận thêm tới đúng số giờ b muốn, dù a nhiều giờ hơn.
  const run = (targets: Map<string, number>) => {
    const c = ctx(people, [], { targets });
    c.levels.set("a|k|s1", 5);
    c.rules.weights = { skill: 100, availability: 0, balance: 0, cost: 0, continuity: 0, preference: 0 };
    return count(autofill(c, shifts, new Map()).items, "b");
  };
  assert.equal(run(new Map()), 3);
  assert.equal(run(new Map([["b", 6]])), 1);
  assert.equal(run(new Map([["a", 36]])), 0);
  const approved = shifts.map((s) => ({ id: s.id, employeeId: "a", storeId: "s1", templateId: "t", date: s.date, status: "APPROVED" as const, note: "", createdAt: "" }));
  assert.equal(count(autofill(ctx(people, [], { requests: approved }), shifts, new Map()).items, "a"), 6);
  const leave = { id: "l", employeeId: "b", storeId: "s1", from: MON, to: addDays(MON, 6), reason: "", status: "APPROVED" as const, createdAt: "" };
  assert.equal(count(autofill(ctx(people, [], { approvedLeaves: [leave] }), shifts, new Map()).items, "b"), 0);
});

test("cảnh báo chênh lệch giờ làm: so với mức giữa, bỏ qua chênh nhỏ và người muốn làm nhiều", () => {
  const p = (...h: number[]) => h.map((hours, i) => ({ id: "abcdef"[i], hours }));
  const ids = (people: { id: string; hours: number; target?: number }[]) => hoursGaps(people, 30).map((x) => x.id);
  assert.deepEqual(ids(p(56, 40, 36, 38)), ["a"]);
  assert.deepEqual(ids(p(44, 40, 36, 38)), []);
  assert.deepEqual(ids(p(12, 6, 6, 6)), []); // chỉ chênh 6 giờ
  assert.deepEqual(ids(p(50, 10)), []); // chưa đủ đồng nghiệp để so
  assert.deepEqual(ids(p(40, 38, 0, 0)), []); // người không có ca không kéo mức giữa xuống
  assert.deepEqual(ids([{ id: "a", hours: 56, target: 60 }, ...p(0, 40, 36)]), []);
  assert.match(hoursGaps(p(56, 40, 36, 38), 30)[0].message, /56 giờ.*38 giờ/);
});
