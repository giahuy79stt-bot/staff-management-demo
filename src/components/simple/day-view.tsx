"use client";
/** Ai làm trong ngày ở các cửa hàng: gọi điện, thay người, chọn người cho chỗ trống. */
import { useState } from "react";
import Link from "next/link";
import { Phone, UserPlus } from "lucide-react";
import { Chibi } from "@/components/chibi/chibi";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/states";
import { Drawer, Toast, useAction } from "@/components/scheduling/ui";
import { useCandidates, type Candidate } from "@/components/scheduling/use-candidates";
import { cn, formatDayShort } from "@/lib/format";
import { dayMonth, hoursText, isOvernight, weekdayOf } from "@/domain/scheduling/time";
import { generateShiftsAction, quickPlaceAction } from "@/server/actions/scheduling";
import type { BoardShift, BoardWorkShift } from "@/server/services/scheduling/board";
import type { Tactics } from "@/server/services/scheduling/tactics";
import { PublishBox } from "./publish-box";

interface Target { row: BoardShift; replace?: { id: string; name: string } }
const SHORT_DAY = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const gap = (rows: BoardShift[]) => rows.reduce((n, r) => n + Math.max(0, r.headcount - r.assigned.length), 0);

export function DayView({ tactics, time, days }: { tactics: Tactics; time: string; days?: string[] }) {
  const { board, people, date } = tactics;
  const act = useAction();
  const [target, setTarget] = useState<Target | null>(null);
  const today = date === board.today;
  const all = board.stores.flatMap((w) => w.shifts.filter((s) => s.date === date));
  /** Ca đã kết thúc: không tính thiếu người nữa và gom xuống cuối. */
  const isDone = (x: { date: string; start: string; end: string }) => x.date < board.today || (today && !isOvernight(x) && x.end <= time);
  const left = all.filter((x) => !isDone(x));
  const missing = gap(left);
  return (
    <>
      <header>
        <h1 className="font-display text-3xl font-bold">{days ? "Xếp người" : "Hôm nay"}</h1>
        <p className="text-muted">{formatDayShort(date)}{left.length > 0 && <>. {missing ? <b className="text-danger">Còn thiếu {missing} người</b> : <b className="text-xp">Đủ người</b>}</>}</p>
      </header>
      {days && (
        <nav aria-label="Chọn ngày" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {days.map((d) => (
            <Link key={d} href={`/don-gian/xep-nguoi?ngay=${d}`} scroll={false} aria-current={d === date ? "date" : undefined} className={cn("grid min-h-16 w-16 shrink-0 content-center justify-items-center rounded-2xl border", d === date ? "border-primary bg-primary font-bold text-primary-fg" : "border-border bg-surface")}>
              <span>{SHORT_DAY[weekdayOf(d)]}</span><span className="text-sm">{dayMonth(d)}</span>
            </Link>
          ))}
        </nav>
      )}
      {board.stores.map((w) => {
        const works = w.workShifts.filter((x) => x.date === date);
        const card = (x: BoardWorkShift) => {
              const rows = w.shifts.filter((s) => s.workShiftId === x.id);
              const done = isDone(x);
              const ids = new Set(rows.flatMap((r) => r.assigned.map((a) => a.employeeId)));
              return (
                <article key={x.id} className={cn("grid gap-3 rounded-2xl border border-border bg-surface p-4", done && "opacity-60")}>
                  <header className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <h3 className="font-bold">{x.name}</h3>
                    <p className="font-display text-xl font-bold tabular-nums">{x.start}–{x.end}</p>
                    {done ? <p className="w-full text-base text-muted">Đã xong</p> : today && x.start <= time && <p className="w-full text-base font-semibold text-xp">Đang làm</p>}
                  </header>
                  <ul className="grid gap-2">
                    {rows.flatMap((r) => [
                      ...r.assigned.map((a) => {
                        const p = people[a.employeeId];
                        return (
                          <li key={a.id} className="grid gap-2 rounded-2xl bg-surface-2/60 p-3">
                            <div className="flex items-center gap-3">
                              {p && <Chibi config={p.chibi} className="h-16 w-auto shrink-0" />}
                              <div className="min-w-0 flex-1"><p className="font-bold leading-tight">{a.name}</p><p className="text-base text-muted">{r.positionName}</p></div>
                              {p?.phone && <a href={`tel:${p.phone}`} aria-label={`Gọi ${a.name}`} className="grid size-14 shrink-0 place-items-center rounded-full bg-xp text-black"><Phone className="size-6" aria-hidden /></a>}
                            </div>
                            {a.problems.map((m) => <p key={m} className="text-base text-danger">{m}</p>)}
                            {!done && <Button variant="secondary" className="min-h-12 text-base!" onClick={() => setTarget({ row: r, replace: { id: a.id, name: a.name } })}>Thay người</Button>}
                          </li>
                        );
                      }),
                      ...Array.from({ length: Math.max(0, r.headcount - r.assigned.length) }, (_, i) => (
                        <li key={`${r.id}-${i}`}>
                          <button type="button" disabled={done} onClick={() => setTarget({ row: r })} className="flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 border-dashed border-danger bg-danger/10 px-4 py-2 text-left">
                            <UserPlus className="size-7 shrink-0 text-danger" aria-hidden /><span><b className="block">Thiếu {r.positionName}</b>{!done && <span className="text-base">Bấm để chọn người</span>}</span>
                          </button>
                        </li>
                      )),
                    ])}
                  </ul>
                  {!done && x.status !== "PUBLISHED" && ids.size > 0 && (
                    <div className="grid gap-2 border-t border-border pt-3">
                      <p className="text-base text-warning">Nhân viên chưa được báo ca này.</p>
                      <PublishBox ids={[x.id]} label="Báo nhân viên" missing={gap(rows)} labor={w.labor.filter((l) => ids.has(l.id))} />
                    </div>
                  )}
                </article>
              );
        };
        return (
          <section key={w.store.id} className="grid gap-3">
            <h2 className="flex items-center gap-2 font-display text-2xl font-bold"><span className="size-4 rounded-full" style={{ background: w.store.color }} aria-hidden />{w.store.name}</h2>
            {works.length === 0 && (
              <div className="grid gap-3 rounded-2xl border border-border bg-surface p-4">
                <p className="text-muted">Chưa có ca nào.</p>
                {w.editable && date >= board.today && <Button variant="secondary" className="min-h-14 text-lg!" disabled={act.pending} onClick={() => act.run(() => generateShiftsAction({ storeId: w.store.id, weekStart: board.weekStart }))}>Tạo ca cho cả tuần này</Button>}
              </div>
            )}
            {works.filter((x) => !isDone(x)).map(card)}
            {works.some(isDone) && (
              <details>
                <summary className="cursor-pointer py-2 text-base text-muted">Ca đã xong ({works.filter(isDone).length})</summary>
                <div className="mt-2 grid gap-3">{works.filter(isDone).map(card)}</div>
              </details>
            )}
          </section>
        );
      })}
      {target && (
        <ChoosePerson
          target={target}
          people={people}
          pending={act.pending}
          published={target.row.status === "PUBLISHED"}
          onClose={() => setTarget(null)}
          onPick={(employeeId) => {
            act.run(() => quickPlaceAction({ shiftId: target.row.id, employeeId, replaceId: target.replace?.id, laborReviewed: true }));
            setTarget(null);
          }}
        />
      )}
      <Toast result={act.result} onClose={act.clear} />
    </>
  );
}

