"use client";
import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { Drawer, inputClass, Result, Tabs, useAction } from "@/components/scheduling/ui";
import { PAYROLL_STATUS } from "@/domain/payroll/types";
import { formatDate, formatVnd } from "@/lib/format";
import { createPeriodAction } from "@/server/actions/payroll";
import type { PeriodList as Data } from "@/server/services/payroll/periods";

type Period = Data["periods"][number];
type Tab = "overview" | "calc" | "review" | "owner" | "paid" | "all";
const inTab: Record<Exclude<Tab, "overview">, (p: Period) => boolean> = {
  calc: (p) => p.status === "DRAFT" || p.status === "CALCULATED",
  review: (p) => p.status === "MANAGER_REVIEW" && !p.reviewed,
  owner: (p) => p.status === "MANAGER_REVIEW" && p.reviewed,
  paid: (p) => p.status === "PAID" || p.status === "OWNER_APPROVED",
  all: () => true,
};

export function PeriodList({ data, isOwner, suggested }: { data: Data; isOwner: boolean; suggested: { name: string; from: string; to: string } }) {
  const [tab, setTab] = useState<Tab>(isOwner ? "overview" : "review");
  const [creating, setCreating] = useState(false);
  const count = (t: Exclude<Tab, "overview">) => data.periods.filter(inTab[t]).length;
  const list = tab === "overview" ? data.periods.slice(0, 5) : data.periods.filter(inTab[tab]);
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs label="Các phần bảng lương" value={tab} onChange={setTab} options={[...(isOwner ? ([["overview", "Tổng quan lương"]] as [Tab, string][]) : []), ["calc", "Tính lương", count("calc")], ["review", "Chờ kiểm tra", count("review")], ["owner", "Chờ Chủ duyệt", count("owner")], ["paid", "Đã duyệt, thanh toán"], ["all", "Lịch sử bảng lương"]]} />
        {isOwner && <Button className="min-h-11" onClick={() => setCreating(true)}><Plus className="size-4" aria-hidden />Tạo kỳ lương</Button>}
      </div>
      {tab === "overview" && data.costs && <Costs costs={data.costs} />}
      <Card>
        {tab === "overview" && <p className="border-b border-border px-5 py-4 font-semibold">Kỳ lương gần đây</p>}
        {!list.length ? <EmptyState title="Chưa có kỳ lương nào ở mục này" /> : (
          <ul className="divide-y divide-border">
            {list.map((p) => (
              <li key={p.id}>
                <Link href={`/bang-luong/${p.id}`} className="grid gap-x-4 gap-y-1 px-5 py-4 text-sm hover:bg-surface-2/60 sm:grid-cols-[1.5fr_1fr_auto] sm:items-center">
                  <span><b className="block text-base">{p.name}</b><span className="text-xs text-muted">{formatDate(p.from)} – {formatDate(p.to)}</span></span>
                  <span className="text-muted">{p.version ? `${p.people} người, phiên bản ${p.version}` : "Chưa tính"}{p.total && p.version > 0 && <b className="block text-text tabular-nums">{formatVnd(p.total.net)}{!p.total.approved && <span className="font-normal text-muted"> (chưa duyệt)</span>}</b>}</span>
                  <span className="flex flex-wrap gap-1"><Badge tone={PAYROLL_STATUS[p.status].tone}>{PAYROLL_STATUS[p.status].label}</Badge>{p.correcting && <Badge tone="warning">Đang điều chỉnh</Badge>}{p.problems > 0 && <Badge tone="danger">{p.problems} chỗ thiếu dữ liệu</Badge>}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {creating && <Drawer title="Tạo kỳ lương" onClose={() => setCreating(false)}><CreatePeriod suggested={suggested} onDone={() => setCreating(false)} /></Drawer>}
    </div>
  );
}

function CreatePeriod({ suggested, onDone }: { suggested: { name: string; from: string; to: string }; onDone: () => void }) {
  const { pending, result, run } = useAction();
  return (
    <form className="grid gap-4 text-sm" onSubmit={(e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)); run(() => createPeriodAction(f), onDone); }}>
      <label className="grid gap-1">Tên kỳ<input name="name" required defaultValue={suggested.name} maxLength={60} className={inputClass} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1">Từ ngày<input type="date" name="from" required defaultValue={suggested.from} className={inputClass} /></label>
        <label className="grid gap-1">Đến ngày<input type="date" name="to" required defaultValue={suggested.to} className={inputClass} /></label>
      </div>
      <p className="text-muted">Mỗi ngày chỉ thuộc một kỳ lương, nên một ca không thể trả hai lần.</p>
      <Result result={result} />
      <Button className="min-h-11" disabled={pending}>{pending ? "Đang tạo…" : "Tạo kỳ lương"}</Button>
    </form>
  );
}

/** Chi phí theo kỳ đã duyệt, mỗi cửa hàng một màu kèm số tiền. */
function Costs({ costs }: { costs: NonNullable<Data["costs"]> }) {
  if (!costs.length) return <Card><EmptyState title="Chưa có kỳ lương nào được duyệt" description="Tổng chi phí nhân sự hiện ở đây sau khi bạn duyệt kỳ lương đầu tiên." /></Card>;
  const total = (c: (typeof costs)[number]) => c.stores.reduce((n, s) => n + s.amount, 0);
  const max = Math.max(...costs.map(total), 1);
  return (
    <Card className="grid gap-4 p-5">
      <h2 className="font-display text-lg font-semibold">Tổng chi phí nhân sự theo kỳ</h2>
      {costs.slice(-6).map((c) => (
        <div key={c.name} className="grid gap-1.5 text-sm">
          <p className="flex justify-between gap-3"><b>{c.name}</b><b className="tabular-nums">{formatVnd(total(c))}</b></p>
          <div className="flex h-4 gap-0.5 overflow-hidden rounded" style={{ width: `${Math.max(2, (total(c) / max) * 100)}%` }} aria-hidden>{c.stores.filter((s) => s.amount > 0).map((s) => <span key={s.name} style={{ flexGrow: s.amount, background: s.color }} />)}</div>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">{c.stores.filter((s) => s.amount).map((s) => <span key={s.name} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: s.color }} aria-hidden />{s.name} {formatVnd(s.amount)}</span>)}</p>
        </div>
      ))}
    </Card>
  );
}
