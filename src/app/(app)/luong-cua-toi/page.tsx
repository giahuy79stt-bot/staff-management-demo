import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { formatDate, formatVnd } from "@/lib/format";
import { getMyPayslips } from "@/server/services/payroll/periods";
import { Badge } from "@/components/ui/badge";
import { Card, PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { SlipView } from "@/components/payroll/slip-view";

export const metadata: Metadata = { title: "Lương của tôi" };

export default async function MyPayPage() {
  const user = await requireUser();
  if (!user.employeeId) notFound();
  const { slips, storeNames } = await getMyPayslips(user);
  return (
    <>
      <PageHeader title="Lương của tôi" subtitle="Phiếu lương đã được Chủ duyệt. Thấy sai, hãy báo quản lý." />
      {!slips.length ? <Card><EmptyState title="Chưa có phiếu lương nào" description="Phiếu lương hiện ở đây sau khi được duyệt." /></Card> : (
        <div className="grid max-w-3xl gap-4">
          {slips.map((s, i) => (
            <Card key={s.id}>
              <details open={i === 0}>
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-5"><span><b className="block text-lg">{s.name}{s.correction && " (điều chỉnh)"}</b><span className="text-sm text-muted">{formatDate(s.from)} – {formatDate(s.to)}</span></span><span className="text-right"><b className="block font-display text-xl tabular-nums">{formatVnd(s.slip.net)}</b><Badge tone={s.paidOn ? "xp" : "gold"}>{s.paidOn ? `Đã trả ${formatDate(s.paidOn)}` : "Chờ trả"}</Badge></span></summary>
                <div className="border-t border-border p-5"><SlipView slip={s.slip} storeNames={storeNames} /></div>
              </details>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
