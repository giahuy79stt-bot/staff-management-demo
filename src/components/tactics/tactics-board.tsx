"use client";
/**
 * Staff Tactics: tổng quan ngày của các cửa hàng và bàn đấu của TỪNG ca.
 * Mỗi ca có đội hình, gợi ý, nhóm năng lực và chi phí riêng. Mọi thao tác xếp người đều do máy chủ kiểm tra.
 */
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Copy, Pencil, Plus, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { cn, formatDayShort, formatVnd } from "@/lib/format";
import { addDays, hoursText, shiftHours } from "@/domain/scheduling/time";
import { ARENAS } from "@/domain/tactics/arenas";
import { synergies, TRAITS } from "@/domain/tactics/traits";
import { dayCostsAction, placeAction, unassignAction } from "@/server/actions/scheduling";
import type { BoardShift, BoardWorkShift, StoreWeek } from "@/server/services/scheduling/board";
import type { DayCosts, Tactics } from "@/server/services/scheduling/tactics";
import { Drawer, inputClass, LaborNotes, NETWORK_ERROR, ScheduleBadge, Toast, useAction } from "@/components/scheduling/ui";
import { WorkflowButtons } from "@/components/scheduling/store-summary";
import { formWork } from "@/components/scheduling/shift-drawer";
import { CopyDayForm, DeleteWorkShift, WorkShiftForm } from "@/components/scheduling/work-shift-form";
import { ArenaMap, sameSeat, summary, type Seat } from "./arena-map";
import { EmployeeShop, type Option } from "./employee-shop";
import { PersonDrawer } from "./person-drawer";
import "./tactics.css";

type Form = "new" | "edit" | "copy";
const rowsOf = (week: StoreWeek, workId: string) => week.shifts.filter((s) => s.workShiftId === workId);

