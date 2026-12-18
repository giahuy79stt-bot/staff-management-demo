/** Quản lý tài khoản: tạo, cấp mã, khóa, mở khóa, đổi tên đăng nhập. Mọi thao tác kiểm tra quyền và ghi nhật ký. */
import "server-only";
import { repo } from "@/server/repositories";
import { assertCan, PermissionError } from "@/domain/permissions";
import { accountStatus, canManageAccount, normalizeUsername, type CreateAccountInput } from "@/domain/accounts";
import type { Employee, UserAccount } from "@/domain/types";
import { hashSecret, newCode, showCode } from "@/server/auth/password";
import { inScope, SchedulingError } from "./scheduling/core";

const HOUR = 3_600_000;
export interface IssuedCode { accountId: string; name: string; username: string; code: string; expiresAt: string }

const log = (user: UserAccount, action: string, target: Pick<UserAccount, "id">, summary: string, before?: unknown, after?: unknown) =>
  repo.audit.add({ actorId: user.id, action, entity: "user", entityId: target.id, summary, before, after });

async function load(user: UserAccount, accountId: string) {
  assertCan(user, "account.manage");
  const target = await repo.users.get(accountId);
  const employee = target?.employeeId ? await repo.employees.get(target.employeeId) : undefined;
  // Ngoài phạm vi và không tồn tại đều báo như nhau.
  if (!target || !canManageAccount(user, target, employee)) throw new PermissionError("Bạn không quản lý được tài khoản này.");
  return { target, employee };
}

/** Thu hồi mọi phiên và mã đang chờ của một tài khoản. */
export async function revokeAccess(accountId: string) {
  await repo.auth.sessions.revoke({ accountId });
  await repo.auth.codes.remove(accountId);
}

async function issue(user: UserAccount, target: UserAccount): Promise<IssuedCode> {
  const code = newCode();
  const expiresAt = new Date(Date.now() + (target.activated ? 24 : 72) * HOUR).toISOString();
  await repo.auth.codes.set(target.id, { hash: await hashSecret(code), expiresAt, tries: 0, createdBy: user.id });
  return { accountId: target.id, name: target.displayName, username: target.username, code: showCode(code), expiresAt };
}

/** Mã chỉ hiện một lần cho người cấp. Mật khẩu cũ vẫn dùng được cho tới khi người kia đặt mật khẩu mới. */
export async function issueCode(user: UserAccount, accountId: string) {
  const { target } = await load(user, accountId);
  if (!target.active) throw new SchedulingError("Tài khoản đang bị khóa. Hãy mở khóa trước khi cấp mã.");
  const issued = await issue(user, target);
  await log(user, "ACCOUNT_CODE", target, `Cấp mã ${target.activated ? "đặt lại mật khẩu" : "kích hoạt"} cho ${target.displayName}`);
  return issued;
}

async function create(user: UserAccount, input: CreateAccountInput, employee: Employee | undefined) {
  const displayName = employee?.fullName ?? input.displayName;
  const created = await repo.users.create({
    username: input.username, displayName, role: input.role, employeeId: employee?.id, storeIds: input.role === "MANAGER" ? input.storeIds : [], active: true, activated: false,
  });
  if (created === "USERNAME") throw new SchedulingError(`Tên đăng nhập ${input.username} đã có người dùng.`);
  if (created === "EMPLOYEE") throw new SchedulingError(`${displayName} đã có tài khoản.`);
  await log(user, "ACCOUNT_CREATE", created, `Tạo tài khoản ${created.username} (${created.role}) cho ${displayName}`, undefined, { username: created.username, role: created.role, storeIds: created.storeIds });
  return issue(user, created);
}

/** Nhân viên còn làm việc và trong phạm vi của người tạo. */
async function eligible(user: UserAccount, employeeId: string) {
  const e = await repo.employees.get(employeeId);
  if (!e || (user.role !== "OWNER" && !inScope(user, e.primaryStoreId))) throw new PermissionError("Bạn chỉ tạo được tài khoản cho nhân viên cửa hàng được giao.");
  if (e.removal || e.status === "RESIGNED") throw new SchedulingError(`${e.fullName} đã nghỉ việc nên không tạo tài khoản được.`);
  return e;
}

