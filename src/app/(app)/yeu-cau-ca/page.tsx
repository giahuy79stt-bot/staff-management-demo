import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getInbox, getTeamAvailability } from "@/server/services/scheduling/requests";
import { getPolicy } from "@/server/services/scheduling/policy";
import { addDays, vnNow } from "@/domain/scheduling/time";
import { PageHeader } from "@/components/ui/card";
import { Inbox, type InboxTab } from "@/components/scheduling/inbox";
import { oneParam, weekParam } from "@/lib/search-params";

export const metadata: Metadata = { title: "Yêu cầu ca" };

export default async function InboxPage({ searchParams }: PageProps<"/yeu-cau-ca">) {
  const user = await requireUser();
  if (!can(user, "schedule.create")) notFound();
  const q = await searchParams;
  const tab: InboxTab = (["lich-ranh", "dang-ky", "doi-ca", "nghi-phep"] as const).find((t) => t === oneParam(q.tab)) ?? "lich-ranh";
  const weekStart = weekParam(q.tuan, addDays(vnNow().date, 7));
  const [data, team, policy] = await Promise.all([getInbox(user), getTeamAvailability(user, weekStart), getPolicy(user)]);
  return (
    <>
      <PageHeader title="Yêu cầu ca" subtitle="Thời gian rảnh, đăng ký ca, đổi ca và nghỉ phép của nhân viên" />
      <Inbox data={data} team={team} weekStart={weekStart} tab={tab} stores={policy.stores.map((s) => ({ id: s.id, name: s.name }))} />
    </>
  );
}
