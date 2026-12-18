import { test } from "node:test";
import assert from "node:assert/strict";
import { repo } from "@/server/repositories";
import * as sch from "@/server/services/scheduling/schedules";
import * as works from "@/server/services/scheduling/work-shifts";
import * as flow from "@/server/services/scheduling/transitions";
import * as req from "@/server/services/scheduling/requests";
import { getBoard, getMonth } from "@/server/services/scheduling/board";
import { getNotifications, markRead, syncReminders } from "@/server/services/scheduling/notifications";
import { getPolicy, saveRules, saveTemplate } from "@/server/services/scheduling/policy";
import { getDashboard, getMyHome } from "@/server/services/dashboard";
import { addDays } from "@/domain/scheduling/time";
import { rulesSchema, workShiftSchema, availabilitySchema } from "@/domain/scheduling/schemas";
import { swapProblems } from "@/domain/scheduling/swap";
import { loadContext } from "@/server/services/scheduling/core";
import type { Shift, WorkLimit } from "@/domain/scheduling/types";
import { adjustAttendance } from "@/server/services/attendance/records";
import { getMyHours, getTeamHours } from "@/server/services/scheduling/hours";
import { listSalaries, salaryViewLog, viewSalary } from "@/server/services/salary";
import { can } from "@/domain/permissions";
import type { Role } from "@/domain/types";
import { createEmployee, getEmployee, listEmployees, updateEmployee } from "@/server/services/employees";
import type { EmployeeInput } from "@/domain/schemas";
import { CT, LT, NT, ct, denied, edit, emp, ln, next, owner, refused, schedule, thisWeek, user } from "./helpers";

const setLimit = async (over: Partial<WorkLimit>) => {
  const rules = await repo.scheduling.rules.get();
  const limits: WorkLimit[] = [{ id: "g", name: "Giới hạn thử", basis: "CONTRACT", contractTypes: ["FULL_TIME", "PART_TIME", "PROBATION", "SEASONAL"], employeeIds: [], maxHoursPerDay: null, maxHoursPerWeek: null, minRestHours: null, minDaysOffPerWeek: null, ...over }];
  await saveRules(await owner(), { ...rules, limits });
};

async function fillChicken() {
  const sc = await schedule(CT);
  await sch.createProposal(await ct(), sc.id);
  const [p] = await repo.scheduling.proposals.list({ scheduleId: sc.id, status: "PENDING" });
  return { sc, p, result: await sch.applyProposal(await ct(), p.id, p.items) };
}

test("luồng đầy đủ: đề xuất → áp dụng → gửi duyệt → duyệt → công bố → nhân viên mới thấy", async () => {
  const sc = await schedule(CT);
  await sch.createProposal(await ct(), sc.id);
  assert.equal((await repo.scheduling.shifts.list({ scheduleId: sc.id })).length > 0, true);
  const [p] = await repo.scheduling.proposals.list({ scheduleId: sc.id, status: "PENDING" });
  const own = new Set((await repo.scheduling.shifts.list({ scheduleId: sc.id })).map((x) => x.id));
  // Đề xuất chưa được ghi vào lịch.
  assert.equal((await repo.scheduling.assignments.list()).filter((a) => own.has(a.shiftId)).length, 0);
  const r = await sch.applyProposal(await ct(), p.id, p.items);
  assert.equal(r.applied, p.items.length);
  assert.equal((await schedule(CT)).status, "PROPOSED");

  const someone = p.items[0].employeeId;
  const sees = async () => (await req.getMySchedule({ ...(await emp()), employeeId: someone }, next, addDays(next, 6))).shifts.length;
  await flow.transitionSchedule(await ct(), sc.id, "SUBMIT", "", true);
  await assert.rejects(flow.transitionSchedule(await ct(), sc.id, "APPROVE", "", true), denied);
  await flow.transitionSchedule(await owner(), sc.id, "APPROVE", "", true);
  await assert.rejects(flow.transitionSchedule(await ct(), sc.id, "PUBLISH", ""), denied);
  assert.equal(await sees(), 0);
  await flow.transitionSchedule(await owner(), sc.id, "PUBLISH", "");
  const before = await sees();
  assert.ok(before > 0);

  // Mở lại để sửa: nhân viên vẫn thấy bản cũ.
  await assert.rejects(flow.transitionSchedule(await ct(), sc.id, "REOPEN", ""), refused);
  await flow.transitionSchedule(await ct(), sc.id, "REOPEN", "Đổi người");
  const shiftIds = new Set((await repo.scheduling.shifts.list({ scheduleId: sc.id })).map((x) => x.id));
  const a = (await repo.scheduling.assignments.list({ employeeId: someone })).find((x) => shiftIds.has(x.shiftId))!;
  await sch.unassign(await ct(), a.id);
  assert.equal(await sees(), before);
  const log = await repo.audit.listFor("schedule", sc.id);
  assert.deepEqual(log.slice(0, 2).map((l) => [l.action, l.actorId]), [["UNASSIGN", "u-manager-ct"], ["REOPEN", "u-manager-ct"]]);
});

