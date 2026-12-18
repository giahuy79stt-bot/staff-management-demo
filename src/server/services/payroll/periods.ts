/**
 * KỲ LƯƠNG: Nháp → Đã tính → Quản lý kiểm tra → Chủ duyệt → Đã thanh toán.
 * Phiếu đã tính không bao giờ bị sửa; tính lại là phiên bản mới, sửa sau duyệt là phiên bản điều chỉnh.
 */
import "server-only";
import { createHash } from "node:crypto";
import { repo } from "@/server/repositories";
import { assertCan, can, canViewSalary, PermissionError } from "@/domain/permissions";
import { calculatePayroll, correctionSlips } from "@/domain/payroll/calculate";
import type { PayrollApproval, PayrollEntry, PayrollPeriod, PayrollRun, Payslip } from "@/domain/payroll/types";
import { vnNow } from "@/domain/scheduling/time";
import type { UserAccount } from "@/domain/types";
import { loadVisits } from "../attendance/records";
import { isOwner, notify, SchedulingError } from "../scheduling/core";
import { newestPolicy } from "./config";

const p = repo.payroll;
const vnDate = (iso: string) => iso.split("-").reverse().join("/");
const log = (user: UserAccount, action: string, entityId: string, summary: string) => repo.audit.add({ actorId: user.id, action, entity: "payroll", entityId, summary });
const locked = (s: string) => s === "OWNER_APPROVED" || s === "PAID";

async function getPeriod(id: string): Promise<PayrollPeriod> {
  const x = await p.periods.get(id);
  if (!x) throw new SchedulingError("Không tìm thấy kỳ lương.");
  return x;
}
const runsOf = async (periodId: string) => (await p.runs.list({ periodId })).sort((a, b) => b.version - a.version);
/** Phiên bản đang xử lý của kỳ. Chỉ phiên bản mới nhất mới chuyển bước được. */
async function liveRun(runId: string) {
  const run = await p.runs.get(runId);
  if (!run) throw new SchedulingError("Không tìm thấy bảng lương.");
  if ((await runsOf(run.periodId))[0].id !== run.id) throw new SchedulingError("Đã có lần tính mới hơn. Hãy tải lại trang.");
  return { run, period: await getPeriod(run.periodId) };
}
const step = (user: UserAccount, runId: string, s: PayrollApproval["step"], note: string, storeIds: string[] = []) => p.approvals.create({ runId, step: s, actorId: user.id, storeIds, note, at: new Date().toISOString() });

export async function createPeriod(user: UserAccount, input: { name: string; from: string; to: string }) {
  assertCan(user, "payroll.approve");
  const clash = (await p.periods.list()).find((x) => x.from <= input.to && input.from <= x.to);
  if (clash) throw new SchedulingError(`Trùng ngày với kỳ "${clash.name}" (${vnDate(clash.from)} – ${vnDate(clash.to)}). Mỗi ngày chỉ thuộc một kỳ lương.`);
  const x = await p.periods.create({ ...input, status: "DRAFT", createdBy: user.id, createdAt: new Date().toISOString() });
  await log(user, "PAYROLL_CREATE", x.id, `Tạo kỳ lương ${x.name} (${vnDate(x.from)} – ${vnDate(x.to)})`);
  return x;
}

export async function addEntry(user: UserAccount, input: Omit<PayrollEntry, "id" | "createdBy" | "createdAt">) {
  assertCan(user, "payroll.approve");
  const period = await getPeriod(input.periodId);
  if (period.status === "PAID" || locked(period.status)) throw new SchedulingError("Kỳ lương đã duyệt nên không sửa trực tiếp được. Hãy mở điều chỉnh trước.");
  const e = await repo.employees.get(input.employeeId);
  if (!e) throw new SchedulingError("Không tìm thấy nhân viên.");
  const x = await p.entries.create({ ...input, createdBy: user.id, createdAt: new Date().toISOString() });
  await log(user, "PAYROLL_ENTRY", x.periodId, `Thêm ${x.name} cho ${e.fullName}, kỳ ${period.name}. Lý do: ${x.reason}`);
}
export async function voidEntry(user: UserAccount, id: string) {
  assertCan(user, "payroll.approve");
  const x = await p.entries.get(id);
  if (!x || x.voidedAt) return;
  const period = await getPeriod(x.periodId);
  if (locked(period.status)) throw new SchedulingError("Kỳ lương đã duyệt nên không sửa trực tiếp được. Hãy mở điều chỉnh trước.");
  await p.entries.update(id, { voidedAt: new Date().toISOString(), voidedBy: user.id });
  await log(user, "PAYROLL_ENTRY", x.periodId, `Bỏ khoản ${x.name}, kỳ ${period.name}`);
}

