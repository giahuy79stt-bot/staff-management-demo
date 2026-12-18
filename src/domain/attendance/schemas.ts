import { z } from "zod";

const id = z.string().min(1).max(200);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Giờ chưa hợp lệ." });
const minutes = (name: string, min: number, max: number) => z.number({ error: `${name} phải là số.` }).int({ error: `${name} phải là số nguyên.` }).min(min, { error: `${name} từ ${min} đến ${max}.` }).max(max, { error: `${name} từ ${min} đến ${max}.` });

export const storeIdSchema = z.object({ storeId: id });
export const tokenSchema = z.object({ token: z.string().min(1).max(300) });
export const scanSchema = z.object({ ticket: z.string().min(1).max(500), kind: z.enum(["CHECK_IN", "CHECK_OUT"]), key: id.nullable() });
export type ScanInput = z.infer<typeof scanSchema>;

export const adjustSchema = z
  .object({ key: id, absent: z.boolean(), start: time, end: time.or(z.literal("")), reason: z.string().trim().min(3, { error: "Hãy ghi lý do điều chỉnh." }).max(200, { error: "Lý do tối đa 200 ký tự." }) })
  .refine((v) => v.absent || v.start !== v.end, { error: "Giờ ra phải khác giờ vào.", path: ["end"] });
export type AdjustInput = z.infer<typeof adjustSchema>;

export const settingsSchema = z.object({ storeId: id, qrSeconds: minutes("Thời gian đổi mã", 15, 300), earlyOpenMinutes: minutes("Số phút vào sớm", 0, 360), graceMinutes: minutes("Số phút châm chước", 0, 60) });