test("không thể công bố tắt bước duyệt", async () => {
  const sc = await schedule(LT);
  await assert.rejects(flow.transitionSchedule(await owner(), sc.id, "PUBLISH", ""), refused);
  await assert.rejects(flow.transitionSchedule(await owner(), sc.id, "REOPEN", "abc"), refused);
});

test("lịch đã gửi/duyệt/công bố không sửa được, kể cả chủ", async () => {
  for (const [storeId, week] of [[LT, next], [CT, thisWeek]] as const) {
    const sc = await schedule(storeId, week);
    const [shift] = await repo.scheduling.shifts.list({ scheduleId: sc.id });
    await assert.rejects(works.deleteWorkShift(await owner(), shift.workShiftId), refused);
    await assert.rejects(sch.assignEmployee(await owner(), shift.id, "emp-013"), refused);
    // Tạo từ mẫu không đụng tới ca đang có.
    assert.equal(await works.generateFromTemplates(await owner(), storeId, week), 0);
  }
});

test("quản lý không đọc hoặc sửa được cửa hàng ngoài phạm vi", async () => {
  const u = await ct();
  const lean = await schedule(LT);
  const [shift] = await repo.scheduling.shifts.list({ scheduleId: lean.id });
  await assert.rejects(sch.getCandidates(u, shift.id), denied);
  await assert.rejects(sch.assignEmployee(u, shift.id, "emp-013"), denied);
  await assert.rejects(flow.transitionSchedule(u, lean.id, "WITHDRAW", ""), denied);
  await assert.rejects(works.generateFromTemplates(u, NT, next), denied);
  await assert.rejects(works.copyPreviousWeek(u, NT, next), denied);
  const t = (await repo.scheduling.templates.list({ storeId: LT }))[0];
  await assert.rejects(saveTemplate(u, { ...t }), denied);
  await assert.rejects(saveTemplate(u, { ...t, storeId: CT, demand: [{ positionId: "pos-server", headcount: 1 }] }), denied);
  const lv = (await repo.leaveRequests.list()).find((l) => l.status === "PENDING")!;
  await assert.rejects(req.decideLeave(await ln(), lv.id, true), denied);
  assert.deepEqual((await getBoard(u, next)).stores.map((x) => x.store.id), [CT]);
  assert.ok(Object.values(await getMonth(u, thisWeek, next, { storeId: LT })).length === 0);
  assert.ok((await req.getInbox(u)).requests.every((r) => r.storeName === "Chicken Talk"));
});

test("nhân viên không chạm được vào chức năng quản lý", async () => {
  const u = await emp();
  const sc = await schedule(CT);
  const [shift] = await repo.scheduling.shifts.list({ scheduleId: sc.id });
  for (const call of [
    () => getBoard(u, next), () => getMonth(u, thisWeek, next, {}), () => req.getInbox(u), () => req.getTeamAvailability(u, next), () => req.remindTeam(u, next), () => getPolicy(u),
    () => sch.assignEmployee(u, shift.id, "emp-007"), () => works.deleteWorkShift(u, shift.workShiftId), () => sch.createProposal(u, sc.id), () => sch.getCandidates(u, shift.id), () => flow.transitionSchedule(u, sc.id, "SUBMIT", ""),
  ]) await assert.rejects(call(), denied);
  const other = (await repo.scheduling.shiftRequests.list()).find((r) => r.employeeId !== "emp-007")!;
  await assert.rejects(req.cancelShiftRequest(u, other.id), denied);
});

