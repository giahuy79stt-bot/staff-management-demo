import { test } from "node:test";
import assert from "node:assert/strict";
import { repo } from "@/server/repositories";
import * as sch from "@/server/services/scheduling/schedules";
import * as works from "@/server/services/scheduling/work-shifts";
import * as flow from "@/server/services/scheduling/transitions";
import * as req from "@/server/services/scheduling/requests";
import { getDayCosts, getTactics } from "@/server/services/scheduling/tactics";
import { getApprovals } from "@/server/services/scheduling/simple";
import { getNotifications } from "@/server/services/scheduling/notifications";
import { getEmployee, listEmployees, quickSaveEmployee, updateEmployee } from "@/server/services/employees";
import { listRemoved, removeEmployee, restoreEmployee } from "@/server/services/employee-removal";
import { getMyChibi, saveMyChibi, saveTraits } from "@/server/services/people";
import { updateAccount } from "@/server/services/access";
import { addDays } from "@/domain/scheduling/time";
import { defaultChibi } from "@/domain/chibi";
import { quickEmployeeSchema } from "@/domain/schemas";
import { CT, ct, denied, emp, ln, next, owner, refused, user } from "./helpers";

const person = quickEmployeeSchema.parse({ fullName: "Mẫu Thử Nhanh", phone: "0900000001", birthDate: "2000-01-01", gender: "FEMALE", primaryStoreId: CT, crossStoreIds: [CT], positionIds: ["pos-server"], contractType: "PART_TIME", payType: "HOURLY", contractSalary: 27000, trained: true });
/** Ca mới với 2 phục vụ và 1 thu ngân, đã xếp emp-007 vào phục vụ. */
async function shift(over = {}) {
  const id = await works.saveWorkShift(await ct(), { storeId: CT, name: "Ca thử", date: next, start: "18:30", end: "21:30", demand: [{ positionId: "pos-server", headcount: 2 }, { positionId: "pos-cashier", headcount: 1 }], ...over });
  const rows = await repo.scheduling.shifts.list({ workShiftId: id });
  const server = rows.find((r) => r.positionId === "pos-server")!, cashier = rows.find((r) => r.positionId === "pos-cashier")!;
  await sch.assignEmployee(await ct(), server.id, "emp-007");
  return { id, server, cashier };
}
const inRow = async (shiftId: string) => (await repo.scheduling.assignments.list({ shiftId })).map((a) => a.employeeId).sort();
const assignmentOf = async (shiftId: string, employeeId: string) => (await repo.scheduling.assignments.list({ shiftId, employeeId }))[0].id;
const official = async () => (await req.getMySchedule(await emp(), next, addDays(next, 6))).shifts.map((x) => x.id);

test("xóa nhân viên: ẩn khắp nơi, gỡ ca sắp tới và lịch đã công bố, khóa tài khoản, giữ lịch sử; khôi phục được", async () => {
  const { id, server } = await shift();
  const { id: draft } = await shift({ name: "Ca nháp", start: "22:00", end: "23:30" });
  await sch.assignEmployee(await ct(), server.id, "emp-008");
  await flow.approveAndPublish(await owner(), [id], true);
  assert.deepEqual(await official(), [server.id]);
  const records = (await repo.attendance.adjustments.list({ employeeId: "emp-007" })).length;
  await assert.rejects(removeEmployee(await ct(), "emp-007"), denied);
  await assert.rejects(removeEmployee(await emp(), "emp-008"), denied);
  const r = await removeEmployee(await owner(), "emp-007");
  assert.ok(r.freed >= 2);
  assert.deepEqual(await inRow(server.id), ["emp-008"]);
  assert.equal((await user("u-emp-7")).active, false);
  // Bản chính thức mới chỉ bỏ người này, không lộ ca nháp.
  const last = (await repo.scheduling.publications.list({ storeId: CT, weekStart: next })).sort((a, b) => b.revision - a.revision)[0];
  assert.deepEqual(last.shifts.find((x) => x.id === server.id)!.employeeIds, ["emp-008"]);
  assert.ok(!last.shifts.some((x) => x.workShiftId === draft));
  assert.equal((await repo.attendance.adjustments.list({ employeeId: "emp-007" })).length, records);
  // Không còn trong danh sách, ứng viên, và không sửa được.
  assert.ok(!(await listEmployees(await owner())).some((e) => e.id === "emp-007"));
  assert.equal(await getEmployee(await ct(), "emp-007"), null);
  const c = await sch.getCandidates(await ct(), server.id);
  assert.ok(![...c.eligible, ...c.blocked].some((x) => x.id === "emp-007"));
  const { server: later } = await works.saveWorkShift(await ct(), { storeId: CT, name: "Ca sau", date: addDays(next, 1), start: "18:30", end: "21:30", demand: [{ positionId: "pos-server", headcount: 1 }] }).then(async (w) => ({ server: (await repo.scheduling.shifts.list({ workShiftId: w }))[0] }));
  await assert.rejects(sch.assignEmployee(await ct(), later.id, "emp-007"), refused);
  const e = (await repo.employees.get("emp-007"))!;
  await assert.rejects(updateEmployee(await owner(), "emp-007", { ...e, avatarDataUrl: "" }), denied);
  await assert.rejects(updateAccount(await owner(), { userId: "u-emp-7", role: "EMPLOYEE", storeIds: [], active: true }), denied);
  await assert.rejects(removeEmployee(await owner(), "emp-007"), refused);

  assert.deepEqual((await listRemoved(await owner())).map((x) => x.id), ["emp-007"]);
  await assert.rejects(restoreEmployee(await ct(), "emp-007"), denied);
  await restoreEmployee(await owner(), "emp-007");
  assert.equal((await user("u-emp-7")).active, true);
  assert.equal((await repo.employees.get("emp-007"))!.status, "ACTIVE");
  assert.deepEqual(await inRow(server.id), ["emp-008"]);
  assert.deepEqual((await repo.audit.listFor("employee", "emp-007")).slice(0, 2).map((l) => l.action), ["RESTORE", "REMOVE"]);
});

