/** Những điều chỉ database thật mới bảo đảm được. Chạy bằng npm run test:db. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { repo } from "@/server/repositories";
import { root } from "@/server/repositories/postgres";
import { assignEmployee } from "@/server/services/scheduling/schedules";
import { saveWorkShift } from "@/server/services/scheduling/work-shifts";
import { createAccount } from "@/server/services/accounts";
import { changePassword, login } from "@/server/services/sign-in";
import { load } from "../scripts/khoi-tao";
import { ct, CT, emp, next, owner } from "./helpers";

const skip = process.env.TEST_DATABASE_URL ? false : "cần PostgreSQL";
const me = { ip: "1.1.1.1", device: "" };

test("lỗi giữa chừng thì không ghi gì", { skip }, async () => {
  const before = (await repo.audit.list(500)).length;
  await assert.rejects(repo.atomic(async () => {
    await repo.employees.update("emp-007", { phone: "0000000000" });
    await repo.audit.add({ actorId: "u-owner", action: "X", entity: "x", entityId: "x", summary: "x" });
    throw new Error("hỏng giữa chừng");
  }), /hỏng/);
  assert.notEqual((await repo.employees.get("emp-007"))!.phone, "0000000000");
  assert.equal((await repo.audit.list(500)).length, before);
});

test("hai người xếp cùng một nhân viên vào hai ca trùng giờ cùng lúc: chỉ một ca được", { skip }, async () => {
  const demand = [{ positionId: "pos-server", headcount: 1 }];
  const ids = [];
  for (const name of ["Ca một", "Ca hai"]) ids.push(await saveWorkShift(await ct(), { storeId: CT, name, date: next, start: "18:30", end: "21:30", demand }));
  const rows = await Promise.all(ids.map(async (id) => (await repo.scheduling.shifts.list({ workShiftId: id }))[0].id));
  const u = await ct();
  const r = await Promise.allSettled(rows.map((id) => repo.atomic(() => assignEmployee(u, id, "emp-007"))));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1, JSON.stringify(r.map((x) => (x.status === "rejected" ? String(x.reason) : "ok"))));
  assert.equal((await repo.scheduling.assignments.list({ employeeId: "emp-007" })).filter((a) => rows.includes(a.shiftId)).length, 1);
});

test("tạo cùng tên đăng nhập cùng lúc: một người được, người kia nhận lý do rõ ràng", { skip }, async () => {
  const o = await owner();
  const r = await Promise.allSettled(["emp-009", "emp-010", "emp-011"].map((employeeId) => repo.atomic(() => createAccount(o, { employeeId, username: "trung", displayName: "", role: "EMPLOYEE", storeIds: [] }))));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  for (const x of r) if (x.status === "rejected") assert.match(String(x.reason), /đã có người dùng/);
});

test("đoán sai mật khẩu vẫn bị đếm dù thao tác bị hoàn tác", { skip }, async () => {
  const u = await emp();
  for (let i = 0; i < 5; i++) await assert.rejects(repo.atomic(() => changePassword(u, { current: "sai", password: "nắng sớm quán gà" }, me, undefined)), /hiện tại không đúng/);
  await assert.rejects(login({ username: "nv0007", password: "mau-chay-thu", remember: false }, me), /Sai quá nhiều/);
});

test("database từ chối sửa hoặc xóa điều chỉnh chấm công, nhật ký; từ chối hệ số âm và kỳ lương chồng ngày", { skip }, async () => {
  const p = root();
  const [a] = await repo.attendance.adjustments.list();
  await assert.rejects(p.attendanceAdjustment.update({ where: { id: a.id }, data: { reason: "x" } }), /chỉ được thêm/);
  await assert.rejects(p.attendanceAdjustment.delete({ where: { id: a.id } }), /chỉ được thêm/);
  await repo.audit.add({ actorId: "u-owner", action: "X", entity: "x", entityId: "x", summary: "x" });
  await assert.rejects(p.auditLog.deleteMany(), /chỉ được thêm/);
  await assert.rejects(p.payRateValue.updateMany({ data: { percent: -5 } }), /hop_le/);
  const [x] = await repo.payroll.periods.list();
  await assert.rejects(repo.payroll.periods.create({ ...x, name: "Chồng" }), /chong_ngay/);
});

test("khởi tạo không ghi đè database đã có dữ liệu", { skip }, async () => {
  await assert.rejects(load("that"), /đã có dữ liệu/);
  assert.ok((await repo.employees.list()).length > 20);
});
