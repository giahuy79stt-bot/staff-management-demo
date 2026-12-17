"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Search, ChevronLeft, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { StatusBadge, StoreTag } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { CONTRACT_LABEL, STATUS_LABEL } from "@/domain/labels";
import { formatDate } from "@/lib/format";
import type { ContractType, EmployeeStatus } from "@/domain/types";

type Row = {
  id: string; code: string; fullName: string; avatarDataUrl?: string; phone: string; jobTitle: string;
  primaryStoreId: string; crossStoreIds: string[]; positionIds: string[]; contractType: ContractType; startDate: string; status: EmployeeStatus;
};
const PAGE_SIZE = 10;
const selectCls = "rounded-xl border border-border bg-surface px-3 py-2 text-sm";

/** Bỏ dấu tiếng Việt để tìm "nguyen" vẫn ra "Nguyễn". */
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

export function EmployeeTable({ employees, stores, positions }: { employees: Row[]; stores: { id: string; name: string; color: string }[]; positions: { id: string; name: string }[] }) {
  const [q, setQ] = useState("");
  const [store, setStore] = useState("");
  const [position, setPosition] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const storeById = Object.fromEntries(stores.map((s) => [s.id, s]));
  const posById = Object.fromEntries(positions.map((p) => [p.id, p.name]));

  const filtered = useMemo(() => {
    const k = fold(q.trim());
    return employees.filter(
      (e) =>
        (!k || fold(`${e.fullName} ${e.code} ${e.phone} ${e.jobTitle}`).includes(k)) &&
        (!store || e.primaryStoreId === store || e.crossStoreIds.includes(store)) &&
        (!position || e.positionIds.includes(position)) &&
        (!status || e.status === status),
    );
  }, [employees, q, store, position, status]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const reset = (fn: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { fn(e.target.value); setPage(1); };

  return (
    <Card>
      <div className="flex flex-wrap gap-2 border-b border-border p-4">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Tìm kiếm</span>
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted" aria-hidden />
          <input value={q} onChange={reset(setQ)} placeholder="Tìm theo tên, mã, số điện thoại…" className="w-full rounded-xl border border-border bg-surface py-2 pl-9 pr-3 text-sm" />
        </label>
        <select aria-label="Lọc theo cửa hàng" value={store} onChange={reset(setStore)} className={selectCls}>
          <option value="">Tất cả cửa hàng</option>
          {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select aria-label="Lọc theo vị trí" value={position} onChange={reset(setPosition)} className={selectCls}>
          <option value="">Tất cả vị trí</option>
          {positions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select aria-label="Lọc theo trạng thái" value={status} onChange={reset(setStatus)} className={selectCls}>
          <option value="">Mọi trạng thái</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      {rows.length === 0 ? (
        <EmptyState title="Không tìm thấy nhân viên" description="Thử đổi từ khóa hoặc bỏ bớt bộ lọc." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-3">Nhân viên</th>
                <th className="px-4 py-3">Cửa hàng</th>
                <th className="px-4 py-3">Vị trí</th>
                <th className="px-4 py-3">Hợp đồng</th>
                <th className="px-4 py-3">Bắt đầu</th>
                <th className="px-4 py-3">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((e) => (
                <tr key={e.id} className="transition hover:bg-surface-2/60">
                  <td className="px-4 py-3">
                    <Link href={`/nhan-vien/${e.id}`} className="flex items-center gap-3">
                      <Avatar name={e.fullName} src={e.avatarDataUrl} size={36} />
                      <span>
                        <span className="block font-semibold hover:text-primary">{e.fullName}</span>
                        <span className="block text-xs text-muted">{e.code} · {e.jobTitle}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {storeById[e.primaryStoreId] && <StoreTag name={storeById[e.primaryStoreId].name} color={storeById[e.primaryStoreId].color} />}
                      {e.crossStoreIds.map((s) => storeById[s] && <StoreTag key={s} name={`+ ${storeById[s].name}`} color={storeById[s].color} muted />)}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted">{e.positionIds.map((p) => posById[p]).join(", ")}</td>
                  <td className="px-4 py-3">{CONTRACT_LABEL[e.contractType]}</td>
                  <td className="px-4 py-3 tabular-nums">{formatDate(e.startDate)}</td>
                  <td className="px-4 py-3"><StatusBadge status={e.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm text-muted">
        <span>{filtered.length} kết quả</span>
        <div className="flex items-center gap-2">
          <button className="rounded-lg border border-border p-1.5 disabled:opacity-40" disabled={current <= 1} onClick={() => setPage(current - 1)} aria-label="Trang trước"><ChevronLeft className="size-4" /></button>
          <span className="tabular-nums">Trang {current}/{pages}</span>
          <button className="rounded-lg border border-border p-1.5 disabled:opacity-40" disabled={current >= pages} onClick={() => setPage(current + 1)} aria-label="Trang sau"><ChevronRight className="size-4" /></button>
        </div>
      </div>
    </Card>
  );
}
