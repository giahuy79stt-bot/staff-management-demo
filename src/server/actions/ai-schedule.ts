"use server";
/** Thao tác Lịch từ ảnh từ giao diện. Tải ảnh và phân tích đi qua /api/lich-ai/phan-tich (cần gửi ảnh lớn). */
import { z } from "zod";
import { importDraftSchema, type DraftIssue } from "@/domain/ai-schedule/types";
import * as imports from "@/server/services/ai-schedule/imports";
import { read, run, type ActionResult } from "./run";

const idSchema = z.object({ id: z.string().min(1).max(80) });
const draftInput = idSchema.extend({ revision: z.number().int().min(0), draft: importDraftSchema });

export const checkImportAction = async (input: unknown): Promise<ActionResult<DraftIssue[]>> => read(draftInput, input, (u, d) => imports.checkDraft(u, d.draft));
export const saveImportAction = async (input: unknown) => run(draftInput, input, async (u, d) => (await imports.saveDraft(u, d.id, d.revision, d.draft), "Đã lưu bản nháp."));
export const confirmImportAction = async (input: unknown) =>
  run(draftInput, input, async (u, d) => {
    const r = await imports.confirmImport(u, d.id, d.revision, d.draft);
    return `Đã tạo ${r.assignments} lượt làm việc trong ${r.workShifts} ca ở trạng thái Nháp. Lịch chưa được công bố.`;
  });
export const discardImportAction = async (input: unknown) => run(idSchema, input, async (u, d) => (await imports.discardImport(u, d.id), "Đã bỏ lần nhập này."));
export const purgeImagesAction = async (input: unknown) => run(idSchema, input, async (u, d) => (await imports.purgeImages(u, d.id), "Đã xóa ảnh gốc."));
