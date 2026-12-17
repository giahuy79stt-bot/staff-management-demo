/** Nghiệp vụ Skill Matrix. Level chỉ thay đổi qua đánh giá của chủ/quản lý – không tự tăng bằng XP. */
import "server-only";
import { repo } from "@/server/repositories";
import { assertCan, canViewEmployee, PermissionError, storeScope, can } from "@/domain/permissions";
import type { Position, SkillAssessment, SkillLevel, UserAccount } from "@/domain/types";
import type { AssessmentInput } from "@/domain/schemas";
import { levelToRank } from "@/domain/ranking";

/** Khóa cho một ô của bản đồ: nhân viên + kỹ năng + cửa hàng. */
export const cellKey = (employeeId: string, skillId: string, storeId: string) => `${employeeId}|${skillId}|${storeId}`;

/** Lấy level hiện tại = lần đánh giá mới nhất cho mỗi ô. */
export function currentLevels(assessments: SkillAssessment[]): Record<string, SkillAssessment> {
  const out: Record<string, SkillAssessment> = {};
  for (const a of assessments) {
    const k = cellKey(a.employeeId, a.skillId, a.storeId);
    const prev = out[k];
    if (!prev || a.assessedAt > prev.assessedAt || (a.assessedAt === prev.assessedAt && a.id > prev.id)) out[k] = a;
  }
  return out;
}

/**
 * Đủ điều kiện đảm nhiệm vị trí tại cửa hàng:
 * mọi kỹ năng bắt buộc phải đạt cấp tối thiểu theo đánh giá TẠI CỬA HÀNG ĐÓ.
 */
export function isEligible(position: Position, employeeId: string, storeId: string, levels: Record<string, SkillAssessment>) {
  return position.requirements.every((r) => (levels[cellKey(employeeId, r.skillId, storeId)]?.level ?? 0) >= r.minLevel);
}

export async function getSkillMatrixData(user: UserAccount) {
  assertCan(user, "skill.view");
  const [employees, skills, stores, positions, assessments, certifications, users] = await Promise.all([
    repo.employees.list(),
    repo.skills.list(),
    repo.stores.list(),
    repo.positions.list(),
    repo.assessments.list(),
    repo.certifications.list(),
    repo.users.list(),
  ]);
  const visible = employees.filter((e) => e.status !== "RESIGNED" && canViewEmployee(user, e) && (can(user, "employee.viewStore") || e.id === user.employeeId));
  const ids = new Set(visible.map((e) => e.id));
  const scope = storeScope(user);
  const myAssessments = assessments.filter((a) => ids.has(a.employeeId));
  return {
    employees: visible.map((e) => ({ id: e.id, code: e.code, fullName: e.fullName, avatarDataUrl: e.avatarDataUrl, primaryStoreId: e.primaryStoreId, crossStoreIds: e.crossStoreIds, positionIds: e.positionIds })),
    skills: skills.filter((s) => s.active),
    stores: stores.filter((s) => s.active),
    positions: positions.filter((p) => p.active),
    assessments: myAssessments,
    certifications: certifications.filter((c) => ids.has(c.employeeId)),
    assessorNames: Object.fromEntries(users.map((u) => [u.id, u.displayName])),
    canAssess: can(user, "skill.assess"),
    assessableStoreIds: scope ?? stores.map((s) => s.id),
  };
}

export async function addAssessment(user: UserAccount, input: AssessmentInput) {
  assertCan(user, "skill.assess");
  const scope = storeScope(user);
  if (scope && !scope.includes(input.storeId)) throw new PermissionError("Bạn chỉ đánh giá được tại cửa hàng được giao.");
  const employee = await repo.employees.get(input.employeeId);
  if (!employee || !canViewEmployee(user, employee)) throw new PermissionError();
  if (user.employeeId === employee.id) throw new PermissionError("Không được tự đánh giá kỹ năng của chính mình.");
  const created = await repo.assessments.create({
    employeeId: input.employeeId,
    skillId: input.skillId,
    storeId: input.storeId,
    level: input.level as SkillLevel,
    note: input.note,
    assessorId: user.id,
    assessedAt: new Date().toISOString().slice(0, 10),
  });
  await repo.audit.add({ actorId: user.id, action: "ASSESS", entity: "skill_assessment", entityId: created.id, summary: `Đánh giá ${employee.code}: hạng ${levelToRank(created.level)} (cấp ${created.level})` });
  return created;
}

/** Kỹ năng hiện tại, chứng nhận và vị trí đủ điều kiện của một nhân viên (dùng ở trang hồ sơ). */
export async function getEmployeeSkillSummary(employeeId: string) {
  const [assessments, skills, positions, certifications, stores] = await Promise.all([
    repo.assessments.list({ employeeId }),
    repo.skills.list(),
    repo.positions.list(),
    repo.certifications.list({ employeeId }),
    repo.stores.list(),
  ]);
  const levels = currentLevels(assessments);
  const skillName = Object.fromEntries(skills.map((s) => [s.id, s.name]));
  const current = Object.values(levels)
    .map((a) => ({ ...a, skillName: skillName[a.skillId], storeName: stores.find((s) => s.id === a.storeId)?.name ?? "" }))
    .sort((a, b) => a.storeName.localeCompare(b.storeName) || b.level - a.level);
  const eligible = stores.flatMap((st) =>
    positions.filter((p) => st.positionIds.includes(p.id) && isEligible(p, employeeId, st.id, levels)).map((p) => ({ storeName: st.name, positionName: p.name })),
  );
  return { current, eligible, certifications };
}
