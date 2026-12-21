/**
 * LỊCH TỪ ẢNH (AI Schedule Assistant) – kiểu dữ liệu.
 *
 * Luồng: ảnh → AI chép lại chữ (AiReading, không đoán) → bản nháp có thể sửa (ImportDraft)
 * → quản lý kiểm tra → ghi vào lịch hiện có dưới dạng ca NHÁP. Không bao giờ tự công bố.
 */
import { z } from "zod";

/* ---------------- Kết quả AI trả về (đầu ra có cấu trúc) ---------------- */

export const aiShiftSchema = z.object({
  /** Giờ bắt đầu dạng "HH:mm" nếu đọc rõ, ngược lại null. */
  start_at: z.string().nullable(),
  /** Giờ kết thúc dạng "HH:mm" nếu đọc rõ, ngược lại null (ví dụ ảnh chỉ ghi "từ 10h"). */
  end_at: z.string().nullable(),
  /** Đúng chữ trên ảnh, ví dụ "10h-13h". */
  raw_text: z.string(),
});

export const aiAssignmentSchema = z.object({
  /** Tên đúng như trên ảnh, không sửa chính tả, không ghép với ai. */
  employee_name: z.string(),
  /** Kỹ năng / vị trí đúng như trên ảnh ("Bếp", "PV"…), null nếu ảnh không ghi. */
  skill: z.string().nullable(),
  shifts: z.array(aiShiftSchema),
  /** Mức chắc chắn 0–1 của cả dòng. */
  confidence: z.number(),
  needs_review: z.boolean(),
  /** Lý do cần xác nhận, tiếng Việt. */
  review_reasons: z.array(z.string()),
  /** Đúng nguyên dòng chữ trên ảnh. */
  raw_text: z.string(),
  /** Vị trí trên ảnh để người duyệt tìm lại, ví dụ "dòng 3, cột trái". */
  location: z.string(),
});

export const aiGroupSchema = z.object({
  /** Ảnh số mấy (bắt đầu từ 1). */
  image: z.number(),
  /** "YYYY-MM-DD" nếu đọc được ngày và tháng, ngược lại null. */
  work_date: z.string().nullable(),
  /** Chữ ngày như trên ảnh, ví dụ "T4 23/12". */
  date_text: z.string(),
  /** Một trong các tên cửa hàng được cung cấp, chỉ khi ảnh ghi rõ; ngược lại null. */
  store_name: z.string().nullable(),
  /** Chữ tên cửa hàng như trên ảnh, rỗng nếu không có. */
  store_text: z.string(),
  assignments: z.array(aiAssignmentSchema),
});

export const aiReadingSchema = z.object({
  groups: z.array(aiGroupSchema),
  /** Phần chữ có trên ảnh nhưng không đọc được hoặc không hiểu được. */
  unreadable: z.array(z.object({ image: z.number(), location: z.string(), raw_text: z.string() })),
  image_quality: z.array(z.object({ image: z.number(), quality: z.enum(["good", "fair", "poor"]), note: z.string() })),
});

export type AiShift = z.infer<typeof aiShiftSchema>;
export type AiAssignment = z.infer<typeof aiAssignmentSchema>;
export type AiGroup = z.infer<typeof aiGroupSchema>;
export type AiReading = z.infer<typeof aiReadingSchema>;

/* ---------------- Bản nháp do quản lý kiểm tra ---------------- */

export type MatchStatus = "code" | "exact" | "short" | "initials" | "fuzzy" | "ambiguous" | "none" | "manual";

export const draftShiftSchema = z.object({
  id: z.string().min(1).max(40),
  /** "HH:mm" hoặc rỗng khi chưa đọc được. */
  start: z.string().max(5),
  end: z.string().max(5),
  raw: z.string().max(200).default(""),
});

export const draftRowSchema = z.object({
  id: z.string().min(1).max(40),
  /** Tên AI đọc được (giữ nguyên để đối chiếu). */
  nameText: z.string().max(120),
  employeeId: z.string().max(60).optional(),
  match: z.enum(["code", "exact", "short", "initials", "fuzzy", "ambiguous", "none", "manual"]),
  /** Những người có thể là người này – để quản lý chọn nhanh. */
  candidateIds: z.array(z.string().max(60)).max(20).default([]),
  skillText: z.string().max(120).default(""),
  positionId: z.string().max(60).optional(),
  shifts: z.array(draftShiftSchema).max(6),
  confidence: z.number().min(0).max(1),
  needsReview: z.boolean(),
  /** Quản lý đã xem dòng cần xác nhận. */
  reviewed: z.boolean().default(false),
  notes: z.array(z.string().max(300)).max(20).default([]),
  rawText: z.string().max(500).default(""),
  location: z.string().max(200).default(""),
});

