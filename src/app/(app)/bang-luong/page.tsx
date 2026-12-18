import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { vnNow } from "@/domain/scheduling/time";
import { listPeriods } from "@/server/services/payroll/periods";
import { PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { PeriodList } from "@/components/payroll/period-list";

export const metadata: Metadata = { title: "Tính lương" };

export default async function PayrollPage() {
  const user = await requireUser();
  if (!can(user, "payroll.review")) notFound();
  const month = vnNow().date.slice(0, 7);
  const end = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10);
  return (
    <>
      <PageHeader title="Tính lương" subtitle="Tính từ chấm công, quản lý kiểm tra, Chủ duyệt rồi mới trả" actions={<ButtonLink href="/cau-hinh-luong" variant="secondary">Cấu hình lương</ButtonLink>} />
      <PeriodList data={await listPeriods(user)} isOwner={can(user, "payroll.approve")} suggested={{ name: `Tháng ${Number(month.slice(5))}/${month.slice(0, 4)}`, from: `${month}-01`, to: end }} />
    </>
  );
}