test("bàn đấu: thay người, đổi chỗ trong cùng ca, sai thì không ghi gì", async () => {
  const { server, cashier } = await shift();
  const { eligible } = await sch.getCandidates(await ct(), server.id);
  const other = eligible[0].id;
  await sch.placeEmployee(await ct(), { shiftId: server.id, employeeId: other, replaceId: await assignmentOf(server.id, "emp-007") });
  assert.deepEqual(await inRow(server.id), [other]);
  // Người không đủ điều kiện bị từ chối, đội hình giữ nguyên.
  await assert.rejects(sch.placeEmployee(await ct(), { shiftId: server.id, employeeId: "emp-018", replaceId: await assignmentOf(server.id, other) }), refused);
  assert.deepEqual(await inRow(server.id), [other]);
  await assert.rejects(sch.placeEmployee(await ln(), { shiftId: server.id, employeeId: other }), denied);
  // Chuyển sang vị trí khác của cùng ca: rời chỗ cũ, không đứng hai nơi.
  const both = await Promise.all(["Mẫu Đa Năng A", "Mẫu Đa Năng B"].map(async (fullName) => (await quickSaveEmployee(await owner(), { ...person, fullName, positionIds: ["pos-server", "pos-cashier"] })).id));
  await sch.placeEmployee(await ct(), { shiftId: server.id, employeeId: both[0] });
  await sch.placeEmployee(await ct(), { shiftId: cashier.id, employeeId: both[0] });
  assert.deepEqual([await inRow(server.id), await inRow(cashier.id)], [[other], [both[0]]]);
  // Đổi chỗ hai người cho nhau.
  await sch.placeEmployee(await ct(), { shiftId: server.id, employeeId: both[1] });
  await sch.placeEmployee(await ct(), { shiftId: cashier.id, employeeId: both[1], replaceId: await assignmentOf(cashier.id, both[0]) });
  assert.deepEqual([await inRow(server.id), await inRow(cashier.id)], [[other, both[0]].sort(), [both[1]]]);
});

test("thay người nhanh: ca đã công bố vẫn công bố, hai bên được báo; chỉ người có quyền duyệt", async () => {
  const { id, server } = await shift();
  await flow.approveAndPublish(await owner(), [id], true);
  const { eligible } = await sch.getCandidates(await owner(), server.id);
  const input = { shiftId: server.id, employeeId: eligible[0].id, replaceId: await assignmentOf(server.id, "emp-007"), laborReviewed: true };
  await assert.rejects(flow.quickPlace(await ct(), input), denied);
  const inbox = async () => (await repo.scheduling.notifications.list({ userId: "u-emp-7" })).length;
  const n = await inbox();
  assert.equal((await flow.quickPlace(await user("u-owner-2"), input)).published, true);
  assert.equal((await repo.scheduling.workShifts.get(id))!.status, "PUBLISHED");
  assert.deepEqual(await inRow(server.id), [input.employeeId]);
  assert.deepEqual(await official(), []);
  assert.equal(await inbox(), n + 1);
  assert.ok(await getNotifications(await emp()));
  // Không bỏ trống hẳn một ca đã công bố, và thất bại thì ca không bị mở dở dang.
  await assert.rejects(flow.quickPlace(await owner(), { shiftId: server.id, replaceId: await assignmentOf(server.id, input.employeeId), laborReviewed: true }), refused);
  await assert.rejects(flow.quickPlace(await owner(), { shiftId: server.id, employeeId: "emp-018", laborReviewed: true }), refused);
  assert.equal((await repo.scheduling.workShifts.get(id))!.status, "PUBLISHED");
});