/** Dữ liệu đầu vào hiện tại của kỳ và dấu vân tay của nó. */
async function compute(period: PayrollPeriod) {
  const [{ visits }, employees, profiles, rates, holidays, policies, entries] = await Promise.all([
    loadVisits(period.from, period.to), repo.employees.list(), p.profiles.list(), p.rates.list(), p.holidays.list(), p.policies.list(), p.entries.list({ periodId: period.id }),
  ]);
  const input = {
    from: period.from, to: period.to, visits, profiles, rates: rates.filter((r) => !r.replacedAt), entries: entries.filter((e) => !e.voidedAt), policy: newestPolicy(policies),
    holidays: holidays.filter((h) => h.date >= period.from && h.date <= period.to),
    people: employees.map((e) => ({ id: e.id, code: e.code, name: e.fullName, primaryStoreId: e.primaryStoreId, startDate: e.startDate, endDate: e.removal ? vnNow(new Date(e.removal.at)).date : undefined })),
  };
  const result = calculatePayroll(input);
  // So kết quả và lỗi thay vì so dữ liệu thô: thay đổi không ảnh hưởng tiền lương thì không bắt tính lại.
  return { ...result, hash: createHash("sha256").update(JSON.stringify(result)).digest("hex") };
}

export async function calculate(user: UserAccount, periodId: string, reason: string) {
  assertCan(user, "payroll.approve");
  const period = await getPeriod(periodId);
  const runs = await runsOf(periodId);
  const approved = runs.filter((r) => locked(r.status));
  if (period.status === "OWNER_APPROVED" || period.status === "PAID") {
    if (reason.length < 3) throw new SchedulingError("Kỳ lương đã duyệt. Muốn điều chỉnh phải ghi rõ lý do.");
  }
  const now = await compute(period);
  let slips: Payslip[] = now.slips;
  if (approved.length) {
    slips = correctionSlips(now.slips, approved.flatMap((r) => r.slips), approved[0].id);
    if (!slips.length) throw new SchedulingError("Không có chênh lệch nào so với bảng lương đã duyệt.");
  }
  const run = await p.runs.create({ periodId, version: (runs[0]?.version ?? 0) + 1, status: "CALCULATED", correctsRunId: approved[0]?.id, reason, inputHash: now.hash, calculatedBy: user.id, calculatedAt: new Date().toISOString(), slips, problems: now.problems });
  await p.periods.update(periodId, { status: "CALCULATED" });
  await step(user, run.id, "CALCULATE", reason);
  await log(user, "PAYROLL_CALCULATE", periodId, `Tính lương ${period.name}, phiên bản ${run.version}${approved.length ? ` (điều chỉnh sau duyệt: ${reason})` : ""}`);
  return run;
}

async function assertFresh(run: PayrollRun, period: PayrollPeriod) {
  if (run.problems.length) throw new SchedulingError(`Còn ${run.problems.length} chỗ thiếu dữ liệu. Hãy xử lý rồi tính lại.`);
  if ((await compute(period)).hash !== run.inputHash) throw new SchedulingError("Chấm công, hồ sơ lương hoặc hệ số đã thay đổi sau lần tính này. Hãy bấm Tính lại.");
}

