"use client";
/** Cấu hình xếp ca: mẫu ca (quản lý) và chính sách, trọng số, ngân sách, giờ nhắc (chủ). */
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, StoreTag } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/format";
import { SHIFT_KIND_LABEL, WEEKDAY_LABEL } from "@/domain/labels";
import { WEIGHT_KEYS, WEIGHT_LABEL } from "@/domain/scheduling/scoring";
import type { SchedulingRules, ShiftKind, ShiftTemplate } from "@/domain/scheduling/types";
import { saveRulesAction, saveTemplateAction } from "@/server/actions/scheduling";
import type { getPolicy } from "@/server/services/scheduling/policy";
import { LimitsEditor, type StaffOption } from "./limits-editor";
import { Drawer, inputClass, Result, useAction } from "./ui";

type Policy = Awaited<ReturnType<typeof getPolicy>>;
type StoreInfo = Policy["stores"][number];
const SHORT_DAY = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

export function TemplateManager({ templates, stores }: { templates: ShiftTemplate[]; stores: StoreInfo[] }) {
  const [editing, setEditing] = useState<{ store: StoreInfo; template?: ShiftTemplate } | null>(null);
  return (
    <Card>
      <CardHeader title="Mẫu ca" subtitle="Khung giờ và số người cần. Sửa mẫu chỉ áp dụng cho ca tạo mới, không đổi lịch đã có." />
      <div className="grid gap-6 p-5">
        {stores.map((store) => (
          <section key={store.id} className="grid gap-3">
            <div><StoreTag name={store.name} color={store.color} /></div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {templates.filter((t) => t.storeId === store.id).sort((a, b) => a.start.localeCompare(b.start)).map((t) => (
                <button key={t.id} type="button" onClick={() => setEditing({ store, template: t })} className={cn("grid gap-1 rounded-xl border border-border p-4 text-left text-sm transition hover:border-primary", !t.active && "opacity-50")}>
                  <span className="flex items-center justify-between gap-2"><b>{t.name}</b>{t.active ? <Badge>{SHIFT_KIND_LABEL[t.kind]}</Badge> : <Badge tone="warning">Ngừng dùng</Badge>}</span>
                  <span className="font-display text-lg font-semibold tabular-nums">{t.start}–{t.end}</span>
                  <span className="text-xs text-muted">{t.weekdays.length === 7 ? "Cả tuần" : t.weekdays.map((d) => SHORT_DAY[d]).join(", ")}</span>
                  <span className="text-xs">{t.demand.map((d) => `${store.positions.find((p) => p.id === d.positionId)?.name ?? "Vị trí"} ×${d.headcount}`).join(" · ")}</span>
                </button>
              ))}
              <button type="button" onClick={() => setEditing({ store })} className="grid min-h-28 place-items-center rounded-xl border border-dashed border-border text-sm text-muted hover:bg-surface-2"><span className="flex items-center gap-2"><Plus className="size-4" aria-hidden />Thêm mẫu ca</span></button>
            </div>
          </section>
        ))}
      </div>
      {editing && (
        <Drawer title={editing.template ? "Sửa mẫu ca" : "Thêm mẫu ca"} subtitle={editing.store.name} onClose={() => setEditing(null)}>
          <TemplateForm store={editing.store} template={editing.template} onSaved={() => setEditing(null)} />
        </Drawer>
      )}
    </Card>
  );
}