export async function createAccount(user: UserAccount, input: CreateAccountInput) {
  assertCan(user, "account.manage");
  if (input.role !== "EMPLOYEE") assertCan(user, "access.manage");
  if (!input.employeeId) {
    if (input.role !== "OWNER") throw new SchedulingError("Tài khoản quản lý và nhân viên phải gắn với một hồ sơ nhân viên.");
    if (input.displayName.length < 2) throw new SchedulingError("Vui lòng nhập tên hiển thị.");
  }
  if (input.role === "MANAGER") {
    const stores = await repo.stores.list();
    if (!input.storeIds.length || input.storeIds.some((id) => !stores.some((s) => s.id === id))) throw new SchedulingError("Chọn ít nhất một cửa hàng cho quản lý.");
  }
  return create(user, input, input.employeeId ? await eligible(user, input.employeeId) : undefined);
}

/** Tạo hàng loạt tài khoản nhân viên. Người nào lỗi thì bỏ qua người đó và báo lý do. */
export async function createAccounts(user: UserAccount, employeeIds: string[], by: "code" | "phone") {
  assertCan(user, "account.manage");
  const issued: IssuedCode[] = [];
  const failed: { name: string; reason: string }[] = [];
  const people: Employee[] = [];
  // Kiểm tra quyền của cả danh sách trước; một người ngoài phạm vi thì không tạo ai.
  for (const id of new Set(employeeIds)) {
    try {
      people.push(await eligible(user, id));
    } catch (x) {
      if (!(x instanceof SchedulingError)) throw x;
      failed.push({ name: (await repo.employees.get(id))?.fullName ?? "Nhân viên", reason: x.message });
    }
  }
  for (const e of people) {
    try {
      issued.push(await create(user, { employeeId: e.id, displayName: "", username: normalizeUsername(by === "code" ? e.code : e.phone), role: "EMPLOYEE", storeIds: [] }, e));
    } catch (x) {
      if (!(x instanceof SchedulingError)) throw x;
      failed.push({ name: e.fullName, reason: x.message });
    }
  }
  return { issued, failed };
}

export async function setLocked(user: UserAccount, accountId: string, locked: boolean) {
  const { target, employee } = await load(user, accountId);
  if (!locked && employee?.removal) throw new SchedulingError("Nhân viên này đã bị xóa. Hãy khôi phục ở trang Nhân viên để mở lại tài khoản.");
  await repo.users.update(target.id, { active: !locked });
  if (locked) await revokeAccess(target.id);
  await log(user, locked ? "ACCOUNT_LOCK" : "ACCOUNT_UNLOCK", target, `${locked ? "Khóa" : "Mở khóa"} tài khoản ${target.displayName}`);
  return target.displayName;
}

export async function renameAccount(user: UserAccount, accountId: string, username: string) {
  const { target } = await load(user, accountId);
  if (!(await repo.users.rename(target.id, username))) throw new SchedulingError(`Tên đăng nhập ${username} đã có người dùng.`);
  await log(user, "ACCOUNT_RENAME", target, `Đổi tên đăng nhập của ${target.displayName}: ${target.username} thành ${username}`, { username: target.username }, { username });
}

/** Danh sách tài khoản và nhân viên chưa có tài khoản, trong phạm vi của người xem. */
export async function listManagedAccounts(user: UserAccount) {
  assertCan(user, "account.manage");
  const [users, employees, stores] = await Promise.all([repo.users.list(), repo.employees.list(), repo.stores.list()]);
  const person = new Map(employees.map((e) => [e.id, e]));
  const storeName = Object.fromEntries(stores.map((s) => [s.id, s.name]));
  const taken = new Set(users.map((u) => u.employeeId));
  return {
    accounts: users.filter((u) => u.id === user.id || canManageAccount(user, u, person.get(u.employeeId ?? ""))).map((u) => {
      const e = person.get(u.employeeId ?? "");
      return {
        id: u.id, name: u.displayName, username: u.username, role: u.role, status: accountStatus(u), employeeId: e?.id ?? "", code: e?.code ?? "", phone: e?.phone ?? "",
        stores: (u.role === "MANAGER" ? u.storeIds : e ? [e.primaryStoreId, ...e.crossStoreIds] : []).map((id) => storeName[id] ?? ""),
        lastLoginAt: u.lastLoginAt ?? "", waiting: !!u.resetRequestedAt, removed: !!e?.removal, isMe: u.id === user.id,
      };
    }),
    without: employees.filter((e) => !taken.has(e.id) && !e.removal && e.status !== "RESIGNED" && (user.role === "OWNER" || inScope(user, e.primaryStoreId)))
      .map((e) => ({ id: e.id, name: e.fullName, code: e.code, phone: e.phone, storeName: storeName[e.primaryStoreId] ?? "" })),
    stores: stores.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name })),
  };
}
export type ManagedAccounts = Awaited<ReturnType<typeof listManagedAccounts>>;
