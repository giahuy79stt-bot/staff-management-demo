"use server";
import { revalidatePath } from "next/cache";
import { accountUpdateSchema } from "@/domain/schemas";
import { PermissionError } from "@/domain/permissions";
import { repo } from "@/server/repositories";
import { requireUser } from "@/server/auth/session";
import { updateAccount } from "@/server/services/access";
import type { FormState } from "./employees";

export async function updateAccountAction(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = accountUpdateSchema.safeParse({
    userId: formData.get("userId"),
    role: formData.get("role"),
    storeIds: formData.getAll("storeIds").map(String),
    active: formData.get("active") === "on",
    canApproveRanks: formData.get("canApproveRanks") === "on",
    simpleMode: formData.get("simpleMode") === "on",
  });
  if (!parsed.success) return { ok: false, message: "Dữ liệu chưa hợp lệ." };
  try {
    await repo.atomic(() => updateAccount(user, parsed.data));
  } catch (e) {
    if (e instanceof PermissionError) return { ok: false, message: e.message };
    console.error(e);
    return { ok: false, message: "Không lưu được, vui lòng thử lại." };
  }
  revalidatePath("/phan-quyen");
  return { ok: true, message: "Đã lưu phân quyền." };
}
