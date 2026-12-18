import type { Metadata } from "next";
import { requireUser } from "@/server/auth/session";
import { addDays, vnNow } from "@/domain/scheduling/time";
import { getMyAttendance } from "@/server/services/attendance/records";
import { oneParam } from "@/lib/search-params";
import { PageHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/states";
import { ScanPanel } from "@/components/attendance/scan-panel";
import { AttendanceTable } from "@/components/attendance/attendance-table";

export const metadata: Metadata = { title: "Chấm công của tôi" };
const DAYS = 30;

export default async function ScanPage({ searchParams }: PageProps<"/quet">) {
  const user = await requireUser();
  const token = oneParam((await searchParams).m);
  if (!user.employeeId) return <Notice tone="error">Tài khoản này chưa gắn với hồ sơ nhân viên nên không chấm công được.</Notice>;
  const today = vnNow().date;
  const rows = (await getMyAttendance(user, addDays(today, -DAYS), today)).reverse();
  return (
    <>
      <PageHeader title="Chấm công của tôi" subtitle={`Lịch sử ${DAYS} ngày gần đây`} />
      <div className="mb-6 max-w-xl">
        {token ? <ScanPanel key={token} token={token} /> : <Notice tone="info">Để vào ca hoặc ra ca, mở camera điện thoại và quét mã QR trên màn hình ở quán.</Notice>}
      </div>
      <AttendanceTable rows={rows} personal showStore showDate empty="Chưa có lượt làm nào" />
    </>
  );
}