export function TacticsBoard({ tactics, initial, canCost }: { tactics: Tactics; initial: { storeId: string; workId: string }; canCost: boolean }) {
  const { board, people, date } = tactics;
  const router = useRouter();
  const act = useAction();
  const [at, setAt] = useState(initial);
  const [picked, setPicked] = useState<Seat | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string[]>([]);
  const [open, setOpen] = useState<{ option: Option; seat: Seat | null } | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [fx, setFx] = useState(true);
  const [fresh, setFresh] = useState(0);
  const [costs, setCosts] = useState<{ key: string; data: DayCosts } | null>(null);
  const [costError, setCostError] = useState("");
  const dragged = useRef<Option | null>(null);

  const week = board.stores.find((w) => w.store.id === at.storeId);
  const worksOf = (w: StoreWeek) => w.workShifts.filter((x) => x.date === date);
  const works = week ? worksOf(week) : [];
  const work = works.find((w) => w.id === at.workId) ?? works[0];
  const rows = week && work ? rowsOf(week, work.id) : [];
  const arena = ARENAS.find((a) => a.storeId === at.storeId);

  /** Ô đang chọn; nếu chưa chọn thì tự trỏ vào chỗ trống đầu tiên để luôn có gợi ý. */
  const firstEmpty = rows.find((r) => r.assigned.length < r.headcount);
  const valid = picked && rows.some((r) => r.id === picked.shiftId && picked.index < Math.max(r.headcount, r.assigned.length));
  const seat: Seat | null = valid ? picked : firstEmpty ? { shiftId: firstEmpty.id, index: firstEmpty.assigned.length } : null;
  const row = rows.find((r) => r.id === seat?.shiftId);
  const occupant = seat ? row?.assigned[seat.index] : undefined;

  // Chi phí chỉ hiện khi dữ liệu chưa đổi kể từ lúc bấm xem.
  const dayKey = `${date}:${board.stores.flatMap((w) => w.shifts.filter((s) => s.date === date).map((s) => `${s.id}${s.start}${s.end}${s.assigned.map((a) => a.employeeId)}`)).join("|")}`;
  const cost = costs?.key === dayKey ? costs.data : null;
  const showCosts = () => {
    setCostError("");
    dayCostsAction({ date }).then((r) => (r.ok && r.data ? setCosts({ key: dayKey, data: r.data }) : setCostError(r.message))).catch(() => setCostError(NETWORK_ERROR));
  };

  const go = (storeId: string, workId = "") => {
    setAt({ storeId, workId });
    setPicked(null);
    setMoving(null);
    const q = new URLSearchParams({ ngay: date, ...(storeId && { ch: storeId }), ...(workId && { ca: workId }) });
    window.history.replaceState(null, "", `/staff-tactics?${q}`);
  };
  const goDate = (d: string) => d && router.push(`/staff-tactics?${new URLSearchParams({ ngay: d, ...(at.storeId && { ch: at.storeId }) })}`);

  const put = (target: Seat, employeeId: string) => {
    const r = rows.find((x) => x.id === target.shiftId);
    setOpen(null);
    setMoving(null);
    // Ở cùng một vị trí thì ô nào cũng như nhau, không cần đổi.
    if (!r || r.assigned.some((a) => a.employeeId === employeeId)) return setPicked(null);
    act.run(() => placeAction({ shiftId: r.id, employeeId, replaceId: r.assigned[target.index]?.id }), () => setPicked(null));
  };
  const pick = (option: Option) => (option.candidate?.notices.length || !seat ? setOpen({ option, seat }) : put(seat, option.id));
  const drop = (target: Seat, employeeId: string) => {
    const from = dragged.current;
    dragged.current = null;
    if (from?.id === employeeId && from.candidate?.notices.length) {
      setPicked(target);
      return setOpen({ option: from, seat: target });
    }
    put(target, employeeId);
  };
  const onSeat = (target: Seat) => (moving ? put(target, moving) : setPicked(sameSeat(picked, target) ? null : target));
  const person = open && people[open.option.id];

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="secondary" className="size-11 px-0" aria-label="Ngày trước" onClick={() => goDate(addDays(date, -1))}><ChevronLeft className="size-5" aria-hidden /></Button>
          <input type="date" aria-label="Chọn ngày" value={date} onChange={(e) => goDate(e.target.value)} className={cn(inputClass, "h-11 w-40")} />
          <Button variant="secondary" className="size-11 px-0" aria-label="Ngày sau" onClick={() => goDate(addDays(date, 1))}><ChevronRight className="size-5" aria-hidden /></Button>
        </div>
        {date !== board.today && <Button variant="ghost" onClick={() => goDate(board.today)}>Về hôm nay</Button>}
        {canCost && (cost
          ? <p className="ml-auto text-sm">Chi phí dự kiến cả ngày <b className="tabular-nums">{formatVnd(Object.values(cost).reduce((n, x) => n + x.cost, 0))}</b></p>
          : <Button variant="ghost" className="ml-auto" onClick={showCosts} title="Mỗi lần xem được ghi vào nhật ký xem lương">Xem chi phí dự kiến</Button>)}
      </div>
      {costError && <p role="alert" className="text-sm text-danger">{costError}</p>}

      <div className="grid auto-cols-[minmax(8.5rem,1fr)] grid-flow-col gap-2 overflow-x-auto p-1" role="tablist" aria-label="Chọn cửa hàng">
        <button type="button" role="tab" aria-selected={!week} onClick={() => go("")} className={cn("rounded-2xl border border-border bg-surface px-3 py-2 text-left", !week ? "outline-3 outline-primary" : "opacity-65 hover:opacity-100")}>
          <span className="block truncate font-display text-sm font-bold sm:text-lg">Cả ngày</span><span className="block text-xs text-muted">{board.stores.length} cửa hàng</span>
        </button>
        {board.stores.map((w) => {
          const a = ARENAS.find((x) => x.storeId === w.store.id);
          const s = summary(w.shifts.filter((x) => x.date === date));
          const here = w.store.id === at.storeId;
          return (
            <button key={w.store.id} type="button" role="tab" aria-selected={here} onClick={() => go(w.store.id)} className={cn(a ? `tac tac-${a.id}` : "rounded-2xl border border-border bg-surface", "min-w-0 px-3 py-2 text-left", here ? "outline-3 outline-primary" : "opacity-65 hover:opacity-100")}>
              <span className="block truncate font-display text-sm font-bold sm:text-lg">{w.store.name}</span>
              <span className="block truncate text-xs">{!s.need ? "Chưa có ca" : s.need > s.filled ? `Thiếu ${s.need - s.filled} người` : "Đủ người"}</span>
            </button>
          );
        })}
      </div>

      {!week ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {board.stores.map((w) => (
            <Card key={w.store.id} className="grid content-start gap-3 p-4">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold"><span className="size-2.5 rounded-full" style={{ background: w.store.color }} aria-hidden />{w.store.name}</h2>
              {worksOf(w).length === 0 && <p className="text-sm text-muted">Chưa có ca nào trong ngày.</p>}
              {worksOf(w).map((x) => <WorkCard key={x.id} work={x} rows={rowsOf(w, x.id)} cost={cost?.[x.id]} onClick={() => go(w.store.id, x.id)} />)}
              {w.editable && date >= board.today && <Button variant="ghost" onClick={() => { go(w.store.id); setForm("new"); }}><Plus className="size-4" aria-hidden />Thêm ca</Button>}
            </Card>
          ))}
        </div>
      ) : (
        <>
          <div className="flex gap-2 overflow-x-auto p-1" role="tablist" aria-label="Chọn ca">
            {works.map((x) => <WorkCard key={x.id} work={x} rows={rowsOf(week, x.id)} cost={cost?.[x.id]} selected={x.id === work?.id} onClick={() => go(week.store.id, x.id)} />)}
            {week.editable && date >= board.today && (
              <div className="grid shrink-0 content-center gap-1">
                <Button variant="secondary" onClick={() => setForm("new")}><Plus className="size-4" aria-hidden />Thêm ca</Button>
                <Button variant="ghost" onClick={() => setForm("copy")}><Copy className="size-4" aria-hidden />Chép ca ngày khác</Button>
              </div>
            )}
          </div>
          {!work ? (
            <Card><EmptyState title={`${formatDayShort(date)} chưa có ca nào`} description="Thêm ca mới, hoặc chép các ca của một ngày khác sang." /></Card>
          ) : !arena ? (
            <Card><EmptyState title="Cửa hàng này chưa có bản đồ" description="Bạn vẫn xếp ca được ở trang Lịch làm việc." action={<ButtonLink href={`/lich-lam-viec?ch=${week.store.id}&ngay=${date}`}>Mở Lịch làm việc</ButtonLink>} /></Card>
          ) : (
            <>
              <section className={cn("tac", `tac-${arena.id}`, !fx && "no-fx")} aria-label={`Bàn đấu ${work.name}`}>
                <header className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <h2 className="font-display text-xl font-bold">{work.name}, {work.start}–{work.end}</h2>
                    <p className="text-xs">{week.store.name}, {formatDayShort(date)}, {hoursText(shiftHours(work))}</p>
                  </div>
                  <div className="flex gap-2">
                    {work.editable && <button type="button" onClick={() => setForm("edit")} className="flex min-h-11 items-center gap-2 rounded-xl bg-[var(--go)] px-3 text-sm font-semibold text-[var(--go-text)]"><Pencil className="size-4" aria-hidden />Sửa giờ, số người</button>}
                    <button type="button" aria-pressed={fx} aria-label="Hiệu ứng môi trường" title={fx ? "Tắt hiệu ứng" : "Bật hiệu ứng"} onClick={() => setFx(!fx)} className={cn("grid size-11 place-items-center rounded-xl border border-current", !fx && "opacity-50")}><Sparkles className="size-4" aria-hidden /></button>
                  </div>
                </header>
                <ArenaMap key={work.id} arena={arena} rows={rows} people={people} seat={work.editable ? seat : picked} moving={moving} onSeat={onSeat} onDrop={drop} />
              </section>

              <section className="rounded-2xl border border-border bg-surface p-4 shadow-card" aria-label="Employee Shop">
                {occupant && row ? (
                  <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
                    <div className="min-w-0 flex-1 basis-48"><p><b>{occupant.name}</b> đang ở {row.positionName}.{moving && " Chọn ô muốn đổi tới trên bàn đấu."}</p>{occupant.problems.map((p) => <p key={p} className="text-xs text-danger">{p}</p>)}<LaborNotes notes={occupant.notices} /></div>
                    <Button variant="secondary" onClick={() => setOpen({ option: { id: occupant.employeeId }, seat: null })}>Hồ sơ</Button>
                    {work.editable && <Button variant="secondary" aria-pressed={!!moving} onClick={() => setMoving(moving ? null : occupant.employeeId)}>{moving ? "Thôi đổi chỗ" : "Đổi chỗ"}</Button>}
                    {work.editable && <Button variant="danger" disabled={act.pending} onClick={() => act.run(() => unassignAction({ id: occupant.id }), () => setPicked(null))}>Bỏ khỏi ca</Button>}
                  </div>
                ) : null}
                {!work.editable ? (
                  <p className="text-sm text-muted">{work.status === "DRAFT" || work.status === "PROPOSED" ? "Ca đã qua ngày, chỉ xem." : "Ca đã gửi duyệt hoặc đã duyệt. Rút lại hoặc mở lại ca ở phần trạng thái bên dưới nếu cần sửa đội hình."}</p>
                ) : row ? (
                  <EmployeeShop key={`${row.id}:${dayKey}:${fresh}`} row={row} stamp={`${dayKey}:${fresh}`} people={people} positions={week.store.positions} stores={board.stores.map((w) => w.store)} pinned={pinned} busy={act.pending} onPin={(id) => setPinned(pinned.includes(id) ? pinned.filter((x) => x !== id) : [...pinned, id])} onOpen={(option) => setOpen({ option, seat })} onPick={pick} onDrag={(o) => { dragged.current = o; }} onRefresh={() => { router.refresh(); setFresh(fresh + 1); }} />
                ) : <p className="text-sm">Ca đã đủ người. Chọn một ô trên bàn đấu nếu muốn thay ai.</p>}
              </section>

              <div className="grid items-start gap-4 lg:grid-cols-2">
                <SynergyPanel storeId={week.store.id} rows={rows} people={people} />
                <Card className="grid gap-3 p-4">
                  <h3 className="flex items-center gap-2 font-display text-lg font-bold">Trạng thái ca <ScheduleBadge status={work.status} /></h3>
                  <p className="text-sm text-muted">Quản lý gửi duyệt, chủ doanh nghiệp duyệt và công bố. Chỉ ca đã công bố nhân viên mới thấy.</p>
                  <WorkflowButtons key={work.id} week={week} work={work} />
                </Card>
              </div>
            </>
          )}
        </>
      )}

      {person && open && (
        <PersonDrawer person={person} storeId={at.storeId} positions={week?.store.positions ?? []} candidate={open.option.candidate} blocked={open.option.blocked} onClose={() => setOpen(null)}>
          {open.option.candidate && open.seat && <Button className="w-full py-3" disabled={act.pending} onClick={() => put(open.seat!, person.id)}>{open.option.candidate.notices.length ? "Tôi đã xem cảnh báo, vẫn xếp" : occupant ? `Thay ${occupant.name}` : "Xếp vào vị trí này"}</Button>}
        </PersonDrawer>
      )}
      {form && week && (
        <Drawer title={form === "new" ? "Thêm ca" : form === "copy" ? "Chép ca từ ngày khác" : "Sửa ca"} subtitle={`${week.store.name}, ${formatDayShort(date)}`} onClose={() => setForm(null)}>
          {form === "copy" ? <CopyDayForm storeId={week.store.id} to={date} suggested={addDays(date, -1)} onDone={() => setForm(null)} /> : (
            <>
              <WorkShiftForm store={week.store} work={form === "edit" && work ? formWork(week, work) : undefined} date={date} onSaved={() => setForm(null)} />
              {form === "edit" && work && <DeleteWorkShift work={formWork(week, work)} onDeleted={() => setForm(null)} />}
            </>
          )}
        </Drawer>
      )}
      <Toast result={act.result} onClose={act.clear} />
    </div>
  );
}

