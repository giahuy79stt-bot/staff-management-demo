import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { getMySchedule } from "@/server/services/scheduling/requests";
import { getMyHours } from "@/server/services/scheduling/hours";
import { addDays, vnNow } from "@/domain/scheduling/time";
import { PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { MySchedule } from "@/components/scheduling/my-schedule";
import { WeekNav } from "@/components/scheduling/week-nav";
import { weekParam } from "@/lib/search-params";

export const metadata: Metadata = { title: "Lịch của tôi" };

export default async function MySchedulePage({ searchParams }: PageProps<"/lich-cua-toi">) {
  const user = await requireUser();
  if (!user.employeeId) notFound();
  const weekStart = weekParam((await searchParams).tuan, vnNow().date);
  const weekEnd = addDays(weekStart, 6);
  const [data, hours] = await Promise.all([getMySchedule(user, weekStart, weekEnd), getMyHours(user, weekStart, weekEnd)]);
  return (
    <>
      <PageHeader title="Lịch của tôi" subtitle="Lịch chính thức đã được công bố" actions={<><WeekNav path="/lich-cua-toi" weekStart={weekStart} /><ButtonLink href="/dang-ky-lich" variant="secondary">Đăng ký lịch</ButtonLink></>} />
      <MySchedule data={data} hours={hours} />
    </>
  );
}
