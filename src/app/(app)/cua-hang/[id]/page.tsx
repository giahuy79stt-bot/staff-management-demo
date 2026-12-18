import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getStoreDetail } from "@/server/services/stores";
import { PageHeader, Card, CardHeader } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { Avatar } from "@/components/ui/avatar";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { StorePositions } from "@/components/stores/store-positions";
import { getPositionOptions } from "@/server/services/store-positions";
import { STORE_TYPE_LABEL } from "@/domain/labels";

export const metadata: Metadata = { title: "Chi tiết cửa hàng" };

export default async function StoreDetailPage({ params }: PageProps<"/cua-hang/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  if (!can(user, "store.view")) notFound();
  const d = await getStoreDetail(user, id);
  if (!d) notFound();
  const options = can(user, "store.manage") ? await getPositionOptions(user) : null;
  const max = Math.max(1, ...d.byPosition.map((p) => p.count));
  return (
    <>
      <PageHeader title={d.store.name} subtitle={`${STORE_TYPE_LABEL[d.store.type]} · ${d.store.address} · Quản lý: ${d.managers.map((m) => m.fullName).join(", ") || "chưa có"}`} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Nhân viên chính" value={d.staffCount} />
        <StatCard label="Đang làm" value={d.activeCount} accent="xp" progress={d.staffCount ? d.activeCount / d.staffCount : 0} />
        <StatCard label="Thử việc / Tạm nghỉ" value={`${d.probationCount} / ${d.onLeaveCount}`} accent="gold" />
        <StatCard label="Làm chéo từ cửa hàng khác" value={d.crossCount} />
      </div>
      {options && (
        <Card className="mt-6">
          <CardHeader title="Vị trí của cửa hàng" subtitle="Vị trí nào có ở đây thì mới xếp được vào ca" />
          <StorePositions storeId={d.store.id} current={d.store.positionIds} {...options} />
        </Card>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Nhân sự theo vị trí" subtitle="Số người được gán vị trí (gồm làm chéo)" />
          <ul className="grid gap-3 p-5">
            {d.byPosition.map(({ position, count }) => (
              <li key={position.id} className="text-sm">
                <div className="flex justify-between"><span>{position.name}</span><span className="font-display font-semibold">{count}</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-primary" style={{ width: `${(count / max) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Danh sách nhân viên" />
          {d.staff.length === 0 ? <EmptyState title="Cửa hàng chưa có nhân viên" /> : (
            <ul className="divide-y divide-border">
              {d.staff.map((e) => (
                <li key={e.id}>
                  <Link href={`/nhan-vien/${e.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2/60">
                    <Avatar name={e.fullName} src={e.avatarDataUrl} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{e.fullName}</span>
                      <span className="block text-xs text-muted">{e.code} · {e.jobTitle}</span>
                    </span>
                    {e.isCross && <Badge tone="primary">Làm chéo</Badge>}
                    <StatusBadge status={e.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
