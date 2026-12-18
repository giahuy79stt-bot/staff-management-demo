import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { repo } from "@/server/repositories";
import { createAccount, createAccounts, issueCode, listManagedAccounts, renameAccount, setLocked } from "@/server/services/accounts";
import { importEmployees, readImport } from "@/server/services/employee-import";
import { changePassword, login, logout, logoutOthers, mySessions, redeemCode, requestReset, TOO_MANY, userOfToken } from "@/server/services/sign-in";
import { updateAccount } from "@/server/services/access";
import { removeEmployee, restoreEmployee } from "@/server/services/employee-removal";
import { getEmployee } from "@/server/services/employees";
import { getMyAttendance } from "@/server/services/attendance/records";
import { viewSalary } from "@/server/services/salary";
import { hashSecret, verifySecret } from "@/server/auth/password";
import { DEMO_PASSWORD } from "@/server/data/demo";
import { createAccountSchema, normalizeUsername, passwordProblem, safeNext } from "@/domain/accounts";
import { ct, CT, denied, emp, ln, LT, owner, refused, user } from "./helpers";

const me = { ip: "10.0.0.1", device: "Máy thử" };
const signIn = (username: string, password = DEMO_PASSWORD, remember = false, c = me) => login({ username, password, remember }, c);
const NEW = "nắng sớm quán gà";
const person = { displayName: "", role: "EMPLOYEE" as const, storeIds: [] };