export async function sendToReview(user: UserAccount, runId: string, note: string) {
  assertCan(user, "payroll.approve");
  const { run, period } = await liveRun(runId);
  if (run.status !== "CALCULATED") throw new SchedulingError("Bảng lương không ở bước Đã tính.");
  await assertFresh(run, period);
  await move(run, period, "MANAGER_REVIEW");
  await step(user, runId, "SEND", note);
  await log(user, "PAYROLL_SEND", period.id, `Gửi quản lý kiểm tra lương ${period.name}`);
  await notify(user, (u) => u.role === "MANAGER", { title: "Bảng lương cần kiểm tra", body: `${period.name}: hãy đối chiếu giờ làm của nhân viên cửa hàng bạn.`, href: `/bang-luong/${period.id}` });
}
async function move(run: PayrollRun, period: PayrollPeriod, status: PayrollRun["status"]) {
  await p.runs.update(run.id, { status });
  await p.periods.update(period.id, { status });
}

/** Quản lý xác nhận hoặc báo chỗ sai cho phần cửa hàng mình. Không sửa được số liệu. */
export async function review(user: UserAccount, runId: string, ok: boolean, note: string) {
  assertCan(user, "payroll.review");
  if (user.role !== "MANAGER") throw new PermissionError("Bước này dành cho quản lý cửa hàng.");
  const { run, period } = await liveRun(runId);
  if (run.status !== "MANAGER_REVIEW") throw new SchedulingError("Bảng lương không ở bước Quản lý kiểm tra.");
  await step(user, runId, ok ? "REVIEW_OK" : "REVIEW_ISSUE", note, user.storeIds);
  await log(user, "PAYROLL_REVIEW", period.id, `${ok ? "Xác nhận đúng" : "Báo cần xem lại"} lương ${period.name}${note ? `: ${note}` : ""}`);
  await notify(user, isOwner, { title: ok ? "Quản lý đã kiểm tra bảng lương" : "Bảng lương cần xem lại", body: `${user.displayName}, ${period.name}${note ? `: ${note}` : ""}`, href: `/bang-luong/${period.id}` });
}

/** Cửa hàng nào đã được quản lý xác nhận ở phiên bản này (lấy ý kiến mới nhất). */
export function reviewState(run: Pick<PayrollRun, "slips">, approvals: PayrollApproval[]) {
  const stores = [...new Set(run.slips.flatMap((s) => Object.keys(s.byStore)))];
  const last = (id: string) => approvals.filter((a) => a.step.startsWith("REVIEW") && a.storeIds.includes(id)).sort((a, b) => b.at.localeCompare(a.at))[0];
  return { waiting: stores.filter((id) => last(id)?.step !== "REVIEW_OK"), issues: stores.filter((id) => last(id)?.step === "REVIEW_ISSUE") };
}

export async function approve(user: UserAccount, runId: string, confirmed: boolean, note: string) {
  assertCan(user, "payroll.approve");
  const { run, period } = await liveRun(runId);
  if (run.status !== "MANAGER_REVIEW") throw new SchedulingError("Bảng lương phải qua bước Quản lý kiểm tra trước khi duyệt.");
  if (period.to >= vnNow().date) throw new SchedulingError(`Kỳ lương kết thúc ngày ${vnDate(period.to)}. Hãy duyệt sau ngày đó.`);
  await assertFresh(run, period);
  const { waiting } = reviewState(run, await p.approvals.list({ runId }));
  if (waiting.length && !confirmed) {
    const stores = await repo.stores.list();
    throw new SchedulingError(`Quản lý chưa xác nhận: ${waiting.map((id) => stores.find((s) => s.id === id)?.name ?? id).join(", ")}. Đánh dấu xác nhận nếu bạn vẫn muốn duyệt.`);
  }
  await move(run, period, "OWNER_APPROVED");
  await step(user, runId, "APPROVE", note);
  await log(user, "PAYROLL_APPROVE", period.id, `Duyệt và khóa lương ${period.name}, phiên bản ${run.version}${waiting.length ? " (chưa đủ xác nhận của quản lý)" : ""}`);
  const ids = new Set(run.slips.map((s) => s.employeeId));
  await notify(user, (u) => !!u.employeeId && ids.has(u.employeeId), { title: "Phiếu lương đã có", body: `${period.name} đã được duyệt. Bấm để xem chi tiết.`, href: "/luong-cua-toi" });
}

