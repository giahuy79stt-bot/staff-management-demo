import { test } from "node:test";
import assert from "node:assert/strict";
import { repo } from "@/server/repositories";
import { allocate, calculatePayroll, correctionSlips, rateFor, type PayInput } from "@/domain/payroll/calculate";
import { rateConfigSchema, type ProfileInput, type RateConfigInput } from "@/domain/payroll/schemas";
import type { PayHoliday, PayProfile, PayrollPolicy, RateConfig } from "@/domain/payroll/types";
import { vnMinutes, type WorkVisit } from "@/domain/attendance/record";
import { addHoliday, endRateConfig, getPayConfig, getProfiles, saveProfile, savePolicy, saveRateConfig } from "@/server/services/payroll/config";
import * as pay from "@/server/services/payroll/periods";
import { adjustAttendance, getAttendance } from "@/server/services/attendance/records";
import { updateEmployee } from "@/server/services/employees";
import type { EmployeeInput } from "@/domain/schemas";
import { addDays } from "@/domain/scheduling/time";
import { ct, CT, denied, emp, ln, NT, owner, refused, thisWeek } from "./helpers";

/* ----- Công thức: số liệu đúng như ví dụ đã trình Chủ ----- */
const at = (d: string, t: string) => vnMinutes(`${d}T${t}:00+07:00`);
function visit(date: string, start: string, end: string, over: Partial<WorkVisit> = {}): WorkVisit {
  const a = at(date, start), b0 = at(date, end), b = b0 > a ? b0 : b0 + 1440;
  return { key: `${date}${start}${over.storeId ?? CT}`, employeeId: "e1", storeId: CT, name: "Ca", date, planned: [a, b], in: a, out: b, absent: false, open: false, settled: true, paid: b - a, statuses: [], ...over };
}
const meta = { createdBy: "", createdAt: "" };
const rate = (over: Partial<RateConfig> = {}): RateConfig => ({ id: "r", name: "chung", from: "2026-01-01", overtimeBasis: "OVER_DAILY_MINUTES", overtimeAfter: 480, restWeekdays: [], values: { NORMAL: 100, OVERTIME: 150, REST_DAY: 200, REST_DAY_OVERTIME: 210, HOLIDAY: 300, HOLIDAY_OVERTIME: 350 }, reason: "", ...meta, ...over });
const profile = (over: Partial<PayProfile> = {}): PayProfile => ({ id: "p1", employeeId: "e1", version: 1, payType: "HOURLY", from: "2026-01-01", hourlyRate: 30_000, components: [], note: "", ...meta, ...over });
const policy = (over: Partial<PayrollPolicy> = {}): PayrollPolicy => ({ id: "q", version: 1, proration: "CALENDAR_DAYS", roundTo: 1, breakMinutes: 0, breakOver: 0, ...meta, ...over });
const lễ: PayHoliday = { id: "h", date: "2027-01-01", name: "Tết Dương lịch", paidMinutes: 0, ...meta };
const input = (over: Partial<PayInput>): PayInput => ({ from: "2026-12-01", to: "2026-12-31", people: [{ id: "e1", code: "NV1", name: "A", primaryStoreId: CT, startDate: "2026-01-01" }], visits: [], profiles: [profile()], rates: [rate()], holidays: [lễ], policy: policy(), entries: [], ...over });
const run = (over: Partial<PayInput>) => calculatePayroll(input(over));
const net = (over: Partial<PayInput>) => { const r = run(over); assert.deepEqual(r.problems, []); return r.slips[0].net; };
const JAN = { from: "2027-01-01", to: "2027-01-31" };

test("lương giờ: ngày thường 10 giờ = 330.000; ngày lễ 10 giờ = 930.000; hưởng lương lễ là khoản riêng = 1.170.000", () => {
  assert.equal(net({ visits: [visit("2026-12-10", "08:00", "18:00")] }), 330_000);
  const v = [visit("2027-01-01", "08:00", "18:00")];
  assert.equal(net({ ...JAN, visits: v }), 930_000);
  const s = run({ ...JAN, visits: v, holidays: [{ ...lễ, paidMinutes: 480 }] }).slips[0];
  assert.equal(s.net, 1_170_000);
  assert.equal(s.lines.filter((l) => l.kind === "HOLIDAY_PAY").length, 1);
});