function WorkCard({ work, rows, cost, selected, onClick }: { work: BoardWorkShift; rows: BoardShift[]; cost?: DayCosts[string]; selected?: boolean; onClick: () => void }) {
  const { need, filled } = summary(rows);
  const tab = selected !== undefined;
  return (
    <button type="button" role={tab ? "tab" : undefined} aria-selected={tab ? selected : undefined} onClick={onClick} className={cn("grid gap-1 rounded-2xl border border-border bg-surface p-3 text-left text-sm hover:border-primary", tab && "w-60 shrink-0", selected && "outline-3 outline-primary")}>
      <span className="flex items-center justify-between gap-2"><b className="truncate">{work.name}</b><ScheduleBadge status={work.status} /></span>
      <span className="font-display font-semibold tabular-nums">{work.start}–{work.end}</span>
      <span className="text-xs text-muted">Cần {need}, đã xếp {filled}{need > filled ? <b className="text-danger">, thiếu {need - filled}</b> : <b className="text-xp">, đủ người</b>}</span>
      {cost && <span className="text-xs">Chi phí dự kiến <b className="tabular-nums">{formatVnd(cost.cost)}</b>{cost.unpaid > 0 && <span className="text-warning"> (thiếu {cost.unpaid} người chưa có mức lương)</span>}</span>}
    </button>
  );
}