test("xem lương: chủ và quản lý xem mọi cửa hàng, nhân viên chỉ xem của mình, đều có nhật ký", async () => {
  const total = (await repo.employees.list()).length;
  assert.equal((await listSalaries(await owner())).length, total);
  const rows = await listSalaries(await ct());
  assert.equal(rows.length, total);
  // Xem được lương mọi nơi nhưng không mở thêm hồ sơ ngoài cửa hàng được giao.
  assert.equal(rows.find((r) => r.id === "emp-018")!.canOpen, false);
  assert.equal(await getEmployee(await ct(), "emp-018"), null);
  assert.ok((await viewSalary(await ct(), "emp-018"))!.contractSalary >= 0);

  const u = await emp();
  await viewSalary(u, "emp-007");
  const count = async () => (await salaryViewLog(await owner())).length;
  const before = await count();
  assert.equal(before, 4);
  await assert.rejects(viewSalary(u, "emp-008"), denied);
  await assert.rejects(listSalaries(u), denied);
  assert.equal(await count(), before);
  const log = await salaryViewLog(await owner());
  assert.match(log[0].summary, /chính mình/);
  assert.match(log[1].summary, /NV/);
  await assert.rejects(salaryViewLog(await ct()), denied);
  await assert.rejects(salaryViewLog(u), denied);
  // Nhật ký không chứa số tiền.
  const amount = (await repo.employees.get("emp-018"))!.contractSalary;
  if (amount) assert.equal(JSON.stringify(await repo.audit.listFor("salary")).includes(String(amount)), false);
});

test("mức lương không lọt ra ngoài cửa xem lương có nhật ký", async () => {
  for (const u of [await owner(), await ct(), await emp()]) {
    const payload = JSON.stringify([await getEmployee(u, "emp-007"), u.role === "EMPLOYEE" ? null : await listEmployees(u)]);
    for (const word of ["contractSalary", "payType"]) assert.equal(payload.includes(word), false, `${u.role} ${word}`);
  }
  assert.equal(await getEmployee(await emp(), "emp-008"), null);
});

test("không ghi được nhật ký thì không trả mức lương", async (t) => {
  t.mock.method(repo.audit, "add", async () => { throw new Error("hỏng nhật ký"); });
  await assert.rejects(viewSalary(await owner(), "emp-007"), /hỏng nhật ký/);
  await assert.rejects(listSalaries(await ct()), /hỏng nhật ký/);
});

test("quản lý xem được nhưng không sửa được lương", async () => {
  const e = (await repo.employees.get("emp-007"))!;
  const input = { ...e, contractSalary: 999_999 } as unknown as EmployeeInput;
  const other = e.payType === "HOURLY" ? "MONTHLY" : "HOURLY";
  // Gửi thẳng lên máy chủ cũng bị từ chối, không lưu phần nào.
  await assert.rejects(updateEmployee(await ct(), e.id, { ...input, phone: "0900000000" }), denied);
  await assert.rejects(updateEmployee(await ct(), e.id, { ...input, contractSalary: undefined, payType: other }), denied);
  await assert.rejects(createEmployee(await ct(), input), denied);
  await assert.rejects(updateEmployee(await emp(), e.id, input), denied);
  assert.deepEqual(await repo.employees.get(e.id), e);
  // Không đụng tới lương thì quản lý vẫn sửa hồ sơ bình thường.
  await updateEmployee(await ct(), e.id, { ...input, contractSalary: undefined, payType: undefined, phone: "0900000000" });
  const after = (await repo.employees.get(e.id))!;
  assert.deepEqual([after.phone, after.contractSalary, after.payType], ["0900000000", e.contractSalary, e.payType]);
  const created = await createEmployee(await ct(), { ...input, contractSalary: undefined, payType: undefined });
  assert.equal(created.contractSalary, 0);
  await updateEmployee(await owner(), e.id, { ...input, payType: other });
  const saved = (await repo.employees.get(e.id))!;
  assert.deepEqual([saved.contractSalary, saved.payType], [999_999, other]);
  assert.match((await repo.audit.listFor("employee", e.id))[0].summary, /có thay đổi lương/);
});

test("ma trận quyền lương và tài chính đúng quyết định của chủ", () => {
  const has = (role: Role) => (["employee.viewSalary", "employee.editSalary", "finance.view", "schedule.policy", "payroll.configure", "payroll.approve"] as const).map((p) => can({ role }, p));
  assert.deepEqual(has("OWNER"), [true, true, true, true, true, true]);
  assert.deepEqual(has("MANAGER"), [true, false, false, false, false, false]);
  assert.deepEqual(has("EMPLOYEE"), [false, false, false, false, false, false]);
});

