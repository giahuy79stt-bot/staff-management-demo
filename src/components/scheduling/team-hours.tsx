"use client";
/** Giờ dự kiến và giờ thực tế theo từng người; bấm vào một người để xem và sửa từng ca. */
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { hoursText } from "@/domain/scheduling/time";
import { VisitDetail } from "@/components/attendance/visit-detail";
import type { TeamHours } from "@/server/services/scheduling/hours";
import { Drawer, inputClass } from "./ui";

type Person = TeamHours[number];
const PAGE_SIZE = 10;
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

function Difference({ p }: { p: Person }) {
  const d = p.actual - p.plannedConfirmed;
  if (!p.rows.some((r) => r.settled)) return <span className="text-muted">–</span>;
  if (Math.abs(d) < 0.01) return <span className="text-muted">Đúng kế hoạch</span>;
  return <span className={d < 0 ? "text-danger" : "text-warning"}>{d < 0 ? "Thiếu" : "Dư"} {hoursText(Math.abs(d))}</span>;
}

export function TeamHoursTable({ people, stores }: { people: TeamHours; stores: { id: string; name: string }[] }) {
  const [q, setQ] = useState("");
  const [store, setStore] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = people.filter((p) => fold(p.name).includes(fold(q.trim())) && (!store || p.storeIds.includes(store)) && (!waiting || p.waiting > 0));
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const open = people.find((p) => p.id === openId);

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
        <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Tìm theo tên…" aria-label="Tìm theo tên" className={`${inputClass} min-w-44 flex-1 sm:w-auto`} />
        {stores.length > 1 && (
          <select value={store} onChange={(e) => { setStore(e.target.value); setPage(1); }} aria-label="Cửa hàng" className={`${inputClass} sm:w-44`}>
            <option value="">Tất cả cửa hàng</option>
            {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={waiting} onChange={(e) => { setWaiting(e.target.checked); setPage(1); }} className="size-4 accent-[var(--primary)]" />Chỉ người còn ca cần xác nhận</label>
      </div>
      {list.length === 0 ? <EmptyState title={people.length ? "Không có ai khớp bộ lọc" : "Tuần này chưa có lịch công bố"} description={people.length ? undefined : "Giờ làm chỉ tính từ lịch đã công bố."} /> : (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted">
              <tr><th className="px-4 py-3">Nhân viên</th><th className="px-4 py-3 text-right">Dự kiến</th><th className="px-4 py-3 text-right">Thực tế</th><th className="px-4 py-3">Chênh lệch</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3"><span className="sr-only">Thao tác</span></th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {list.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3"><span className="block font-semibold">{p.name}</span><span className="block text-xs text-muted">{p.jobTitle} · {p.rows.length} ca</span></td>
                  <td className="px-4 py-3 text-right tabular-nums">{hoursText(p.planned)}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{p.rows.some((r) => r.settled) ? hoursText(p.actual) : "–"}</td>
                  <td className="px-4 py-3"><Difference p={p} /></td>
                  <td className="px-4 py-3">{p.waiting ? <Badge tone="gold">{p.waiting} ca cần xác nhận</Badge> : p.rows.every((r) => r.settled) ? <Badge tone="xp">Đã xong</Badge> : <Badge>Chưa tới giờ</Badge>}</td>
                  <td className="px-4 py-3 text-right"><Button variant="secondary" className="whitespace-nowrap px-3 py-1.5" onClick={() => setOpenId(p.id)} aria-label={`Xem từng ca của ${p.name}`}>Xem từng ca</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm text-muted">
        <span>{list.length} người</span>
        <div className="flex items-center gap-2">
          <button type="button" className="rounded-lg border border-border p-1.5 disabled:opacity-40" disabled={current <= 1} onClick={() => setPage(current - 1)} aria-label="Trang trước"><ChevronLeft className="size-4" /></button>
          <span className="tabular-nums">Trang {current}/{pages}</span>
          <button type="button" className="rounded-lg border border-border p-1.5 disabled:opacity-40" disabled={current >= pages} onClick={() => setPage(current + 1)} aria-label="Trang sau"><ChevronRight className="size-4" /></button>
        </div>
      </div>
      {open && (
        <Drawer title={open.name} subtitle={`Dự kiến ${hoursText(open.planned)} · thực tế ${hoursText(open.actual)}`} onClose={() => setOpenId(null)}>
          {open.isMe && <p className="rounded-xl bg-surface-2 p-3 text-sm">Bạn không tự sửa giờ của mình. Chủ doanh nghiệp sẽ sửa khi cần.</p>}
          {open.rows.map((r) => <VisitDetail key={r.key} row={r} />)}
        </Drawer>
      )}
    </Card>
  );
}
