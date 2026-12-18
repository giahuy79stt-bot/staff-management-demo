import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { getMyAvailability } from "@/server/services/scheduling/requests";
import { addDays, vnNow } from "@/domain/scheduling/time";
import { PageHeader } from "@/components/ui/card";
import { DeclareForm, LeaveForm, ShiftWishes } from "@/components/scheduling/declare-form";
import { WeekNav } from "@/components/scheduling/week-nav";
import { weekParam } from "@/lib/search-params";

export const metadata: Metadata = { title: "Đăng ký lịch" };

export default async function DeclarePage({ searchParams }: PageProps<"/dang-ky-lich">) {
  const user = await requireUser();
  if (!user.employeeId) notFound();
  const today = vnNow().date;
  const weekStart = weekParam((await searchParams).tuan, addDays(today, 7));
  const data = await getMyAvailability(user, weekStart);
  return (
    <>
      <PageHeader title="Đăng ký lịch" subtitle="Cho quản lý biết khi nào bạn làm được, ca nào bạn muốn" actions={<WeekNav path="/dang-ky-lich" weekStart={weekStart} />} />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        <DeclareForm key={weekStart} data={data} weekStart={weekStart} />
        <div className="grid grid-cols-1 gap-6">
          <ShiftWishes key={weekStart} data={data} weekStart={weekStart} />
          <LeaveForm leaves={data.leaves} today={today} />
        </div>
      </div>
    </>
  );
}
