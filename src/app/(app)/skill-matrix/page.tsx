import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getSkillMatrixData } from "@/server/services/skills";
import { PageHeader } from "@/components/ui/card";
import { SkillMatrix } from "@/components/skills/skill-matrix";

export const metadata: Metadata = { title: "Skill Matrix" };

export default async function SkillMatrixPage() {
  const user = await requireUser();
  if (!can(user, "skill.view")) notFound();
  const data = await getSkillMatrixData(user);
  return (
    <>
      <PageHeader
        title="Skill Matrix"
        subtitle="Bản đồ năng lực xếp hạng D · C · B · A · S, theo dõi riêng từng cửa hàng. Hạng chỉ thay đổi khi chủ hoặc quản lý đánh giá – XP không tự nâng hạng."
      />
      <SkillMatrix data={data} />
    </>
  );
}
