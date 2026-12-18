"use server";
import { revalidatePath } from "next/cache";
import { assessmentInputSchema, fieldErrors } from "@/domain/schemas";
import { PermissionError } from "@/domain/permissions";
import { repo } from "@/server/repositories";
import { requireUser } from "@/server/auth/session";
import { addAssessment } from "@/server/services/skills";
import type { FormState } from "./employees";

export async function addAssessmentAction(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = assessmentInputSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: "Dữ liệu chưa hợp lệ.", errors: fieldErrors(parsed.error) };
  try {
    await repo.atomic(() => addAssessment(user, parsed.data));
  } catch (e) {
    if (e instanceof PermissionError) return { ok: false, message: e.message };
    console.error(e);
    return { ok: false, message: "Không lưu được đánh giá, vui lòng thử lại." };
  }
  revalidatePath("/skill-matrix");
  return { ok: true, message: "Đã lưu đánh giá kỹ năng." };
}
