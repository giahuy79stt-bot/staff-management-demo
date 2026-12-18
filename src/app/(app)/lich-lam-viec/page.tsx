import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getBoard, getMonth } from "@/server/services/scheduling/board";
import { addDays, vnNow, weekStartOf } from "@/domain/scheduling/time";
import { PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { ScheduleBoard, type BoardView } from "@/components/scheduling/schedule-board";
import { dateParam, oneParam } from "@/lib/search-params";

export const metadata: Metadata = { title: "Lịch làm việc" };

export default async function SchedulePage({ searchParams }: PageProps<"/lich-lam-viec">) {
  const user = await requireUser();
  if (!can(user, "schedule.create")) redirect("/lich-cua-toi");
  const q = await searchParams;
  const view: BoardView = (["ngay", "tuan", "thang"] as const).find((v) => v === oneParam(q.xem)) ?? "tuan";
  const date = dateParam(q.ngay, vnNow().date);
  const board = await getBoard(user, weekStartOf(date));
  const storeId = board.stores.some((s) => s.store.id === q.ch) ? oneParam(q.ch) : "";
  const employeeId = oneParam(q.nv);
  const monthStart = weekStartOf(`${date.slice(0, 7)}-01`);
  const month = view === "thang" ? await getMonth(user, monthStart, addDays(monthStart, 41), { storeId: storeId || undefined, employeeId: employeeId || undefined }) : null;
  return (
    <>
      <PageHeader
        title="Lịch làm việc"
        subtitle={user.role === "OWNER" ? "Theo dõi, duyệt và công bố lịch của các cửa hàng" : "Xếp ca cho cửa hàng được giao rồi gửi chủ doanh nghiệp duyệt"}
        actions={<><ButtonLink href="/yeu-cau-ca" variant="secondary">Yêu cầu ca</ButtonLink><ButtonLink href="/cau-hinh-xep-ca" variant="secondary">Cấu hình</ButtonLink></>}
      />
      <ScheduleBoard board={board} month={month} params={{ view, date, storeId, employeeId }} />
    </>
  );
}
