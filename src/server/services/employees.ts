/** Nghiệp vụ hồ sơ nhân viên – luôn kiểm tra quyền trước khi trả dữ liệu. */
import "server-only";
import { repo } from "@/server/repositories";
import { can, canEditEmployee, canViewEmployee, PermissionError, storeScope } from "@/domain/permissions";
import type { Employee, UserAccount } from "@/domain/types";
import type { EmployeeInput } from "@/domain/schemas";

/** Hồ sơ đã lọc theo quyền: các trường nhạy cảm bị bỏ đi nếu không được xem. */
export type EmployeeView = Omit<Employee, "contractSalary" | "internalNotes" | "birthDate" | "address" | "documents"> & {
  contractSalary?: number;
  internalNotes?: string;
  birthDate?: string;
  address?: string;
  documents?: Employee["documents"];
};

export function toView(user: UserAccount, e: Employee): EmployeeView {
  const self = user.employeeId === e.id;
  const { contractSalary, internalNotes, birthDate, address, documents, ...base } = e;
  const view: EmployeeView = { ...base };
  if (self || can(user, "employee.viewSensitive")) {
    view.birthDate = birthDate;
    view.address = address;
    view.documents = documents;
  }
  if (self || can(user, "employee.viewSalary")) view.contractSalary = contractSalary;
  if (can(user, "employee.viewInternalNotes")) view.internalNotes = internalNotes;
  return view;
}

export async function listEmployees(user: UserAccount): Promise<EmployeeView[]> {
  const all = await repo.employees.list();
  return all.filter((e) => canViewEmployee(user, e) && (can(user, "employee.viewStore") || user.employeeId === e.id)).map((e) => toView(user, e));
}

export async function getEmployee(user: UserAccount, id: string): Promise<EmployeeView | null> {
  const e = await repo.employees.get(id);
  if (!e || !canViewEmployee(user, e)) return null;
  return toView(user, e);
}

export async function canEdit(user: UserAccount, id: string) {
  const e = await repo.employees.get(id);
  return !!e && canEditEmployee(user, e);
}

function checkStores(user: UserAccount, input: EmployeeInput) {
  const scope = storeScope(user);
  if (scope && !scope.includes(input.primaryStoreId)) {
    throw new PermissionError("Bạn chỉ được quản lý nhân viên của cửa hàng được giao.");
  }
}

export async function createEmployee(user: UserAccount, input: EmployeeInput) {
  if (!can(user, "employee.create")) throw new PermissionError();
  checkStores(user, input);
  const { internalNotes, contractSalary, avatarDataUrl, ...rest } = input;
  const created = await repo.employees.create({
    ...rest,
    avatarDataUrl: avatarDataUrl || undefined,
    directManagerId: input.directManagerId || undefined,
    // Chỉ người có quyền xem lương mới được đặt lương; ngược lại để 0 chờ chủ cập nhật.
    contractSalary: can(user, "employee.viewSalary") ? (contractSalary ?? 0) : 0,
    internalNotes: internalNotes ?? "",
    availability: [],
    documents: [],
  });
  await repo.audit.add({ actorId: user.id, action: "CREATE", entity: "employee", entityId: created.id, summary: `Thêm nhân viên ${created.code} – ${created.fullName}` });
  return created;
}

export async function updateEmployee(user: UserAccount, id: string, input: EmployeeInput) {
  const existing = await repo.employees.get(id);
  if (!existing) throw new Error("Không tìm thấy nhân viên.");
  if (!canEditEmployee(user, existing)) throw new PermissionError();
  checkStores(user, input);
  const { internalNotes, contractSalary, avatarDataUrl, ...rest } = input;
  const changes: Partial<Employee> = { ...rest, directManagerId: input.directManagerId || undefined };
  if (avatarDataUrl !== undefined) changes.avatarDataUrl = avatarDataUrl || undefined;
  // Không ai được đổi lương nếu không có quyền xem lương (không tự ý thay đổi mức lương).
  if (can(user, "employee.viewSalary") && contractSalary !== undefined) changes.contractSalary = contractSalary;
  if (can(user, "employee.viewInternalNotes") && internalNotes !== undefined) changes.internalNotes = internalNotes;
  const updated = await repo.employees.update(id, changes);
  const salaryNote = changes.contractSalary !== undefined && changes.contractSalary !== existing.contractSalary ? " (có thay đổi mức lương)" : "";
  await repo.audit.add({ actorId: user.id, action: "UPDATE", entity: "employee", entityId: id, summary: `Sửa hồ sơ ${updated.code} – ${updated.fullName}${salaryNote}` });
  return updated;
}