test("ca đêm qua 0 giờ vào ngày lễ: cắt tại nửa đêm = 600.000; phụ trội đêm là dòng riêng", () => {
  const v = [visit("2026-12-31", "22:00", "06:00")];
  assert.equal(net({ visits: v }), 600_000);
  const s = run({ visits: v, rates: [rate({ nightPercent: 30, nightFrom: "22:00", nightTo: "06:00" })] }).slips[0];
  assert.equal(s.net, 600_000 + 8 * 30_000 * 0.3);
  assert.equal(s.paidMinutes, 480);
});

test("lương kết hợp: giờ đã gồm không tính lại, giờ tăng ca và lễ tính riêng", () => {
  const p = profile({ payType: "MIXED", monthlySalary: 10_400_000, hourlyRate: 40_000, includedHours: 16 });
  // 3 ngày: 8 + 8 + 10 giờ. 24 giờ thường (16 đã gồm, 8 trả thêm) và 2 giờ tăng ca.
  const s = run({ profiles: [p], visits: [visit("2026-12-01", "08:00", "16:00"), visit("2026-12-02", "08:00", "16:00"), visit("2026-12-03", "08:00", "18:00")] }).slips[0];
  assert.equal(s.net, 10_400_000 + 8 * 40_000 + 2 * 40_000 * 1.5);
  assert.equal(s.lines.filter((l) => l.kind === "HOURLY").reduce((n, l) => n + l.minutes!, 0), s.paidMinutes);
  assert.match(run({ profiles: [{ ...p, includedHours: undefined }], visits: [visit("2026-12-01", "08:00", "16:00")] }).problems[0].message, /số giờ đã gồm/);
});

test("lương tháng: đủ kỳ trả đủ; vào làm giữa tháng chia theo ngày; theo ngày công; giờ thường không cộng thêm", () => {
  const p = profile({ payType: "MONTHLY", monthlySalary: 9_300_000, hourlyRate: undefined });
  assert.equal(net({ profiles: [p], visits: [visit("2026-12-02", "08:00", "16:00")] }), 9_300_000);
  const late = [{ ...input({}).people[0], startDate: "2026-12-22" }];
  assert.equal(net({ profiles: [p], people: late }), 3_000_000);
  assert.equal(net({ profiles: [p], policy: policy({ proration: "STANDARD_DAYS", standardDays: 26 }), visits: [visit("2026-12-02", "08:00", "12:00"), visit("2026-12-02", "13:00", "16:00"), visit("2026-12-03", "08:00", "16:00")] }), Math.round((9_300_000 * 2) / 26));
  // Tăng ca cần mức giờ quy đổi; chưa có thì báo thiếu, không đoán.
  const ot = [visit("2026-12-02", "08:00", "18:00")];
  assert.match(run({ profiles: [p], visits: ot }).problems[0].message, /mức lương giờ/);
  assert.equal(net({ profiles: [p], visits: ot, policy: policy({ standardHours: 186 }) }), 9_300_000 + 2 * 50_000 * 1.5);
});

test("đổi lương giữa kỳ: mỗi ca dùng mức có hiệu lực ngày đó; lương tháng chia theo đoạn", () => {
  const two = [profile(), profile({ id: "p2", version: 2, from: "2026-12-16", hourlyRate: 40_000 })];
  assert.equal(net({ profiles: two, visits: [visit("2026-12-15", "08:00", "09:00"), visit("2026-12-16", "08:00", "09:00")] }), 70_000);
  const m = (id: string, from: string, monthlySalary: number) => profile({ id, from, payType: "MONTHLY", monthlySalary, hourlyRate: undefined });
  assert.equal(net({ profiles: [m("a", "2026-01-01", 6_200_000), m("b", "2026-12-11", 9_300_000)] }), 2_000_000 + 6_300_000);
});

