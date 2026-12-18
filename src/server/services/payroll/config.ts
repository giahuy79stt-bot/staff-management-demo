/** Cấu hình lương: hệ số, ngày lễ, quy tắc chung, hồ sơ lương. Chỉ Chủ ghi; quản lý chỉ xem. Không sửa đè, mỗi lần đổi là một dòng mới. */
import "server-only";
import { repo } from "@/server/repositories";
import { assertCan, can, canViewSalary, PermissionError } from "@/domain/permissions";
import { belowLegal } from "@/domain/payroll/calculate";
import type { PolicyInput, ProfileInput, RateConfigInput } from "@/domain/payroll/schemas";
import { LEGAL_MIN, LEGAL_MIN_NIGHT, type PayProfile, type RateConfig } from "@/domain/payroll/types";
import { vnNow } from "@/domain/scheduling/time";
import type { Employee, UserAccount } from "@/domain/types";
import { inScope, SchedulingError } from "../scheduling/core";

const p = repo.payroll;
const vnDate = (iso: string) => iso.split("-").reverse().join("/");
const log = (user: UserAccount, action: string, entityId: string, summary: string, before?: unknown, after?: unknown) => repo.audit.add({ actorId: user.id, action, entity: "payroll", entityId, summary, before, after });
const scopeName = async (storeId?: string) => (storeId ? ((await repo.stores.get(storeId))?.name ?? "cửa hàng") : "dùng chung");

