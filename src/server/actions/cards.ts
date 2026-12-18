"use server";
import { revalidatePath } from "next/cache";
import {
  cardSaveSchema,
  fieldErrors,
  rankProposalSchema,
  rankReviewSchema,
  statProfileSchema,
  templateSchema,
} from "@/domain/schemas";
import { PermissionError } from "@/domain/permissions";
import { repo } from "@/server/repositories";
import { requireUser } from "@/server/auth/session";
import {
  proposeRank,
  removeStatProfile,
  reviewRank,
  saveCard,
  saveStatProfile,
  saveTemplate,
  ValidationError,
} from "@/server/services/cards";
import type { FormState } from "./employees";

function fail(e: unknown, fallback: string): FormState {
  if (e instanceof PermissionError || e instanceof ValidationError) return { ok: false, message: e.message };
  console.error(e);
  return { ok: false, message: fallback };
}

function refresh(employeeId?: string) {
  revalidatePath("/the-nhan-vien");
  revalidatePath("/card-studio");
  if (employeeId) {
    revalidatePath(`/the-nhan-vien/${employeeId}`);
    revalidatePath(`/nhan-vien/${employeeId}`);
  }
}

/** Lưu thẻ: cấu hình gửi lên dạng JSON trong trường "config". */
export async function saveCardAction(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  let config: unknown;
  try {
    config = JSON.parse(String(formData.get("config") ?? ""));
  } catch {
    return { ok: false, message: "Dữ liệu thẻ không hợp lệ." };
  }
  const parsed = cardSaveSchema.safeParse({ employeeId: formData.get("employeeId") ?? "", note: formData.get("note") ?? "", config });
  if (!parsed.success) return { ok: false, message: "Vui lòng kiểm tra lại thông tin thẻ.", errors: fieldErrors(parsed.error) };
  try {
    const saved = await repo.atomic(() => saveCard(user, parsed.data));
    refresh(parsed.data.employeeId);
    return { ok: true, message: `Đã lưu thẻ vào hồ sơ – phiên bản ${saved.version}.`, ts: Date.now() };
  } catch (e) {
    return fail(e, "Không lưu được thẻ, vui lòng thử lại.");
  }
}

export async function proposeRankAction(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = rankProposalSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: "Dữ liệu chưa hợp lệ.", errors: fieldErrors(parsed.error) };
  try {
    const created = await repo.atomic(() => proposeRank(user, parsed.data));
    refresh(parsed.data.employeeId);
    return {
      ok: true,
      ts: Date.now(),
      message: created.status === "APPROVED" ? "Đã cập nhật hạng (bạn có quyền duyệt)." : "Đã gửi đề xuất. Hạng sẽ đổi khi được duyệt.",
    };
  } catch (e) {
    return fail(e, "Không gửi được đề xuất, vui lòng thử lại.");
  }
}

export async function reviewRankAction(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = rankReviewSchema.safeParse({
    changeId: formData.get("changeId") ?? "",
    decision: formData.get("decision") ?? "",
    reviewNote: formData.get("reviewNote") ?? "",
  });
  if (!parsed.success) return { ok: false, message: "Dữ liệu chưa hợp lệ.", errors: fieldErrors(parsed.error) };
  try {
    const updated = await repo.atomic(() => reviewRank(user, parsed.data));
    refresh(updated.employeeId);
    return { ok: true, ts: Date.now(), message: updated.status === "APPROVED" ? "Đã duyệt thay đổi hạng." : "Đã từ chối đề xuất." };
  } catch (e) {
    return fail(e, "Không xử lý được đề xuất, vui lòng thử lại.");
  }
}

export async function saveTemplateAction(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = templateSchema.safeParse({
    id: String(formData.get("id") ?? "") || undefined,
    name: formData.get("name") ?? "",
    description: formData.get("description") ?? "",
    style: formData.get("style") ?? "",
    pattern: formData.get("pattern") ?? "",
    active: formData.get("active") === "on",
  });
  if (!parsed.success) return { ok: false, message: "Dữ liệu chưa hợp lệ.", errors: fieldErrors(parsed.error) };
  try {
    await repo.atomic(() => saveTemplate(user, parsed.data));
    refresh();
    return { ok: true, ts: Date.now(), message: parsed.data.id ? "Đã lưu mẫu thẻ." : "Đã thêm mẫu thẻ." };
  } catch (e) {
    return fail(e, "Không lưu được mẫu thẻ.");
  }
}

export async function saveStatProfileAction(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = statProfileSchema.safeParse({
    storeId: formData.get("storeId") ?? "",
    positionId: String(formData.get("positionId") ?? "") || undefined,
    statIds: formData.getAll("statIds").map(String),
  });
  if (!parsed.success) return { ok: false, message: "Dữ liệu chưa hợp lệ.", errors: fieldErrors(parsed.error) };
  try {
    await repo.atomic(() => saveStatProfile(user, parsed.data));
    refresh();
    return { ok: true, ts: Date.now(), message: "Đã lưu bộ chỉ số." };
  } catch (e) {
    return fail(e, "Không lưu được bộ chỉ số.");
  }
}

export async function removeStatProfileAction(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!id) return { ok: false, message: "Thiếu bộ chỉ số." };
  try {
    await repo.atomic(() => removeStatProfile(user, id));
    refresh();
    return { ok: true, ts: Date.now(), message: "Đã bỏ bộ chỉ số riêng – vị trí này dùng lại bộ mặc định của cửa hàng." };
  } catch (e) {
    return fail(e, "Không xóa được bộ chỉ số.");
  }
}