function TemplateForm({ store, template, onSaved }: { store: StoreInfo; template?: ShiftTemplate; onSaved: () => void }) {
  const { pending, result, run } = useAction();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const demand = store.positions.map((p) => ({ positionId: p.id, headcount: Number(f.get(`need-${p.id}`)) })).filter((d) => d.headcount > 0);
        run(() => saveTemplateAction({ id: template?.id, storeId: store.id, name: f.get("name"), kind: f.get("kind"), start: f.get("start"), end: f.get("end"), weekdays: f.getAll("weekdays").map(Number), demand, active: f.get("active") === "on" }), onSaved);
      }}
    >
      <Result result={result} />
      <label className="grid gap-1 text-sm">Tên ca<input name="name" required maxLength={40} defaultValue={template?.name} className={inputClass} /></label>
      <label className="grid gap-1 text-sm">Loại ca<select name="kind" defaultValue={template?.kind ?? "CUSTOM"} className={inputClass}>{(Object.keys(SHIFT_KIND_LABEL) as ShiftKind[]).map((k) => <option key={k} value={k}>{SHIFT_KIND_LABEL[k]}</option>)}</select></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-sm">Bắt đầu<input type="time" name="start" required defaultValue={template?.start ?? "08:00"} className={inputClass} /></label>
        <label className="grid gap-1 text-sm">Kết thúc<input type="time" name="end" required defaultValue={template?.end ?? "14:00"} className={inputClass} /></label>
      </div>
      <p className="text-xs text-muted">Giờ kết thúc nhỏ hơn giờ bắt đầu nghĩa là ca qua đêm.</p>
      <fieldset><legend className="mb-1 text-sm">Áp dụng các ngày</legend>
        <div className="flex flex-wrap gap-3">{SHORT_DAY.map((d, i) => <label key={d} className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="weekdays" value={i} defaultChecked={template ? template.weekdays.includes(i) : true} className="size-4 accent-[var(--primary)]" />{d}</label>)}</div>
      </fieldset>
      <fieldset><legend className="mb-1 text-sm">Số người cần (0 = không cần)</legend>
        <div className="grid gap-2">{store.positions.map((p) => <label key={p.id} className="flex items-center justify-between gap-3 text-sm">{p.name}<input type="number" name={`need-${p.id}`} min={0} max={20} defaultValue={template?.demand.find((d) => d.positionId === p.id)?.headcount ?? 0} className={cn(inputClass, "w-20")} /></label>)}</div>
      </fieldset>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={template?.active ?? true} className="size-4 accent-[var(--primary)]" />Đang sử dụng</label>
      <Button disabled={pending}>{pending ? "Đang lưu…" : "Lưu mẫu ca"}</Button>
    </form>
  );
}

