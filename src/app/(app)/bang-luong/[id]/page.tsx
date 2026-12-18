import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { formatDate } from "@/lib/format";
import { getPeriodDetail } from "@/server/services/payroll/periods";
import { PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { PeriodDetail } from "@/components/payroll/period-detail";

export const metadata: Metadata = { title: "Kỳ lương" };

export default async function PeriodPage({ params }: PageProps<"/bang-luong/[id]">) {
  const user = await requireUser();
  if (!can(user, "payroll.review")) notFound();
  const data = await getPeriodDetail(user, (await params).id);
  if (!data) notFound();
  return (
    <>
      <PageHeader title={data.period.name} subtitle={`${formatDate(data.period.from)} – ${formatDate(data.period.to)}`} actions={<ButtonLink href="/bang-luong" variant="secondary">Mọi kỳ lương</ButtonLink>} />
      <PeriodDetail data={data} />
    </>
  );
}
