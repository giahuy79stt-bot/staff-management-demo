"use server";
/** Quản lý tài khoản và nhập nhân viên từ Excel. Mã kích hoạt chỉ trả về đúng một lần cho người cấp. */
import { accountIdSchema, bulkAccountSchema, createAccountSchema, lockSchema, renameSchema } from "@/domain/accounts";
import { createAccount, createAccounts, issueCode, renameAccount, setLocked } from "@/server/services/accounts";
import { importEmployees, MAX_FILE, readImport } from "@/server/services/employee-import";
import { SchedulingError } from "@/server/services/scheduling/core";
import { z } from "zod";
import { read, run } from "./run";

export const createAccountAction = async (input: unknown) => read(createAccountSchema, input, createAccount);
export const createAccountsAction = async (input: unknown) => read(bulkAccountSchema, input, (u, d) => createAccounts(u, d.employeeIds, d.by));
export const issueCodeAction = async (input: unknown) => read(accountIdSchema, input, (u, d) => issueCode(u, d.accountId));
export const lockAccountAction = async (input: unknown) => run(lockSchema, input, async (u, d) => `Đã ${d.locked ? "khóa" : "mở khóa"} tài khoản ${await setLocked(u, d.accountId, d.locked)}.`);
export const renameAccountAction = async (input: unknown) => run(renameSchema, input, async (u, d) => (await renameAccount(u, d.accountId, d.username), "Đã đổi tên đăng nhập."));

async function bytes(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) throw new SchedulingError("Hãy chọn file Excel.");
  if (file.size > MAX_FILE) throw new SchedulingError("File quá lớn. Hãy chỉ giữ danh sách nhân viên, không kèm hình ảnh.");
  return Buffer.from(await file.arrayBuffer());
}
export const readImportAction = async (form: FormData) => read(z.null(), null, async (u) => (await readImport(u, await bytes(form))).map(({ input, ...r }) => ({ ...r, ok: !!input })));
export const importEmployeesAction = async (form: FormData) =>
  read(z.enum(["none", "code", "phone"]), form.get("accounts"), async (u, accounts) => importEmployees(u, await bytes(form), accounts));