export function RulesForm({ rules, stores, staff }: { rules: SchedulingRules; stores: StoreInfo[]; staff: StaffOption[] }) {
  const { pending, result, run } = useAction();
  const [weights, setWeights] = useState(rules.weights);
  const [limits, setLimits] = useState(rules.limits);
  const sum = WEIGHT_KEYS.reduce((n, k) => n + (weights[k] || 0), 0);
  const r = rules.reminders;

  return (
    <form
      className="grid grid-cols-1 gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const num = (k: string) => Number(f.get(k));
        run(() =>
          saveRulesAction({
            weights,
            limits,
            hoursGapPercent: num("hoursGapPercent"), monthlyHours: num("monthlyHours"), budgetWarnPercent: num("budgetWarnPercent"),
            weeklyBudget: Object.fromEntries(stores.map((s) => [s.id, num(`budget-${s.id}`)])),
            reminders: {
              enabled: f.get("enabled") === "on", lastCallHours: num("lastCallHours"),
              openWeekday: num("openWeekday"), openTime: f.get("openTime"), deadlineWeekday: num("deadlineWeekday"), deadlineTime: f.get("deadlineTime"),
              managerDeadlineWeekday: num("managerDeadlineWeekday"), managerDeadlineTime: f.get("managerDeadlineTime"),
            },
          }),
        );
      }}
    >
      <Card>
        <CardHeader title="Nhắc khai báo lịch" subtitle="Các mốc nằm trong tuần trước tuần cần xếp, theo giờ Việt Nam" />
        <div className="grid gap-4 p-5">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={r.enabled} className="size-4 accent-[var(--primary)]" />Bật nhắc nhở tự động</label>
          <div className="grid gap-4 md:grid-cols-3">
            <Moment label="Bắt đầu nhắc nhân viên" day="openWeekday" time="openTime" d={r.openWeekday} t={r.openTime} />
            <Moment label="Hạn khai báo của nhân viên" day="deadlineWeekday" time="deadlineTime" d={r.deadlineWeekday} t={r.deadlineTime} />
            <Moment label="Hạn quản lý gửi lịch" day="managerDeadlineWeekday" time="managerDeadlineTime" d={r.managerDeadlineWeekday} t={r.managerDeadlineTime} />
          </div>
          <Num name="lastCallHours" label="Nhắc gấp trước hạn (giờ)" value={r.lastCallHours} max={48} />
        </div>
      </Card>

      <LimitsEditor value={limits} staff={staff} onChange={setLimits} />

      <Card>
        <CardHeader title="Trọng số chấm điểm" subtitle="Chỉ dùng để xếp thứ tự người đã đủ điều kiện" action={<Badge tone={sum === 100 ? "xp" : "danger"}>Tổng {sum}%</Badge>} />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
          {WEIGHT_KEYS.map((k) => (
            <label key={k} className="grid gap-1 text-sm">{WEIGHT_LABEL[k]} (%)
              <input type="number" min={0} max={100} required value={Number.isNaN(weights[k]) ? "" : weights[k]} onChange={(e) => setWeights({ ...weights, [k]: e.target.valueAsNumber })} className={inputClass} />
            </label>
          ))}
        </div>
        <div className="grid gap-2 border-t border-border p-5">
          <Num name="hoursGapPercent" label="Cảnh báo khi một người nhiều giờ hơn mức giữa của đồng nghiệp từ (%)" value={rules.hoursGapPercent} min={10} max={200} />
          <p className="text-xs text-muted">Chỉ nhắc Quản lý xem xét, không loại ai. Chênh dưới 8 giờ thì không nhắc.</p>
        </div>
      </Card>

      <Card>
        <CardHeader title="Ngân sách nhân sự mỗi tuần" subtitle="Chỉ Chủ doanh nghiệp thấy ngân sách và mức Trong, Gần chạm hoặc Vượt. Đặt 0 nếu chưa có." />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
          {stores.map((s) => <Num key={s.id} name={`budget-${s.id}`} label={`${s.name} (đồng)`} value={rules.weeklyBudget[s.id] ?? 0} max={10_000_000_000} />)}
          <Num name="budgetWarnPercent" label="Cảnh báo khi đạt (%)" value={rules.budgetWarnPercent} min={1} max={100} />
          <Num name="monthlyHours" label="Quy đổi lương tháng để ước tính (giờ/tháng)" value={rules.monthlyHours} min={1} max={400} />
        </div>
      </Card>

      <div className="grid gap-3"><Result result={result} /><Button className="justify-self-start" disabled={pending || sum !== 100}>{pending ? "Đang lưu…" : "Lưu chính sách"}</Button></div>
    </form>
  );
}

function Num({ name, label, value, min = 0, max }: { name: string; label: string; value: number; min?: number; max: number }) {
  return <label className="grid content-start gap-1 text-sm">{label}<input type="number" name={name} required min={min} max={max} defaultValue={value} className={inputClass} /></label>;
}

function Moment({ label, day, time, d, t }: { label: string; day: string; time: string; d: number; t: string }) {
  return (
    <fieldset className="grid gap-1 text-sm"><legend className="mb-1">{label}</legend>
      <div className="flex gap-2">
        <select name={day} defaultValue={d} aria-label={`${label}: ngày`} className={inputClass}>{WEEKDAY_LABEL.map((w, i) => <option key={w} value={i}>{w}</option>)}</select>
        <input type="time" name={time} defaultValue={t} required aria-label={`${label}: giờ`} className={inputClass} />
      </div>
    </fieldset>
  );
}
