import Link from "next/link";
import { redirect } from "next/navigation";
import { Users, UserCheck, CalendarClock, CalendarRange, FileClock, AlertTriangle } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getDashboard } from "@/server/services/dashboard";
import { PageHeader, Card, CardHeader } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { HeadcountChart, LaborCostChart } from "@/components/charts/dashboard-charts";
import { formatDate, formatDayShort } from "@/lib/format";
import { ReminderBanner } from "@/components/scheduling/reminder-banner";
import { ButtonLink } from "@/components/ui/button";
import { MyHome } from "@/components/employees/my-home";

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  // Tài khoản bật "Giao diện đơn giản" vào thẳng bản chữ to; vẫn mở được bản đầy đủ khi cần.
  if (user.simpleMode && can(user, "schedule.approve") && (await searchParams).ban !== "day-du") redirect("/don-gian");
  if (!can(user, "dashboard.view")) return <MyHome user={user} />;
  const d = await getDashboard(user);
  const t = d.totals;

  return (
    <>
      <PageHeader title="Tổng quan" subtitle={`Hôm nay, ${formatDate(d.today)} · ${user.role === "OWNER" ? "Tất cả cửa hàng" : "Cửa hàng được giao"}`} />

      <ReminderBanner user={user} />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard label="Tổng nhân viên" value={t.employees} icon={<Users className="size-5" />} hint={`${t.probation} thử việc · ${t.onLeave} tạm nghỉ`} />
        <StatCard label="Nhân viên đang làm" value={t.active} accent="xp" icon={<UserCheck className="size-5" />} progress={t.employees ? t.active / t.employees : 0} hint="Tỷ lệ trên tổng nhân viên" />
        <StatCard label="Ca làm hôm nay" value={`${t.todayFilled}/${t.todayShifts}`} accent="primary" icon={<CalendarClock className="size-5" />} progress={t.todayShifts ? t.todayFilled / t.todayShifts : 0} hint="Ca đã có người / tổng ca" />
        <StatCard label="Ca sắp tới (6 ngày)" value={t.upcomingShifts} icon={<CalendarRange className="size-5" />} />
        <StatCard label="Đơn xin nghỉ chờ duyệt" value={t.pendingLeaves} accent="gold" icon={<FileClock className="size-5" />} />
        <StatCard label="Ca thiếu người (3 ngày tới)" value={d.shortages.length} accent={d.shortages.length ? "danger" : "xp"} icon={<AlertTriangle className="size-5" />} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Thống kê từng cửa hàng" subtitle="Nhân sự và ca trong 7 ngày tới" />
          <div className="grid gap-3 p-5 md:grid-cols-3">
            {d.storeStats.map((s) => (
              <Link key={s.id} href={`/cua-hang/${s.id}`} className="rounded-xl border border-border p-4 transition hover:border-primary">
                <div className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: s.color }} aria-hidden />
                  <span className="font-display font-semibold">{s.name}</span>
                </div>
                <p className="mt-3 font-display text-2xl font-bold">{s.employees}<span className="ml-1 text-sm font-normal text-muted">nhân viên</span></p>
                <p className="mt-1 text-xs text-muted">{s.active} đang làm · {s.probation} thử việc · {s.onLeave} tạm nghỉ</p>
                <p className="mt-2 text-xs">
                  {s.weekShifts} ca tuần này
                  {s.weekUnfilled > 0 && <Badge tone="danger" className="ml-2">{s.weekUnfilled} ca thiếu</Badge>}
                </p>
              </Link>
            ))}
          </div>
          <div className="px-5 pb-5">
            <HeadcountChart data={d.storeStats.map((s) => ({ name: s.name, active: s.active, probation: s.probation, onLeave: s.onLeave }))} />
          </div>
        </Card>

        <Card>
          <CardHeader title="Cảnh báo thiếu nhân sự" subtitle="Ca chưa có người trong 3 ngày tới" />
          {d.shortages.length === 0 ? (
            <EmptyState title="Không có ca thiếu người" description="Mọi ca trong 3 ngày tới đều đã có nhân viên." />
          ) : (
            <ul className="max-h-[26rem] divide-y divide-border overflow-auto">
              {d.shortages.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <AlertTriangle className="size-4 shrink-0 text-danger" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{s.positionName} · {s.storeName}</p>
                    <p className="text-xs text-muted">{formatDayShort(s.date)} · {s.start}–{s.end}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Ca làm hôm nay" action={<ButtonLink href="/lich-lam-viec?xem=ngay" variant="ghost" className="px-2 py-1 text-xs">Xem lịch</ButtonLink>} />
          {d.todayShifts.length === 0 ? (
            <EmptyState title="Hôm nay chưa có ca nào" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wider text-muted">
                  <tr><th className="px-5 py-2">Giờ</th><th className="px-5 py-2">Cửa hàng</th><th className="px-5 py-2">Vị trí</th><th className="px-5 py-2">Nhân viên</th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {d.todayShifts.map((s) => (
                    <tr key={s.id}>
                      <td className="whitespace-nowrap px-5 py-2.5 tabular-nums">{s.start}–{s.end}</td>
                      <td className="px-5 py-2.5">{s.storeName}</td>
                      <td className="px-5 py-2.5">{s.positionName}</td>
                      <td className="px-5 py-2.5">{s.employeeName ?? <Badge tone="danger">Thiếu người</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Đơn xin nghỉ chờ duyệt" action={<ButtonLink href="/yeu-cau-ca?tab=nghi-phep" variant="ghost" className="px-2 py-1 text-xs">Xử lý</ButtonLink>} />
          {d.pendingLeaves.length === 0 ? (
            <EmptyState title="Không có đơn chờ duyệt" />
          ) : (
            <ul className="divide-y divide-border">
              {d.pendingLeaves.map((l) => (
                <li key={l.id} className="px-5 py-3 text-sm">
                  <p className="font-medium">{l.employeeName}</p>
                  <p className="text-xs text-muted">{l.storeName} · {formatDate(l.from)}{l.to !== l.from && ` → ${formatDate(l.to)}`} · {l.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {d.laborCost && (
        <Card className="mt-6">
          <CardHeader title="Chi phí nhân sự theo tháng" subtitle="SỐ LIỆU MẪU để minh họa – chưa phải lương thật" action={<Badge tone="gold">Mẫu</Badge>} />
          <div className="p-5">
            <LaborCostChart data={d.laborCost} series={d.storeStats.map((s) => ({ name: s.name, color: s.color }))} />
          </div>
        </Card>
      )}
    </>
  );
}
