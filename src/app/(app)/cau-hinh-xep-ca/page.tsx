import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getPolicy } from "@/server/services/scheduling/policy";
import { PageHeader } from "@/components/ui/card";
import { RulesForm, TemplateManager } from "@/components/scheduling/policy-form";

export const metadata: Metadata = { title: "Cấu hình xếp ca" };

export default async function SchedulingPolicyPage() {
  const user = await requireUser();
  if (!can(user, "schedule.create")) notFound();
  const { rules, templates, stores, staff } = await getPolicy(user);
  return (
    <>
      <PageHeader title="Cấu hình xếp ca" subtitle={rules ? "Mẫu ca, giờ nhắc và chính sách chung cho các cửa hàng" : "Mẫu ca của cửa hàng được giao. Chính sách chung do chủ doanh nghiệp quản lý."} />
      <div className="grid grid-cols-1 gap-6">
        <TemplateManager templates={templates} stores={stores} />
        {rules && <RulesForm rules={rules} stores={stores} staff={staff} />}
      </div>
    </>
  );
}