test("mật khẩu băm Argon2id: không lưu bản gốc, mỗi lần một muối, gõ dấu kiểu nào cũng khớp", async () => {
  const [a, b] = [await hashSecret("mật khẩu"), await hashSecret("mật khẩu")];
  assert.match(a, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  assert.ok(a !== b && !a.includes("mật"));
  assert.deepEqual([await verifySecret("mật khẩu", a), await verifySecret("sai", a), await verifySecret("mật khẩu", undefined), await verifySecret("x", "hỏng")], [true, false, false, false]);
  for (const bad of ["1234567", "12345678", "aaaaaaaa", "nv0007-abc", "x".repeat(129)]) assert.ok(passwordProblem(bad, "nv0007"), bad);
  assert.equal(passwordProblem(NEW, "nv0007"), null);
  assert.equal(normalizeUsername(" NV 0007 "), "nv0007");
  assert.deepEqual(["/quet?m=a.b", "//x.vn", "/\\x.vn", "https://x.vn", ""].map(safeNext), ["/quet?m=a.b", "/", "/", "/", "/"]);
});

test("đăng nhập: đúng thì có phiên, ghi lần đăng nhập; sai hoặc không tồn tại báo giống nhau; đăng xuất là mất phiên", async () => {
  const s = await signIn("NV0007");
  assert.equal((await userOfToken(s.token))!.id, "u-emp-7");
  assert.ok((await user("u-emp-7")).lastLoginAt);
  const message = async (p: Promise<unknown>) => p.then(() => "", (e: Error) => e.message);
  assert.equal(await message(signIn("nv0007", "sai-mat-khau")), await message(signIn("khong-co", "sai-mat-khau")));
  for (const forged of ["u-owner", "", "x".repeat(43)]) assert.equal(await userOfToken(forged), null);
  // Kho phiên chỉ giữ mã băm.
  assert.ok(!JSON.stringify(await repo.auth.sessions.list()).includes(s.token));
  await logout(s.token);
  assert.equal(await userOfToken(s.token), null);
});

test("phiên hết hạn: 12 giờ; ghi nhớ 30 ngày cho nhân viên, 7 ngày cho Chủ", async () => {
  const days = async (name: string, remember: boolean) => (Date.parse((await signIn(name, DEMO_PASSWORD, remember)).expiresAt) - Date.now()) / 86_400_000;
  assert.deepEqual([Math.round(await days("nv0007", true)), Math.round(await days("chu", true)), Math.round((await days("chu", false)) * 24)], [30, 7, 12]);
  const s = await signIn("nv0008");
  assert.equal(await userOfToken(s.token, Date.now() + 12 * 3_600_000 + 1000), null);
});

test("giới hạn đăng nhập sai: khóa theo tên sau 5 lần, gửi đồng loạt cũng không vượt, không ảnh hưởng người khác", async () => {
  const r = await Promise.all(Array.from({ length: 12 }, () => signIn("nv0007", "sai-mat-khau").catch((e: Error) => e.message)));
  assert.equal(r.filter((m) => m !== TOO_MANY).length, 5);
  await assert.rejects(signIn("nv0007"), { message: TOO_MANY });
  await signIn("nv0008");
  // Đúng mật khẩu thì xóa số lần sai trước đó.
  for (let i = 0; i < 4; i++) await signIn("nv0013", "sai").catch(() => {});
  await signIn("nv0013");
  for (let i = 0; i < 4; i++) await assert.rejects(signIn("nv0013", "sai"), /không đúng/);
});

test("giới hạn theo địa chỉ mạng: thử nhiều tên khác nhau cũng bị chặn", async () => {
  await Promise.all(Array.from({ length: 50 }, (_, i) => repo.auth.attempts.begin([["ip:9.9.9.9", 50]], Date.now() + i, 900_000)));
  await assert.rejects(signIn("nv0018", DEMO_PASSWORD, false, { ...me, ip: "9.9.9.9" }), { message: TOO_MANY });
});

test("tạo và kích hoạt: chưa kích hoạt không đăng nhập được; mã dùng một lần; nhân viên tự đặt mật khẩu", async () => {
  const c = await createAccount(await ct(), { ...person, employeeId: "emp-009", username: "nv0009" });
  const id = c.accountId;
  assert.match(c.code, /^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
  assert.ok(!JSON.stringify(await repo.auth.codes.get(id)).includes(c.code.replace("-", "")));
  await assert.rejects(signIn("nv0009", c.code), refused);
  await assert.rejects(redeemCode({ username: "nv0009", code: "AAAA-AAAA", password: NEW }, me), /mã không đúng/);
  await assert.rejects(redeemCode({ username: "nv0008", code: c.code, password: NEW }, me), /mã không đúng/);
  await assert.rejects(redeemCode({ username: "nv0009", code: c.code, password: "12345678" }, me), /dễ đoán/);
  const both = await Promise.allSettled([1, 2].map(() => redeemCode({ username: "nv0009", code: c.code.toLowerCase().replace("-", " "), password: NEW }, me)));
  assert.equal(both.filter((x) => x.status === "fulfilled").length, 1);
  await assert.rejects(redeemCode({ username: "nv0009", code: c.code, password: "mật khẩu khác nữa" }, me), /mã không đúng/);
  assert.equal((await userOfToken((await signIn("nv0009", NEW.normalize("NFD"))).token))!.employeeId, "emp-009");
  const log = JSON.stringify(await repo.audit.listFor("user"));
  assert.ok(log.includes("Tạo tài khoản") && log.includes("kích hoạt") && !log.includes(c.code) && !log.includes(NEW));
});

test("mã hết hạn và mã bị thử sai 5 lần thì vô hiệu", async () => {
  const c = await createAccount(await owner(), { ...person, employeeId: "emp-009", username: "nv0009" });
  await assert.rejects(redeemCode({ username: "nv0009", code: c.code, password: NEW }, me, Date.now() + 73 * 3_600_000), /hết hạn/);
  for (let i = 0; i < 5; i++) await repo.auth.codes.countTry(c.accountId);
  await assert.rejects(redeemCode({ username: "nv0009", code: c.code, password: NEW }, me), /mã không đúng/);
  // Cấp mã mới thì dùng lại được.
  const again = await issueCode(await owner(), c.accountId);
  await redeemCode({ username: "nv0009", code: again.code, password: NEW }, me);
});

test("duy nhất: tên đăng nhập không trùng, một nhân viên một tài khoản", async () => {
  const o = await owner();
  await assert.rejects(createAccount(o, { ...person, employeeId: "emp-009", username: "nv0007" }), /đã có người dùng/);
  await assert.rejects(createAccount(o, { ...person, employeeId: "emp-007", username: "khac" }), /đã có tài khoản/);
  const r = await Promise.allSettled([1, 2].map((i) => createAccount(o, { ...person, employeeId: "emp-009", username: `ten${i}` })));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  await assert.rejects(renameAccount(o, "u-emp-7", "nv0008"), refused);
  await renameAccount(o, "u-emp-7", "0912345678");
  assert.ok(await signIn("0912 345 678"));
  assert.equal(createAccountSchema.safeParse({ ...person, username: "tên có dấu" }).success, false);
});

test("quản lý: chỉ nhân viên cửa hàng mình; không tạo Chủ, không nâng quyền, không đụng quản lý khác", async () => {
  const m = await ct();
  const far = (await repo.employees.list()).find((e) => e.primaryStoreId === LT && e.id !== "emp-002" && e.id !== "emp-013")!;
  await assert.rejects(createAccount(m, { ...person, employeeId: far.id, username: "xa" }), denied);
  await assert.rejects(createAccounts(m, ["emp-009", far.id], "code"), denied);
  for (const role of ["OWNER", "MANAGER"] as const) await assert.rejects(createAccount(m, { ...person, role, storeIds: [CT], employeeId: "emp-009", username: "nang" }), denied);
  for (const id of ["u-owner", "u-manager-ln", "u-emp-13", "u-manager-ct", "khong-co"]) {
    await assert.rejects(issueCode(m, id), denied, id);
    await assert.rejects(setLocked(m, id, true), denied, id);
    await assert.rejects(renameAccount(m, id, "doi"), denied, id);
  }
  await assert.rejects(updateAccount(m, { userId: "u-manager-ct", role: "OWNER", storeIds: [], active: true }), denied);
  const seen = await listManagedAccounts(m);
  assert.deepEqual(seen.accounts.map((a) => a.id).sort(), ["u-emp-7", "u-emp-8", "u-manager-ct"]);
  assert.ok(!/hash|argon|contractSalary/i.test(JSON.stringify(seen)));
  const e = await emp();
  for (const p of [() => listManagedAccounts(e), () => issueCode(e, "u-emp-8"), () => setLocked(e, "u-emp-8", true), () => createAccounts(e, ["emp-009"], "code")]) await assert.rejects(p(), denied);
});

test("khóa: đăng xuất ngay, mã cũ vô hiệu, đăng nhập bị từ chối; mở khóa dùng lại được", async () => {
  const s = await signIn("nv0007");
  const c = await issueCode(await ct(), "u-emp-7");
  await setLocked(await ct(), "u-emp-7", true);
  assert.equal(await userOfToken(s.token), null);
  await assert.rejects(signIn("nv0007"), /bị khóa/);
  await assert.rejects(signIn("nv0007", "sai"), /không đúng/);
  await assert.rejects(redeemCode({ username: "nv0007", code: c.code, password: NEW }, me), refused);
  await assert.rejects(issueCode(await ct(), "u-emp-7"), refused);
  await setLocked(await ct(), "u-emp-7", false);
  assert.equal(await userOfToken(s.token), null);
  assert.ok(await signIn("nv0007"));
});

test("xóa nhân viên thì mất phiên, không mở khóa lẻ được; khôi phục thì đăng nhập lại được", async () => {
  const s = await signIn("nv0007");
  await removeEmployee(await owner(), "emp-007");
  await assert.rejects(setLocked(await owner(), "u-emp-7", false), /khôi phục/i);
  await restoreEmployee(await owner(), "emp-007");
  assert.equal(await userOfToken(s.token), null);
  assert.ok(await signIn("nv0007"));
});

test("quên mật khẩu: báo đúng người quản lý, không lộ tên có thật; đặt lại xong thì phiên và mật khẩu cũ hết hiệu lực", async () => {
  const s = await signIn("nv0007");
  await requestReset("khong-co", me);
  assert.equal((await repo.scheduling.notifications.list()).length, 0);
  await requestReset("nv0007", me);
  await requestReset("nv0007", me);
  assert.deepEqual((await repo.scheduling.notifications.list()).map((n) => n.userId).sort(), ["u-manager-ct", "u-owner", "u-owner-2"]);
  assert.ok((await listManagedAccounts(await ct())).accounts.find((a) => a.id === "u-emp-7")!.waiting);
  const c = await issueCode(await ct(), "u-emp-7");
  assert.ok(await userOfToken(s.token));
  await redeemCode({ username: "nv0007", code: c.code, password: NEW }, me);
  assert.equal(await userOfToken(s.token), null);
  await assert.rejects(signIn("nv0007"), refused);
  assert.equal((await user("u-emp-7")).resetRequestedAt, undefined);
});

test("đổi mật khẩu: phải đúng mật khẩu cũ, giữ máy này và đăng xuất máy khác", async () => {
  const [a, b] = [await signIn("nv0007"), await signIn("nv0007")];
  const u = await emp();
  await assert.rejects(changePassword(u, { current: "sai", password: NEW }, me, a.token), /hiện tại không đúng/);
  await assert.rejects(changePassword(u, { current: DEMO_PASSWORD, password: DEMO_PASSWORD }, me, a.token), /phải khác/);
  await changePassword(u, { current: DEMO_PASSWORD, password: NEW }, me, a.token);
  assert.ok(await userOfToken(a.token));
  assert.equal(await userOfToken(b.token), null);
  await signIn("nv0007", NEW);
  assert.equal((await mySessions(u, a.token)).length, 2);
  await logoutOthers(u, a.token);
  assert.deepEqual((await mySessions(u, a.token)).map((x) => x.current), [true]);
});

test("nhân viên đổi mã nhân viên trong địa chỉ cũng không xem được dữ liệu người khác", async () => {
  const u = (await userOfToken((await signIn("nv0007")).token))!;
  assert.equal(await getEmployee(u, "emp-008").catch(() => null), null);
  await assert.rejects(viewSalary(u, "emp-008"), denied);
  const today = "2026-12-18";
  assert.ok((await getMyAttendance(u, "2026-12-01", today)).every((r) => r.employeeId === "emp-007"));
});

test("tài khoản không gắn hồ sơ chỉ dùng cho Chủ, và không hạ vai trò được", async () => {
  const o = await owner();
  await assert.rejects(createAccount(o, { displayName: "Người lạ", role: "EMPLOYEE", storeIds: [], username: "nguoila" }), refused);
  const c = await createAccount(o, { displayName: "Vợ chủ quán", role: "OWNER", storeIds: [], username: "bachu" });
  await assert.rejects(updateAccount(o, { userId: c.accountId, role: "EMPLOYEE", storeIds: [], active: true }), denied);
});

test("nhập Excel: đọc ngày, số điện thoại mất số 0; dòng lỗi bị bỏ; tạo tài khoản kèm mã; nhập lại không trùng", async () => {
  const file = readFileSync(new URL("./fixtures/nhan-vien.xlsx", import.meta.url));
  const rows = await readImport(await owner(), file);
  assert.deepEqual(rows.map((r) => r.errors.length > 0), [false, false, true, true]);
  assert.deepEqual([rows[0].input!.birthDate, rows[0].input!.phone, rows[1].input!.birthDate, rows[1].input!.startDate], ["2001-02-03", "0987000001", "2003-11-25", "2026-12-01"]);
  assert.match(rows[2].errors.join(), /Quán lạ/);
  assert.match(rows[3].errors.join(), /trùng với dòng 2/);
  // Quản lý Chicken không nhập được người của quán khác; nhân viên không nhập được.
  assert.ok((await readImport(await ct(), file))[1].errors.some((e) => /không quản lý/.test(e)));
  await assert.rejects(readImport(await emp(), file), denied);
  await assert.rejects(readImport(await owner(), Buffer.from("không phải excel")), /Không đọc được/);
  await assert.rejects(readImport(await owner(), readFileSync(new URL("./fixtures/co-mat-khau.xlsx", import.meta.url))), /cột mật khẩu/);
  const r = await importEmployees(await owner(), file, "phone");
  assert.deepEqual([r.count, r.issued.map((x) => x.username), r.failed], [2, ["0987000001", "0987000002"], []]);
  assert.ok((await repo.employees.list()).filter((e) => e.phone.startsWith("098700000")).every((e) => e.contractSalary === 0));
  await assert.rejects(importEmployees(await owner(), file, "phone"), /Không có dòng nào/);
  await assert.rejects(issueCode(await ln(), r.issued[0].accountId), denied);
});
