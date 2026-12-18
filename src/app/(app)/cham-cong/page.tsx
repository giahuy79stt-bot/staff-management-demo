import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, Clock, LogIn, QrCode } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can, storeScope } from "@/domain/permissions";
import { addDays, dayNumber, vnNow } from "@/domain/scheduling/time";
import type { AttendanceStatus } from "@/domain/attendance/types";
import { repo } from "@/server/repositories";
import { getAttendance, getAttendanceSettings } from "@/server/services/attendance/records";
import { dateParam, oneParam } from "@/lib/search-params";
import { cn, formatDayShort } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { AttendanceTable } from "@/components/attendance/attendance-table";
import { AttendanceSettingsForm } from "@/components/attendance/settings-form";

export const metadata: Metadata = { title: "Chấm công" };
const TABS = [["tong-quan", "Tổng quan chấm công"], ["cua-hang", "Theo cửa hàng"], ["lich-su", "Lịch sử chấm công"]] as const;
const inputClass = "rounded-xl border border-border bg-surface px-3 py-2 text-sm";
const LOOK_BACK = 14;
const MAX_DAYS = 62;

export default async function AttendancePage({ searchParams }: PageProps<"/cham-cong">) {
  const user = await requireUser();
  if (!can(user, "attendance.manage")) notFound();
  const q = await searchParams;
  const tab = TABS.find(([id]) => id === oneParam(q.tab))?.[0] ?? "tong-quan";
  const today = vnNow().date;
  const date = dateParam(q.ngay, today);
  const scope = storeScope(user);
  const stores = (await repo.stores.list()).filter((s) => s.active && (!scope || scope.includes(s.id)));
  const store = stores.find((s) => s.id === oneParam(q.ch)) ?? stores[0];
  const link = (over: Record<string, string>) => `/cham-cong?${new URLSearchParams({ tab, ngay: date, ...(tab === "cua-hang" && store ? { ch: store.id } : {}), ...over })}`;

  return (
    <>
      <PageHeader title="Chấm công" subtitle="Giờ vào, giờ ra thực tế so với lịch đã công bố" />
      <nav className="mb-5 flex gap-1 overflow-x-auto border-b border-border" aria-label="Các phần chấm công">
        {TABS.map(([id, label]) => <Link key={id} href={`/cham-cong?tab=${id}`} aria-current={tab === id ? "page" : undefined} className={cn("whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium", tab === id ? "border-primary text-primary" : "border-transparent text-muted hover:text-text")}>{label}</Link>)}
      </nav>
      {tab === "lich-su" ? <History /> : tab === "cua-hang" ? <ByStore /> : <Overview />}
    </>
  );

  function DayPicker() {
    return (
      <form className="flex flex-wrap items-center gap-2" action="/cham-cong">
        <input type="hidden" name="tab" value={tab} />
        {tab === "cua-hang" && store && <input type="hidden" name="ch" value={store.id} />}
        <input key={date} type="date" name="ngay" defaultValue={date} aria-label="Chọn ngày" className={`${inputClass} w-40`} />
        <Button variant="secondary">Xem ngày này</Button>
        {date !== today && <ButtonLink href={link({ ngay: today })} variant="ghost">Về hôm nay</ButtonLink>}
      </form>
    );
  }

  async function Overview() {
    const [rows, recent] = await Promise.all([getAttendance(user, date, date), getAttendance(user, addDays(today, -LOOK_BACK), today)]);
    const count = (s: AttendanceStatus) => rows.filter((r) => r.statuses.includes(s)).length;
    const waiting = recent.filter((r) => r.statuses.includes("NEEDS_CHECK")).reverse();
    return (
      <div className="grid gap-6">
        <DayPicker />
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard label="Đang làm" value={count("IN")} icon={<LogIn className="size-4" aria-hidden />} hint={`Đã tan ca ${count("DONE")}, chưa vào ${count("NOT_IN")}`} />
          <StatCard label="Đi trễ, về sớm" value={rows.filter((r) => r.statuses.includes("LATE") || r.statuses.includes("EARLY")).length} accent="gold" icon={<Clock className="size-4" aria-hidden />} hint={`Trễ ${count("LATE")}, về sớm ${count("EARLY")}`} />
          <StatCard label="Ngoài lịch" value={count("OFF_SCHEDULE")} accent="xp" hint="Vẫn được tính giờ" />
          <StatCard label="Cần xác nhận" value={waiting.length} accent="danger" icon={<AlertTriangle className="size-4" aria-hidden />} hint={`Trong ${LOOK_BACK} ngày qua`} />
        </div>
        <section><h2 className="mb-3 font-display text-lg font-semibold">Các lượt {formatDayShort(date)}</h2><AttendanceTable key={date} rows={rows} showStore empty="Ngày này chưa có ca nào được công bố" /></section>
        <section><h2 className="mb-1 font-display text-lg font-semibold">Cần xác nhận</h2><p className="mb-3 text-sm text-muted">Thiếu giờ vào hoặc giờ ra nên chưa tính lương. Bấm vào từng dòng để bổ sung.</p><AttendanceTable rows={waiting} showStore showDate empty="Không còn lượt nào cần xác nhận" /></section>
      </div>
    );
  }

  async function ByStore() {
    if (!store) return <p className="text-muted">Bạn chưa được giao cửa hàng nào.</p>;
    const [rows, settings] = await Promise.all([getAttendance(user, date, date), getAttendanceSettings(user)]);
    const own = settings.find((s) => s.storeId === store.id);
    return (
      <div className="grid gap-5">
        <div className="flex flex-wrap gap-2">
          {stores.map((s) => <Link key={s.id} href={link({ ch: s.id })} aria-current={s.id === store.id ? "true" : undefined} className={cn("flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold", s.id === store.id ? "border-primary bg-primary/15" : "border-border text-muted")}><span className="size-2.5 rounded-full" style={{ background: s.color }} aria-hidden />{s.name}</Link>)}
        </div>
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="max-w-md text-sm text-muted">Mở màn hình QR trên máy tính hoặc máy tính bảng ở quán để nhân viên quét.</p>
          <ButtonLink href={`/cham-cong/qr/${store.id}`}><QrCode className="size-4" aria-hidden />Màn hình QR {store.name}</ButtonLink>
        </Card>
        <DayPicker />
        <AttendanceTable key={store.id + date} rows={rows.filter((r) => r.storeId === store.id)} empty="Ngày này chưa có ca nào được công bố" />
        {can(user, "store.manage") && own && <Card className="p-4"><details><summary className="cursor-pointer font-semibold">Cấu hình chấm công {store.name}</summary><AttendanceSettingsForm key={store.id} settings={own} /></details></Card>}
      </div>
    );
  }

  async function History() {
    const to = dateParam(q.den, today);
    const start = dateParam(q.tu, addDays(to, -13));
    // Giới hạn khoảng xem để trang luôn nhanh.
    const from = start > to || dayNumber(to) - dayNumber(start) >= MAX_DAYS ? addDays(to, -(MAX_DAYS - 1)) : start;
    const rows = (await getAttendance(user, from, to)).reverse();
    return (
      <div className="grid gap-5">
        <form className="flex flex-wrap items-end gap-2 text-sm" action="/cham-cong">
          <input type="hidden" name="tab" value="lich-su" />
          <label className="grid gap-1">Từ ngày<input key={from} type="date" name="tu" defaultValue={from} className={`${inputClass} w-40`} /></label>
          <label className="grid gap-1">Đến ngày<input key={to} type="date" name="den" defaultValue={to} className={`${inputClass} w-40`} /></label>
          <Button variant="secondary">Xem</Button>
          <span className="self-center text-xs text-muted">Tối đa {MAX_DAYS} ngày mỗi lần xem.</span>
        </form>
        <AttendanceTable key={from + to} rows={rows} showStore showDate empty="Không có lượt làm nào trong khoảng này" />
      </div>
    );
  }
}
