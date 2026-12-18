import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getPayConfig } from "@/server/services/payroll/config";
import { PageHeader } from "@/components/ui/card";
import { ConfigView } from "@/components/payroll/config-view";

export const metadata: Metadata = { title: "Cấu hình lương" };

export default async function PayConfigPage() {
  const user = await requireUser();
  if (!can(user, "payroll.review")) notFound();
  return (
    <>
      <PageHeader title="Cấu hình lương" subtitle="Hệ số, ngày lễ và quy tắc tính lương. Mỗi lần đổi đều được lưu lịch sử." />
      <ConfigView data={await getPayConfig(user)} />
    </>
  );
}