export async function recordPayment(user: UserAccount, input: { runId: string; employeeIds: string[]; paidOn: string; method: "CASH" | "TRANSFER"; reference: string }) {
  assertCan(user, "payroll.approve");
  const run = await p.runs.get(input.runId);
  if (!run || run.status !== "OWNER_APPROVED") throw new SchedulingError("Chỉ ghi nhận thanh toán cho bảng lương đã được duyệt và chưa trả xong.");
  if (input.paidOn > vnNow().date) throw new SchedulingError("Ngày thanh toán không được ở tương lai.");
  const period = await getPeriod(run.periodId);
  let added = 0;
  for (const employeeId of new Set(input.employeeIds)) {
    const slip = run.slips.find((s) => s.employeeId === employeeId);
    if (!slip) throw new SchedulingError("Có người không thuộc bảng lương này.");
    if (await p.payments.add({ runId: run.id, employeeId, amount: slip.net, paidOn: input.paidOn, method: input.method, reference: input.reference, recordedBy: user.id, recordedAt: new Date().toISOString() })) added++;
  }
  if (!added) throw new SchedulingError("Những người này đã được ghi nhận thanh toán trước đó, không ghi trùng.");
  await log(user, "PAYROLL_PAY", period.id, `Ghi nhận đã trả lương ${added} người, ${period.name}, ngày ${vnDate(input.paidOn)}`);
  const paid = await p.payments.list({ runId: run.id });
  if (run.slips.every((s) => paid.some((x) => x.employeeId === s.employeeId))) {
    await p.runs.update(run.id, { status: "PAID" });
    if ((await runsOf(period.id))[0].id === run.id) await p.periods.update(period.id, { status: "PAID" });
    await step(user, run.id, "PAID", "");
  }
  return added;
}

/* ----- Đọc ----- */

const viewLog = (user: UserAccount, entityId: string, summary: string) => repo.audit.add({ actorId: user.id, action: "VIEW_SALARY", entity: "salary", entityId, summary });

/** Danh sách kỳ lương. Tổng tiền chỉ trả cho Chủ. */
export async function listPeriods(user: UserAccount) {
  assertCan(user, "payroll.review");
  const [periods, runs, approvals, stores] = await Promise.all([p.periods.list(), p.runs.list(), p.approvals.list(), repo.stores.list()]);
  const money = can(user, "finance.view");
  const sum = (list: PayrollRun[], f: (s: Payslip) => number) => list.reduce((n, r) => n + r.slips.reduce((m, s) => m + f(s), 0), 0);
  return {
    periods: periods.sort((a, b) => b.from.localeCompare(a.from)).map((x) => {
      const own = runs.filter((r) => r.periodId === x.id).sort((a, b) => b.version - a.version);
      const live = own[0];
      const approved = own.filter((r) => locked(r.status));
      return {
        ...x, version: live?.version ?? 0, people: live?.slips.length ?? 0, problems: live?.problems.length ?? 0, correcting: !!live?.correctsRunId && !locked(live.status),
        reviewed: !!live && live.status === "MANAGER_REVIEW" && !reviewState(live, approvals.filter((a) => a.runId === live.id)).waiting.length,
        total: money ? { net: sum(approved.length ? approved : own.slice(0, 1), (s) => s.net), approved: approved.length > 0 } : null,
      };
    }),
    /** Chi phí nhân sự thật theo kỳ đã duyệt, chia theo cửa hàng. Chỉ Chủ. */
    costs: money ? periods.sort((a, b) => a.from.localeCompare(b.from)).flatMap((x) => {
      const own = runs.filter((r) => r.periodId === x.id && locked(r.status));
      return own.length ? [{ name: x.name, stores: stores.map((s) => ({ name: s.name, color: s.color, amount: sum(own, (y) => y.byStore[s.id] ?? 0) })) }] : [];
    }) : null,
  };
}
export type PeriodList = Awaited<ReturnType<typeof listPeriods>>;