function SynergyPanel({ storeId, rows, people }: { storeId: string; rows: BoardShift[]; people: Tactics["people"] }) {
  const list = synergies(rows, rows.flatMap((r) => r.assigned.map((a) => ({ id: a.employeeId, name: a.name, traits: people[a.employeeId]?.traits ?? [] }))));
  const inShift = new Set(rows.flatMap((r) => r.assigned.map((a) => a.employeeId)));
  /** Người của cửa hàng có nhóm này và giữ vị trí trong ca, ít giờ trước. Có xếp được hay không thì Shop cho biết. */
  const ideas = (trait: (typeof list)[number]["trait"]) =>
    Object.values(people).filter((p) => p.traits.includes(trait) && !inShift.has(p.id) && p.stores.some((x) => x.id === storeId) && p.positionIds.some((id) => rows.some((r) => r.positionId === id)))
      .sort((a, b) => a.hours - b.hours).slice(0, 3).map((p) => p.name);
  return (
    <Card className="p-4">
      <h3 className="font-display text-lg font-bold">Nhóm năng lực của đội</h3>
      <p className="mb-3 text-sm text-muted">Để tham khảo khi xếp đội. Không cộng lương, kỹ năng hay XP.</p>
      <ul className="grid gap-2">
        {list.map((s) => {
          const short = s.have < s.need;
          const names = short ? ideas(s.trait) : [];
          return (
            <li key={s.trait}>
              <details className="rounded-xl border border-border px-3 py-2 text-sm">
                <summary className="flex cursor-pointer items-center gap-2"><b className="flex-1">{TRAITS[s.trait].name}</b><Badge tone={short ? "gold" : "xp"}>có {s.have}, cần {s.need}</Badge></summary>
                <div className="mt-2 grid gap-1 text-xs text-muted">
                  <p>{TRAITS[s.trait].about}. Cần cho {s.positions.join(", ")}.</p>
                  <p>{s.who.length ? `Đang có: ${s.who.join(", ")}.` : "Chưa ai trong ca có nhóm này."}</p>
                  {names.length > 0 && <p>Có thể cân nhắc: {names.join(", ")}.</p>}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
