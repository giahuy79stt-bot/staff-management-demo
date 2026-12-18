"use client";
/** Chi tiết một ca: người đang làm, ứng viên kèm lý do, sửa và xóa ca. */
import { Plus, UserMinus } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/states";
import { formatDayShort } from "@/lib/format";
import { SOURCE_LABEL } from "@/domain/labels";
import { hoursText } from "@/domain/scheduling/time";
import { WEIGHT_KEYS, WEIGHT_LABEL } from "@/domain/scheduling/scoring";
import type { ScoreWeights } from "@/domain/scheduling/types";
import { assignAction, unassignAction } from "@/server/actions/scheduling";
import type { BoardShift, BoardWorkShift, StoreWeek } from "@/server/services/scheduling/board";
import { Drawer, LaborNotes, Result, ScheduleBadge, useAction } from "./ui";
import { useCandidates } from "./use-candidates";
import { WorkflowButtons } from "./store-summary";
import { DeleteWorkShift, WorkShiftForm, type FormWork } from "./work-shift-form";

/** Ca làm kèm số người cần từng vị trí, để mở biểu mẫu sửa. */
export function formWork(week: StoreWeek, w: BoardWorkShift): FormWork {
  const rows = week.shifts.filter((s) => s.workShiftId === w.id);
  return {
    id: w.id, name: w.name, date: w.date, start: w.start, end: w.end, published: w.revision > 0,
    demand: Object.fromEntries(rows.map((r) => [r.positionId, r.headcount])), people: rows.reduce((n, r) => n + r.assigned.length, 0),
  };
}

