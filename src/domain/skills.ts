/** Quy tắc tính cấp kỹ năng hiện tại – dùng chung cho Skill Matrix và Xếp ca. */
import type { SkillAssessment } from "./types";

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

export const levelMap = (assessments: SkillAssessment[]) =>
  new Map(Object.entries(currentLevels(assessments)).map(([k, a]) => [k, a.level as number]));