test("đổi hệ số theo ngày hiệu lực; bộ riêng của quán thắng bộ chung; thiếu hệ số hoặc quy tắc thì dừng", () => {
  const rates = [rate({ to: "2026-12-31" }), rate({ id: "r2", from: "2027-01-01", values: { ...rate().values, OVERTIME: 200 } })];
  const only = (d: string) => run({ from: d, to: d, rates, holidays: [], visits: [visit(d, "08:00", "18:00")] }).slips[0].lines.find((l) => l.timeKind === "OVERTIME")!.amount;
  assert.deepEqual([only("2026-12-31"), only("2027-01-01")], [90_000, 120_000]);
  const own = rate({ id: "net", storeId: NT });
  assert.equal(rateFor([rate(), own], NT, "2026-12-01")!.id, "net");
  assert.equal(rateFor([rate(), own], CT, "2026-12-01")!.id, "r");
  assert.equal(rateFor([{ ...own, replacedAt: "x" }, rate()], NT, "2026-12-01")!.id, "r");
  assert.match(run({ rates: [], visits: [visit("2026-12-10", "08:00", "18:00")] }).problems[0].message, /Chưa có hệ số/);
  assert.equal(run({ policy: undefined }).problems.length, 1);
});

test("tăng ca gộp mọi cửa hàng trong ngày; chi phí chia đúng quán, tổng luôn khớp", () => {
  const s = run({
    profiles: [profile({ components: [{ kind: "ALLOWANCE", name: "Gửi xe", basis: "PER_SHIFT", amount: 5_000 }, { kind: "DEDUCTION", name: "Tạm ứng", basis: "PER_MONTH", amount: 100_000 }] })],
    visits: [visit("2026-12-10", "08:00", "14:00"), visit("2026-12-10", "15:00", "20:00", { storeId: NT })],
    entries: [{ id: "x", periodId: "", employeeId: "e1", kind: "BONUS", name: "Thưởng", amount: 100_001, reason: "tốt", ...meta }, { id: "y", periodId: "", employeeId: "e1", kind: "BONUS", name: "Bỏ", amount: 9, reason: "", voidedAt: "x", ...meta }],
  }).slips[0];
  assert.equal(s.lines.filter((l) => l.timeKind === "OVERTIME").reduce((n, l) => n + l.minutes!, 0), 180);
  assert.equal(s.gross, 8 * 30_000 + 3 * 45_000 + 10_000 + 100_001);
  assert.deepEqual([s.deductions, s.net], [100_000, s.gross - 100_000]);
  assert.equal(Object.values(s.byStore).reduce((a, b) => a + b, 0), s.gross);
  assert.deepEqual(allocate(100, [["a", 1], ["b", 1], ["c", 1]]), { a: 34, b: 33, c: 33 });
});

test("nghỉ giữa ca, làm tròn, ngày nghỉ, ngoài khung ca; tổng phút các dòng luôn bằng phút được trả", () => {
  const minutes = (over: Partial<PayInput>) => { const s = run(over).slips[0]; assert.equal(s.lines.filter((l) => l.kind === "HOURLY").reduce((n, l) => n + l.minutes!, 0), s.paidMinutes); return s; };
  assert.equal(minutes({ policy: policy({ breakMinutes: 30, breakOver: 360 }), visits: [visit("2026-12-10", "08:00", "14:00")] }).paidMinutes, 330);
  assert.deepEqual(["14:07", "14:08"].map((end) => minutes({ policy: policy({ roundTo: 15 }), visits: [visit("2026-12-10", "08:00", end)] }).paidMinutes), [360, 375]);
  const sunday = minutes({ rates: [rate({ restWeekdays: [6] })], visits: [visit("2026-12-13", "08:00", "18:00")] });
  assert.equal(sunday.net, 8 * 60_000 + 2 * 63_000);
  const v = visit("2026-12-10", "08:00", "14:00", { in: at("2026-12-10", "07:30"), out: at("2026-12-10", "14:30") });
  assert.equal(minutes({ rates: [rate({ overtimeBasis: "OUTSIDE_SHIFT" })], visits: [v] }).net, 6 * 30_000 + 45_000);
});

