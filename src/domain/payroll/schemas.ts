import { z } from "zod";
import { TIME_KINDS, type PayTimeKind } from "./types";

const id = z.string().min(1).max(100);
const isDate = (s: string) => /^20\d{2}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const date = z.string().refine(isDate, { error: "Ngày chưa hợp lệ." });
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Giờ chưa hợp lệ." });
const text = (name: string, max: number, min = 2) => z.string().trim().min(min, { error: `${name} cần ít nhất ${min} ký tự.` }).max(max, { error: `${name} tối đa ${max} ký tự.` });
const int = (name: string, min: number, max: number) => z.number({ error: `${name} phải là số.` }).int({ error: `${name} phải là số nguyên.` }).min(min, { error: `${name} từ ${min.toLocaleString("vi-VN")} đến ${max.toLocaleString("vi-VN")}.` }).max(max, { error: `${name} từ ${min.toLocaleString("vi-VN")} đến ${max.toLocaleString("vi-VN")}.` });
const money = (name: string) => int(name, 1, 1_000_000_000);
const reason = text("Lý do", 300, 3);

export const rateConfigSchema = z
  .object({
    /** Có giá trị = thay cho bộ này. */
    replacesId: id.optional(),
    storeId: id.optional(),
    name: text("Tên bộ hệ số", 60),
    from: date,
    to: date.optional(),
    overtimeBasis: z.enum(["NONE", "OVER_DAILY_MINUTES", "OUTSIDE_SHIFT"], { error: "Hãy chọn cách tính tăng ca." }),
    overtimeAfter: int("Số phút mỗi ngày", 60, 1440).optional(),
    restWeekdays: z.array(int("Thứ", 0, 6)).max(7),
    nightPercent: int("Phụ trội ca đêm", 1, 1000).optional(),
    nightFrom: time.optional(),
    nightTo: time.optional(),
    values: z.object(Object.fromEntries(TIME_KINDS.map((k) => [k, int("Hệ số (%)", 1, 1000)])) as Record<PayTimeKind, z.ZodNumber>),
    reason,
    /** Đã đọc cảnh báo thấp hơn mức tối thiểu của luật. */
    confirmed: z.boolean(),
  })
  .refine((v) => !v.to || v.to >= v.from, { error: "Ngày kết thúc không được trước ngày bắt đầu." })
  .refine((v) => v.overtimeBasis !== "OVER_DAILY_MINUTES" || v.overtimeAfter, { error: "Hãy nhập quá bao nhiêu giờ mỗi ngày thì tính tăng ca." })
  .refine((v) => !v.nightPercent || (v.nightFrom && v.nightTo && v.nightFrom !== v.nightTo), { error: "Hãy nhập khung giờ ban đêm." });
export type RateConfigInput = z.infer<typeof rateConfigSchema>;

export const endRateSchema = z.object({ id, to: date, reason });
export const holidaySchema = z.object({ date, name: text("Tên ngày lễ", 60), paidMinutes: int("Số phút hưởng lương", 0, 1440) });
export const idSchema = z.object({ id });
export const policySchema = z
  .object({
    proration: z.enum(["CALENDAR_DAYS", "STANDARD_DAYS"], { error: "Hãy chọn cách chia lương tháng." }),
    standardDays: int("Số ngày công chuẩn", 1, 31).optional(),
    standardHours: int("Số giờ chuẩn mỗi tháng", 1, 744).optional(),
    roundTo: z.union([z.literal(1), z.literal(5), z.literal(10), z.literal(15), z.literal(30)], { error: "Cách làm tròn chưa hợp lệ." }),
    breakMinutes: int("Số phút nghỉ giữa ca", 0, 180),
    breakOver: int("Độ dài ca bắt đầu trừ nghỉ", 0, 1440),
  })
  .refine((v) => v.proration !== "STANDARD_DAYS" || v.standardDays, { error: "Hãy nhập số ngày công chuẩn." })
  .refine((v) => !v.breakMinutes || v.breakOver > v.breakMinutes, { error: "Ca bắt đầu trừ nghỉ phải dài hơn thời gian nghỉ." });
export type PolicyInput = z.infer<typeof policySchema>;

export const profileSchema = z
  .object({
    employeeId: id,
    payType: z.enum(["HOURLY", "MONTHLY", "MIXED"], { error: "Hãy chọn hình thức lương." }),
    from: date,
    hourlyRate: money("Lương giờ").optional(),
    monthlySalary: money("Lương tháng").optional(),
    includedHours: z.number({ error: "Số giờ đã gồm phải là số." }).min(0).max(744).optional(),
    components: z.array(z.object({ kind: z.enum(["ALLOWANCE", "BONUS", "DEDUCTION"]), name: text("Tên khoản", 60), basis: z.enum(["PER_MONTH", "PER_SHIFT", "PER_HOUR"]), amount: money("Số tiền") })).max(20),
    note: z.string().trim().max(300).default(""),
  })
  .refine((v) => v.payType !== "HOURLY" || v.hourlyRate, { error: "Hãy nhập lương giờ." })
  .refine((v) => v.payType === "HOURLY" || v.monthlySalary, { error: "Hãy nhập lương cố định tháng." })
  .refine((v) => v.payType !== "MIXED" || (v.hourlyRate && v.includedHours !== undefined), { error: "Lương kết hợp cần có lương giờ và số giờ đã gồm trong lương cố định." });
export type ProfileInput = z.infer<typeof profileSchema>;

export const periodSchema = z.object({ name: text("Tên kỳ lương", 60), from: date, to: date }).refine((v) => v.to >= v.from, { error: "Ngày kết thúc không được trước ngày bắt đầu." }).refine((v) => (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000 <= 61, { error: "Kỳ lương tối đa 62 ngày." });
export const entrySchema = z.object({ periodId: id, employeeId: id, kind: z.enum(["ALLOWANCE", "BONUS", "DEDUCTION"]), name: text("Tên khoản", 60), amount: money("Số tiền"), reason });
export const calculateSchema = z.object({ periodId: id, reason: z.string().trim().max(300).default("") });
export const runSchema = z.object({ runId: id, note: z.string().trim().max(500).default("") });
export const reviewSchema = z.object({ runId: id, ok: z.boolean(), note: z.string().trim().max(500) }).refine((v) => v.ok || v.note.length >= 3, { error: "Hãy ghi rõ chỗ cần xem lại." });
export const approveSchema = z.object({ runId: id, confirmed: z.boolean(), note: z.string().trim().max(500).default("") });
export const paySchema = z.object({ runId: id, employeeIds: z.array(id).min(1, { error: "Chọn ít nhất một người." }).max(500), paidOn: date, method: z.enum(["CASH", "TRANSFER"]), reference: z.string().trim().max(100).default("") });