export function ShiftDrawer({ week, shift, onClose }: { week: StoreWeek; shift: BoardShift; onClose: () => void }) {
  const { pending, result, run } = useAction();
  const work = week.workShifts.find((w) => w.id === shift.workShiftId)!;
  const people = shift.assigned.map((a) => a.employeeId).join();
  const missing = shift.headcount - shift.assigned.length;
  return (
    <Drawer title={`${shift.name} · ${shift.positionName}`} subtitle={`${week.store.name} · ${formatDayShort(shift.date)} · ${shift.start}–${shift.end} (${hoursText(shift.hours)})`} onClose={onClose}>
      <Result result={result} />
      <div className="grid gap-3">
        <p className="flex items-center gap-2 text-sm text-muted">Trạng thái ca <ScheduleBadge status={work.status} /></p>
        <WorkflowButtons week={week} work={work} />
      </div>
      <section>
        <h3 className="mb-2 flex items-center gap-2 font-semibold">
          Người trong ca <StaffingBadge shift={shift} />
        </h3>
        {shift.assigned.length === 0 && <p className="text-sm text-muted">Chưa xếp ai.</p>}
        <ul className="grid gap-2">
          {shift.assigned.map((a) => (
            <li key={a.id} className="flex items-center gap-3 rounded-xl border border-border p-2.5 text-sm">
              <Avatar name={a.name} size={32} />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{a.name}</p>
                <p className="text-xs text-muted">{SOURCE_LABEL[a.source]}</p>
                {a.problems.map((p) => <p key={p} className="text-xs text-danger">{p}</p>)}
                <LaborNotes notes={a.notices} />
              </div>
              {shift.editable && (
                <Button variant="ghost" className="px-2" disabled={pending} onClick={() => run(() => unassignAction({ id: a.id }))} aria-label={`Bỏ ${a.name} khỏi ca`} title="Bỏ khỏi ca">
                  <UserMinus className="size-4" aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {shift.editable ? (
        <>
          <CandidateList key={`${shift.id}:${people}:${shift.start}${shift.end}${shift.positionId}${shift.date}`} shiftId={shift.id} pending={pending} full={missing <= 0} onPick={(employeeId) => run(() => assignAction({ shiftId: shift.id, employeeId }))} />
          <details className="rounded-xl border border-border p-4">
            <summary className="cursor-pointer text-sm font-semibold">Sửa hoặc xóa ca (mọi vị trí)</summary>
            <div className="mt-4 grid gap-4">
              <WorkShiftForm store={week.store} work={formWork(week, work)} date={shift.date} onSaved={onClose} />
              <DeleteWorkShift work={formWork(week, work)} onDeleted={onClose} />
            </div>
          </details>
        </>
      ) : (
        <p className="text-sm text-muted">{work.status === "DRAFT" || work.status === "PROPOSED" ? "Ca đã qua ngày, chỉ xem." : "Ca đã gửi duyệt hoặc đã duyệt. Rút lại hoặc mở lại ca nếu cần sửa."}</p>
      )}
    </Drawer>
  );
}

export function StaffingBadge({ shift }: { shift: BoardShift }) {
  const diff = shift.assigned.length - shift.headcount;
  if (diff < 0) return <Badge tone="danger">Thiếu {-diff}</Badge>;
  if (diff > 0) return <Badge tone="warning">Thừa {diff}</Badge>;
  return <Badge tone="xp">Đủ người</Badge>;
}

function CandidateList({ shiftId, pending, full, onPick }: { shiftId: string; pending: boolean; full: boolean; onPick: (employeeId: string) => void }) {
  const { data, error } = useCandidates(shiftId);
  if (error) return <p role="alert" className="text-sm text-danger">{error}</p>;
  if (!data) return <div className="grid gap-2" aria-label="Đang tìm ứng viên"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>;
  return (
    <section className="grid gap-3">
      <div>
        <h3 className="font-semibold">Người phù hợp ({data.eligible.length})</h3>
        <p className="text-xs text-muted">
          {full ? "Ca đã đủ người, xếp thêm sẽ thành thừa. " : ""}
          Người không có cảnh báo giờ làm đứng trước, sau đó theo điểm. Người có cảnh báo vẫn chọn được. Thứ tự đã tính cả chi phí; điểm hiển thị không gồm chi phí.
        </p>
      </div>
      {data.eligible.length === 0 && <p className="rounded-xl bg-danger/10 p-3 text-sm">Không có ai đủ điều kiện cho ca này. Xem lý do từng người bên dưới.</p>}
      <ul className="grid gap-2">
        {data.eligible.map((c) => (
          <li key={c.id} className="rounded-xl border border-border p-3 text-sm">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 font-display font-bold tabular-nums text-primary" title="Điểm phù hợp trên 100">{Math.round(c.breakdown.total)}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{c.name}</p>
                <p className="text-xs text-muted">{c.reasons.join(" · ")}</p>
                <LaborNotes notes={c.notices} />
              </div>
              <Button variant="secondary" className="px-3" disabled={pending} onClick={() => onPick(c.id)} aria-label={`Xếp ${c.name} vào ca`}><Plus className="size-4" aria-hidden />Xếp</Button>
            </div>
            <details className="mt-2 text-xs text-muted">
              <summary className="cursor-pointer">Cách tính điểm</summary>
              <dl className="mt-1 grid grid-cols-2 gap-x-4">
                {WEIGHT_KEYS.filter((k) => k in c.breakdown).map((k) => (
                  <div key={k} className="flex justify-between gap-2"><dt>{WEIGHT_LABEL[k]}</dt><dd className="tabular-nums">{Math.round(((c.breakdown as Partial<ScoreWeights>)[k] ?? 0) * 100)}</dd></div>
                ))}
              </dl>
            </details>
          </li>
        ))}
      </ul>
      {data.blocked.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">Không đủ điều kiện ({data.blocked.length})</summary>
          <ul className="mt-2 grid gap-2">
            {data.blocked.map((b) => (
              <li key={b.id} className="rounded-xl bg-surface-2/60 p-2.5">
                <p className="font-medium">{b.name}</p>
                <p className="text-xs text-muted">{b.messages.join(" · ")}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
