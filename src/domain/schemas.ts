/** Kiểm tra dữ liệu đầu vào (validation) – dùng chung cho form và máy chủ. */
import { z } from "zod";

const date = z
  .string({ error: "Vui lòng nhập ngày." })
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Ngày không hợp lệ." });

const employeeFields = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, { error: "Họ tên phải có ít nhất 2 ký tự." })
    .max(80, { error: "Họ tên tối đa 80 ký tự." }),
  avatarDataUrl: z
    .string()
    .max(300_000, { error: "Ảnh đại diện quá lớn (tối đa khoảng 200KB)." })
    .refine((v) => v === "" || v.startsWith("data:image/"), { error: "Ảnh không hợp lệ." })
    .optional(),
  birthDate: date,
  gender: z.enum(["MALE", "FEMALE", "OTHER"], { error: "Vui lòng chọn giới tính." }),
  phone: z
    .string()
    .trim()
    .regex(/^0\d{9,10}$/, { error: "Số điện thoại gồm 10–11 số, bắt đầu bằng 0." }),
  email: z.union([z.literal(""), z.email({ error: "Email không hợp lệ." })]),
  address: z.string().trim().max(200, { error: "Địa chỉ tối đa 200 ký tự." }),
  startDate: date,
  primaryStoreId: z.string().min(1, { error: "Vui lòng chọn cửa hàng chính." }),
  crossStoreIds: z.array(z.string()),
  jobTitle: z.string().trim().min(2, { error: "Vui lòng nhập chức vụ." }).max(60),
  positionIds: z.array(z.string()).min(1, { error: "Chọn ít nhất một vị trí công việc." }),
  directManagerId: z.string().optional(),
  contractType: z.enum(["FULL_TIME", "PART_TIME", "PROBATION", "SEASONAL"], {
    error: "Vui lòng chọn loại hợp đồng.",
  }),
  /** Bỏ trống = người gửi không có quyền sửa lương (xem services/employees.ts). */
  payType: z.enum(["HOURLY", "MONTHLY", "MIXED"], { error: "Vui lòng chọn hình thức trả lương." }).optional(),
  contractSalary: z.coerce
    .number({ error: "Mức lương phải là số." })
    .int({ error: "Mức lương phải là số nguyên." })
    .min(0, { error: "Mức lương không được âm." })
    .max(1_000_000_000, { error: "Mức lương quá lớn." })
    .optional(),
  status: z.enum(["PROBATION", "ACTIVE", "ON_LEAVE", "RESIGNED"], { error: "Vui lòng chọn trạng thái." }),
  preferredShifts: z.string().trim().max(200),
  internalNotes: z.string().trim().max(1000).optional(),
});

export const employeeInputSchema = employeeFields
  .refine((v) => v.startDate >= v.birthDate, {
    error: "Ngày bắt đầu làm phải sau ngày sinh.",
    path: ["startDate"],
  })
  .transform((v) => ({
    ...v,
    crossStoreIds: v.crossStoreIds.filter((id) => id !== v.primaryStoreId),
  }));

export type EmployeeInput = z.infer<typeof employeeInputSchema>;

/** Biểu mẫu ngắn của giao diện đơn giản. */
export const quickEmployeeSchema = z.object({
  id: z.string().optional(),
  ...employeeFields.pick({ fullName: true, phone: true, birthDate: true, gender: true, primaryStoreId: true, crossStoreIds: true, positionIds: true, contractType: true, payType: true, contractSalary: true }).shape,
  /** Người này đã biết làm các vị trí được chọn. */
  trained: z.boolean(),
});
export type QuickEmployeeInput = z.infer<typeof quickEmployeeSchema>;

export const assessmentInputSchema = z.object({
  employeeId: z.string().min(1),
  skillId: z.string().min(1, { error: "Vui lòng chọn kỹ năng." }),
  storeId: z.string().min(1, { error: "Vui lòng chọn cửa hàng." }),
  level: z.coerce.number().int().min(1, { error: "Hạng phải từ D đến S." }).max(5, { error: "Hạng phải từ D đến S." }),
  note: z.string().trim().max(300, { error: "Ghi chú tối đa 300 ký tự." }),
});

export type AssessmentInput = z.infer<typeof assessmentInputSchema>;

