/** Nghiệp vụ hồ sơ nhân viên – luôn kiểm tra quyền trước khi trả dữ liệu. */
import "server-only";
import { profileFromContract } from "./payroll/config";
import { repo } from "@/server/repositories";
import { can, canEditEmployee, canViewEmployee, PermissionError, storeScope } from "@/domain/permissions";
import type { Employee, UserAccount } from "@/domain/types";
import type { EmployeeInput, QuickEmployeeInput } from "@/domain/schemas";
import { cellKey, currentLevels } from "@/domain/skills";
import { vnNow } from "@/domain/scheduling/time";
import { addAssessment } from "./skills";

/**
 * Hồ sơ đã lọc theo quyền: các trường nhạy cảm bị bỏ đi nếu không được xem.
 * Mức lương và hình thức trả lương KHÔNG BAO GIỜ nằm ở đây – phải lấy qua services/salary.ts để có nhật ký.
 */
export type EmployeeView = Omit<Employee, "contractSalary" | "payType" | "internalNotes" | "birthDate" | "address" | "documents"> & {
  internalNotes?: string;
  birthDate?: string;
  address?: string;
  documents?: Employee["documents"];
};

export function toView(user: UserAccount, e: Employee): EmployeeView {
  const self = user.employeeId === e.id;
  const { contractSalary: _salary, payType: _payType, internalNotes, birthDate, address, documents, ...base } = e;
  void _salary;
  void _payType;
  const view: EmployeeView = { ...base };
  if (self || can(user, "employee.viewSensitive")) {
    view.birthDate = birthDate;
    view.address = address;
    view.documents = documents;
  }
  if (can(user, "employee.viewInternalNotes")) view.internalNotes = internalNotes;
  return view;
}

export async function listEmployees(user: UserAccount): Promise<EmployeeView[]> {
  const all = await repo.employees.list();
  return all.filter((e) => !e.removal && canViewEmployee(user, e) && (can(user, "employee.viewStore") || user.employeeId === e.id)).map((e) => toView(user, e));
}

export async function getEmployee(user: UserAccount, id: string): Promise<EmployeeView | null> {
  const e = await repo.employees.get(id);
  if (!e || !canViewEmployee(user, e) || (e.removal && !can(user, "employee.remove"))) return null;
  return toView(user, e);
}

export async function canEdit(user: UserAccount, id: string) {
  const e = await repo.employees.get(id);
  return !!e && !e.removal && canEditEmployee(user, e);
}

function checkStores(user: UserAccount, input: EmployeeInput) {
  const scope = storeScope(user);
  if (scope && !scope.includes(input.primaryStoreId)) {
    throw new PermissionError("Bạn chỉ được quản lý nhân viên của cửa hàng được giao.");
  }
}

/** Dữ liệu lương chỉ Chủ được ghi. Người khác gửi lên giá trị khác hiện tại thì từ chối cả thao tác, không âm thầm bỏ qua. */
function checkSalary(user: UserAccount, input: EmployeeInput, existing?: Employee) {
  if (can(user, "employee.editSalary")) return;
  const changed = (["contractSalary", "payType"] as const).some((k) => input[k] !== undefined && input[k] !== existing?.[k]);
  if (changed) throw new PermissionError("Chỉ chủ doanh nghiệp được đặt hoặc sửa mức lương và hình thức trả lương.");
}

export async function createEmployee(user: UserAccount, input: EmployeeInput) {
  if (!can(user, "employee.create")) throw new PermissionError();
  checkStores(user, input);
  checkSalary(user, input);
  const { internalNotes, contractSalary, payType, avatarDataUrl, ...rest } = input;
  const created = await repo.employees.create({
    ...rest,
    avatarDataUrl: avatarDataUrl || undefined,
    directManagerId: input.directManagerId || undefined,
    // Mức lương 0 = chưa cập nhật; khi đó hình thức trả lương chỉ là giá trị tạm, giao diện không hiển thị.
    contractSalary: contractSalary ?? 0,
    payType: payType ?? "MONTHLY",
    internalNotes: internalNotes ?? "",
    availability: [],
    documents: [],
  });
  if (contractSalary) await profileFromContract(user, created, true);
  await repo.audit.add({ actorId: user.id, action: "CREATE", entity: "employee", entityId: created.id, summary: `Thêm nhân viên ${created.code} – ${created.fullName}` });
  return created;
}

