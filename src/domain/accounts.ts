/** TÀI KHOẢN – quy tắc tên đăng nhập, mật khẩu, trạng thái và phạm vi quản lý. */
import { z } from "zod";
import type { Employee, UserAccount } from "./types";

export type AccountStatus = "PENDING" | "ACTIVE" | "LOCKED";
export const ACCOUNT_STATUS: Record<AccountStatus, { label: string; tone: "gold" | "xp" | "danger" }> = {
  PENDING: { label: "Chờ kích hoạt", tone: "gold" },
  ACTIVE: { label: "Đang hoạt động", tone: "xp" },
  LOCKED: { label: "Đã khóa", tone: "danger" },
};
export const accountStatus = (u: Pick<UserAccount, "active" | "activated">): AccountStatus => (!u.active ? "LOCKED" : u.activated ? "ACTIVE" : "PENDING");

/** Chủ quản lý mọi tài khoản. Quản lý chỉ tài khoản NHÂN VIÊN có cửa hàng chính được giao. Không ai tự khóa hay tự cấp mã cho mình. */
export function canManageAccount(user: UserAccount, target: Pick<UserAccount, "id" | "role">, employee: Pick<Employee, "primaryStoreId"> | undefined) {
  if (user.id === target.id) return false;
  if (user.role === "OWNER") return true;
  return user.role === "MANAGER" && target.role === "EMPLOYEE" && !!employee && user.storeIds.includes(employee.primaryStoreId);
}

/** Không phân biệt hoa thường; bỏ khoảng trắng để số điện thoại gõ cách vẫn đúng. */
export const normalizeUsername = (v: string) => v.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
export const normalizePassword = (v: string) => v.normalize("NFKC");
/** Mã cấp một lần: bỏ gạch nối, khoảng trắng, không phân biệt hoa thường. */
export const normalizeCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "");

const COMMON = ["12345678", "123456789", "1234567890", "password", "matkhau123", "11111111", "00000000", "88888888", "qwertyui", "iloveyou", "abc12345", "abcd1234", "87654321", "12341234"];
export const MIN_PASSWORD = 8;
/** Trả về lý do mật khẩu chưa đạt, hoặc null. */
export function passwordProblem(password: string, username: string): string | null {
  const p = normalizePassword(password);
  if (p.length < MIN_PASSWORD) return `Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự.`;
  if (p.length > 128) return "Mật khẩu tối đa 128 ký tự.";
  if (username && p.toLowerCase().includes(username)) return "Mật khẩu không được chứa tên đăng nhập.";
  if (COMMON.includes(p.toLowerCase()) || new Set(p).size < 4) return "Mật khẩu này quá dễ đoán, hãy chọn mật khẩu khác.";
  return null;
}

const username = z.string().transform(normalizeUsername).pipe(z.string().regex(/^[a-z0-9][a-z0-9._-]{2,29}$/, { error: "Tên đăng nhập gồm 3–30 ký tự: chữ không dấu, số, dấu chấm, gạch." }));
const id = z.string().min(1).max(100);
const secret = z.string().min(1, { error: "Vui lòng nhập mật khẩu." }).max(200, { error: "Mật khẩu quá dài." });
const role = z.enum(["OWNER", "MANAGER", "EMPLOYEE"]);

export const loginSchema = z.object({ username: z.string().trim().min(1, { error: "Vui lòng nhập tên đăng nhập." }).max(60), password: secret, remember: z.boolean() });
export const redeemSchema = z.object({ username: z.string().trim().min(1, { error: "Vui lòng nhập tên đăng nhập." }).max(60), code: z.string().trim().min(1, { error: "Vui lòng nhập mã." }).max(30), password: secret });
export const changePasswordSchema = z.object({ current: secret, password: secret });
export const forgotSchema = z.object({ username: z.string().trim().min(1, { error: "Vui lòng nhập tên đăng nhập." }).max(60) });
export const accountIdSchema = z.object({ accountId: id });
export const lockSchema = z.object({ accountId: id, locked: z.boolean() });
export const renameSchema = z.object({ accountId: id, username });
export const createAccountSchema = z.object({ employeeId: id.optional(), displayName: z.string().trim().max(80).default(""), username, role, storeIds: z.array(id).max(50).default([]) });
export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export const bulkAccountSchema = z.object({ employeeIds: z.array(id).min(1, { error: "Chọn ít nhất một nhân viên." }).max(500), by: z.enum(["code", "phone"]) });

/** Chỉ cho quay lại trang trong ứng dụng, chặn chuyển hướng ra ngoài. */
export const safeNext = (v: string) => (/^\/(?![/\\])[^\s\\]*$/.test(v) ? v : "/");
