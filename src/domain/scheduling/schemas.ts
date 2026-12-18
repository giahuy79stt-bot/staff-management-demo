/** Kiểm tra dữ liệu đầu vào của module Xếp ca – chạy ở máy chủ cho mọi thao tác. */
import { z } from "zod";
import { toMinutes, weekdayOf } from "./time";
import { SCHEDULE_ACTIONS } from "./workflow";

const id = z.string().min(1, { error: "Thiếu thông tin cần chọn." }).max(60);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Giờ không hợp lệ (dạng 08:00)." });
const timeOrMidnight = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, { error: "Giờ không hợp lệ (dạng 08:00)." });
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Ngày không hợp lệ." })
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), { error: "Ngày không hợp lệ." });
const monday = date.refine((v) => weekdayOf(v) === 0, { error: "Tuần phải bắt đầu từ Thứ 2." });
const note = z.string().trim().max(200, { error: "Ghi chú tối đa 200 ký tự." });
const weekday = z.number().int().min(0).max(6);

export const idSchema = z.object({ id });
export const storeWeekSchema = z.object({ storeId: id, weekStart: monday });

const demand = z
  .array(z.object({ positionId: id, headcount: z.number({ error: "Số người phải là số." }).int().min(1, { error: "Cần ít nhất 1 người." }).max(20, { error: "Tối đa 20 người." }) }))
  .min(1, { error: "Chọn ít nhất một vị trí cần người." })
  .refine((v) => new Set(v.map((d) => d.positionId)).size === v.length, { error: "Mỗi vị trí chỉ chọn một lần." });

export const workShiftSchema = z
  .object({
    id: id.optional(),
    storeId: id,
    name: z.string().trim().min(2, { error: "Tên ca cần ít nhất 2 ký tự." }).max(40, { error: "Tên ca tối đa 40 ký tự." }),
    date,
    start: time,
    end: time,
    demand,
  })
  .refine((v) => v.start !== v.end, { error: "Giờ kết thúc phải khác giờ bắt đầu.", path: ["end"] });
export type WorkShiftInput = z.infer<typeof workShiftSchema>;
export const copyDaySchema = z.object({ storeId: id, from: date, to: date, withPeople: z.boolean() });

export const assignSchema = z.object({ shiftId: id, employeeId: id });
export const placeSchema = z.object({ shiftId: id, employeeId: id, replaceId: id.optional() });
export const quickPlaceSchema = z.object({ shiftId: id, employeeId: id.optional(), replaceId: id.optional(), laborReviewed: z.boolean() }).refine((v) => v.employeeId || v.replaceId, { error: "Hãy chọn người." });
export const publishShiftsSchema = z.object({ workShiftIds: z.array(id).min(1).max(200), laborReviewed: z.boolean() });
export const dateSchema = z.object({ date });
export const moveSchema = z.object({ assignmentId: id, shiftId: id });
export const applyProposalSchema = z.object({ id, picks: z.array(z.object({ shiftId: id, employeeId: id })).min(1, { error: "Chọn ít nhất một đề xuất." }).max(500) });
export const proposeSchema = z.object({ id, workShiftId: id.optional() });
/** Có workShiftIds = chỉ các ca đó; bỏ trống = mọi ca trong tuần đang ở đúng bước. */
export const transitionSchema = z.object({ scheduleId: id, workShiftIds: z.array(id).min(1).max(200).optional(), action: z.enum(SCHEDULE_ACTIONS), reason: z.string().trim().max(300, { error: "Lý do tối đa 300 ký tự." }).default(""), laborReviewed: z.boolean().default(false) });

export const availabilitySchema = z.object({
  weekStart: monday,
  saveAsDefault: z.boolean(),
  /** Không gửi = giữ nguyên; null = bỏ nguyện vọng. */
  targetHours: z.number({ error: "Số giờ mong muốn phải là số." }).min(1, { error: "Số giờ mong muốn phải từ 1." }).max(168, { error: "Số giờ mong muốn quá lớn." }).nullable().optional(),
  days: z
    .array(
      z
        .object({ date, kind: z.enum(["AVAILABLE", "UNAVAILABLE"]), from: timeOrMidnight, to: timeOrMidnight, note })
        .refine((d) => toMinutes(d.to) > toMinutes(d.from), { error: "Giờ kết thúc phải sau giờ bắt đầu." }),
    )
    .max(7),
});
export type AvailabilityInput = z.infer<typeof availabilitySchema>;

export const shiftRequestSchema = z.object({ templateId: id, date, note });
export const decideSchema = z.object({ id, approve: z.boolean() });

export const leaveSchema = z
  .object({ from: date, to: date, reason: z.string().trim().min(3, { error: "Vui lòng ghi lý do (ít nhất 3 ký tự)." }).max(200, { error: "Lý do tối đa 200 ký tự." }) })
  .refine((v) => v.to >= v.from, { error: "Ngày kết thúc phải từ ngày bắt đầu trở đi.", path: ["to"] });

