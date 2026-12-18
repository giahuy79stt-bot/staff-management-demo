"use client";
/** Thẻ tổng hợp một cửa hàng trong tuần: trạng thái, nhân sự, chi phí, nút duyệt. */
import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn, formatVnd } from "@/lib/format";
import { BUDGET_LABEL } from "@/domain/labels";
import { TRANSITIONS, type ScheduleAction } from "@/domain/scheduling/workflow";
import { transitionAction } from "@/server/actions/scheduling";
import type { BoardWorkShift, StoreWeek } from "@/server/services/scheduling/board";
import { Drawer, HoursGapList, inputClass, LaborNotes, Result, ScheduleBadge, useAction } from "./ui";

const BUDGET_TONE = { NONE: "neutral", WITHIN: "xp", NEAR: "warning", OVER: "danger" } as const;
const PRIMARY: ScheduleAction[] = ["SUBMIT", "APPROVE", "PUBLISH"];

export function StoreSummary({ week, onOpen }: { week: StoreWeek; onOpen?: () => void }) {
  const missing = week.need - week.filled;
  return (
    <Card className="grid content-start gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="size-2.5 rounded-full" style={{ background: week.store.color }} aria-hidden />
        {onOpen ? <button type="button" onClick={onOpen} className="font-display font-semibold hover:text-primary">{week.store.name}</button> : <span className="font-display font-semibold">{week.store.name}</span>}
        <ScheduleBadge status={week.schedule?.status ?? null} />
        {!!week.schedule?.revision && <span className="text-xs text-muted">Bản công bố {week.schedule.revision}</span>}
      </div>

      <div>
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-muted">Nhân sự</span>
          <span className="font-display text-lg font-bold tabular-nums">{week.filled}/{week.need}</span>
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label={`Đã xếp ${week.filled} trên ${week.need} chỗ`} aria-valuenow={week.filled} aria-valuemin={0} aria-valuemax={week.need}>
          <div className={cn("h-full rounded-full", missing ? "bg-gold" : "bg-xp")} style={{ width: `${week.need ? (week.filled / week.need) * 100 : 0}%` }} />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {missing > 0 && <Badge tone="danger">Thiếu {missing}</Badge>}
          {week.over > 0 && <Badge tone="warning">Thừa {week.over}</Badge>}
          {week.need > 0 && !missing && !week.over && <Badge tone="xp">Đủ người</Badge>}
          {week.problems > 0 && <Badge tone="danger"><AlertTriangle className="size-3" aria-hidden />{week.problems} phân công cần xem lại</Badge>}
        </div>
      </div>

      {week.labor.length > 0 && <LaborList people={week.labor} />}
      <HoursGapList gaps={week.hoursGaps} />

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-muted">Chi phí dự kiến</span>
        {week.money ? <span className="font-semibold tabular-nums">{formatVnd(week.money.cost)}{!!week.money.budget && <span className="font-normal text-muted"> / {formatVnd(week.money.budget)}</span>}</span> : null}
        {week.budgetStatus && <Badge tone={BUDGET_TONE[week.budgetStatus]}>{BUDGET_LABEL[week.budgetStatus]}</Badge>}
      </div>
      {!!week.money?.unpaid && <p className="text-xs text-warning">{week.money.unpaid} người chưa có mức lương nên chi phí đang tính thiếu.</p>}

      <WorkflowButtons week={week} />
    </Card>
  );
}

function LaborList({ people, open }: { people: StoreWeek["labor"]; open?: boolean }) {
  return (
    <details open={open} className="rounded-xl bg-warning/10 p-3 text-sm">
      <summary className="cursor-pointer font-medium">{people.length} người cần rà soát theo luật lao động</summary>
      <ul className="mt-2 grid max-h-60 gap-2 overflow-auto">{people.map((x) => <li key={x.id}><b>{x.name}</b><LaborNotes notes={x.messages} /></li>)}</ul>
      <p className="mt-2 text-xs text-muted">Đối chiếu theo Bộ luật Lao động. Hệ thống không tự chặn, nhưng phải xác nhận đã rà soát khi gửi duyệt và khi duyệt.</p>
    </details>
  );
}