export async function getPayConfig(user: UserAccount) {
  assertCan(user, "payroll.review");
  const [rates, holidays, policies, stores, periods, users] = await Promise.all([p.rates.list(), p.holidays.list(), p.policies.list(), repo.stores.list(), p.periods.list(), repo.users.list()]);
  const who = Object.fromEntries(users.map((u) => [u.id, u.displayName]));
  return {
    canEdit: can(user, "payroll.configure"),
    rates: rates.filter((r) => !r.storeId || inScope(user, r.storeId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => ({ ...r, storeName: stores.find((s) => s.id === r.storeId)?.name ?? "", by: who[r.createdBy] ?? "" })),
    holidays: holidays.sort((a, b) => a.date.localeCompare(b.date)),
    policy: newestPolicy(policies) ?? null,
    policyHistory: policies.sort((a, b) => b.version - a.version).map((x) => ({ version: x.version, at: x.createdAt, by: who[x.createdBy] ?? "" })),
    stores: stores.filter((s) => s.active && inScope(user, s.id)).map((s) => ({ id: s.id, name: s.name })),
    /** Để báo trước khi đổi: kỳ nào phải tính lại, kỳ nào đã khóa. */
    periods: periods.map((x) => ({ name: x.name, from: x.from, to: x.to, locked: x.status === "OWNER_APPROVED" || x.status === "PAID" })),
  };
}
export type PayConfig = Awaited<ReturnType<typeof getPayConfig>>;
export const newestPolicy = <T extends { version: number }>(list: T[]) => list.reduce<T | undefined>((a, b) => (!a || b.version > a.version ? b : a), undefined);

const cross = (a: { from: string; to?: string }, b: { from: string; to?: string }) => a.from <= (b.to ?? "9999") && b.from <= (a.to ?? "9999");

export async function saveRateConfig(user: UserAccount, input: RateConfigInput) {
  assertCan(user, "payroll.configure");
  const { confirmed, ...data } = input;
  if (data.storeId && !(await repo.stores.get(data.storeId))) throw new SchedulingError("Không tìm thấy cửa hàng.");
  const all = await p.rates.list();
  const old = data.replacesId ? all.find((r) => r.id === data.replacesId) : undefined;
  if (data.replacesId && (!old || old.replacedAt)) throw new SchedulingError("Bộ hệ số này vừa được người khác thay. Hãy tải lại trang.");
  if (old && old.storeId !== data.storeId) throw new SchedulingError("Không đổi phạm vi của bộ hệ số. Hãy tạo bộ mới.");
  const clash = all.find((r) => !r.replacedAt && r.id !== old?.id && r.storeId === data.storeId && cross(r, data));
  if (clash) throw new SchedulingError(`Trùng ngày với bộ "${clash.name}" (${vnDate(clash.from)} – ${clash.to ? vnDate(clash.to) : "chưa kết thúc"}). Hãy kết thúc bộ đó trước hoặc chọn ngày khác.`);
  const low = [...belowLegal(data.values, LEGAL_MIN), ...(data.nightPercent && data.nightPercent < LEGAL_MIN_NIGHT ? [`Phụ trội ca đêm ${data.nightPercent}% thấp hơn ${LEGAL_MIN_NIGHT}%`] : [])];
  if (low.length && !confirmed) throw new SchedulingError(`Thấp hơn mức tối thiểu tham khảo của Điều 98 Bộ luật Lao động: ${low.join("; ")}. Hãy đánh dấu xác nhận nếu vẫn muốn lưu.`);
  const now = new Date().toISOString();
  const row: Omit<RateConfig, "id"> = { ...data, overtimeAfter: data.overtimeBasis === "OVER_DAILY_MINUTES" ? data.overtimeAfter : undefined, nightFrom: data.nightPercent ? data.nightFrom : undefined, nightTo: data.nightPercent ? data.nightTo : undefined, createdBy: user.id, createdAt: now };
  if (old) await p.rates.update(old.id, { replacedAt: now });
  const saved = await p.rates.create(row);
  await log(user, "RATE_CONFIG", saved.id, `${old ? "Đổi" : "Thêm"} hệ số lương ${saved.name} (${await scopeName(saved.storeId)}), hiệu lực ${vnDate(saved.from)}${saved.to ? ` – ${vnDate(saved.to)}` : ""}${low.length ? ", đã xác nhận thấp hơn mức tham khảo của luật" : ""}. Lý do: ${saved.reason}`, old, saved);
  return saved;
}

export async function endRateConfig(user: UserAccount, id: string, to: string, reason: string) {
  assertCan(user, "payroll.configure");
  const old = await p.rates.get(id);
  if (!old || old.replacedAt) throw new SchedulingError("Bộ hệ số này không còn hiệu lực. Hãy tải lại trang.");
  if (to < old.from) throw new SchedulingError("Ngày kết thúc không được trước ngày bắt đầu.");
  const { id: _id, ...data } = old;
  return saveRateConfig(user, { ...data, replacesId: _id, to, reason, confirmed: true });
}

export async function addHoliday(user: UserAccount, input: { date: string; name: string; paidMinutes: number }) {
  assertCan(user, "payroll.configure");
  if ((await p.holidays.list({ date: input.date })).length) throw new SchedulingError(`Ngày ${vnDate(input.date)} đã có trong danh sách ngày lễ.`);
  const h = await p.holidays.create({ ...input, createdBy: user.id, createdAt: new Date().toISOString() });
  await log(user, "HOLIDAY", h.id, `Thêm ngày lễ ${h.name} (${vnDate(h.date)})`, undefined, h);
}
export async function removeHoliday(user: UserAccount, id: string) {
  assertCan(user, "payroll.configure");
  const h = await p.holidays.get(id);
  if (!h) return;
  await p.holidays.remove(id);
  await log(user, "HOLIDAY", id, `Bỏ ngày lễ ${h.name} (${vnDate(h.date)})`, h);
}

export async function savePolicy(user: UserAccount, input: PolicyInput) {
  assertCan(user, "payroll.configure");
  const old = newestPolicy(await p.policies.list());
  const saved = await p.policies.create({ ...input, standardDays: input.proration === "STANDARD_DAYS" ? input.standardDays : undefined, version: (old?.version ?? 0) + 1, createdBy: user.id, createdAt: new Date().toISOString() });
  await log(user, "PAY_POLICY", saved.id, `Đổi quy tắc tính lương, phiên bản ${saved.version}`, old, saved);
}

/* ----- Hồ sơ lương ----- */

export async function getProfiles(user: UserAccount, employeeId: string) {
  if (!canViewSalary(user, employeeId)) throw new PermissionError("Bạn không được xem lương của người khác.");
  const e = await repo.employees.get(employeeId);
  const summary = user.employeeId === employeeId ? "Xem hồ sơ lương của chính mình" : `Xem hồ sơ lương của ${e?.code} – ${e?.fullName}`;
  await repo.audit.add({ actorId: user.id, action: "VIEW_SALARY", entity: "salary", entityId: employeeId, summary });
  return (await p.profiles.list({ employeeId })).sort((a, b) => b.from.localeCompare(a.from) || b.version - a.version);
}

async function addProfile(user: UserAccount, e: Pick<Employee, "id" | "code" | "fullName">, data: Omit<PayProfile, "id" | "version" | "createdBy" | "createdAt">) {
  const all = await p.profiles.list({ employeeId: e.id });
  const saved = await p.profiles.create({ ...data, version: Math.max(0, ...all.map((x) => x.version)) + 1, createdBy: user.id, createdAt: new Date().toISOString() });
  // Nhật ký không ghi số tiền, giống nhật ký xem lương; số liệu nằm trong các phiên bản hồ sơ.
  await log(user, "PAY_PROFILE", e.id, `Đổi hồ sơ lương của ${e.code} – ${e.fullName}, phiên bản ${saved.version}, hiệu lực ${vnDate(saved.from)}`);
  return saved;
}

export async function saveProfile(user: UserAccount, input: ProfileInput) {
  assertCan(user, "employee.editSalary");
  const e = await repo.employees.get(input.employeeId);
  if (!e || e.removal) throw new SchedulingError("Không tìm thấy nhân viên.");
  if (input.from < e.startDate) throw new SchedulingError(`Ngày hiệu lực không được trước ngày vào làm (${vnDate(e.startDate)}).`);
  const { payType } = input;
  await addProfile(user, e, { ...input, hourlyRate: payType === "MONTHLY" && !input.hourlyRate ? undefined : input.hourlyRate, monthlySalary: payType === "HOURLY" ? undefined : input.monthlySalary, includedHours: payType === "MIXED" ? input.includedHours : undefined });
  // Mức hiển thị trên hồ sơ nhân viên luôn theo phiên bản đang có hiệu lực.
  if (input.from <= vnNow().date) await repo.employees.update(e.id, { payType, contractSalary: payType === "HOURLY" ? input.hourlyRate! : input.monthlySalary! });
}

/** Chủ đặt lương ở biểu mẫu nhân viên: tự tạo phiên bản hồ sơ lương tương ứng. Lương kết hợp cần thêm thông tin nên phải đặt ở Hồ sơ lương. */
export async function profileFromContract(user: UserAccount, e: Employee, isNew: boolean) {
  if (!e.contractSalary || e.payType === "MIXED") return;
  const last = (await p.profiles.list({ employeeId: e.id })).sort((a, b) => b.version - a.version)[0];
  await addProfile(user, e, {
    employeeId: e.id, payType: e.payType, from: isNew ? e.startDate : vnNow().date, components: last?.components ?? [], note: "Từ biểu mẫu nhân viên",
    ...(e.payType === "HOURLY" ? { hourlyRate: e.contractSalary } : { monthlySalary: e.contractSalary, hourlyRate: last?.payType === "MONTHLY" ? last.hourlyRate : undefined }),
  });
}
