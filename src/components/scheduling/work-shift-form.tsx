"use client";
/** Thêm hoặc sửa một ca làm: tên, ngày, giờ tùy ý và số người cho từng vị trí. Dùng chung cho Lịch làm việc và Staff Tactics. */
import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { weekdayOf } from "@/domain/scheduling/time";
import { copyDayAction, deleteWorkShiftAction, saveTemplateAction, saveWorkShiftAction } from "@/server/actions/scheduling";
import { inputClass, Result, useAction } from "./ui";

export interface FormStore { id: string; name: string; positions: { id: string; name: string }[] }
export interface FormWork { id: string; name: string; date: string; start: string; end: string; demand: Record<string, number>; people: number; published: boolean }

export function Stepper({ label, value, min = 0, max = 20, onChange }: { label: string; value: number; min?: number; max?: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center gap-1">
      <Button type="button" variant="secondary" className="size-11 px-0" aria-label={`Giảm số người ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus className="size-4" aria-hidden /></Button>
      <output className="w-7 text-center font-display text-lg font-bold tabular-nums" aria-label={`Số người ${label}`}>{value}</output>
      <Button type="button" variant="secondary" className="size-11 px-0" aria-label={`Tăng số người ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus className="size-4" aria-hidden /></Button>
    </div>
  );
}

export function WorkShiftForm({ store, work, date, onSaved }: { store: FormStore; work?: FormWork; date: string; onSaved: () => void }) {
  const { pending, result, run } = useAction();
  const [need, setNeed] = useState<Record<string, number>>(work?.demand ?? {});
  const demand = store.positions.flatMap((p) => (need[p.id] ? [{ positionId: p.id, headcount: need[p.id] }] : []));
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const slot = { storeId: store.id, name: String(f.get("name")), start: String(f.get("start")), end: String(f.get("end")), demand };
        const day = String(f.get("date"));
        run(async () => {
          const saved = await saveWorkShiftAction({ id: work?.id, date: day, ...slot });
          if (!saved.ok || f.get("template") !== "on") return saved;
          const t = await saveTemplateAction({ ...slot, kind: "CUSTOM", weekdays: [weekdayOf(day)], active: true });
          return t.ok ? { ok: true, message: "Đã lưu ca và mẫu ca." } : { ok: false, message: `Ca đã lưu nhưng mẫu ca thì chưa: ${t.message}` };
        }, onSaved);
      }}
    >
      <label className="grid gap-1 text-sm">Tên ca<input name="name" required minLength={2} maxLength={40} defaultValue={work?.name} placeholder="Ví dụ: Ca tối cuối tuần" className={inputClass} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 grid gap-1 text-sm">Ngày<input type="date" name="date" required defaultValue={work?.date ?? date} className={inputClass} /></label>
        <label className="grid gap-1 text-sm">Bắt đầu<input type="time" name="start" required defaultValue={work?.start ?? "08:00"} className={inputClass} /></label>
        <label className="grid gap-1 text-sm">Kết thúc<input type="time" name="end" required defaultValue={work?.end ?? "14:00"} className={inputClass} /></label>
      </div>
      <p className="text-xs text-muted">Giờ kết thúc nhỏ hơn giờ bắt đầu nghĩa là ca qua đêm.</p>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">Cần bao nhiêu người ở mỗi vị trí</legend>
        {store.positions.map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-1.5 text-sm">
            <span className={need[p.id] ? "font-semibold" : "text-muted"}>{p.name}</span>
            <Stepper label={p.name} value={need[p.id] ?? 0} onChange={(n) => setNeed({ ...need, [p.id]: n })} />
          </div>
        ))}
      </fieldset>
      {!work && <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="template" className="mt-0.5 size-4 accent-[var(--primary)]" />Lưu thành mẫu ca để dùng lại vào cùng thứ các tuần sau</label>}
      <Result result={result} />
      <Button disabled={pending || !demand.length}>{pending ? "Đang lưu…" : !demand.length ? "Chọn ít nhất một vị trí" : work ? "Lưu ca" : "Thêm ca"}</Button>
    </form>
  );
}

export function DeleteWorkShift({ work, onDeleted }: { work: FormWork; onDeleted: () => void }) {
  const { pending, result, run } = useAction();
  const [confirm, setConfirm] = useState(false);
  if (!confirm) return <Button type="button" variant="ghost" className="justify-self-start text-danger" onClick={() => setConfirm(true)}>Xóa ca này</Button>;
  return (
    <div className="grid gap-2 rounded-xl bg-danger/10 p-3 text-sm">
      <p>Xóa {work.name} {work.start}–{work.end}{work.people ? ` và bỏ ${work.people} người đang xếp` : ""}?{work.published && " Nhân viên đã thấy ca này và sẽ nhận thông báo hủy."}</p>
      <Result result={result} />
      <div className="flex gap-2">
        <Button type="button" variant="danger" disabled={pending} onClick={() => run(() => deleteWorkShiftAction({ id: work.id }), onDeleted)}>Xóa ca</Button>
        <Button type="button" variant="ghost" onClick={() => setConfirm(false)}>Giữ lại</Button>
      </div>
    </div>
  );
}

/** Sao chép mọi ca của một ngày khác vào ngày đang chọn. Không ghi đè ca đang có. */
export function CopyDayForm({ storeId, to, suggested, onDone }: { storeId: string; to: string; suggested: string; onDone: () => void }) {
  const { pending, result, run } = useAction();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(() => copyDayAction({ storeId, from: f.get("from"), to: f.get("to"), withPeople: f.get("people") === "on" }), onDone);
      }}
    >
      <label className="grid gap-1 text-sm">Lấy ca của ngày<input type="date" name="from" required defaultValue={suggested} className={inputClass} /></label>
      <label className="grid gap-1 text-sm">Chép sang ngày<input type="date" name="to" required defaultValue={to} className={inputClass} /></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="people" defaultChecked className="mt-0.5 size-4 accent-[var(--primary)]" />Chép cả người. Ai bận, nghỉ phép hoặc trùng ca sẽ để trống chỗ.</label>
      <p className="text-xs text-muted">Ca đã có ở ngày đích được giữ nguyên.</p>
      <Result result={result} />
      <Button disabled={pending}>{pending ? "Đang chép…" : "Sao chép ca"}</Button>
    </form>
  );
}