/** Nút gửi, duyệt, công bố… cho một ca, hoặc cho mọi ca trong tuần đang ở đúng bước. */
export function WorkflowButtons({ week, work }: { week: StoreWeek; work?: BoardWorkShift }) {
  const { pending, result, run } = useAction();
  const [asking, setAsking] = useState<ScheduleAction | null>(null);
  if (!week.schedule) return null;
  const scheduleId = week.schedule.id;
  const actions = work ? work.actions.map((action) => ({ action, count: 1 })) : week.actions;
  const go = (action: ScheduleAction, reason = "", laborReviewed = false) =>
    run(() => transitionAction({ scheduleId, workShiftIds: work && [work.id], action, reason, laborReviewed }), () => setAsking(null));
  /** Những chỗ trống và cảnh báo nằm trong các ca sắp chuyển bước. */
  const scope = (a: ScheduleAction) => {
    const rows = week.shifts.filter((s) => (work ? s.workShiftId === work.id : TRANSITIONS[a].from.includes(s.status)));
    const ids = new Set(rows.flatMap((s) => s.assigned.map((x) => x.employeeId)));
    return {
      missing: rows.reduce((n, s) => n + Math.max(0, s.headcount - s.assigned.length), 0),
      labor: week.labor.filter((x) => ids.has(x.id)),
      gaps: work ? [] : week.hoursGaps,
    };
  };
  const now = asking && scope(asking);
  return (
    <>
      <Result result={asking ? null : result} />
      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {actions.map(({ action: a, count }) => {
            const t = TRANSITIONS[a];
            const x = scope(a);
            const ask = t.needsReason || (PRIMARY.includes(a) && (x.missing > 0 || x.labor.length > 0 || x.gaps.length > 0)) || a === "PUBLISH";
            return (
              <Button key={a} variant={PRIMARY.includes(a) ? "primary" : "secondary"} className="px-3 py-1.5" disabled={pending} onClick={() => (ask ? setAsking(a) : go(a))}>
                {t.label}{!work && count < week.workShifts.length && ` ${count} ca`}
              </Button>
            );
          })}
        </div>
      )}
      {asking && now && (
        <Drawer title={TRANSITIONS[asking].label} subtitle={work ? `${week.store.name} · ${work.name} ${work.start}–${work.end}` : week.store.name} onClose={() => setAsking(null)}>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const f = new FormData(e.currentTarget);
              go(asking, String(f.get("reason") ?? ""), f.get("laborReviewed") === "on");
            }}
          >
            {PRIMARY.includes(asking) && now.missing > 0 && <p className="rounded-xl bg-danger/10 p-3 text-sm">Còn thiếu {now.missing} chỗ. Bạn vẫn có thể tiếp tục.</p>}
            {PRIMARY.includes(asking) && now.labor.length > 0 && <LaborList people={now.labor} open />}
            {PRIMARY.includes(asking) && <HoursGapList gaps={now.gaps} open />}
            {TRANSITIONS[asking].needsLaborReview && now.labor.length > 0 && (
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="laborReviewed" required className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" />Tôi đã xem các cảnh báo theo luật lao động ở trên và vẫn muốn tiếp tục.</label>
            )}
            {asking === "PUBLISH" && <p className="text-sm">Nhân viên sẽ xem được ca và nhận thông báo ngay sau khi công bố.</p>}
            {asking === "REOPEN" && <p className="text-sm">Ca về trạng thái Nháp và cần duyệt lại. Nếu đã công bố, nhân viên vẫn thấy bản cũ cho tới khi có bản mới.</p>}
            {TRANSITIONS[asking].needsReason && (
              <label className="grid gap-1 text-sm">Lý do<textarea name="reason" required minLength={3} maxLength={300} rows={3} className={inputClass} /></label>
            )}
            <Result result={result} />
            <Button disabled={pending}>{pending ? "Đang xử lý…" : TRANSITIONS[asking].label}</Button>
          </form>
        </Drawer>
      )}
    </>
  );
}