/** Bấm một lần là chọn. Chỉ hỏi lại khi có cảnh báo, hoặc khi nhân viên sẽ nhận tin ngay. */
function ChoosePerson({ target, people, published, pending, onPick, onClose }: { target: Target; people: Tactics["people"]; published: boolean; pending: boolean; onPick: (id?: string) => void; onClose: () => void }) {
  const { data, error } = useCandidates(target.row.id);
  const [ask, setAsk] = useState<Candidate | "none" | null>(null);
  const { row, replace } = target;
  return (
    <Drawer title={replace ? `Ai thay ${replace.name}?` : `Ai làm ${row.positionName}?`} subtitle={`${row.name}, ${row.start}–${row.end}, ${formatDayShort(row.date)}`} onClose={onClose}>
      {ask ? (
        <div className="grid gap-4 text-lg">
          <p className="font-semibold">{ask === "none" ? `Bỏ ${replace?.name} và để trống chỗ này?` : replace ? `Thay ${replace.name} bằng ${ask.name}?` : `Xếp ${ask.name} vào ca này?`}</p>
          {ask !== "none" && ask.notices.map((n) => <p key={n} className="rounded-2xl bg-warning/10 p-4 text-base text-warning">{n}</p>)}
          {published && <p className="text-base text-muted">Nhân viên sẽ được báo ngay.</p>}
          <Button className="min-h-14 text-lg!" disabled={pending} onClick={() => onPick(ask === "none" ? undefined : ask.id)}>Đồng ý</Button>
          <Button variant="secondary" className="min-h-14 text-lg!" onClick={() => setAsk(null)}>Chọn người khác</Button>
        </div>
      ) : error ? <p role="alert" className="text-danger">{error}</p> : !data ? (
        <div className="grid gap-3" aria-label="Đang tìm người"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
      ) : (
        <>
          <p className="text-base text-muted">{data.eligible.length ? "Người hợp nhất ở trên cùng. Bấm vào tên để chọn." : "Không có ai rảnh và đủ kỹ năng cho chỗ này."}</p>
          <ul className="grid gap-3">
            {data.eligible.map((c) => {
              const p = people[c.id];
              return (
                <li key={c.id}>
                  <button type="button" disabled={pending} onClick={() => (c.notices.length || published ? setAsk(c) : onPick(c.id))} className="flex min-h-20 w-full items-center gap-3 rounded-2xl border border-border p-3 text-left text-lg">
                    {p && <Chibi config={p.chibi} className="h-16 w-auto shrink-0" />}
                    <span className="min-w-0 flex-1"><b className="block leading-tight">{c.name}</b>{p && <span className="block text-base text-muted">Tuần này {p.hours ? hoursText(p.hours) : "chưa có ca nào"}</span>}{c.notices.length > 0 && <span className="block text-base text-warning">Có điều cần chú ý</span>}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {replace && <Button variant="danger" className="min-h-14 text-lg!" onClick={() => setAsk("none")}>Bỏ {replace.name}, để trống</Button>}
          {data.blocked.length > 0 && <details className="text-base"><summary className="cursor-pointer py-2 text-muted">Người không xếp được ({data.blocked.length})</summary><ul className="grid gap-2">{data.blocked.map((b) => <li key={b.id}><b>{b.name}</b>: {b.messages[0]}</li>)}</ul></details>}
        </>
      )}
    </Drawer>
  );
}
