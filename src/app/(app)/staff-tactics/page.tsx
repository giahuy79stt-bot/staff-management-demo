import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { vnNow } from "@/domain/scheduling/time";
import { getTactics } from "@/server/services/scheduling/tactics";
import { PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { TacticsBoard } from "@/components/tactics/tactics-board";
import { dateParam, oneParam } from "@/lib/search-params";

export const metadata: Metadata = { title: "Staff Tactics" };

export default async function StaffTacticsPage({ searchParams }: PageProps<"/staff-tactics">) {
  const user = await requireUser();
  if (!can(user, "schedule.create")) notFound();
  const q = await searchParams;
  const tactics = await getTactics(user, dateParam(q.ngay, vnNow().date));
  return (
    <>
      <PageHeader title="Staff Tactics" subtitle="Chọn ngày, cửa hàng và ca, rồi xếp đội hình cho từng ca." />
      {tactics.board.stores.length
        ? <TacticsBoard tactics={tactics} initial={{ storeId: oneParam(q.ch), workId: oneParam(q.ca) }} canCost={can(user, "employee.viewSalary")} />
        : <EmptyState title="Chưa có cửa hàng" description="Bạn chưa được giao cửa hàng nào. Hãy nhờ chủ doanh nghiệp cấp quyền." />}
    </>
  );
}
