"use client";
/** Chi tiết một lượt làm: lần quét gốc, lịch sử sửa và phần sửa giờ cho quản lý. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { inputClass, Result, useAction } from "@/components/scheduling/ui";
import { ATTENDANCE_STATUS } from "@/domain/attendance/types";
import { formatDate, formatDayShort } from "@/lib/format";
import { adjustAttendanceAction } from "@/server/actions/attendance";
import type { AttendanceRow } from "@/server/services/attendance/records";

export const minutesText = (m: number) => {
  const [h, r] = [Math.floor(Math.abs(m) / 60), Math.abs(m) % 60];
  return h ? `${h} giờ${r ? ` ${r} phút` : ""}` : `${r} phút`;
};
export function Statuses({ row }: { row: AttendanceRow }) {
  return <span className="flex flex-wrap gap-1">{row.statuses.map((s) => <Badge key={s} tone={ATTENDANCE_STATUS[s].tone}>{ATTENDANCE_STATUS[s].label}</Badge>)}</span>;
}
export function Difference({ row }: { row: AttendanceRow }) {
  if (!row.settled || row.absent || !row.plannedMinutes) return <span className="text-muted">–</span>;
  const d = row.actualMinutes - row.plannedMinutes;
  if (!d) return <span className="text-muted">Đúng lịch</span>;
  return <span className={d < 0 ? "text-danger" : "text-warning"}>{d < 0 ? "Thiếu" : "Dư"} {minutesText(d)}</span>;
}

export function VisitDetail({ row: r }: { row: AttendanceRow }) {
  return (
    <section className="grid gap-3 rounded-xl border border-border p-4 text-sm">
      <div>
        <p className="font-semibold">{formatDayShort(r.date)}, {r.name}</p>
        <p className="text-xs text-muted">{r.storeName}{r.plannedIn ? `, theo lịch ${r.plannedIn}–${r.plannedOut} (${minutesText(r.plannedMinutes)})` : ", không có trong lịch"}</p>
      </div>
      <Statuses row={r} />
      <dl className="grid grid-cols-2 gap-2">
        <div><dt className="text-xs text-muted">Giờ vào</dt><dd className="font-semibold tabular-nums">{r.in || "Chưa có"}</dd></div>
        <div><dt className="text-xs text-muted">Giờ ra</dt><dd className="font-semibold tabular-nums">{r.out || "Chưa có"}</dd></div>
        <div><dt className="text-xs text-muted">Được tính lương</dt><dd className="font-semibold">{r.settled ? minutesText(r.paidMinutes) : "Chưa tính"}</dd></div>
        <div><dt className="text-xs text-muted">So với lịch</dt><dd><Difference row={r} /></dd></div>
      </dl>
      {(r.scans.length > 0 || r.edits.length > 0) && (
        <details>
          <summary className="cursor-pointer text-muted">Lịch sử: {r.scans.length} lần quét, {r.edits.length} lần sửa</summary>
          <ul className="mt-2 grid gap-2 text-xs">
            {r.scans.map((s) => <li key={s.id}>Quét {s.kind === "CHECK_IN" ? "vào" : "ra"} lúc <b>{s.time}</b> <span className="text-muted">({s.device})</span></li>)}
            {r.edits.map((e) => <li key={e.id}><b>{e.by}</b> sửa {e.at} ngày {formatDate(e.day)}: {e.before} thành <b>{e.after}</b>. <span className="text-muted">Lý do: {e.reason}</span></li>)}
          </ul>
        </details>
      )}
      {r.canEdit && <AdjustForm key={`${r.in}${r.out}${r.absent}`} row={r} />}
    </section>
  );
}

function AdjustForm({ row: r }: { row: AttendanceRow }) {
  const { pending, result, run } = useAction();
  const [open, setOpen] = useState(r.statuses.includes("NEEDS_CHECK"));
  const [absent, setAbsent] = useState(r.absent);
  if (!open) return <Button type="button" variant="secondary" className="justify-self-start" onClick={() => setOpen(true)}>Sửa giờ</Button>;
  return (
    <form
      className="grid gap-3 border-t border-border pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(() => adjustAttendanceAction({ key: r.key, absent, start: absent ? "00:00" : String(f.get("start")), end: absent ? "" : String(f.get("end")), reason: String(f.get("reason")) }));
      }}
    >
      <label className="flex items-center gap-2"><input type="checkbox" checked={absent} onChange={(e) => setAbsent(e.target.checked)} className="size-4 accent-[var(--primary)]" />{r.plannedIn ? "Vắng, không làm ca này" : "Không tính lượt này"}</label>
      {!absent && (
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1">Giờ vào<input type="time" name="start" required defaultValue={r.inClock || r.plannedIn} className={inputClass} /></label>
          <label className="grid gap-1">Giờ ra<input type="time" name="end" required={r.ended} defaultValue={r.outClock || (r.ended ? r.plannedOut : "")} className={inputClass} /></label>
        </div>
      )}
      <label className="grid gap-1">Lý do<input name="reason" required minLength={3} maxLength={200} placeholder="Ví dụ: quên quét lúc ra về" className={inputClass} /></label>
      <p className="text-xs text-muted">Lần quét gốc vẫn được giữ. Nhân viên nhận thông báo khi bạn sửa.</p>
      <Result result={result} />
      <Button className="justify-self-start" disabled={pending}>{pending ? "Đang lưu…" : "Lưu giờ"}</Button>
    </form>
  );
}