test("phiếu điều chỉnh chỉ chứa phần chênh lệch", () => {
  const a = run({ visits: [visit("2026-12-10", "08:00", "12:00")] }).slips;
  const b = run({ visits: [visit("2026-12-10", "08:00", "13:00")] }).slips;
  assert.deepEqual(correctionSlips(a, a, "r"), []);
  const [d] = correctionSlips(b, a, "r");
  assert.deepEqual([d.net, d.paidMinutes, d.byStore], [30_000, 60, { [CT]: 30_000 }]);
  assert.deepEqual(correctionSlips(b, [...a, d], "r"), []);
  assert.equal(correctionSlips([], a, "r")[0].net, -120_000);
});

/* ----- Nghiệp vụ và phân quyền ----- */
const config = (over: Partial<RateConfigInput> = {}): RateConfigInput => ({ name: "Bộ thử", from: "2027-02-01", overtimeBasis: "OVER_DAILY_MINUTES", overtimeAfter: 480, restWeekdays: [], values: rate().values, reason: "Thử nghiệm", confirmed: false, ...over });
/** Bổ sung giờ cho mọi lượt còn thiếu của tuần mẫu. */
async function fixAll() {
  const last = addDays(thisWeek, -7);
  for (const r of await getAttendance(await owner(), last, addDays(last, 6))) if (r.statuses.includes("NEEDS_CHECK")) await adjustAttendance(await owner(), { key: r.key, absent: false, start: r.plannedIn, end: r.plannedOut, reason: "Bổ sung để tính lương" });
}
const PE = "pe-mau";
const CTX = async () => ({ o: await owner(), m: await ct(), n: await ln(), e: await emp() });

test("cấu hình hệ số: chỉ Chủ sửa, quản lý xem, nhân viên không vào; chặn số sai, chồng ngày, thấp hơn luật khi chưa xác nhận", async () => {
  const { o, m, e } = await CTX();
  for (const u of [m, e]) await assert.rejects(saveRateConfig(u, config()), denied);
  await assert.rejects(getPayConfig(e), denied);
  assert.equal((await getPayConfig(m)).canEdit, false);
  for (const bad of [-1, 0, 1001, 1.5, NaN]) assert.equal(rateConfigSchema.safeParse(config({ values: { ...rate().values, OVERTIME: bad } })).success, false, String(bad));
  assert.equal(rateConfigSchema.safeParse(config({ to: "2027-01-01" })).success, false);
  assert.equal(rateConfigSchema.safeParse(config({ overtimeAfter: undefined })).success, false);
  await assert.rejects(saveRateConfig(o, config()), /Trùng ngày/);
  await saveRateConfig(o, config({ storeId: CT }));
  await assert.rejects(saveRateConfig(o, config({ storeId: CT, from: "2027-03-01" })), /Trùng ngày/);
  await assert.rejects(saveRateConfig(o, config({ storeId: NT, values: { ...rate().values, OVERTIME: 120 } })), /thấp hơn 150%/);
  await saveRateConfig(o, config({ storeId: NT, values: { ...rate().values, OVERTIME: 120 }, confirmed: true }));
  // Kết thúc bộ chung rồi nối bộ mới; bộ cũ còn nguyên trong lịch sử.
  await endRateConfig(o, "rc-mau", "2027-01-31", "Đổi chính sách");
  await saveRateConfig(o, config());
  const all = await repo.payroll.rates.list();
  assert.ok(all.find((r) => r.id === "rc-mau")!.replacedAt);
  await assert.rejects(endRateConfig(o, "rc-mau", "2027-01-31", "Lần hai"), refused);
  assert.ok((await repo.audit.listFor("payroll")).filter((l) => l.action === "RATE_CONFIG").length >= 4);
  await assert.rejects(addHoliday(o, { date: "2027-01-01", name: "Trùng", paidMinutes: 0 }), /đã có/);
});

