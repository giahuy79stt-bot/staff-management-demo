import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Users, UserCheck, Layers, ShieldCheck } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { listStoresOverview } from "@/server/services/stores";
import { PageHeader, Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { STORE_TYPE_LABEL } from "@/domain/labels";

export const metadata: Metadata = { title: "Cửa hàng" };

export default async function StoresPage() {
  const user = await requireUser();
  if (!can(user, "store.view")) notFound();
  const stores = await listStoresOverview(user);
  return (
    <>
      <PageHeader title="Cửa hàng" subtitle="Nhân sự, vị trí công việc và quản lý phụ trách từng cửa hàng" />
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {stores.map(({ store, managers, positions, staffCount, activeCount, probationCount, crossCount }) => (
          <Link key={store.id} href={`/cua-hang/${store.id}`} className="group">
            <Card className="h-full overflow-hidden transition group-hover:border-primary">
              <div className="h-2" style={{ background: store.color }} />
              <div className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-bold">{store.name}</h2>
                  <Badge>{STORE_TYPE_LABEL[store.type]}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted">{store.address}</p>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-surface-2 p-3"><Users className="mx-auto size-4 text-muted" aria-hidden /><p className="mt-1 font-display text-xl font-bold">{staffCount}</p><p className="text-xs text-muted">Nhân viên</p></div>
                  <div className="rounded-xl bg-surface-2 p-3"><UserCheck className="mx-auto size-4 text-xp" aria-hidden /><p className="mt-1 font-display text-xl font-bold">{activeCount}</p><p className="text-xs text-muted">Đang làm</p></div>
                  <div className="rounded-xl bg-surface-2 p-3"><Layers className="mx-auto size-4 text-primary" aria-hidden /><p className="mt-1 font-display text-xl font-bold">{crossCount}</p><p className="text-xs text-muted">Làm chéo</p></div>
                </div>
                {probationCount > 0 && <p className="mt-3 text-xs text-muted">{probationCount} nhân viên đang thử việc</p>}
                <p className="mt-4 flex items-center gap-2 text-sm"><ShieldCheck className="size-4 text-muted" aria-hidden />Quản lý: <span className="font-medium">{managers.map((m) => m.fullName).join(", ") || "Chưa có"}</span></p>
                <div className="mt-3 flex flex-wrap gap-1">{positions.map((p) => <Badge key={p.id} tone="primary">{p.name}</Badge>)}</div>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
