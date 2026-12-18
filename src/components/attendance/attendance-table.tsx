"use client";
/** Bảng chấm công có tìm kiếm, lọc ca, cửa hàng, trạng thái và phân trang. Bấm một dòng để xem chi tiết và sửa. */
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { Drawer, inputClass } from "@/components/scheduling/ui";
import { ATTENDANCE_STATUS, type AttendanceStatus } from "@/domain/attendance/types";
import { formatDayShort } from "@/lib/format";
import type { AttendanceRow } from "@/server/services/attendance/records";
import { Difference, minutesText, Statuses, VisitDetail } from "./visit-detail";

const PAGE = 12;
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();

export function AttendanceTable({ rows, personal, showStore, showDate, empty }: { rows: AttendanceRow[]; personal?: boolean; showStore?: boolean; showDate?: boolean; empty: string }) {
  const [q, setQ] = useState("");
  const [store, setStore] = useState("");
  const [shift, setShift] = useState("");
  const [status, setStatus] = useState<AttendanceStatus | "">("");
  const [page, setPage] = useState(1);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const change = (f: () => void) => { f(); setPage(1); };
  const list = rows.filter((r) => fold(`${r.employeeName} ${r.code}`).includes(fold(q.trim())) && (!store || r.storeId === store) && (!shift || r.name === shift) && (!status || r.statuses.includes(status)));
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const at = Math.min(page, pages);
  const open = rows.find((r) => r.key === openKey);
  const stores = [...new Map(rows.map((r) => [r.storeId, r.storeName]))];
  const shifts = [...new Set(rows.map((r) => r.name))];
  const used = [...new Set(rows.flatMap((r) => r.statuses))];
  return (
    <Card>
      <div className="flex flex-wrap gap-2 border-b border-border p-4">
        {!personal && <input type="search" value={q} onChange={(e) => change(() => setQ(e.target.value))} placeholder="Tìm tên hoặc mã nhân viên" aria-label="Tìm nhân viên" className={`${inputClass} sm:w-60`} />}
        {showStore && stores.length > 1 && <select value={store} onChange={(e) => change(() => setStore(e.target.value))} aria-label="Cửa hàng" className={`${inputClass} sm:w-44`}><option value="">Mọi cửa hàng</option>{stores.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>}
        {shifts.length > 1 && <select value={shift} onChange={(e) => change(() => setShift(e.target.value))} aria-label="Ca làm" className={`${inputClass} sm:w-40`}><option value="">Mọi ca</option>{shifts.map((x) => <option key={x}>{x}</option>)}</select>}
        {used.length > 1 && <select value={status} onChange={(e) => change(() => setStatus(e.target.value as AttendanceStatus | ""))} aria-label="Trạng thái" className={`${inputClass} sm:w-44`}><option value="">Mọi trạng thái</option>{used.map((x) => <option key={x} value={x}>{ATTENDANCE_STATUS[x].label}</option>)}</select>}
      </div>
      {list.length === 0 ? <EmptyState title={rows.length ? "Không có dòng nào khớp bộ lọc" : empty} /> : (
        <>
          {/* Điện thoại: thẻ. Máy tính: bảng. */}
          <ul className="divide-y divide-border md:hidden">
            {list.slice((at - 1) * PAGE, at * PAGE).map((r) => (
              <li key={r.key}>
                <button type="button" onClick={() => setOpenKey(r.key)} className="grid w-full gap-1.5 p-4 text-left text-sm">
                  <span className="flex justify-between gap-2"><b>{personal ? formatDayShort(r.date) : r.employeeName}</b><span className="tabular-nums">{r.in || "--:--"} – {r.out || "--:--"}</span></span>
                  <span className="text-xs text-muted">{showDate && !personal && `${formatDayShort(r.date)}, `}{r.name}{showStore && `, ${r.storeName}`}{r.plannedIn && ` (${r.plannedIn}–${r.plannedOut})`}</span>
                  <Statuses row={r} />
                </button>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>{!personal && <th className="px-4 py-3">Nhân viên</th>}<th className="px-4 py-3">Ca</th><th className="px-4 py-3">Vào</th><th className="px-4 py-3">Ra</th><th className="px-4 py-3">Thực tế</th><th className="px-4 py-3">Tính lương</th><th className="px-4 py-3">So với lịch</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3"><span className="sr-only">Thao tác</span></th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {list.slice((at - 1) * PAGE, at * PAGE).map((r) => (
                  <tr key={r.key}>
                    {!personal && <td className="px-4 py-3"><b className="block">{r.employeeName}</b><span className="text-xs text-muted">{r.code}</span></td>}
                    <td className="px-4 py-3"><span className="block">{showDate && `${formatDayShort(r.date)}, `}{r.name}</span>{showStore && <span className="text-xs text-muted">{r.storeName}</span>}</td>
                    <td className="px-4 py-3 tabular-nums"><b className="block">{r.in || "–"}</b><span className="text-xs text-muted">{r.plannedIn && `lịch ${r.plannedIn}`}</span></td>
                    <td className="px-4 py-3 tabular-nums"><b className="block">{r.out || "–"}</b><span className="text-xs text-muted">{r.plannedOut && `lịch ${r.plannedOut}`}</span></td>
                    <td className="px-4 py-3">{r.actualMinutes ? minutesText(r.actualMinutes) : "–"}</td>
                    <td className="px-4 py-3 font-semibold">{r.settled ? minutesText(r.paidMinutes) : "–"}</td>
                    <td className="px-4 py-3"><Difference row={r} /></td>
                    <td className="px-4 py-3"><Statuses row={r} /></td>
                    <td className="px-4 py-3 text-right"><Button variant="secondary" className="whitespace-nowrap px-3 py-1.5" onClick={() => setOpenKey(r.key)} aria-label={`Xem ${r.employeeName}, ${r.name}`}>{r.canEdit ? "Xem, sửa" : "Xem"}</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3 text-sm text-muted">
        <span>{list.length} lượt, tính lương {minutesText(list.reduce((n, r) => n + r.paidMinutes, 0))}</span>
        {pages > 1 && (
          <span className="flex items-center gap-2">
            <button type="button" className="rounded-lg border border-border p-2 disabled:opacity-40" disabled={at <= 1} onClick={() => setPage(at - 1)} aria-label="Trang trước"><ChevronLeft className="size-4" /></button>
            <span className="tabular-nums">{at}/{pages}</span>
            <button type="button" className="rounded-lg border border-border p-2 disabled:opacity-40" disabled={at >= pages} onClick={() => setPage(at + 1)} aria-label="Trang sau"><ChevronRight className="size-4" /></button>
          </span>
        )}
      </div>
      {open && <Drawer title={open.employeeName} subtitle={open.storeName} onClose={() => setOpenKey(null)}><VisitDetail row={open} /></Drawer>}
    </Card>
  );
}
