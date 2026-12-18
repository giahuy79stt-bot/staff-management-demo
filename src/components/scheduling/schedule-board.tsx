"use client";
/** Bảng lịch của Chủ và Quản lý: ngày, tuần, tháng; theo cửa hàng hoặc nhân viên; kéo thả. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChevronLeft, ChevronRight, Copy, GripVertical, History, LayoutTemplate, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { cn, formatDayShort } from "@/lib/format";
import { addDays, hoursText, weekDates, weekStartOf, weekText } from "@/domain/scheduling/time";
import { assignAction, copyWeekAction, generateShiftsAction, moveAction, proposeAction } from "@/server/actions/scheduling";
import type { Board, BoardShift, getMonth, StoreWeek } from "@/server/services/scheduling/board";
import { ShiftDrawer } from "./shift-drawer";
import { CopyDayForm, WorkShiftForm } from "./work-shift-form";
import { StoreSummary } from "./store-summary";
import { ProposalPanel } from "./proposal-panel";
import { Drawer, inputClass, ScheduleBadge, Tabs, Toast, useAction } from "./ui";

export type BoardView = "ngay" | "tuan" | "thang";
export interface BoardParams { view: BoardView; date: string; storeId: string; employeeId: string }
type Month = Awaited<ReturnType<typeof getMonth>>;
type Act = ReturnType<typeof useAction>;
/** Chỉ hiện mức mong muốn hoặc giới hạn khi người đó thật sự có. */
const loadText = (e: Board["staff"][number]) =>
  [hoursText(e.hours), e.targetHours !== null && `mong muốn ${hoursText(e.targetHours)}`, e.limitHours !== null && `tối đa ${hoursText(e.limitHours)}`].filter(Boolean).join(" · ");
type Dragged = { assignmentId?: string; employeeId: string; name: string };