test("giờ làm đọc từ chấm công: ca thiếu dữ liệu chưa tính, quản lý bổ sung thì tính, nhân viên thấy cùng số", async () => {
  const last = addDays(thisWeek, -7);
  const team = await getTeamHours(await ct(), last);
  assert.ok(team.length > 0 && team.every((p) => p.storeIds.every((s) => s === CT)));
  const row = team.filter((p) => !p.isMe).flatMap((p) => p.rows).find((r) => r.statuses.includes("NEEDS_CHECK"))!;
  const get = async () => (await getTeamHours(await ct(), last)).find((p) => p.id === row.employeeId)!;
  const before = await get();
  await adjustAttendance(await ct(), { key: row.key, absent: false, start: row.plannedIn, end: row.plannedOut, reason: "Quên quét mã" });
  const after = await get();
  assert.equal(after.waiting, before.waiting - 1);
  assert.equal(after.actual, before.actual + row.plannedMinutes / 60);
  const me = await getMyHours({ ...(await emp()), employeeId: row.employeeId }, last, addDays(last, 6));
  assert.equal(me.actual, after.actual);
  assert.equal(me.records[row.shiftId!].note, "Quên quét mã");
  await assert.rejects(getTeamHours(await emp(), last), denied);
});

test("cảnh báo lao động hiện trên bảng lịch nhưng không chặn duyệt, và ghi vào nhật ký", async () => {
  const { sc } = await fillChicken();
  const week = (await getBoard(await ct(), next)).stores[0];
  assert.ok(week.labor.length > 0);
  assert.equal(week.problems, 0);
  // Không chặn ai, nhưng phải xác nhận đã rà soát – ở cả bước gửi và bước duyệt.
  await assert.rejects(flow.transitionSchedule(await ct(), sc.id, "SUBMIT", ""), /rà soát theo quy định lao động/);
  assert.equal((await schedule(CT)).status, "PROPOSED");
  await flow.transitionSchedule(await ct(), sc.id, "SUBMIT", "", true);
  assert.match((await repo.audit.listFor("schedule", sc.id))[0].summary, new RegExp(`${week.labor.length} người cần rà soát.*đã xác nhận`));
  await assert.rejects(flow.transitionSchedule(await owner(), sc.id, "APPROVE", ""), /rà soát theo quy định lao động/);
  await flow.transitionSchedule(await owner(), sc.id, "APPROVE", "", true);
  await flow.transitionSchedule(await owner(), sc.id, "PUBLISH", "");
});

test("cảnh báo chênh lệch giờ: hiện cho quản lý, vẫn xếp được người đó", async () => {
  const sc = await schedule(CT);
  const at = async (percent: number) => {
    await saveRules(await owner(), { ...(await repo.scheduling.rules.get()), hoursGapPercent: percent });
    return (await getBoard(await ct(), next)).stores[0];
  };
  await sch.createProposal(await ct(), sc.id);
  const forecast = (await at(10)).proposal!;
  const [top] = forecast.hoursGaps;
  assert.match(top.message, /cao hơn đáng kể/);
  assert.equal((await at(200)).proposal!.hoursGaps.length, 0);
  // Áp dụng toàn bộ: người có cảnh báo không bị loại.
  const r = await sch.applyProposal(await ct(), forecast.id, forecast.items);
  assert.equal(r.applied, forecast.items.length);
  const week = await at(10);
  assert.deepEqual(week.hoursGaps, forecast.hoursGaps);
  assert.ok(week.shifts.some((x) => x.assigned.some((a) => a.employeeId === top.id)));
  const lists = await Promise.all(week.shifts.map(async (x) => sch.getCandidates(await ct(), x.id)));
  assert.ok(lists.some((l) => l.eligible.some((c) => c.id === top.id && c.notices.some((n) => /cao hơn đáng kể/.test(n)))));
});

test("số giờ mong muốn: nhân viên tự đặt, bỏ được, không gửi thì giữ nguyên", async () => {
  const u = await emp();
  const save = (targetHours?: number | null) => req.saveAvailability(u, { weekStart: next, saveAsDefault: false, days: [], targetHours });
  const get = async () => (await req.getMyAvailability(u, next)).targetHours;
  await save(25);
  await save();
  assert.equal(await get(), 25);
  assert.equal((await loadContext(next)).ctx.targets.get("emp-007"), 25);
  await save(null);
  assert.equal(await get(), null);
});

