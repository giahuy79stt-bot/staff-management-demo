/** Cấu hình xếp ca: chính sách (OWNER) và mẫu ca (quản lý trong cửa hàng được giao). */
import "server-only";
import { repo } from "@/server/repositories";
import { assertCan, can, PermissionError } from "@/domain/permissions";
import type { UserAccount } from "@/domain/types";
import type { TemplateInput } from "@/domain/scheduling/schemas";
import type { SchedulingRules } from "@/domain/scheduling/types";
import { assertStore, inScope, SchedulingError } from "./core";

export async function getPolicy(user: UserAccount) {
  assertCan(user, "schedule.create");
  const [rules, templates, stores, positions, employees] = await Promise.all([repo.scheduling.rules.get(), repo.scheduling.templates.list(), repo.stores.list(), repo.positions.list(), repo.employees.list()]);
  const mine = stores.filter((s) => s.active && inScope(user, s.id));
  return {
    /** Chỉ OWNER nhận chính sách (có ngân sách). */
    rules: can(user, "schedule.policy") ? rules : null,
    /** Để chọn người áp dụng giới hạn riêng. */
    staff: can(user, "schedule.policy") ? employees.filter((e) => e.status !== "RESIGNED").map((e) => ({ id: e.id, name: e.fullName, jobTitle: e.jobTitle })) : [],
    templates: templates.filter((t) => mine.some((s) => s.id === t.storeId)),
    stores: mine.map((s) => ({ id: s.id, name: s.name, color: s.color, positions: positions.filter((p) => p.active && s.positionIds.includes(p.id)).map((p) => ({ id: p.id, name: p.name })) })),
  };
}

export async function saveRules(user: UserAccount, rules: SchedulingRules) {
  assertCan(user, "schedule.policy");
  const before = await repo.scheduling.rules.get();
  const [stores, employees] = await Promise.all([repo.stores.list(), repo.employees.list()]);
  if (rules.limits.some((l) => l.employeeIds.some((id) => !employees.some((e) => e.id === id)))) throw new SchedulingError("Có nhân viên không còn tồn tại trong giới hạn riêng.");
  const weeklyBudget = Object.fromEntries(Object.entries(rules.weeklyBudget).filter(([id]) => stores.some((s) => s.id === id)));
  const after = { ...rules, weeklyBudget };
  await repo.scheduling.rules.save(after);
  await repo.audit.add({ actorId: user.id, action: "POLICY", entity: "scheduling_rules", entityId: "default", summary: "Cập nhật chính sách xếp ca", before, after });
}

export async function saveTemplate(user: UserAccount, input: TemplateInput) {
  assertStore(user, input.storeId);
  const store = await repo.stores.get(input.storeId);
  if (!store || input.demand.some((d) => !store.positionIds.includes(d.positionId))) throw new SchedulingError("Có vị trí không thuộc cửa hàng này.");
  const { id, ...data } = input;
  const before = id ? await repo.scheduling.templates.get(id) : undefined;
  if (id && before?.storeId !== input.storeId) throw new PermissionError();
  const saved = id ? await repo.scheduling.templates.update(id, data) : await repo.scheduling.templates.create(data);
  await repo.audit.add({ actorId: user.id, action: id ? "UPDATE" : "CREATE", entity: "shift_template", entityId: saved.id, summary: `${id ? "Sửa" : "Thêm"} mẫu ca ${saved.name} (${saved.start}–${saved.end}) – ${store.name}`, before, after: saved });
}