test("hồ sơ lương: quản lý không sửa được, mỗi lần đổi là phiên bản mới; đổi ở biểu mẫu nhân viên cũng tạo phiên bản", async () => {
  const { o, m, e } = await CTX();
  const data: ProfileInput = { employeeId: "emp-007", payType: "HOURLY", from: "2026-12-01", hourlyRate: 33_000, components: [], note: "" };
  for (const u of [m, e]) await assert.rejects(saveProfile(u, data), denied);
  await saveProfile(o, data);
  const list = await getProfiles(o, "emp-007");
  assert.deepEqual(list.map((x) => x.version), [2, 1]);
  assert.equal((await repo.employees.get("emp-007"))!.contractSalary, 33_000);
  await assert.rejects(getProfiles(e, "emp-008"), denied);
  assert.ok(!JSON.stringify(await repo.audit.listFor("payroll", "emp-007")).includes("33000"));
  const x = (await repo.employees.get("emp-007"))!;
  await updateEmployee(o, "emp-007", { ...x, contractSalary: 36_000 } as unknown as EmployeeInput);
  assert.equal((await repo.payroll.profiles.list({ employeeId: "emp-007" })).at(-1)!.hourlyRate, 36_000);
});

test("quy trình đầy đủ: thiếu giờ thì không gửi được; quản lý rà soát; Chủ duyệt và khóa; trả tiền không ghi trùng", async () => {
  const { o, m, n, e } = await CTX();
  for (const u of [m, e]) await assert.rejects(pay.calculate(u, PE, ""), denied);
  let r = await pay.calculate(o, PE, "");
  assert.ok(r.problems.length > 0);
  await assert.rejects(pay.sendToReview(o, r.id, ""), /thiếu dữ liệu/);
  await fixAll();
  await assert.rejects(pay.approve(o, r.id, true, ""), /Quản lý kiểm tra/);
  const old = r;
  r = await pay.calculate(o, PE, "");
  assert.deepEqual([r.version, r.problems], [2, []]);
  await assert.rejects(pay.sendToReview(o, old.id, ""), /mới hơn/);
  await assert.rejects(pay.review(m, r.id, true, ""), refused);
  await pay.sendToReview(o, r.id, "");
  await assert.rejects(pay.review(e, r.id, true, ""), denied);
  for (const u of [m, e]) await assert.rejects(pay.approve(u, r.id, true, ""), denied);
  await pay.review(m, r.id, true, "");
  await assert.rejects(pay.approve(o, r.id, false, ""), /chưa xác nhận: (Lean|Net)/);
  await pay.review(n, r.id, true, "Đã đối chiếu");
  // Nhân viên chưa thấy gì trước khi Chủ duyệt.
  const worker = { ...e, employeeId: r.slips[0].employeeId };
  assert.equal((await pay.getMyPayslips(worker)).slips.length, 0);
  await pay.approve(o, r.id, false, "");
  assert.equal((await pay.getMyPayslips(worker)).slips[0].slip.net, r.slips[0].net);
  await assert.rejects(pay.approve(o, r.id, true, ""), refused);
  await assert.rejects(pay.calculate(o, PE, ""), /ghi rõ lý do/);
  await assert.rejects(pay.addEntry(o, { periodId: PE, employeeId: "emp-007", kind: "BONUS", name: "Thưởng", amount: 1, reason: "thử" }), /đã duyệt/);

  const ids = r.slips.map((s) => s.employeeId);
  const payment = { runId: r.id, paidOn: "2026-12-18", method: "TRANSFER" as const, reference: "" };
  await assert.rejects(pay.recordPayment(m, { ...payment, employeeIds: ids }), denied);
  await pay.recordPayment(o, { ...payment, employeeIds: ids.slice(0, 1) });
  await assert.rejects(pay.recordPayment(o, { ...payment, employeeIds: ids.slice(0, 1) }), /không ghi trùng/);
  await Promise.allSettled([1, 2, 3].map(() => pay.recordPayment(o, { ...payment, employeeIds: ids })));
  assert.equal((await repo.payroll.payments.list({ runId: r.id })).length, ids.length);
  assert.equal((await repo.payroll.periods.get(PE))!.status, "PAID");
});

/** Đưa kỳ mẫu tới bước đã duyệt. */
async function approved() {
  const o = await owner();
  await fixAll();
  const r = await pay.calculate(o, PE, "");
  await pay.sendToReview(o, r.id, "");
  await pay.approve(o, r.id, true, "");
  return { o, r };
}

