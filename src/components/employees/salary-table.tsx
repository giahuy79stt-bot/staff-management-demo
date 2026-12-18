"use client";
/** Bảng lương hợp đồng của mọi nhân viên – chỉ xem. Mỗi lần mở trang đã được ghi nhật ký ở máy chủ. */
import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { StatusBadge, StoreTag } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { CONTRACT_LABEL, PAY_TYPE_LABEL } from "@/domain/labels";
import { formatVnd } from "@/lib/format";
import type { SalaryRow } from "@/server/services/salary";

const PAGE_SIZE = 10;
const selectCls = "rounded-xl border border-border bg-surface px-3 py-2 text-sm";
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

export function SalaryTable({ rows, stores }: { rows: SalaryRow[]; stores: { id: string; name: string; color: string }[] }) {
  const [q, setQ] = useState("");
  const [store, setStore] = useState("");
  const [pay, setPay] = useState("");
  const [page, setPage] = useState(1);
  const k = fold(q.trim());
  const filtered = rows.filter((e) => (!k || fold(`${e.fullName} ${e.code} ${e.jobTitle}`).includes(k)) && (!store || e.primaryStoreId === store) && (!pay || e.payType === pay));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const reset = (fn: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { fn(e.target.value); setPage(1); };

  return (
    <Card>
      <div className="flex flex-wrap gap-2 border-b border-border p-4">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Tìm kiếm</span>
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted" aria-hidden />
          <input value={q} onChange={reset(setQ)} placeholder="Tìm theo tên, mã, chức danh…" className="w-full rounded-xl border border-border bg-surface py-2 pl-9 pr-3 text-sm" />
        </label>
        <select aria-label="Lọc theo cửa hàng" value={store} onChange={reset(setStore)} className={selectCls}>
          <option value="">Tất cả cửa hàng</option>
          {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select aria-label="Lọc theo hình thức trả lương" value={pay} onChange={reset(setPay)} className={selectCls}>
          <option value="">Mọi hình thức trả lương</option>
          {Object.entries(PAY_TYPE_LABEL).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? <EmptyState title="Không tìm thấy nhân viên" description="Thử từ khóa hoặc bộ lọc khác." /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted">
              <tr><th className="px-4 py-3">Nhân viên</th><th className="px-4 py-3">Cửa hàng chính</th><th className="px-4 py-3">Hợp đồng</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3 text-right">Mức lương</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((e) => {
                const s = stores.find((x) => x.id === e.primaryStoreId);
                return (
                  <tr key={e.id}>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-3">
                        <Avatar name={e.fullName} src={e.avatarDataUrl} size={36} />
                        <span>
                          {e.canOpen ? <Link href={`/nhan-vien/${e.id}`} className="block font-semibold hover:text-primary">{e.fullName}</Link> : <span className="block font-semibold">{e.fullName}</span>}
                          <span className="block text-xs text-muted">{e.code} · {e.jobTitle}</span>
                        </span>
                      </span>
                    </td>
                    <td className="px-4 py-3">{s && <StoreTag name={s.name} color={s.color} />}</td>
                    <td className="px-4 py-3">{CONTRACT_LABEL[e.contractType]}</td>
                    <td className="px-4 py-3"><StatusBadge status={e.status} /></td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {e.contractSalary ? <><b>{formatVnd(e.contractSalary)}</b><span className="text-muted">{e.payType === "HOURLY" ? "/giờ" : "/tháng"}</span></> : <span className="text-warning">Chưa cập nhật</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm text-muted">
        <span>{filtered.length} kết quả</span>
        <div className="flex items-center gap-2">
          <button type="button" className="rounded-lg border border-border p-1.5 disabled:opacity-40" disabled={current <= 1} onClick={() => setPage(current - 1)} aria-label="Trang trước"><ChevronLeft className="size-4" /></button>
          <span className="tabular-nums">Trang {current}/{pages}</span>
          <button type="button" className="rounded-lg border border-border p-1.5 disabled:opacity-40" disabled={current >= pages} onClick={() => setPage(current + 1)} aria-label="Trang sau"><ChevronRight className="size-4" /></button>
        </div>
      </div>
    </Card>
  );
}