test("quản lý thấy chi phí ca nhưng không thấy ngân sách và mức lương từng người trong xếp ca", async () => {
  const sc = await schedule(CT);
  await sch.createProposal(await ct(), sc.id);
  const [shift] = await repo.scheduling.shifts.list({ scheduleId: sc.id });
  const candidates = await sch.getCandidates(await ct(), shift.id);
  const payload = JSON.stringify([await getBoard(await ct(), next), candidates, await getPolicy(await ct())]);
  // Mức Trong/Gần/Vượt đi cùng chi phí sẽ lộ số ngân sách.
  assert.equal((await getBoard(await ct(), next)).stores[0].budgetStatus, null);
  assert.ok((await getBoard(await owner(), next)).stores[0].budgetStatus);
  // Điểm chi phí suy ra từ lương từng người nên không rời máy chủ, với cả chủ.
  for (const list of [candidates, await sch.getCandidates(await owner(), shift.id)]) assert.ok(list.eligible.every((c) => !("cost" in c.breakdown)));
  assert.equal((await getBoard(await ct(), next)).stores[0].money!.budget, null);
  for (const word of ["contractSalary", "weeklyBudget", "payType"]) assert.equal(payload.includes(word), false, word);
  assert.equal((await getDashboard(await ct())).laborCost, null);
  const o = await getBoard(await owner(), thisWeek);
  assert.ok(o.stores.every((x) => x.money!.cost > 0));
  assert.equal(o.stores.length, 3);
});

test("chỉ chủ sửa chính sách; trọng số phải đủ 100%", async () => {
  const rules = await repo.scheduling.rules.get();
  await assert.rejects(saveRules(await ct(), rules), denied);
  assert.equal(rulesSchema.safeParse(rules).success, true);
  assert.equal(rulesSchema.safeParse({ ...rules, weights: { ...rules.weights, skill: 40 } }).success, false);
  assert.equal(rulesSchema.safeParse({ ...rules, reminders: { ...rules.reminders, deadlineWeekday: 1 } }).success, false);
  await assert.rejects(saveRules(await owner(), { ...rules, limits: [{ id: "g", name: "Sai", basis: "LEGAL", contractTypes: [], employeeIds: ["khong-co"], maxHoursPerDay: 8, maxHoursPerWeek: null, minRestHours: null, minDaysOffPerWeek: null }] }), refused);
  await setLimit({ maxHoursPerDay: 3 });
  // Giới hạn mới có hiệu lực ngay: lịch Lean Talk đang chờ duyệt không duyệt được nữa.
  await assert.rejects(flow.transitionSchedule(await owner(), (await schedule(LT)).id, "APPROVE", ""), /giới hạn 3 giờ/);
});

test("xếp tay cũng phải qua điều kiện bắt buộc – không có ngoại lệ cho chủ", async () => {
  const shifts = await repo.scheduling.shifts.list({ scheduleId: (await schedule(CT)).id });
  const saturday = shifts.find((x) => x.date === addDays(next, 5) && x.positionId === "pos-server")!;
  await assert.rejects(sch.assignEmployee(await owner(), saturday.id, "emp-008"), /báo bận/);
  const kitchen = shifts.find((x) => x.positionId === "pos-kitchen")!;
  await assert.rejects(sch.assignEmployee(await owner(), kitchen.id, "emp-007"), /Không phụ trách vị trí/);
  await assert.rejects(sch.assignEmployee(await owner(), kitchen.id, "emp-013"), /chưa được phép/);
});

test("kéo thả chuyển ca; sửa giờ ca không được làm người đã xếp thành sai quy định", async () => {
  const shifts = await repo.scheduling.shifts.list({ scheduleId: (await schedule(CT)).id });
  const at = (n: number, start: string) => shifts.find((x) => x.date === addDays(next, n) && x.start === start && x.positionId === "pos-server")!;
  await setLimit({ maxHoursPerDay: 8, minRestHours: 12 });
  const [a, b, c] = [at(0, "14:00"), at(0, "18:00"), at(1, "08:00")];
  await sch.assignEmployee(await ct(), a.id, "emp-007");
  await assert.rejects(sch.assignEmployee(await ct(), a.id, "emp-007"), /đã có trong ca/);
  const [asg] = await repo.scheduling.assignments.list({ shiftId: a.id });
  await sch.moveAssignment(await ct(), asg.id, b.id);
  assert.equal((await repo.scheduling.assignments.get(asg.id))!.shiftId, b.id);
  await assert.rejects(sch.assignEmployee(await ct(), c.id, "emp-007"), /Nghỉ chưa đủ/);
  await assert.rejects(works.saveWorkShift(await ct(), await edit(b.workShiftId, { start: "12:00", end: "22:00" })), /giới hạn 8 giờ/);
  await works.saveWorkShift(await ct(), await edit(b.workShiftId, { start: "17:00" }));
  assert.equal(workShiftSchema.safeParse(await edit(b.workShiftId, { start: "18:00", end: "18:00" })).success, false);
});

