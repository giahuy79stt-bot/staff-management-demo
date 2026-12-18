"use client";
/** Nhân viên khai báo rảnh/bận, đăng ký ca và xin nghỉ. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, Notice } from "@/components/ui/states";
import { cn, formatDate, formatDayShort } from "@/lib/format";
import { LEAVE_STATUS_LABEL, REQUEST_STATUS_LABEL } from "@/domain/labels";
import { weekdayOf, weekDates } from "@/domain/scheduling/time";
import { cancelRequestAction, requestShiftAction, saveAvailabilityAction, submitLeaveAction } from "@/server/actions/scheduling";
import type { getMyAvailability } from "@/server/services/scheduling/requests";
import { inputClass, Result, Toast, useAction } from "./ui";

type Data = Awaited<ReturnType<typeof getMyAvailability>>;
type Mode = "NONE" | "FREE" | "FREE_RANGE" | "BUSY" | "BUSY_RANGE";
interface Day { date: string; mode: Mode; from: string; to: string; note: string }

const MODES: [Mode, string][] = [["NONE", "Như thường lệ"], ["FREE", "Rảnh cả ngày"], ["FREE_RANGE", "Rảnh theo giờ"], ["BUSY", "Bận cả ngày"], ["BUSY_RANGE", "Bận theo giờ"]];
const TONE = { PENDING: "gold", APPROVED: "xp", REJECTED: "danger", CANCELLED: "neutral" } as const;

export function DeclareForm({ data, weekStart }: { data: Data; weekStart: string }) {
  const { pending, result, run } = useAction();
  const [days, setDays] = useState<Day[]>(() =>
    weekDates(weekStart).map((date) => {
      const e = data.entries.find((x) => x.date === date);
      if (!e) return { date, mode: "NONE", from: "08:00", to: "14:00", note: "" };
      const all = e.from === "00:00" && e.to === "24:00";
      const mode: Mode = e.kind === "AVAILABLE" ? (all ? "FREE" : "FREE_RANGE") : all ? "BUSY" : "BUSY_RANGE";
      return { date, mode, from: all ? "08:00" : e.from, to: all ? "14:00" : e.to === "24:00" ? "23:59" : e.to, note: e.note };
    }),
  );
  const [asDefault, setAsDefault] = useState(false);
  const [target, setTarget] = useState(data.targetHours === null ? "" : String(data.targetHours));
  const set = (date: string, change: Partial<Day>) => setDays((cur) => cur.map((d) => (d.date === date ? { ...d, ...change } : d)));
  const usual = (date: string) => data.weekly.filter((w) => w.weekday === weekdayOf(date)).map((w) => `${w.from}–${w.to}`).join(", ");

  const save = () =>
    run(() =>
      saveAvailabilityAction({
        weekStart,
        saveAsDefault: asDefault,
        targetHours: target.trim() ? Number(target) : null,
        days: days.filter((d) => d.mode !== "NONE").map((d) => {
          const range = d.mode.endsWith("RANGE");
          return { date: d.date, kind: d.mode.startsWith("FREE") ? "AVAILABLE" : "UNAVAILABLE", from: range ? d.from : "00:00", to: range ? d.to : "24:00", note: d.note };
        }),
      }),
    );

  return (
    <Card>
      <CardHeader
        title="Thời gian rảnh"
        subtitle="Báo bận thì không bị xếp ca trong giờ đó. Bỏ trống thì dùng lịch rảnh thường lệ."
        action={<Badge tone={data.submittedAt ? "xp" : "gold"} className="shrink-0 whitespace-nowrap">{data.submittedAt ? "Đã gửi" : "Chưa khai báo"}</Badge>}
      />
      {data.locked && <div className="p-5 pb-0"><Notice>Lịch tuần này đã được duyệt nên không đổi được khai báo. Nếu có việc đột xuất, hãy gửi đơn nghỉ hoặc xin đổi ca.</Notice></div>}
      <fieldset disabled={data.locked || pending} className="divide-y divide-border disabled:opacity-60">
        {days.map((d) => (
          <div key={d.date} className="grid items-center gap-2 px-5 py-3 sm:grid-cols-[6rem_11rem_1fr]">
            <span className="font-display font-semibold">{formatDayShort(d.date)}</span>
            <select value={d.mode} onChange={(e) => set(d.date, { mode: e.target.value as Mode })} aria-label={`Tình trạng ${formatDayShort(d.date)}`} className={cn(inputClass, d.mode.startsWith("FREE") && "border-xp", d.mode.startsWith("BUSY") && "border-danger")}>
              {MODES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {d.mode === "NONE" && <span className="text-muted">{usual(d.date) ? `Thường rảnh ${usual(d.date)}` : "Chưa có lịch rảnh thường lệ"}</span>}
              {d.mode.endsWith("RANGE") && (
                <>
                  <input type="time" value={d.from} onChange={(e) => set(d.date, { from: e.target.value })} aria-label="Từ giờ" className={cn(inputClass, "w-auto")} />
                  <span aria-hidden>–</span>
                  <input type="time" value={d.to} onChange={(e) => set(d.date, { to: e.target.value })} aria-label="Đến giờ" className={cn(inputClass, "w-auto")} />
                </>
              )}
              {d.mode.startsWith("BUSY") && <input value={d.note} maxLength={200} onChange={(e) => set(d.date, { note: e.target.value })} placeholder="Ghi chú cho quản lý" aria-label="Ghi chú" className={cn(inputClass, "min-w-40 flex-1")} />}
            </div>
          </div>
        ))}
      </fieldset>
      <div className="grid gap-3 border-t border-border px-5 py-4">
        <label className="grid gap-1 text-sm">Số giờ muốn làm mỗi tuần (không bắt buộc)
          <input type="number" min={1} max={168} step={0.5} value={target} onChange={(e) => setTarget(e.target.value)} disabled={data.locked} placeholder="Để trống nếu linh hoạt" className={cn(inputClass, "sm:w-60")} />
          <span className="text-xs text-muted">Dùng để xếp ca gần với nguyện vọng của bạn, không phải cam kết số giờ. Áp dụng cho mọi tuần đến khi bạn đổi.</span>
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={asDefault} onChange={(e) => setAsDefault(e.target.checked)} disabled={data.locked} className="size-4 accent-[var(--primary)]" />Dùng các giờ rảnh này làm lịch thường lệ cho những tuần sau</label>
        <Result result={result} />
        <Button className="justify-self-start" disabled={pending || data.locked} onClick={save}>{pending ? "Đang gửi…" : data.submittedAt ? "Cập nhật khai báo" : "Gửi khai báo"}</Button>
      </div>
    </Card>
  );
}

export function ShiftWishes({ data, weekStart }: { data: Data; weekStart: string }) {
  const act = useAction();
  const dates = weekDates(weekStart);
  return (
    <Card>
      <CardHeader title="Đăng ký ca mong muốn" subtitle="Ca được quản lý duyệt sẽ ưu tiên xếp cho bạn. Lịch chính thức chỉ có khi công bố." />
      {data.templates.length === 0 ? <EmptyState title="Chưa có mẫu ca phù hợp vị trí của bạn" /> : (
        <ul className="divide-y divide-border">
          {data.templates.map((t) => (
            <li key={t.id} className="grid gap-2 px-5 py-3 text-sm">
              <p><b>{t.name}</b> <span className="tabular-nums">{t.start}–{t.end}</span> <span className="text-muted">· {t.storeName} · {t.positions.join(", ")}</span></p>
              <div className="flex flex-wrap gap-1.5">
                {dates.filter((d) => t.weekdays.includes(weekdayOf(d))).map((date) => {
                  const r = data.requests.find((x) => x.templateId === t.id && x.date === date && x.status !== "REJECTED") ?? data.requests.find((x) => x.templateId === t.id && x.date === date);
                  if (r && r.status !== "REJECTED") {
                    return (
                      <span key={date} className="flex items-center gap-1 rounded-lg border border-primary/50 px-2 py-1 text-xs">
                        {formatDayShort(date)} <Badge tone={TONE[r.status]}>{REQUEST_STATUS_LABEL[r.status]}</Badge>
                        {r.status === "PENDING" && <button type="button" disabled={act.pending} onClick={() => act.run(() => cancelRequestAction({ id: r.id }))} className="px-1 text-muted hover:text-danger" aria-label={`Hủy đăng ký ${t.name} ${formatDayShort(date)}`}>Hủy</button>}
                      </span>
                    );
                  }
                  return (
                    <button key={date} type="button" disabled={act.pending || data.locked} onClick={() => act.run(() => requestShiftAction({ templateId: t.id, date, note: "" }))} className="rounded-lg border border-border px-2 py-1 text-xs hover:border-primary disabled:opacity-50" aria-label={`Đăng ký ${t.name} ${formatDayShort(date)}`}>
                      + {formatDayShort(date)}{r && <span className="text-danger"> (từng bị từ chối)</span>}
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Toast result={act.result} onClose={act.clear} />
    </Card>
  );
}

export function LeaveForm({ leaves, today }: { leaves: Data["leaves"]; today: string }) {
  const { pending, result, run } = useAction();
  const [version, setVersion] = useState(0);
  return (
    <Card>
      <CardHeader title="Xin nghỉ phép" subtitle="Ngày nghỉ được duyệt sẽ không bị xếp ca" />
      <form
        key={version}
        className="grid gap-3 p-5 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          run(() => submitLeaveAction({ from: f.get("from"), to: f.get("to"), reason: f.get("reason") }), () => setVersion((v) => v + 1));
        }}
      >
        <label className="grid gap-1 text-sm">Từ ngày<input type="date" name="from" min={today} required className={inputClass} /></label>
        <label className="grid gap-1 text-sm">Đến ngày<input type="date" name="to" min={today} required className={inputClass} /></label>
        <label className="grid gap-1 text-sm sm:col-span-2">Lý do<input name="reason" required minLength={3} maxLength={200} className={inputClass} /></label>
        <div className="grid gap-3 sm:col-span-2"><Result result={result} /><Button className="justify-self-start" variant="secondary" disabled={pending}>{pending ? "Đang gửi…" : "Gửi đơn"}</Button></div>
      </form>
      {leaves.length > 0 && (
        <ul className="divide-y divide-border border-t border-border">
          {leaves.map((l) => <li key={l.id} className="flex flex-wrap items-center gap-2 px-5 py-2.5 text-sm"><span className="font-medium">{formatDate(l.from)}{l.to !== l.from && ` – ${formatDate(l.to)}`}</span><span className="flex-1 text-muted">{l.reason}</span><Badge tone={TONE[l.status]}>{LEAVE_STATUS_LABEL[l.status]}</Badge></li>)}
        </ul>
      )}
    </Card>
  );
}
