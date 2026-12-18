/** Nhận diện nhân viên dùng chung cho bàn đấu và thẻ: hạng tổng, Chibi, nhóm năng lực. Không có dữ liệu lương. */
import "server-only";
import { repo } from "@/server/repositories";
import { can, canEditEmployee, PermissionError } from "@/domain/permissions";
import { canCustomizeChibi, defaultChibi, type ChibiConfig } from "@/domain/chibi";
import { TRAIT_IDS, TRAITS, type TraitId } from "@/domain/tactics/traits";
import type { UserAccount } from "@/domain/types";
import { overallLevels } from "./cards";

export interface Face {
  level: number | null;
  chibi: ChibiConfig;
  traits: TraitId[];
}

export async function getFaces(ids: string[]): Promise<Record<string, Face>> {
  const [levels, chibis, traits] = await Promise.all([overallLevels(), repo.chibis.list(), repo.employeeTraits.list()]);
  return Object.fromEntries(
    ids.map((id) => [id, {
      level: levels[id] ?? null,
      chibi: chibis.find((c) => c.employeeId === id)?.config ?? defaultChibi(id),
      traits: TRAIT_IDS.filter((t) => traits.some((x) => x.employeeId === id && x.trait === t)),
    }]),
  );
}

export async function getMyChibi(user: UserAccount) {
  if (!user.employeeId) return null;
  const [employee, faces] = await Promise.all([repo.employees.get(user.employeeId), getFaces([user.employeeId])]);
  if (!employee) return null;
  const { level, chibi } = faces[employee.id];
  return { name: employee.fullName, level, config: chibi, allowed: canCustomizeChibi(level) };
}

/** Chỉ chính chủ sửa được, và phải đạt hạng B trở lên. */
export async function saveMyChibi(user: UserAccount, config: ChibiConfig) {
  const mine = await getMyChibi(user);
  if (!mine) throw new PermissionError("Tài khoản chưa gắn với hồ sơ nhân viên.");
  if (!mine.allowed) throw new PermissionError("Chibi tự chỉnh dành cho nhân viên hạng B trở lên.");
  const employeeId = user.employeeId!;
  const [old] = await repo.chibis.list({ employeeId });
  const data = { employeeId, config, updatedAt: new Date().toISOString() };
  if (old) await repo.chibis.update(old.id, data);
  else await repo.chibis.create(data);
  await repo.audit.add({ actorId: user.id, action: "CHIBI", entity: "employee", entityId: employeeId, summary: `${mine.name} đổi Chibi` });
}

/** Quản lý đánh giá nhóm năng lực. Không ai tự đánh giá mình. */
export async function saveTraits(user: UserAccount, employeeId: string, traits: TraitId[]) {
  const e = await repo.employees.get(employeeId);
  if (!e || e.removal || !can(user, "skill.assess") || !canEditEmployee(user, e)) throw new PermissionError();
  if (user.employeeId === e.id) throw new PermissionError("Không được tự đánh giá nhóm năng lực của chính mình.");
  const current = await repo.employeeTraits.list({ employeeId });
  for (const x of current) if (!traits.includes(x.trait)) await repo.employeeTraits.remove(x.id);
  const assessedAt = new Date().toISOString();
  for (const trait of new Set(traits)) if (!current.some((x) => x.trait === trait)) await repo.employeeTraits.create({ employeeId, trait, assessedBy: user.id, assessedAt });
  await repo.audit.add({
    actorId: user.id, action: "TRAITS", entity: "employee", entityId: employeeId, summary: `Nhóm năng lực của ${e.fullName}: ${traits.map((t) => TRAITS[t].name).join(", ") || "chưa có"}`,
    before: current.map((x) => x.trait), after: traits,
  });
}
