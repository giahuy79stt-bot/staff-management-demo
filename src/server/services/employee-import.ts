/** Nhập nhân viên từ Excel: đọc, kiểm tra từng dòng, rồi mới tạo. File không được chứa mật khẩu; lương nhập riêng trong hồ sơ. */
import "server-only";
import { readSheet } from "read-excel-file/node";
import { repo } from "@/server/repositories";
import { assertCan, storeScope } from "@/domain/permissions";
import { employeeInputSchema, type EmployeeInput } from "@/domain/schemas";
import type { UserAccount } from "@/domain/types";
import { createAccounts } from "./accounts";
import { createEmployee } from "./employees";
import { SchedulingError } from "./scheduling/core";

export const MAX_FILE = 900_000;
const MAX_ROWS = 300;
const COLUMNS = {
  fullName: "Họ và tên", birthDate: "Ngày sinh", gender: "Giới tính", phone: "Số điện thoại", email: "Email", address: "Địa chỉ",
  startDate: "Ngày vào làm", store: "Cửa hàng chính", cross: "Cửa hàng làm thêm", positions: "Vị trí", contractType: "Loại hợp đồng",
} as const;
type Column = keyof typeof COLUMNS;
const OPTIONAL: Column[] = ["email", "address", "cross", "gender", "contractType"];
const fold = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const GENDER: Record<string, EmployeeInput["gender"]> = { nam: "MALE", nu: "FEMALE", khac: "OTHER", "": "OTHER" };
const CONTRACT: Record<string, EmployeeInput["contractType"]> = { "toan thoi gian": "FULL_TIME", "ban thoi gian": "PART_TIME", "thu viec": "PROBATION", "thoi vu": "SEASONAL", "": "PART_TIME" };

/** Excel lưu ngày dạng số, hoặc người nhập gõ chữ 25/12/2000. */
function toDate(v: unknown) {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  const m = String(v ?? "").trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  const iso = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : String(v ?? "").trim();
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : "";
}
/** Excel hay bỏ số 0 đầu của số điện thoại. */
function toPhone(v: unknown) {
  const digits = String(v ?? "").replace(/[\s.()-]/g, "").replace(/^\+?84(?=\d{9}$)/, "0");
  return /^[1-9]\d{8}$/.test(digits) ? `0${digits}` : digits;
}
const split = (v: unknown) => String(v ?? "").split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

export interface ImportRow { row: number; name: string; phone: string; storeName: string; errors: string[]; input: EmployeeInput | null }