export const accountUpdateSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(["OWNER", "MANAGER", "EMPLOYEE"]),
  storeIds: z.array(z.string()),
  active: z.boolean(),
  canApproveRanks: z.boolean().default(false),
  simpleMode: z.boolean().default(false),
});

/* ----- Employee Card Studio ----- */

export const MAX_CARD_AVATAR_CHARS = 450_000; // ~330KB ảnh JPEG sau khi nén ở trình duyệt

export const cardConfigSchema = z.object({
  templateId: z.string().min(1, { error: "Vui lòng chọn mẫu thẻ." }),
  colorTheme: z.enum(["AUTO", "D", "C", "B", "A", "S"], { error: "Màu thẻ không hợp lệ." }),
  avatarDataUrl: z
    .string()
    .max(MAX_CARD_AVATAR_CHARS, { error: "Ảnh quá lớn, vui lòng chọn ảnh khác." })
    .refine((v) => v === "" || /^data:image\/(png|jpeg|webp);base64,/.test(v), { error: "Ảnh phải là PNG, JPG hoặc WEBP." })
    .optional(),
  displayName: z
    .string()
    .trim()
    .min(2, { error: "Tên trên thẻ cần ít nhất 2 ký tự." })
    .max(24, { error: "Tên trên thẻ tối đa 24 ký tự." }),
  tagline: z.string().trim().max(40, { error: "Khẩu hiệu tối đa 40 ký tự." }),
  showStore: z.boolean(),
  showJobTitle: z.boolean(),
  showXp: z.boolean(),
  showLevel: z.boolean(),
  showBadges: z.boolean(),
  badgeIds: z.array(z.string()).max(3, { error: "Chọn tối đa 3 huy hiệu." }),
});

export const cardSaveSchema = z.object({
  employeeId: z.string().min(1, { error: "Vui lòng chọn nhân viên." }),
  note: z.string().trim().max(120, { error: "Ghi chú phiên bản tối đa 120 ký tự." }),
  config: cardConfigSchema,
});
export type CardSaveInput = z.infer<typeof cardSaveSchema>;

export const rankProposalSchema = z.object({
  employeeId: z.string().min(1),
  target: z.string().min(1, { error: "Vui lòng chọn mục xếp hạng." }),
  toLevel: z.coerce.number().int().min(1, { error: "Hạng không hợp lệ." }).max(5, { error: "Hạng không hợp lệ." }),
  note: z.string().trim().min(3, { error: "Vui lòng ghi lý do (ít nhất 3 ký tự)." }).max(300, { error: "Lý do tối đa 300 ký tự." }),
});
export type RankProposalInput = z.infer<typeof rankProposalSchema>;

export const rankReviewSchema = z.object({
  changeId: z.string().min(1),
  decision: z.enum(["APPROVED", "REJECTED"], { error: "Quyết định không hợp lệ." }),
  reviewNote: z.string().trim().max(300, { error: "Ghi chú tối đa 300 ký tự." }),
});
export type RankReviewInput = z.infer<typeof rankReviewSchema>;

export const templateSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, { error: "Tên mẫu cần ít nhất 2 ký tự." }).max(40, { error: "Tên mẫu tối đa 40 ký tự." }),
  description: z.string().trim().max(120, { error: "Mô tả tối đa 120 ký tự." }),
  style: z.enum(["prism", "aurora", "carbon"], { error: "Kiểu thẻ không hợp lệ." }),
  pattern: z.enum(["holo", "hex", "lines", "none"], { error: "Họa tiết không hợp lệ." }),
  active: z.boolean(),
});
export type TemplateInput = z.infer<typeof templateSchema>;

export const statProfileSchema = z.object({
  storeId: z.string().min(1, { error: "Vui lòng chọn cửa hàng." }),
  positionId: z.string().optional(),
  statIds: z
    .array(z.string())
    .min(3, { error: "Chọn ít nhất 3 chỉ số." })
    .max(6, { error: "Chọn tối đa 6 chỉ số." }),
});
export type StatProfileInput = z.infer<typeof statProfileSchema>;

/** Gom lỗi zod thành { tênTrường: "thông báo" } để hiển thị dưới từng ô nhập. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