test("sao chép tuần trước: không nhân đôi ca, không xếp người sai quy định", async () => {
  const r = await works.copyPreviousWeek(await ct(), CT, next);
  assert.equal(r.added, 0);
  assert.ok(r.copied > 0);
  await flow.transitionSchedule(await ct(), (await schedule(CT)).id, "SUBMIT", "");
  const net = await works.copyPreviousWeek(await ln(), NT, next);
  assert.ok(net.added > 0);
  assert.equal((await works.copyPreviousWeek(await ln(), NT, next)).added, 0);
});

test("nghỉ phép duyệt sau khi xếp → chặn gửi duyệt và nêu tên", async () => {
  const { sc, p } = await fillChicken();
  const target = p.items.find((i) => i.employeeId !== "emp-001")!;
  const shift = (await repo.scheduling.shifts.get(target.shiftId))!;
  const leave = await repo.leaveRequests.create({ employeeId: target.employeeId, storeId: CT, from: shift.date, to: shift.date, reason: "x", status: "PENDING", createdAt: new Date().toISOString() });
  assert.ok((await req.decideLeave(await ct(), leave.id, true)) >= 1);
  await assert.rejects(flow.transitionSchedule(await ct(), sc.id, "SUBMIT", ""), /nghỉ phép/);
});

test("đề xuất cũ không áp dụng được hai lần", async () => {
  const { p } = await fillChicken();
  await assert.rejects(sch.applyProposal(await ct(), p.id, p.items), refused);
});

test("khai báo lịch: chỉ của mình, khóa khi đã duyệt, lời nhắc tự tắt", async () => {
  const u = await emp();
  const friday = { date: addDays(thisWeek, 4), time: "10:00" };
  const reminders = () => repo.scheduling.notifications.list({ userId: u.id, kind: "REMINDER" });
  await syncReminders(u, { date: addDays(thisWeek, 2), time: "10:00" });
  assert.equal((await reminders()).length, 0);
  await Promise.all([syncReminders(u, friday), syncReminders(u, friday)]);
  assert.equal((await reminders()).length, 1);
  await syncReminders(u, { ...friday, time: "18:00" });
  assert.match((await reminders())[0].title, /Sắp hết hạn/);
  const days = [{ date: addDays(next, 1), kind: "UNAVAILABLE" as const, from: "00:00", to: "24:00", note: "" }];
  await req.saveAvailability(u, { weekStart: next, saveAsDefault: false, days });
  await syncReminders(u, friday);
  assert.equal((await reminders()).length, 0);
  assert.equal((await repo.scheduling.availability.list({ employeeId: "emp-007" })).length, 1);
  await req.saveAvailability(u, { weekStart: next, saveAsDefault: false, days: [] });
  assert.equal((await repo.scheduling.availability.list({ employeeId: "emp-007" })).length, 0);
  await assert.rejects(req.saveAvailability(u, { weekStart: thisWeek, saveAsDefault: false, days: [] }), refused);
  assert.equal(availabilitySchema.safeParse({ weekStart: next, saveAsDefault: false, days: [{ ...days[0], from: "14:00", to: "08:00" }] }).success, false);
});

test("quản lý được nhắc người chưa khai báo và nhắc gửi lịch; bấm nhắc thì nhân viên nhận", async () => {
  const u = await ct();
  await syncReminders(u, { date: addDays(thisWeek, 4), time: "20:30" });
  const titles = (await repo.scheduling.notifications.list({ userId: u.id, kind: "REMINDER" })).map((n) => n.title).join("|");
  assert.match(titles, /quá hạn khai báo/);
  assert.match(titles, /Tới giờ xếp lịch Chicken Talk/);
  const r = await req.remindTeam(u, next);
  assert.ok(r.sent >= 1 && r.withoutAccount >= 1);
  const feed = await getNotifications(await emp());
  const n = feed.items.find((x) => x.title === "Quản lý nhắc khai báo lịch")!;
  await assert.rejects(markRead(u, n.id), denied);
  await markRead(await emp(), n.id);
  assert.equal((await getNotifications(await emp())).items.find((x) => x.id === n.id)!.read, true);
});