export const swapSchema = z.object({ shiftId: id, peerId: id, allowExchange: z.boolean(), reason: z.string().trim().min(3, { error: "Vui lòng ghi lý do (ít nhất 3 ký tự)." }).max(200) });
export const swapReplySchema = z.object({ id, accept: z.boolean(), returnShiftId: id.optional() });

export const remindSchema = z.object({ weekStart: monday, employeeId: id.optional() });

export const templateSchema = z
  .object({
    id: id.optional(),
    storeId: id,
    name: z.string().trim().min(2, { error: "Tên ca cần ít nhất 2 ký tự." }).max(40, { error: "Tên ca tối đa 40 ký tự." }),
    kind: z.enum(["MORNING", "AFTERNOON", "EVENING", "CUSTOM"]),
    start: time,
    end: time,
    weekdays: z.array(weekday).min(1, { error: "Chọn ít nhất một ngày trong tuần." }).max(7),
    demand,
    active: z.boolean(),
  })
  .refine((v) => v.start !== v.end, { error: "Giờ kết thúc phải khác giờ bắt đầu.", path: ["end"] });
export type TemplateInput = z.infer<typeof templateSchema>;

const weight = z.number({ error: "Trọng số phải là số." }).min(0, { error: "Trọng số không được âm." }).max(100);
const optional = (min: number, max: number, label: string) =>
  z.number({ error: `${label} phải là số.` }).min(min, { error: `${label} phải từ ${min}.` }).max(max, { error: `${label} tối đa ${max}.` }).nullable();

const limitSchema = z
  .object({
    id,
    name: z.string().trim().min(3, { error: "Tên giới hạn cần ít nhất 3 ký tự." }).max(60, { error: "Tên giới hạn tối đa 60 ký tự." }),
    basis: z.enum(["LEGAL", "CONTRACT"]),
    contractTypes: z.array(z.enum(["FULL_TIME", "PART_TIME", "PROBATION", "SEASONAL"])).max(4),
    employeeIds: z.array(id).max(500),
    maxHoursPerDay: optional(1, 24, "Giờ tối đa mỗi ngày"),
    maxHoursPerWeek: optional(1, 168, "Giờ tối đa mỗi tuần"),
    minRestHours: optional(1, 24, "Giờ nghỉ giữa hai ngày làm"),
    minDaysOffPerWeek: optional(1, 6, "Ngày nghỉ mỗi tuần"),
  })
  .refine((l) => l.contractTypes.length + l.employeeIds.length > 0, { error: "Mỗi giới hạn phải chọn loại hợp đồng hoặc nhân viên áp dụng." })
  .refine((l) => [l.maxHoursPerDay, l.maxHoursPerWeek, l.minRestHours, l.minDaysOffPerWeek].some((v) => v !== null), { error: "Mỗi giới hạn cần ít nhất một con số." });

export const rulesSchema = z.object({
  weights: z
    .object({ skill: weight, availability: weight, balance: weight, cost: weight, continuity: weight, preference: weight })
    .refine((w) => Math.abs(Object.values(w).reduce((a, b) => a + b, 0) - 100) < 0.001, { error: "Tổng các trọng số phải bằng 100%." }),
  limits: z.array(limitSchema).max(50, { error: "Tối đa 50 giới hạn riêng." }),
  hoursGapPercent: z.number({ error: "Mức chênh lệch phải là số." }).min(10, { error: "Mức chênh lệch giờ làm phải từ 10%." }).max(200, { error: "Mức chênh lệch giờ làm tối đa 200%." }),
  monthlyHours: z.number({ error: "Số giờ phải là số." }).min(1, { error: "Giờ quy đổi phải từ 1." }).max(400),
  weeklyBudget: z.record(z.string(), z.number({ error: "Ngân sách phải là số." }).int().min(0, { error: "Ngân sách không được âm." }).max(10_000_000_000)),
  budgetWarnPercent: z.number({ error: "Tỷ lệ phải là số." }).min(1).max(100, { error: "Tỷ lệ cảnh báo tối đa 100%." }),
  reminders: z
    .object({
      enabled: z.boolean(),
      openWeekday: weekday, openTime: time,
      deadlineWeekday: weekday, deadlineTime: time,
      lastCallHours: z.number({ error: "Số giờ phải là số." }).min(0).max(48, { error: "Nhắc gấp tối đa trước 48 giờ." }),
      managerDeadlineWeekday: weekday, managerDeadlineTime: time,
    })
    .refine((r) => `${r.openWeekday}${r.openTime}` < `${r.deadlineWeekday}${r.deadlineTime}`, { error: "Hạn khai báo phải sau giờ bắt đầu nhắc." })
    .refine((r) => `${r.deadlineWeekday}${r.deadlineTime}` <= `${r.managerDeadlineWeekday}${r.managerDeadlineTime}`, { error: "Hạn gửi lịch của quản lý phải sau hạn khai báo của nhân viên." }),
});
