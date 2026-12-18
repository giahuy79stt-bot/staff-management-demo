import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getTeamHours } from "@/server/services/scheduling/hours";
import { vnNow } from "@/domain/scheduling/time";
import { repo } from "@/server/repositories";
import { PageHeader } from "@/components/ui/card";
import { TeamHoursTable } from "@/components/scheduling/team-hours";
import { WeekNav } from "@/components/scheduling/week-nav";
import { weekParam } from "@/lib/search-params";

export const metadata: Metadata = { title: "Giờ làm" };

export default async function HoursPage({ searchParams }: PageProps<"/gio-lam">) {
  const user = await requireUser();
  if (!can(user, "schedule.create")) notFound();
  const weekStart = weekParam((await searchParams).tuan, vnNow().date);
  const [people, stores] = await Promise.all([getTeamHours(user, weekStart), repo.stores.list()]);
  const shown = new Set(people.flatMap((p) => p.storeIds));
  return (
    <>
      <PageHeader title="Giờ làm" subtitle="Giờ dự kiến lấy từ lịch đã công bố, giờ thực tế lấy từ chấm công." actions={<WeekNav path="/gio-lam" weekStart={weekStart} />} />
      <TeamHoursTable key={weekStart} people={people} stores={stores.filter((s) => shown.has(s.id)).map((s) => ({ id: s.id, name: s.name }))} />
    </>
  );
}