export async function updateEmployee(user: UserAccount, id: string, input: EmployeeInput) {
  const existing = await repo.employees.get(id);
  if (!existing) throw new Error("Không tìm thấy nhân viên.");
  if (!canEditEmployee(user, existing)) throw new PermissionError();
  if (existing.removal) throw new PermissionError("Nhân viên này đã bị xóa. Hãy khôi phục trước khi sửa.");
  checkStores(user, input);
  checkSalary(user, input, existing);
  const { internalNotes, contractSalary, payType, avatarDataUrl, ...rest } = input;
  const changes: Partial<Employee> = { ...rest, directManagerId: input.directManagerId || undefined };
  if (avatarDataUrl !== undefined) changes.avatarDataUrl = avatarDataUrl || undefined;
  if (contractSalary !== undefined) changes.contractSalary = contractSalary;
  if (payType !== undefined) changes.payType = payType;
  if (can(user, "employee.viewInternalNotes") && internalNotes !== undefined) changes.internalNotes = internalNotes;
  const updated = await repo.employees.update(id, changes);
  const salaryChanged = updated.contractSalary !== existing.contractSalary || updated.payType !== existing.payType;
  if (salaryChanged) await profileFromContract(user, updated, false);
  const salaryNote = salaryChanged ? " (có thay đổi lương)" : "";
  await repo.audit.add({ actorId: user.id, action: "UPDATE", entity: "employee", entityId: id, summary: `Sửa hồ sơ ${updated.code} – ${updated.fullName}${salaryNote}` });
  return updated;
}

/**
 * Biểu mẫu ngắn của giao diện đơn giản: chỉ các mục cần thiết, phần còn lại giữ nguyên hoặc lấy mặc định.
 * Mọi quy tắc quyền và lương vẫn đi qua createEmployee / updateEmployee.
 */
export async function quickSaveEmployee(user: UserAccount, input: QuickEmployeeInput) {
  const { id, trained, ...data } = input;
  const old = id ? await repo.employees.get(id) : undefined;
  if (id && !old) throw new Error("Không tìm thấy nhân viên.");
  const positions = await repo.positions.list();
  const full: EmployeeInput = {
    email: old?.email ?? "", address: old?.address ?? "", startDate: old?.startDate ?? vnNow().date, directManagerId: old?.directManagerId,
    jobTitle: old?.jobTitle ?? positions.find((p) => p.id === data.positionIds[0])?.name ?? "Nhân viên", status: old?.status ?? "ACTIVE", preferredShifts: old?.preferredShifts ?? "",
    ...data, crossStoreIds: data.crossStoreIds.filter((x) => x !== data.primaryStoreId),
  };
  const saved = old ? await updateEmployee(user, old.id, full) : await createEmployee(user, full);
  if (trained) {
    // Người thêm xác nhận đã biết việc: ghi nhận đúng mức tối thiểu của vị trí, không hạ hạng đang có.
    const levels = currentLevels(await repo.assessments.list({ employeeId: saved.id }));
    const stores = await repo.stores.list();
    for (const storeId of [full.primaryStoreId, ...full.crossStoreIds]) {
      const need = new Map<string, number>();
      for (const p of positions.filter((x) => full.positionIds.includes(x.id) && stores.find((x) => x.id === storeId)?.positionIds.includes(x.id))) {
        for (const r of p.requirements) need.set(r.skillId, Math.max(need.get(r.skillId) ?? 0, r.minLevel));
      }
      for (const [skillId, level] of need) {
        if ((levels[cellKey(saved.id, skillId, storeId)]?.level ?? 0) < level) await addAssessment(user, { employeeId: saved.id, skillId, storeId, level, note: "Xác nhận đã biết việc khi lưu hồ sơ nhanh" });
      }
    }
  }
  return saved;
}
