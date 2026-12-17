import { CalendarDays } from "lucide-react";
import { getMyHome } from "@/server/services/dashboard";
import { PageHeader, Card, CardHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { formatDayShort } from "@/lib/format";
import type { UserAccount } from "@/domain/types";

/** Trang chủ của nhân viên: lịch làm sắp tới của chính mình. */
export async function MyHome({ user }: { user: UserAccount }) {
  const { employee, myShifts } = await getMyHome(user);
  return (
    <>
      <PageHeader
        title={`Xin chào, ${employee?.fullName.split(" ").at(-1) ?? user.displayName}!`}
        subtitle="Lịch làm đã công bố của bạn trong 2 tuần tới"
        actions={employee && <ButtonLink href={`/nhan-vien/${employee.id}`} variant="secondary">Xem hồ sơ của tôi</ButtonLink>}
      />
      <Card>
        <CardHeader title="Lịch làm của tôi" subtitle="Đăng ký ca, đổi ca, xin nghỉ sẽ có ở module Xếp ca" />
        {myShifts.length === 0 ? (
          <EmptyState title="Chưa có ca nào được công bố" description="Khi quản lý công bố lịch, ca của bạn sẽ hiện ở đây." />
        ) : (
          <ul className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
            {myShifts.map((s) => (
              <li key={s.id} className="flex items-center gap-3 rounded-xl border border-border p-4">
                <span className="rounded-xl bg-primary/15 p-2 text-primary"><CalendarDays className="size-5" aria-hidden /></span>
                <div>
                  <p className="font-display font-semibold">{formatDayShort(s.date)} · {s.start}–{s.end}</p>
                  <p className="text-sm text-muted">{s.positionName} · {s.storeName}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