test("đổi hệ số không đụng kỳ đã duyệt; kỳ chưa duyệt buộc tính lại; điều chỉnh sau duyệt là phiên bản riêng", async () => {
  const o = await owner();
  await fixAll();
  const r = await pay.calculate(o, PE, "");
  await pay.sendToReview(o, r.id, "");
  const base = (await repo.payroll.rates.get("rc-mau"))!;
  const double = { ...config(), from: base.from, to: undefined, replacesId: base.id, nightPercent: 30, nightFrom: "22:00", nightTo: "06:00", values: { ...base.values, NORMAL: 200 } };
  await saveRateConfig(o, double);
  assert.equal((await pay.getPeriodDetail(o, PE))!.run!.fresh, false);
  await assert.rejects(pay.approve(o, r.id, true, ""), /Tính lại/);
  const r2 = await pay.calculate(o, PE, "");
  await pay.sendToReview(o, r2.id, "");
  await pay.approve(o, r2.id, true, "");
  const frozen = JSON.stringify((await repo.payroll.runs.get(r2.id))!.slips);

  await assert.rejects(pay.calculate(o, PE, "thử lại"), /Không có chênh lệch/);
  const current = (await repo.payroll.rates.list()).find((x) => !x.replacedAt && !x.storeId)!;
  await saveRateConfig(o, { ...double, replacesId: current.id, values: { ...base.values, NORMAL: 210 } });
  const fix = await pay.calculate(o, PE, "Đổi hệ số theo thỏa thuận");
  assert.equal(fix.correctsRunId, r2.id);
  assert.ok(fix.slips.length > 0 && fix.slips.every((s) => s.lines[0].kind === "CORRECTION" && s.net > 0));
  assert.equal(JSON.stringify((await repo.payroll.runs.get(r2.id))!.slips), frozen);
  assert.equal((await repo.payroll.runs.get(r2.id))!.status, "OWNER_APPROVED");
});

test("sửa chấm công sau khi tính thì phải tính lại; kỳ chồng ngày bị chặn; kỳ chưa kết thúc chưa duyệt được", async () => {
  const o = await owner();
  await fixAll();
  const r = await pay.calculate(o, PE, "");
  await pay.sendToReview(o, r.id, "");
  const last = addDays(thisWeek, -7);
  const row = (await getAttendance(o, last, addDays(last, 6))).find((x) => r.slips.some((s) => s.employeeId === x.employeeId && s.payType === "HOURLY"))!;
  await adjustAttendance(o, { key: row.key, absent: true, start: "00:00", end: "", reason: "Thực ra nghỉ" });
  await assert.rejects(pay.approve(o, r.id, true, ""), /đã thay đổi/);
  await assert.rejects(pay.createPeriod(o, { name: "Chồng", from: addDays(last, 6), to: addDays(last, 20) }), /Trùng ngày/);
  await assert.rejects(pay.createPeriod(await ct(), { name: "Khác", from: thisWeek, to: addDays(thisWeek, 6) }), denied);
  const x = await pay.createPeriod(o, { name: "Tuần này", from: thisWeek, to: addDays(thisWeek, 6) });
  assert.equal(x.status, "DRAFT");
});

test("quản lý xem được phiếu để rà soát nhưng không thấy tổng chi phí; nhân viên không vào được; mỗi lượt xem có nhật ký", async () => {
  const { o, r } = await approved();
  const { m, e } = await CTX();
  const seen = (await pay.getPeriodDetail(m, PE))!;
  assert.equal(seen.run!.slips.length, r.slips.length);
  assert.equal(seen.totals, null);
  const list = await pay.listPeriods(m);
  assert.ok(list.costs === null && list.periods.every((x) => x.total === null));
  assert.ok((await pay.listPeriods(o)).costs!.length === 1);
  for (const f of [() => pay.getPeriodDetail(e, PE), () => pay.listPeriods(e)]) await assert.rejects(f(), denied);
  assert.ok((await pay.getMyPayslips(e)).slips.every((x) => x.slip.employeeId === "emp-007"));
  assert.ok((await repo.audit.listFor("salary", `period:${PE}`)).some((l) => l.actorId === m.id));
  await assert.rejects(savePolicy(m, { proration: "CALENDAR_DAYS", roundTo: 1, breakMinutes: 0, breakOver: 0 }), denied);
});