export async function getPeriodDetail(user: UserAccount, id: string) {
  assertCan(user, "payroll.review");
  const period = await p.periods.get(id);
  if (!period) return null;
  const [runs, entries, employees, stores, users] = await Promise.all([runsOf(id), p.entries.list({ periodId: id }), repo.employees.list(), repo.stores.list(), repo.users.list()]);
  const run = runs[0];
  await viewLog(user, `period:${id}`, `Xem bảng lương ${period.name}`);
  const [approvals, payments] = run ? await Promise.all([p.approvals.list({ runId: run.id }), p.payments.list({ runId: run.id })]) : [[], []];
  const who = (x: string) => users.find((u) => u.id === x)?.displayName ?? "";
  const name = Object.fromEntries(stores.map((s) => [s.id, s.name]));
  const owner = can(user, "payroll.approve");
  const fresh = !run || locked(run.status) ? null : (await compute(period)).hash === run.inputHash;
  return {
    period, isOwner: owner, isManager: user.role === "MANAGER", storeNames: name,
    run: run ? { ...run, fresh, calculatedByName: who(run.calculatedBy), review: { waiting: reviewState(run, approvals).waiting.map((x) => name[x]), mine: approvals.filter((a) => a.actorId === user.id && a.step.startsWith("REVIEW")).length > 0 } } : null,
    /** Dòng tổng chỉ dành cho Chủ. */
    totals: run && can(user, "finance.view") ? { gross: run.slips.reduce((n, s) => n + s.gross, 0), deductions: run.slips.reduce((n, s) => n + s.deductions, 0), net: run.slips.reduce((n, s) => n + s.net, 0), byStore: stores.map((s) => ({ name: s.name, amount: run.slips.reduce((n, x) => n + (x.byStore[s.id] ?? 0), 0) })) } : null,
    history: approvals.sort((a, b) => a.at.localeCompare(b.at)).map((a) => ({ id: a.id, step: a.step, by: who(a.actorId), at: a.at, note: a.note })),
    versions: runs.map((r) => ({ version: r.version, status: r.status, at: r.calculatedAt, by: who(r.calculatedBy), correction: !!r.correctsRunId, reason: r.reason })),
    payments: payments.map((x) => ({ employeeId: x.employeeId, paidOn: x.paidOn, method: x.method, reference: x.reference })),
    entries: entries.filter((e) => !e.voidedAt).map((e) => ({ id: e.id, employeeId: e.employeeId, name: employees.find((x) => x.id === e.employeeId)?.fullName ?? "", kind: e.kind, label: e.name, amount: e.amount, reason: e.reason })),
    people: owner ? employees.filter((e) => !e.removal).map((e) => ({ id: e.id, name: `${e.fullName} (${e.code})` })) : [],
  };
}
export type PeriodDetail = NonNullable<Awaited<ReturnType<typeof getPeriodDetail>>>;

/** Phiếu lương của chính mình: chỉ những phiếu Chủ đã duyệt. Không nhận mã nhân viên từ bên ngoài. */
export async function getMyPayslips(user: UserAccount) {
  const id = user.employeeId;
  if (!id || !canViewSalary(user, id)) throw new PermissionError("Tài khoản chưa gắn với hồ sơ nhân viên.");
  const [runs, periods, payments, stores] = await Promise.all([p.runs.list(), p.periods.list(), p.payments.list({ employeeId: id }), repo.stores.list()]);
  await viewLog(user, id, "Xem phiếu lương của chính mình");
  return {
    storeNames: Object.fromEntries(stores.map((s) => [s.id, s.name])),
    slips: runs.filter((r) => locked(r.status)).flatMap((r) => {
      const slip = r.slips.find((s) => s.employeeId === id);
      const period = periods.find((x) => x.id === r.periodId)!;
      const paid = payments.find((x) => x.runId === r.id);
      return slip ? [{ id: r.id, name: period.name, from: period.from, to: period.to, correction: !!r.correctsRunId, at: r.calculatedAt, slip, paidOn: paid?.paidOn ?? "" }] : [];
    }).sort((a, b) => b.from.localeCompare(a.from) || b.at.localeCompare(a.at)),
  };
}
export type MyPayslips = Awaited<ReturnType<typeof getMyPayslips>>;