test("đăng ký ca: đúng vị trí, không trùng, không tự duyệt", async () => {
  const u = await emp();
  const input = { templateId: "tp-ct-1", date: addDays(next, 0), note: "" };
  await req.requestShift(u, input);
  await assert.rejects(req.requestShift(u, input), /đã đăng ký/);
  await assert.rejects(req.requestShift(u, { ...input, templateId: "tp-nt-1" }), denied);
  await assert.rejects(req.requestShift(u, { ...input, date: addDays(thisWeek, -7) }), /đã qua/);
  const r = (await repo.scheduling.shiftRequests.list({ employeeId: "emp-007" }))[0];
  await assert.rejects(req.decideShiftRequest({ ...(await ct()), employeeId: "emp-007" }, r.id, true), denied);
  await assert.rejects(req.decideShiftRequest(await ln(), r.id, true), denied);
  await req.decideShiftRequest(await ct(), r.id, true);
  await assert.rejects(req.decideShiftRequest(await ct(), r.id, false), /đã được xử lý/);
});

test("đổi ca: đồng nghiệp đồng ý → quản lý duyệt → lịch chính thức cập nhật", async (t) => {
  // Dựng tuần sau đã công bố, trong đó emp-007 có ca và emp-008 nhận thay được.
  const sc = await schedule(CT);
  const shifts = await repo.scheduling.shifts.list({ scheduleId: sc.id });
  const shift = shifts.find((x) => x.date === addDays(next, 1) && x.start === "18:00" && x.positionId === "pos-server") as Shift;
  await sch.assignEmployee(await ct(), shift.id, "emp-007");
  await flow.transitionSchedule(await ct(), sc.id, "SUBMIT", "");
  await flow.transitionSchedule(await owner(), sc.id, "APPROVE", "");
  await flow.transitionSchedule(await owner(), sc.id, "PUBLISH", "");
  const [a, b] = [await emp(), await user("u-emp-8")];
  assert.ok((await req.listSwapPeers(a, shift.id)).some((p) => p.id === "emp-008"));
  await assert.rejects(req.listSwapPeers(b, shift.id), denied);
  await req.createSwap(a, { shiftId: shift.id, peerId: "emp-008", allowExchange: false, reason: "Bận học" });
  await assert.rejects(req.createSwap(a, { shiftId: shift.id, peerId: "emp-008", allowExchange: false, reason: "Bận học" }), /đang có yêu cầu/);
  const r = (await repo.scheduling.swapRequests.list({ requesterId: "emp-007", shiftId: shift.id }))[0];
  await assert.rejects(req.decideSwap(await ct(), r.id, true), /chưa được đồng nghiệp/);
  await assert.rejects(req.replySwap(a, r.id, true), denied);
  await req.replySwap(b, r.id, true);
  await assert.rejects(req.decideSwap(await ln(), r.id, true), denied);
  await assert.rejects(req.decideSwap({ ...(await ct()), employeeId: "emp-008" }, r.id, true), denied);
  await req.decideSwap(await ct(), r.id, true);
  const has = async (u: typeof a) => (await req.getMySchedule(u, next, addDays(next, 6))).shifts.some((x) => x.id === shift.id);
  assert.deepEqual([await has(a), await has(b)], [false, true]);
  assert.equal((await schedule(CT)).status, "PUBLISHED");
  const { ctx } = await loadContext(next);
  assert.match(swapProblems(ctx, { requester: ctx.employees[6], peer: ctx.employees[7], shift })[0], /không còn trong ca/);
  t.diagnostic(`bản công bố số ${(await schedule(CT)).revision}`);
});

test("Giai đoạn 1 vẫn chạy: tổng quan và trang chủ nhân viên", async () => {
  const d = await getDashboard(await owner());
  assert.ok(d.totals.todayShifts > 0 && d.storeStats.length === 3);
  assert.ok((await getMyHome(await emp())).employee);
});