export const draftDaySchema = z.object({
  id: z.string().min(1).max(40),
  /** "YYYY-MM-DD" hoặc rỗng nếu chưa xác định. */
  date: z.string().max(10),
  dateText: z.string().max(120).default(""),
  storeId: z.string().max(60).optional(),
  storeText: z.string().max(120).default(""),
  /** Ảnh số mấy (bắt đầu từ 1), 0 = quản lý tự thêm. */
  image: z.number().int().min(0).max(20),
  rows: z.array(draftRowSchema).max(80),
});

export const importDraftSchema = z.object({
  days: z.array(draftDaySchema).max(40),
  unreadable: z.array(z.object({ image: z.number(), location: z.string().max(200), raw_text: z.string().max(500) })).max(100).default([]),
  quality: z.array(z.object({ image: z.number(), quality: z.enum(["good", "fair", "poor"]), note: z.string().max(300) })).max(20).default([]),
});

export type DraftShift = z.infer<typeof draftShiftSchema>;
export type DraftRow = z.infer<typeof draftRowSchema>;
export type DraftDay = z.infer<typeof draftDaySchema>;
export type ImportDraft = z.infer<typeof importDraftSchema>;

/* ---------------- Lần nhập lịch (lưu trong database) ---------------- */

export type ImportStatus = "ANALYZING" | "FAILED" | "NEEDS_REVIEW" | "CONFIRMED" | "DISCARDED";

export interface ScheduleImport {
  id: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  status: ImportStatus;
  /** Mô hình AI đã dùng và thời gian phân tích. */
  model: string;
  analyzedAt?: string;
  durationMs?: number;
  /** Kết quả đọc gốc (AI, hoặc bộ đọc chữ – khi đó kèm nguyên văn chữ đã dán). */
  aiResult?: AiReading & { text?: string };
  error?: string;
  draft: ImportDraft;
  /** Tăng mỗi lần lưu bản nháp; chống hai người ghi đè nhau. */
  revision: number;
  confirmedBy?: string;
  confirmedAt?: string;
  /** Ca làm và phân công đã tạo khi xác nhận. */
  workShiftIds: string[];
  assignmentIds: string[];
  /** Ảnh gốc bị xóa sau thời điểm này. */
  imagesExpireAt: string;
  imagesPurgedAt?: string;
}

export interface ImportImage {
  id: string;
  importId: string;
  /** Thứ tự ảnh, bắt đầu từ 1. */
  position: number;
  name: string;
  mimeType: string;
  size: number;
  sha256: string;
  createdAt: string;
  /** Nội dung ảnh (base64). Trống sau khi đã xóa theo chính sách lưu trữ. */
  data?: string;
  purgedAt?: string;
}

/** Vấn đề tìm thấy khi kiểm tra bản nháp. `error` chặn tạo lịch, `warning` chỉ nhắc. */
export interface DraftIssue {
  level: "error" | "warning";
  dayId?: string;
  rowId?: string;
  shiftId?: string;
  message: string;
}

export const IMPORT_STATUS_LABEL: Record<ImportStatus, string> = {
  ANALYZING: "Đang phân tích",
  FAILED: "Phân tích lỗi",
  NEEDS_REVIEW: "Chờ kiểm tra",
  CONFIRMED: "Đã tạo lịch nháp",
  DISCARDED: "Đã bỏ",
};

export const MATCH_LABEL: Record<MatchStatus, string> = {
  code: "Khớp mã nhân viên",
  exact: "Khớp đúng họ tên",
  short: "Khớp theo tên gọi",
  initials: "Khớp tên viết tắt",
  fuzzy: "Gần giống – cần xác nhận",
  ambiguous: "Nhiều người trùng – cần chọn",
  none: "Không tìm thấy – cần chọn",
  manual: "Quản lý đã chọn",
};

/** Dòng có độ tin cậy dưới mức này luôn phải được quản lý xác nhận. */
export const REVIEW_CONFIDENCE = 0.8;
