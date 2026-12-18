import { test } from "node:test";
import assert from "node:assert/strict";
import { repo } from "@/server/repositories";
import * as sch from "@/server/services/scheduling/schedules";
import * as works from "@/server/services/scheduling/work-shifts";
import * as flow from "@/server/services/scheduling/transitions";
import * as req from "@/server/services/scheduling/requests";
import { getNotifications } from "@/server/services/scheduling/notifications";
import { addDays } from "@/domain/scheduling/time";
import type { WorkShiftInput } from "@/domain/scheduling/schemas";
import { CT, NT, ct, denied, edit, emp, ln, next, owner, refused, thisWeek } from "./helpers";

/* ----- Nhiều ca độc lập ----- */

const addShift = async (over: Partial<WorkShiftInput> = {}) =>
  works.saveWorkShift(await ct(), { storeId: CT, name: "Ca phụ", date: next, start: "18:30", end: "21:30", demand: [{ positionId: "pos-server", headcount: 2 }], ...over });
const rowOf = async (workId: string, positionId = "pos-server") => (await repo.scheduling.shifts.list({ workShiftId: workId, positionId }))[0];
const statusOf = async (id: string) => (await repo.scheduling.workShifts.get(id))!.status;

test("mỗi ca một trạng thái: công bố ca này không lộ và không khóa ca kia", async () => {
  const [a, b] = [await addShift(), await addShift({ name: "Ca khuya", start: "22:00", end: "01:30" })];
  const [ra, rb] = [await rowOf(a), await rowOf(b)];
  await sch.assignEmployee(await ct(), ra.id, "emp-007");
  await sch.assignEmployee(await ct(), rb.id, "emp-007");
  const sc = ra.scheduleId;
  await flow.transitionShifts(await ct(), [a], "SUBMIT", "", true);
  assert.deepEqual([await statusOf(a), await statusOf(b)], ["PENDING_APPROVAL", "DRAFT"]);
  await assert.rejects(flow.transitionShifts(await ct(), [a], "APPROVE", "", true), denied);
  // Một ca chưa đúng bước thì cả nhóm không chuyển.
  await assert.rejects(flow.transitionShifts(await owner(), [a, b], "APPROVE", "", true), refused);
  assert.equal(await statusOf(a), "PENDING_APPROVAL");
  await flow.transitionShifts(await owner(), [a], "APPROVE", "", true);
  await flow.transitionShifts(await owner(), [a], "PUBLISH", "");
  const seen = async () => (await req.getMySchedule(await emp(), next, addDays(next, 6))).shifts.map((x) => x.id);
  assert.deepEqual(await seen(), [ra.id]);
  // Ca kia vẫn sửa được, ca đã công bố thì không.
  await sch.assignEmployee(await ct(), rb.id, "emp-008");
  await assert.rejects(sch.assignEmployee(await ct(), ra.id, "emp-008"), refused);
  await assert.rejects(works.saveWorkShift(await ct(), await edit(a, { name: "Đổi tên" })), refused);
  assert.equal((await repo.scheduling.schedules.get(sc))!.status, "DRAFT");
  await flow.approveAndPublish(await owner(), [b], true);
  assert.deepEqual(await seen(), [ra.id, rb.id]);
  await assert.rejects(flow.approveAndPublish(await ct(), [b], true), denied);
});

test("nhiều ca trùng giờ khác tên được phép; ca giống hệt thì không; người không bị ghi đè giữa các ca", async () => {
  const a = await addShift();
  await assert.rejects(addShift(), /Đã có/);
  const b = await addShift({ name: "Ca phụ hai", demand: [{ positionId: "pos-server", headcount: 1 }, { positionId: "pos-cashier", headcount: 1 }] });
  await sch.assignEmployee(await ct(), (await rowOf(a)).id, "emp-007");
  await assert.rejects(sch.assignEmployee(await ct(), (await rowOf(b)).id, "emp-007"), /Trùng giờ/);
  // Sửa ca b không đụng tới ca a.
  await works.saveWorkShift(await ct(), await edit(b, { start: "15:00", end: "17:00", demand: [{ positionId: "pos-server", headcount: 3 }] }));
  assert.equal((await repo.scheduling.assignments.list({ shiftId: (await rowOf(a)).id })).length, 1);
  assert.deepEqual((await edit(b)).demand, [{ positionId: "pos-server", headcount: 3 }]);
  await assert.rejects(works.saveWorkShift(await ct(), await edit(a, { demand: [{ positionId: "pos-cashier", headcount: 1 }] })), /đang ở vị trí Phục vụ/);
  await assert.rejects(addShift({ name: "Ca sai", demand: [{ positionId: "pos-gaming", headcount: 1 }] }), /không thuộc cửa hàng/);
  await assert.rejects(works.saveWorkShift(await ln(), { ...(await edit(a)), id: undefined, name: "Ca lạ" }), denied);
});

test("sao chép một ngày: giữ tên, giờ, số người; không nhân đôi", async () => {
  const id = await addShift();
  await sch.assignEmployee(await ct(), (await rowOf(id)).id, "emp-007");
  const to = addDays(next, 8);
  const r = await works.copyDay(await ct(), { storeId: CT, from: next, to, withPeople: true });
  const copy = (await repo.scheduling.workShifts.list({ storeId: CT, date: to })).find((w) => w.name === "Ca phụ")!;
  assert.equal(copy.status, "DRAFT");
  assert.deepEqual([(await rowOf(copy.id)).headcount, r.added > 0], [2, true]);
  assert.equal((await works.copyDay(await ct(), { storeId: CT, from: next, to, withPeople: false })).added, 0);
  await assert.rejects(works.copyDay(await ct(), { storeId: CT, from: next, to: addDays(thisWeek, -1), withPeople: false }), /đã qua/);
  await assert.rejects(works.copyDay(await ct(), { storeId: NT, from: next, to, withPeople: false }), denied);
});

test("ca đã công bố: quản lý không tự hủy được, chủ hủy thì nhân viên không còn thấy và được báo", async () => {
  const id = await addShift();
  await sch.assignEmployee(await ct(), (await rowOf(id)).id, "emp-007");
  await flow.approveAndPublish(await owner(), [id], true);
  await flow.transitionShifts(await ct(), [id], "REOPEN", "Đổi kế hoạch");
  await assert.rejects(works.deleteWorkShift(await ct(), id), denied);
  await works.deleteWorkShift(await owner(), id);
  assert.equal((await req.getMySchedule(await emp(), next, addDays(next, 6))).shifts.length, 0);
  assert.ok((await getNotifications(await emp())).items.some((n) => n.title === "Một ca đã bị hủy"));
});