export function ScheduleBoard({ board, month, params }: { board: Board; month: Month | null; params: BoardParams }) {
  const router = useRouter();
  const act = useAction();
  const [openId, setOpenId] = useState<string | null>(null);
  const [byPerson, setByPerson] = useState(false);
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const { view, date } = params;

  const go = (change: Partial<BoardParams>) => {
    const p = { ...params, ...change };
    const q = new URLSearchParams({ xem: p.view, ngay: p.date });
    if (p.storeId) q.set("ch", p.storeId);
    if (p.employeeId) q.set("nv", p.employeeId);
    router.push(`/lich-lam-viec?${q}`, { scroll: false });
  };
  const shift = (n: number) => {
    if (view === "ngay") return addDays(date, n);
    if (view === "tuan") return addDays(date, n * 7);
    const [y, m] = date.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
  };

  const weeks = board.stores.filter((w) => !params.storeId || w.store.id === params.storeId);
  const single = weeks.length === 1 ? weeks[0] : null;
  const staff = board.staff.filter((e) => weeks.some((w) => e.storeIds.includes(w.store.id)));
  const person = board.staff.find((e) => e.id === params.employeeId);
  const open = weeks.flatMap((w) => w.shifts.map((s) => ({ week: w, shift: s }))).find((x) => x.shift.id === openId);
  const title = view === "ngay" ? formatDayShort(date) : view === "tuan" ? `Tuần ${weekText(board.weekStart)}` : `Tháng ${Number(date.slice(5, 7))}/${date.slice(0, 4)}`;

  const drop = (target: BoardShift) => {
    if (!dragged) return;
    const d = dragged;
    setDragged(null);
    act.run(() => (d.assignmentId ? moveAction({ assignmentId: d.assignmentId, shiftId: target.id }) : assignAction({ shiftId: target.id, employeeId: d.employeeId })));
  };
  const cardProps = { dragged, setDragged, onDrop: drop, onOpen: setOpenId, highlight: params.employeeId };

  return (
    <div className="grid grid-cols-1 gap-5">
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <Tabs label="Kiểu xem" value={view} onChange={(v) => go({ view: v })} options={[["ngay", "Ngày"], ["tuan", "Tuần"], ["thang", "Tháng"]]} />
        <div className="flex flex-wrap items-center gap-1">
          <Button variant="ghost" className="px-2" onClick={() => go({ date: shift(-1) })} aria-label="Kỳ trước"><ChevronLeft className="size-4" aria-hidden /></Button>
          <span className="min-w-32 whitespace-nowrap text-center font-display font-semibold" aria-live="polite">{title}</span>
          <Button variant="ghost" className="px-2" onClick={() => go({ date: shift(1) })} aria-label="Kỳ sau"><ChevronRight className="size-4" aria-hidden /></Button>
          <Button variant="secondary" className="whitespace-nowrap px-3 py-1.5" onClick={() => go({ date: board.today })}>Hôm nay</Button>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
          {board.stores.length > 1 && (
            <select value={params.storeId} onChange={(e) => go({ storeId: e.target.value })} aria-label="Cửa hàng" className={cn(inputClass, "flex-1 sm:w-44")}>
              <option value="">Tất cả cửa hàng</option>
              {board.stores.map((w) => <option key={w.store.id} value={w.store.id}>{w.store.name}</option>)}
            </select>
          )}
          <select value={params.employeeId} onChange={(e) => go({ employeeId: e.target.value })} aria-label="Nhân viên" className={cn(inputClass, "flex-1 sm:w-48")}>
            <option value="">Tất cả nhân viên</option>
            {staff.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </div>
      </Card>

      {view !== "thang" && (
        <div className={cn("grid grid-cols-1 gap-4", weeks.length > 1 && "md:grid-cols-2 xl:grid-cols-3")}>
          {weeks.map((w) => <StoreSummary key={w.store.id} week={w} onOpen={single ? undefined : () => go({ storeId: w.store.id, view: "tuan" })} />)}
        </div>
      )}

      {view === "thang" && month && <MonthGrid month={month} date={date} today={board.today} onPick={(d) => go({ view: "ngay", date: d })} />}

      {view === "ngay" && weeks.map((w) => {
        const list = w.shifts.filter((s) => s.date === date && (!person || s.assigned.some((a) => a.employeeId === person.id)));
        return (
          <Card key={w.store.id}>
            <CardHeader title={w.store.name} subtitle={formatDayShort(date)} />
            {list.length === 0 ? <EmptyState title={person ? `${person.name} không có ca ngày này` : "Chưa có ca nào trong ngày"} /> : (
              <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">{list.map((s) => <ShiftCard key={s.id} shift={s} showName {...cardProps} />)}</div>
            )}
          </Card>
        );
      })}

      {view === "tuan" && person && <PersonWeek board={board} weeks={weeks} person={person} onOpen={setOpenId} />}
      {view === "tuan" && !person && !single && <StoresWeek board={board} weeks={weeks} onPick={(storeId) => go({ storeId })} />}
      {view === "tuan" && !person && single && (
        <>
          {single.editable && <Toolbar week={single} weekStart={board.weekStart} date={date < board.today ? board.today : date} act={act} />}
          {single.proposal && single.editable && <ProposalPanel key={single.proposal.id} week={single} act={act} />}
          {single.shifts.length > 0 && (
            <Card>
              <CardHeader
                title={byPerson ? "Lịch theo nhân viên" : "Lịch theo ca"}
                subtitle={byPerson ? "Giờ trong tuần gồm cả ca ở cửa hàng khác" : single.editable ? "Kéo tên nhân viên sang ca khác, hoặc bấm vào ca để chọn người" : "Bấm vào ca để xem chi tiết"}
                action={<Tabs label="Cách nhóm" value={byPerson ? "nv" : "ca"} onChange={(v) => setByPerson(v === "nv")} options={[["ca", "Ca"], ["nv", "Người"]]} />}
              />
              {byPerson ? (
                <PeopleGrid week={single} staff={staff} weekStart={board.weekStart} onOpen={setOpenId} />
              ) : (
                <>
                  {single.editable && <StaffPool staff={staff} setDragged={setDragged} />}
                  <div className="overflow-x-auto p-4">
                    <div className="grid grid-cols-1 gap-5 lg:min-w-[64rem] lg:grid-cols-7 lg:gap-3">
                      {weekDates(board.weekStart).map((d) => (
                        <section key={d} aria-label={formatDayShort(d)} className="min-w-0">
                          <h3 className={cn("mb-2 rounded-lg px-2 py-1 text-center font-display text-sm font-semibold", d === board.today ? "bg-primary text-primary-fg" : "bg-surface-2")}>{formatDayShort(d)}</h3>
                          <DayColumn shifts={single.shifts.filter((s) => s.date === d)} cardProps={cardProps} />
                        </section>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </Card>
          )}
          {single.shifts.length === 0 && (
            <Card><EmptyState title="Tuần này chưa có ca nào" description={single.editable ? "Bấm “Tạo ca từ mẫu” để lấy khung giờ đã cấu hình, sao chép lịch cũ, hoặc tự thêm ca." : "Không có dữ liệu lịch cho tuần này."} /></Card>
          )}
          {single.history.length > 0 && (
            <Card>
              <details>
                <summary className="flex cursor-pointer items-center gap-2 px-5 py-4 font-display font-semibold"><History className="size-4" aria-hidden />Lịch sử thay đổi ({single.history.length})</summary>
                <ul className="max-h-80 divide-y divide-border overflow-auto border-t border-border">
                  {single.history.map((h) => (
                    <li key={h.id} className="px-5 py-2.5 text-sm"><span className="font-medium">{h.actor}</span> · {h.summary}<span className="block text-xs text-muted">{new Date(h.at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</span></li>
                  ))}
                </ul>
              </details>
            </Card>
          )}
        </>
      )}

      {open && <ShiftDrawer week={open.week} shift={open.shift} onClose={() => setOpenId(null)} />}
      <Toast result={act.result} onClose={act.clear} />
    </div>
  );
}

function Toolbar({ week, weekStart, date, act }: { week: StoreWeek; weekStart: string; date: string; act: Act }) {
  const [open, setOpen] = useState<"add" | "copy" | null>(null);
  const close = () => setOpen(null);
  const target = { storeId: week.store.id, weekStart };
  const missing = week.shifts.some((s) => s.editable && s.assigned.length < s.headcount);
  return (
    <div className="flex flex-wrap gap-2">
      <Button disabled={act.pending || !week.schedule || !missing} onClick={() => act.run(() => proposeAction({ id: week.schedule!.id }))}><Sparkles className="size-4" aria-hidden />{act.pending ? "Đang xử lý…" : "Đề xuất người"}</Button>
      <Button variant="secondary" disabled={act.pending} onClick={() => act.run(() => generateShiftsAction(target))}><LayoutTemplate className="size-4" aria-hidden />Tạo ca từ mẫu</Button>
      <Button variant="secondary" disabled={act.pending} onClick={() => act.run(() => copyWeekAction(target))}><Copy className="size-4" aria-hidden />Sao chép tuần trước</Button>
      <Button variant="secondary" onClick={() => setOpen("copy")}><Copy className="size-4" aria-hidden />Sao chép một ngày</Button>
      <Button variant="secondary" onClick={() => setOpen("add")}><Plus className="size-4" aria-hidden />Thêm ca</Button>
      {open === "add" && <Drawer title="Thêm ca" subtitle={week.store.name} onClose={close}><WorkShiftForm store={week.store} date={date} onSaved={close} /></Drawer>}
      {open === "copy" && <Drawer title="Sao chép một ngày" subtitle={week.store.name} onClose={close}><CopyDayForm storeId={week.store.id} to={date} suggested={addDays(date, -7)} onDone={close} /></Drawer>}
    </div>
  );
}

interface CardProps {
  dragged: Dragged | null;
  setDragged: (d: Dragged | null) => void;
  onDrop: (s: BoardShift) => void;
  onOpen: (id: string) => void;
  highlight: string;
}

/** Gom các ca cùng khung giờ trong một ngày dưới một tiêu đề. */
function DayColumn({ shifts, cardProps }: { shifts: BoardShift[]; cardProps: CardProps }) {
  const groups = Object.entries(Object.groupBy(shifts, (s) => s.workShiftId));
  if (!groups.length) return <p className="py-6 text-center text-xs text-muted">Không có ca</p>;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
      {groups.map(([key, list]) => (
        <div key={key}>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-1 text-xs text-muted"><p><b className="text-text">{list![0].name}</b><br />{list![0].start}–{list![0].end}</p><ScheduleBadge status={list![0].status} /></div>
          <div className="grid gap-1.5">{list!.map((s) => <ShiftCard key={s.id} shift={s} {...cardProps} />)}</div>
        </div>
      ))}
    </div>
  );
}

function ShiftCard({ shift, showName, dragged, setDragged, onDrop, onOpen, highlight }: { shift: BoardShift; showName?: boolean } & CardProps) {
  const [over, setOver] = useState(false);
  const missing = shift.headcount - shift.assigned.length;
  const droppable = shift.editable && !!dragged && !shift.assigned.some((a) => a.employeeId === dragged.employeeId);
  return (
    <div
      onDragOver={(e) => { if (droppable) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onDrop(shift); }}
      className={cn("rounded-xl border p-2 text-xs transition", missing > 0 ? "border-danger/50 bg-danger/5" : "border-border bg-surface", droppable && "border-dashed border-primary", over && droppable && "bg-primary/15")}
    >
      <button type="button" onClick={() => onOpen(shift.id)} className="flex w-full items-start justify-between gap-1 text-left hover:text-primary" aria-label={`${shift.positionName}, ${formatDayShort(shift.date)} ${shift.start}–${shift.end}, đã có ${shift.assigned.length} trên ${shift.headcount} người`}>
        <span>
          <span className="font-semibold">{shift.positionName}</span>
          {showName && <span className="block text-muted">{shift.name} · {shift.start}–{shift.end}</span>}
        </span>
        <span className={cn("shrink-0 font-display font-bold tabular-nums", missing > 0 ? "text-danger" : missing < 0 ? "text-warning" : "text-xp")}>{shift.assigned.length}/{shift.headcount}</span>
      </button>
      <ul className="mt-1.5 grid gap-1">
        {shift.assigned.map((a) => (
          <li
            key={a.id}
            draggable={shift.editable}
            onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", a.name); setDragged({ assignmentId: a.id, employeeId: a.employeeId, name: a.name }); }}
            onDragEnd={() => setDragged(null)}
            title={[...a.problems, ...a.notices].join("; ") || a.name}
            className={cn("flex items-center gap-1 rounded-lg px-1.5 py-1 font-medium", a.problems.length ? "bg-danger/15 text-danger" : a.employeeId === highlight ? "bg-primary text-primary-fg" : a.notices.length ? "bg-warning/15" : "bg-surface-2", shift.editable && "cursor-grab")}
          >
            {shift.editable && <GripVertical className="size-3 shrink-0 text-muted" aria-hidden />}
            <span className="truncate">{a.name}</span>
            {a.notices.length > 0 && <AlertTriangle className="ml-auto size-3 shrink-0 text-warning" aria-label="Cần rà soát giờ làm" />}
          </li>
        ))}
      </ul>
      {missing > 0 && <button type="button" disabled={!shift.editable} onClick={() => onOpen(shift.id)} className="mt-1 w-full rounded-lg px-1.5 py-1 text-left font-medium text-danger enabled:hover:bg-danger/10">{shift.editable ? `+ Chọn người (thiếu ${missing})` : `Thiếu ${missing}`}</button>}
    </div>
  );
}

function StaffPool({ staff, setDragged }: { staff: Board["staff"]; setDragged: (d: Dragged | null) => void }) {
  return (
    <div className="hidden flex-wrap gap-1.5 border-b border-border px-4 py-3 lg:flex" aria-label="Nhân viên có thể kéo vào ca">
      {[...staff].sort((a, b) => a.hours - b.hours).map((e) => (
        <span
          key={e.id}
          draggable
          onDragStart={(ev) => { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", e.name); setDragged({ employeeId: e.id, name: e.name }); }}
          onDragEnd={() => setDragged(null)}
          title={`${e.jobTitle} · ${loadText(e)} · ${e.declared ? "Đã khai báo lịch" : "Chưa khai báo lịch"}`}
          className="flex cursor-grab items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-medium hover:border-primary"
        >
          <span className={cn("size-1.5 rounded-full", e.declared ? "bg-xp" : "bg-gold")} aria-hidden />
          {e.name}
          <span className="tabular-nums text-muted">{Number(e.hours.toFixed(1)).toLocaleString("vi-VN")}g</span>
        </span>
      ))}
      <span className="w-full text-xs text-muted">Chấm xanh: đã khai báo lịch tuần này. Chấm vàng: chưa khai báo.</span>
    </div>
  );
}

function PeopleGrid({ week, staff, weekStart, onOpen }: { week: StoreWeek; staff: Board["staff"]; weekStart: string; onOpen: (id: string) => void }) {
  const dates = weekDates(weekStart);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[60rem] text-sm">
        <thead className="text-left text-xs text-muted"><tr><th className="sticky left-0 bg-surface px-4 py-2">Nhân viên</th>{dates.map((d) => <th key={d} className="px-2 py-2">{formatDayShort(d)}</th>)}</tr></thead>
        <tbody className="divide-y divide-border">
          {staff.map((e) => (
            <tr key={e.id}>
              <th scope="row" className="sticky left-0 bg-surface px-4 py-2 text-left font-medium">{e.name}<span className={cn("block text-xs font-normal", e.limitHours !== null && e.hours >= e.limitHours ? "text-warning" : "text-muted")}>{loadText(e)}</span></th>
              {dates.map((d) => (
                <td key={d} className="px-2 py-2 align-top">
                  {week.shifts.filter((s) => s.date === d && s.assigned.some((a) => a.employeeId === e.id)).map((s) => (
                    <button key={s.id} type="button" onClick={() => onOpen(s.id)} className="mb-1 block w-full rounded-lg bg-primary/15 px-2 py-1 text-left text-xs hover:bg-primary/25"><b className="tabular-nums">{s.start}–{s.end}</b><span className="block text-muted">{s.positionName}</span></button>
                  ))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PersonWeek({ board, weeks, person, onOpen }: { board: Board; weeks: StoreWeek[]; person: Board["staff"][number]; onOpen: (id: string) => void }) {
  const mine = weeks.flatMap((w) => w.shifts.filter((s) => s.assigned.some((a) => a.employeeId === person.id)).map((s) => ({ ...s, store: w.store })));
  return (
    <Card>
      <CardHeader title={`Lịch của ${person.name}`} subtitle={`${person.jobTitle} · ${loadText(person)} (trong tuần, tính mọi cửa hàng)`} action={<Badge tone={person.declared ? "xp" : "gold"}>{person.declared ? "Đã khai báo lịch" : "Chưa khai báo lịch"}</Badge>} />
      <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-7">
        {weekDates(board.weekStart).map((d) => (
          <section key={d}>
            <h3 className="mb-2 rounded-lg bg-surface-2 px-2 py-1 text-center font-display text-sm font-semibold">{formatDayShort(d)}</h3>
            {mine.filter((s) => s.date === d).map((s) => (
              <button key={s.id} type="button" onClick={() => onOpen(s.id)} className="mb-2 block w-full rounded-xl border border-border p-2 text-left text-xs hover:border-primary">
                <b className="tabular-nums">{s.start}–{s.end}</b><span className="block">{s.positionName}</span><span className="flex items-center gap-1 text-muted"><span className="size-2 rounded-full" style={{ background: s.store.color }} aria-hidden />{s.store.name}</span>
              </button>
            ))}
            {!mine.some((s) => s.date === d) && <p className="py-2 text-center text-xs text-muted">Nghỉ</p>}
          </section>
        ))}
      </div>
    </Card>
  );
}

function StoresWeek({ board, weeks, onPick }: { board: Board; weeks: StoreWeek[]; onPick: (storeId: string) => void }) {
  const dates = weekDates(board.weekStart);
  return (
    <Card>
      <CardHeader title="Nhân sự theo ngày" subtitle="Số chỗ đã có người trên số chỗ cần. Bấm tên cửa hàng để xếp lịch." />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm">
          <thead className="text-xs text-muted"><tr><th className="px-5 py-2 text-left">Cửa hàng</th>{dates.map((d) => <th key={d} className={cn("px-2 py-2", d === board.today && "text-primary")}>{formatDayShort(d)}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">
            {weeks.map((w) => (
              <tr key={w.store.id}>
                <th scope="row" className="px-5 py-3 text-left"><button type="button" onClick={() => onPick(w.store.id)} className="flex items-center gap-2 font-medium hover:text-primary"><span className="size-2.5 rounded-full" style={{ background: w.store.color }} aria-hidden />{w.store.name}</button></th>
                {dates.map((d) => {
                  const list = w.shifts.filter((s) => s.date === d);
                  const need = list.reduce((n, s) => n + s.headcount, 0);
                  const filled = list.reduce((n, s) => n + Math.min(s.headcount, s.assigned.length), 0);
                  return <td key={d} className={cn("px-2 py-3 text-center font-display font-semibold tabular-nums", !need ? "text-muted" : filled < need ? "text-danger" : "text-xp")}>{need ? `${filled}/${need}` : "–"}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function MonthGrid({ month, date, today, onPick }: { month: Month; date: string; today: string; onPick: (d: string) => void }) {
  const first = `${date.slice(0, 7)}-01`;
  const start = weekStartOf(first);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  // Bỏ các hàng cuối hoàn toàn thuộc tháng sau.
  const rows = days.filter((_, i) => days[Math.floor(i / 7) * 7].slice(0, 7) <= date.slice(0, 7));
  return (
    <Card className="p-3 sm:p-4">
      <div className="mb-2 grid grid-cols-7 text-center text-xs font-semibold text-muted">{["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="grid grid-cols-7 gap-1 sm:gap-2">
        {rows.map((d) => {
          const list = month[d] ?? [];
          const missing = list.reduce((n, x) => n + x.need - x.filled, 0);
          return (
            <button key={d} type="button" onClick={() => onPick(d)} aria-label={`${formatDayShort(d)}: ${list.length ? (missing ? `thiếu ${missing} chỗ` : "đủ người") : "chưa có ca"}`} className={cn("flex min-h-16 min-w-0 flex-col justify-start rounded-xl border p-1.5 text-left text-xs transition hover:border-primary sm:min-h-24 sm:p-2", d === today ? "border-primary" : "border-border", d.slice(0, 7) !== date.slice(0, 7) && "opacity-40")}>
              <span className="font-display font-semibold">{Number(d.slice(8))}</span>
              {list.map((x) => (
                <span key={x.storeId} className="mt-0.5 flex items-center gap-1 tabular-nums">
                  <span className="size-1.5 shrink-0 rounded-full" style={{ background: x.color }} aria-hidden />
                  <span className="hidden truncate text-muted lg:inline">{x.name}</span>
                  <span className={cn("ml-auto font-semibold", x.filled < x.need ? "text-danger" : "text-xp")}>{x.filled}/{x.need}</span>
                </span>
              ))}
            </button>
          );
        })}
      </div>
    </Card>
  );
}