test("cần duyệt và Staff Tactics: đúng phạm vi, chi phí có ghi nhật ký", async () => {
  const { id } = await shift();
  await assert.rejects(getApprovals(await ct()), denied);
  const waiting = async () => (await getApprovals(await owner())).groups.flatMap((g) => g.works.map((w) => w.id));
  assert.ok(!(await waiting()).includes(id));
  await flow.transitionShifts(await ct(), [id], "SUBMIT", "", true);
  assert.ok((await waiting()).includes(id));
  const t = await getTactics(await ct(), next);
  assert.deepEqual(t.board.stores.map((w) => w.store.id), [CT]);
  assert.ok(!/contractSalary|payType|internalNotes|birthDate/.test(JSON.stringify(t)));
  assert.ok(t.people["emp-007"].week.some((x) => x.date === next));
  await assert.rejects(getTactics(await emp(), next), denied);
  await assert.rejects(getDayCosts(await emp(), next), denied);
  const costs = await getDayCosts(await ct(), next);
  assert.ok(costs[id] && Object.keys(costs).every((w) => t.board.stores[0].workShifts.some((x) => x.id === w)));
  assert.equal((await repo.audit.listFor("salary", `cost:${next}`)).length, 1);
});

test("Chibi: chính chủ hạng B trở lên mới lưu được; nhóm năng lực do quản lý cửa hàng đánh giá", async () => {
  const config = { ...defaultChibi("x"), hairColor: "pink" as const };
  const rank = async (toLevel: 2 | 3, at: string) => {
    const [sample] = await repo.rankChanges.list();
    const { id: _id, ...rest } = sample;
    void _id;
    await repo.rankChanges.create({ ...rest, employeeId: "emp-007", target: "OVERALL", toLevel, status: "APPROVED", proposedAt: at, reviewedAt: at });
  };
  await rank(2, "2099-01-01T00:00:00Z");
  assert.equal((await getMyChibi(await emp()))!.allowed, false);
  await assert.rejects(saveMyChibi(await emp(), config), denied);
  await rank(3, "2099-01-02T00:00:00Z");
  await saveMyChibi(await emp(), config);
  assert.deepEqual((await getMyChibi(await emp()))!.config, config);
  assert.equal((await repo.chibis.list()).length, 1);

  await saveTraits(await ct(), "emp-007", ["SERVICE", "SPEED"]);
  assert.deepEqual((await repo.employeeTraits.list({ employeeId: "emp-007" })).map((x) => x.trait).sort(), ["SERVICE", "SPEED"]);
  await assert.rejects(saveTraits(await ln(), "emp-007", ["CHEF"]), denied);
  await assert.rejects(saveTraits(await emp(), "emp-007", ["CHEF"]), denied);
});

test("biểu mẫu nhanh: thêm người đã biết việc là xếp ca được, sửa thì giữ các mục khác", async () => {
  const data = person;
  const e = await quickSaveEmployee(await owner(), data);
  assert.deepEqual([e.status, e.jobTitle, e.crossStoreIds], ["ACTIVE", "Phục vụ", []]);
  const { server } = await shift();
  const c = await sch.getCandidates(await owner(), server.id);
  assert.ok(c.eligible.some((x) => x.id === e.id), JSON.stringify(c.blocked.find((x) => x.id === e.id)));
  await repo.employees.update(e.id, { internalNotes: "ghi chú", address: "12 Lê Lợi" });
  const again = await quickSaveEmployee(await owner(), { ...data, id: e.id, phone: "0900000002", trained: false });
  assert.deepEqual([again.phone, again.internalNotes, again.address], ["0900000002", "ghi chú", "12 Lê Lợi"]);
  await assert.rejects(quickSaveEmployee(await ct(), { ...data, id: e.id, contractSalary: 99000 }), denied);
});
