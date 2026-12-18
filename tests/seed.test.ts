import { test } from "node:test";
import assert from "node:assert/strict";
import { createSeedDatabase } from "@/server/data/seed";
import { buildWorkload, checkHard } from "@/domain/scheduling/constraints";
import { composeShifts, rollupStatus } from "@/domain/scheduling/work-shift";
import { levelMap } from "@/domain/skills";
import { addDays, shiftHours, vnNow, weekStartOf } from "@/domain/scheduling/time";

const thisWeek = weekStartOf(vnNow().date);

test("Lean Talk: đồ ăn healthy kết hợp Photobooth, có người đủ kỹ năng ở cả hai khu", () => {
  const d = createSeedDatabase();
  const lean = d.stores.find((s) => s.id === "st-lean")!;
  assert.equal(lean.type, "HEALTHY_PHOTOBOOTH");
  for (const id of ["pos-yogurt", "pos-healthy", "pos-photobooth"]) assert.ok(lean.positionIds.includes(id), id);
  const used = new Set(d.scheduling.templates.filter((t) => t.storeId === "st-lean").flatMap((t) => t.demand.map((x) => x.positionId)));
  for (const id of ["pos-yogurt", "pos-healthy", "pos-photobooth"]) assert.ok(used.has(id), id);
  const levels = levelMap(d.assessments);
  const qualified = (id: string, positionId: string) => d.positions.find((p) => p.id === positionId)!.requirements.every((r) => (levels.get(`${id}|${r.skillId}|st-lean`) ?? 0) >= r.minLevel);
  for (const id of ["emp-013", "emp-014"]) assert.ok(qualified(id, "pos-photobooth") && qualified(id, "pos-yogurt"), id);
  // Được cấp vị trí nhưng chưa đánh giá kỹ năng thì không tự động đủ điều kiện.
  assert.equal(qualified("emp-016", "pos-yogurt"), false);
  assert.ok(d.employees.every((e) => e.positionIds.every((p) => d.positions.some((x) => x.id === p))));
});

test("dữ liệu demo: mọi phân công đều qua điều kiện bắt buộc, và đủ phong phú để thử", (t) => {
  const d = createSeedDatabase();
  const s = { ...d.scheduling, shifts: composeShifts(d.scheduling.workShifts, d.scheduling.shifts) };
  assert.equal(s.shifts.length, d.scheduling.shifts.length);
  const ctx = {
    employees: d.employees,
    positions: new Map(d.positions.map((p) => [p.id, p])),
    skillNames: new Map(d.skills.map((x) => [x.id, x.name])),
    levels: levelMap(d.assessments),
    approvedLeaves: d.leaveRequests.filter((l) => l.status === "APPROVED"),
    availability: s.availability, requests: s.shiftRequests, rules: s.rules,
    targets: new Map<string, number>(),
    workload: buildWorkload(s.shifts, s.assignments),
  };
  for (const a of s.assignments) {
    const e = d.employees.find((x) => x.id === a.employeeId)!;
    const shift = s.shifts.find((x) => x.id === a.shiftId)!;
    assert.deepEqual(checkHard(ctx, e, shift), [], `${e.id} ${shift.date} ${shift.start}`);
  }
  for (const sc of s.schedules) {
    const own = s.shifts.filter((x) => x.scheduleId === sc.id);
    const status = rollupStatus(s.workShifts.filter((w) => w.scheduleId === sc.id).map((w) => w.status));
    const need = own.reduce((n, x) => n + x.headcount, 0);
    const got = s.assignments.filter((a) => own.some((x) => x.id === a.shiftId)).length;
    t.diagnostic(`${sc.storeId} ${sc.weekStart} ${status}: ${got}/${need}`);
    if (status !== "DRAFT") assert.ok(got / need > 0.6);
  }
  t.diagnostic(`giờ/người tuần này: ${d.employees.map((e) => s.assignments.filter((a) => a.employeeId === e.id).map((a) => s.shifts.find((x) => x.id === a.shiftId)!).filter((x) => x.date >= thisWeek && x.date < addDays(thisWeek, 7)).reduce((n, x) => n + shiftHours(x), 0)).join(" ")}`);
  t.diagnostic(`đổi ca mẫu: ${s.swapRequests.length}`);
});
