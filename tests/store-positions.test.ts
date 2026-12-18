import { test } from "node:test";
import assert from "node:assert/strict";
import { repo } from "@/server/repositories";
import { createStorePosition, setStorePosition } from "@/server/services/store-positions";
import { saveWorkShift } from "@/server/services/scheduling/work-shifts";
import { assignEmployee } from "@/server/services/scheduling/schedules";
import { ct, CT, denied, emp, LT, next, NT, owner, refused } from "./helpers";

const ids = async (id: string) => (await repo.stores.get(id))!.positionIds;

test("chỉ Chủ chỉnh vị trí; thêm rồi bỏ được, cửa hàng khác không đổi, có nhật ký", async () => {
  const input = { storeId: NT, positionId: "pos-server", on: true };
  for (const u of [await ct(), await emp()]) await assert.rejects(setStorePosition(u, input), denied);
  const lean = await ids(LT);
  await setStorePosition(await owner(), input);
  await setStorePosition(await owner(), input);
  assert.equal((await ids(NT)).filter((x) => x === "pos-server").length, 1);
  assert.deepEqual(await ids(LT), lean);
  await setStorePosition(await owner(), { ...input, on: false });
  assert.ok(!(await ids(NT)).includes("pos-server"));
  assert.equal((await repo.audit.listFor("store", NT)).length, 2);
});

test("không bỏ được vị trí đang cần trong ca sắp tới hoặc mẫu ca", async () => {
  await assert.rejects(setStorePosition(await owner(), { storeId: CT, positionId: "pos-server", on: false }), refused);
  assert.ok((await ids(CT)).includes("pos-server"));
  await setStorePosition(await owner(), { storeId: NT, positionId: "pos-pack", on: true });
  await saveWorkShift(await owner(), { storeId: NT, name: "Ca thử", date: next, start: "09:00", end: "11:00", demand: [{ positionId: "pos-pack", headcount: 1 }] });
  await assert.rejects(setStorePosition(await owner(), { storeId: NT, positionId: "pos-pack", on: false }), { ...refused, message: /Ca thử/ });
});

test("vị trí mới dùng được trong ca và vẫn kiểm tra người được giao vị trí", async () => {
  await assert.rejects(createStorePosition(await ct(), { storeId: CT, name: "Giao hàng", requirements: [] }), denied);
  await createStorePosition(await owner(), { storeId: CT, name: "Giao hàng", requirements: [] });
  await assert.rejects(createStorePosition(await owner(), { storeId: LT, name: "giao HÀNG", requirements: [] }), refused);
  const p = (await repo.positions.list()).find((x) => x.name === "Giao hàng")!;
  const id = await saveWorkShift(await ct(), { storeId: CT, name: "Ca giao", date: next, start: "22:00", end: "23:30", demand: [{ positionId: p.id, headcount: 3 }] });
  const [row] = await repo.scheduling.shifts.list({ workShiftId: id });
  await assert.rejects(assignEmployee(await ct(), row.id, "emp-007"), refused);
  await repo.employees.update("emp-007", { positionIds: ["pos-server", p.id] });
  await assignEmployee(await ct(), row.id, "emp-007");
  assert.equal((await repo.scheduling.assignments.list({ shiftId: row.id })).length, 1);
});