export async function readImport(user: UserAccount, file: Buffer): Promise<ImportRow[]> {
  assertCan(user, "employee.create");
  let sheet: unknown[][];
  try {
    sheet = (await readSheet(file)) as unknown[][];
  } catch {
    throw new SchedulingError("Không đọc được file. Hãy lưu file dạng Excel (.xlsx) theo mẫu.");
  }
  const [head = [], ...body] = sheet;
  if (head.some((h) => /mat khau|password/.test(fold(h)))) throw new SchedulingError("File có cột mật khẩu. Hãy xóa cột đó rồi tải lại: nhân viên tự đặt mật khẩu bằng mã kích hoạt.");
  const at = Object.fromEntries((Object.keys(COLUMNS) as Column[]).map((k) => [k, head.findIndex((h) => fold(h) === fold(COLUMNS[k]))])) as Record<Column, number>;
  const missing = (Object.keys(COLUMNS) as Column[]).filter((k) => at[k] < 0 && !OPTIONAL.includes(k));
  if (missing.length) throw new SchedulingError(`File thiếu cột: ${missing.map((k) => COLUMNS[k]).join(", ")}. Hãy dùng đúng file mẫu.`);
  const rows = body.map((cells, i) => ({ cells, row: i + 2 })).filter((r) => r.cells.some((c) => c !== null && String(c).trim()));
  if (!rows.length) throw new SchedulingError("File chưa có nhân viên nào.");
  if (rows.length > MAX_ROWS) throw new SchedulingError(`Mỗi lần nhập tối đa ${MAX_ROWS} người.`);

  const [stores, positions, employees] = await Promise.all([repo.stores.list(), repo.positions.list(), repo.employees.list()]);
  const scope = storeScope(user);
  const phones = new Map(employees.map((e) => [e.phone, e.fullName]));
  return rows.map(({ cells, row }) => {
    const get = (k: Column) => (at[k] < 0 ? null : cells[at[k]]);
    const errors: string[] = [];
    const find = <T extends { id: string; name: string }>(list: T[], text: string, what: string) => {
      const hit = list.find((x) => fold(x.name) === fold(text));
      if (!hit) errors.push(`Không có ${what} "${text}".`);
      return hit;
    };
    const storeText = String(get("store") ?? "").trim();
    const store = storeText ? find(stores, storeText, "cửa hàng") : undefined;
    const cross = split(get("cross")).map((x) => find(stores, x, "cửa hàng"));
    const jobs = split(get("positions")).map((x) => find(positions, x, "vị trí"));
    if (store && scope && !scope.includes(store.id)) errors.push(`Bạn không quản lý ${store.name}.`);
    for (const p of jobs) if (p && ![store, ...cross].some((s) => s?.positionIds.includes(p.id))) errors.push(`${p.name} không có ở cửa hàng đã chọn.`);
    const [gender, contractType] = [GENDER[fold(get("gender"))], CONTRACT[fold(get("contractType"))]];
    if (!gender) errors.push("Giới tính ghi Nam, Nữ hoặc Khác.");
    if (!contractType) errors.push("Loại hợp đồng ghi: Toàn thời gian, Bán thời gian, Thử việc hoặc Thời vụ.");
    const phone = toPhone(get("phone"));
    const parsed = employeeInputSchema.safeParse({
      fullName: String(get("fullName") ?? ""), birthDate: toDate(get("birthDate")), gender: gender ?? "OTHER", phone, email: String(get("email") ?? "").trim(), address: String(get("address") ?? ""),
      startDate: toDate(get("startDate")), primaryStoreId: store?.id ?? "", crossStoreIds: cross.flatMap((s) => (s ? [s.id] : [])), jobTitle: jobs[0]?.name ?? "Nhân viên", positionIds: jobs.flatMap((p) => (p ? [p.id] : [])),
      contractType: contractType ?? "PART_TIME", status: contractType === "PROBATION" ? "PROBATION" : "ACTIVE", preferredShifts: "",
    });
    if (!parsed.success) {
      const said = new Set(errors);
      for (const i of parsed.error.issues) {
        const text = i.path[0] === "birthDate" ? "Ngày sinh không hợp lệ (dạng 25/12/2000)." : i.path[0] === "startDate" && i.code !== "custom" ? "Ngày vào làm không hợp lệ (dạng 25/12/2026)." : i.message;
        if ((i.path[0] === "primaryStoreId" && storeText) || (i.path[0] === "positionIds" && jobs.length)) continue;
        if (!said.has(text)) errors.push(text);
        said.add(text);
      }
    }
    const owner = phones.get(phone);
    if (phone && owner) errors.push(`Số điện thoại trùng với ${owner}.`);
    else if (phone) phones.set(phone, `dòng ${row}`);
    return { row, name: String(get("fullName") ?? "").trim(), phone, storeName: store?.name ?? storeText, errors, input: errors.length || !parsed.success ? null : parsed.data };
  });
}

/** Tạo những dòng hợp lệ. File được đọc và kiểm tra lại từ đầu, không tin bảng xem trước ở trình duyệt. */
export async function importEmployees(user: UserAccount, file: Buffer, accounts: "none" | "code" | "phone") {
  const good = (await readImport(user, file)).flatMap((r) => (r.input ? [r.input] : []));
  if (!good.length) throw new SchedulingError("Không có dòng nào hợp lệ để nhập.");
  const ids: string[] = [];
  for (const input of good) ids.push((await createEmployee(user, input)).id);
  await repo.audit.add({ actorId: user.id, action: "IMPORT", entity: "employee", entityId: "import", summary: `Nhập ${ids.length} nhân viên từ Excel` });
  const made = accounts === "none" ? { issued: [], failed: [] } : await createAccounts(user, ids, accounts);
  return { count: ids.length, ...made };
}
