"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { employeeInputSchema, fieldErrors } from "@/domain/schemas";
import { can, PermissionError } from "@/domain/permissions";
import type { UserAccount } from "@/domain/types";
import { repo } from "@/server/repositories";
import { requireUser } from "@/server/auth/session";
import { createEmployee, updateEmployee } from "@/server/services/employees";

export type FormState = {
  ok: boolean;
  message?: string;
  errors?: Record<string, string>;
  /** Giá trị vừa nhập – để form giữ nguyên dữ liệu khi có lỗi. */
  values?: Record<string, string | string[]>;
  /** Mốc thời gian lần gửi – dùng làm key để form hiển thị lại giá trị vừa nhập. */
  ts?: number;
};

function submitted(formData: FormData): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const k of new Set(formData.keys())) {
    if (k === "avatarDataUrl" || k.startsWith("$")) continue;
    const all = formData.getAll(k).map(String);
    out[k] = k === "crossStoreIds" || k === "positionIds" ? all : all[0];
  }
  out.crossStoreIds ??= [];
  out.positionIds ??= [];
  return out;
}

function parse(user: UserAccount, formData: FormData) {
  const salary = formData.get("contractSalary");
  const notes = formData.get("internalNotes");
  const avatar = formData.get("avatarDataUrl");
  return employeeInputSchema.safeParse({
    fullName: formData.get("fullName"),
    avatarDataUrl: avatar === null ? undefined : String(avatar),
    birthDate: formData.get("birthDate"),
    gender: formData.get("gender"),
    phone: formData.get("phone"),
    email: formData.get("email") ?? "",
    address: formData.get("address") ?? "",
    startDate: formData.get("startDate"),
    primaryStoreId: formData.get("primaryStoreId") ?? "",
    crossStoreIds: formData.getAll("crossStoreIds").map(String),
    jobTitle: formData.get("jobTitle"),
    positionIds: formData.getAll("positionIds").map(String),
    directManagerId: String(formData.get("directManagerId") ?? "") || undefined,
    contractType: formData.get("contractType"),
    // Form của người không được sửa lương không có ô này; có gửi lên thì dịch vụ sẽ từ chối.
    payType: formData.get("payType") ?? (can(user, "employee.editSalary") ? null : undefined),
    contractSalary: salary === null || salary === "" ? undefined : salary,
    status: formData.get("status"),
    preferredShifts: formData.get("preferredShifts") ?? "",
    internalNotes: notes === null ? undefined : String(notes),
  });
}

function failure(e: unknown, formData: FormData): FormState {
  const keep = { values: submitted(formData), ts: Date.now() };
  if (e instanceof PermissionError) return { ok: false, message: e.message, ...keep };
  console.error(e);
  return { ok: false, message: "Có lỗi xảy ra, vui lòng thử lại.", ...keep };
}

export async function createEmployeeAction(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = parse(user, formData);
  if (!parsed.success) return { ok: false, message: "Vui lòng kiểm tra lại các ô được đánh dấu.", errors: fieldErrors(parsed.error), values: submitted(formData), ts: Date.now() };
  let id: string;
  try {
    id = (await repo.atomic(() => createEmployee(user, parsed.data))).id;
  } catch (e) {
    return failure(e, formData);
  }
  revalidatePath("/nhan-vien");
  redirect(`/nhan-vien/${id}?moi=1`);
}

export async function updateEmployeeAction(id: string, _: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = parse(user, formData);
  if (!parsed.success) return { ok: false, message: "Vui lòng kiểm tra lại các ô được đánh dấu.", errors: fieldErrors(parsed.error), values: submitted(formData), ts: Date.now() };
  try {
    await repo.atomic(() => updateEmployee(user, id, parsed.data));
  } catch (e) {
    return failure(e, formData);
  }
  revalidatePath("/nhan-vien");
  revalidatePath(`/nhan-vien/${id}`);
  redirect(`/nhan-vien/${id}?da-luu=1`);
}
