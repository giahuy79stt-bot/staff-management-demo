"use client";
/** Giới hạn giờ làm riêng theo loại hợp đồng hoặc theo người. Danh sách rỗng = giờ làm linh hoạt. */
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { CONTRACT_LABEL } from "@/domain/labels";
import type { WorkLimit } from "@/domain/scheduling/types";
import type { ContractType } from "@/domain/types";
import { inputClass } from "./ui";

export interface StaffOption { id: string; name: string; jobTitle: string }
const NUMBERS = [
  ["maxHoursPerDay", "Giờ tối đa mỗi ngày", 24],
  ["maxHoursPerWeek", "Giờ tối đa mỗi tuần", 168],
  ["minRestHours", "Giờ nghỉ giữa hai ngày làm", 24],
  ["minDaysOffPerWeek", "Ngày nghỉ mỗi tuần", 6],
] as const;
const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function LimitsEditor({ value, staff, onChange }: { value: WorkLimit[]; staff: StaffOption[]; onChange: (v: WorkLimit[]) => void }) {
  const set = (id: string, change: Partial<WorkLimit>) => onChange(value.map((l) => (l.id === id ? { ...l, ...change } : l)));
  const add = () =>
    onChange([...value, { id: `gh-${Date.now()}`, name: "", basis: "CONTRACT", contractTypes: [], employeeIds: [], maxHoursPerDay: null, maxHoursPerWeek: null, minRestHours: null, minDaysOffPerWeek: null }]);
  return (
    <Card>
      <CardHeader title="Giới hạn giờ làm riêng" subtitle="Chỉ chặn đúng người hoặc loại hợp đồng bạn chọn, áp dụng cho cả máy đề xuất và xếp tay." />
      <div className="grid gap-4 p-5">
        {value.length === 0 && (
          <p className="rounded-xl bg-surface-2/60 p-4 text-sm">Chưa có giới hạn nào: giờ làm đang linh hoạt, hệ thống không chặn theo số giờ. Khi xếp ca, những điểm cần rà soát theo Bộ luật Lao động vẫn hiện thành cảnh báo để bạn quyết định.</p>
        )}
        {value.map((l, i) => <LimitForm key={l.id} index={i} limit={l} staff={staff} onChange={(c) => set(l.id, c)} onRemove={() => onChange(value.filter((x) => x.id !== l.id))} />)}
        <Button type="button" variant="secondary" className="justify-self-start" onClick={add}><Plus className="size-4" aria-hidden />Thêm giới hạn</Button>
      </div>
    </Card>
  );
}

function LimitForm({ limit: l, index, staff, onChange, onRemove }: { limit: WorkLimit; index: number; staff: StaffOption[]; onChange: (c: Partial<WorkLimit>) => void; onRemove: () => void }) {
  const [q, setQ] = useState("");
  const shown = staff.filter((e) => e.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <fieldset className="grid gap-4 rounded-xl border border-border p-4 text-sm">
      <legend className="px-1 font-semibold">Giới hạn {index + 1}</legend>
      <div className="grid gap-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
        <label className="grid gap-1">Tên giới hạn<input required minLength={3} maxLength={60} value={l.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="Ví dụ: Hợp đồng bán thời gian" className={inputClass} /></label>
        <label className="grid gap-1">Căn cứ
          <select value={l.basis} onChange={(e) => onChange({ basis: e.target.value as WorkLimit["basis"] })} className={inputClass}><option value="CONTRACT">Hợp đồng lao động</option><option value="LEGAL">Quy định pháp luật</option></select>
        </label>
        <Button type="button" variant="ghost" className="text-danger" onClick={onRemove} aria-label={`Xóa giới hạn ${index + 1}`}><Trash2 className="size-4" aria-hidden />Xóa</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {NUMBERS.map(([k, label, max]) => (
          <label key={k} className="grid content-end gap-1">{label}
            <input type="number" min={1} max={max} step={k === "minDaysOffPerWeek" ? 1 : 0.5} value={l[k] ?? ""} onChange={(e) => onChange({ [k]: Number.isNaN(e.target.valueAsNumber) ? null : e.target.valueAsNumber })} placeholder="Không đặt" className={inputClass} />
          </label>
        ))}
      </div>
      <div className="grid gap-2">
        <p>Áp dụng cho loại hợp đồng</p>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {(Object.keys(CONTRACT_LABEL) as ContractType[]).map((c) => <label key={c} className="flex items-center gap-1.5"><input type="checkbox" checked={l.contractTypes.includes(c)} onChange={() => onChange({ contractTypes: toggle(l.contractTypes, c) })} className="size-4 accent-[var(--primary)]" />{CONTRACT_LABEL[c]}</label>)}
        </div>
      </div>
      <details>
        <summary className="cursor-pointer">Hoặc từng nhân viên{l.employeeIds.length > 0 && ` (đã chọn ${l.employeeIds.length})`}</summary>
        <div className="mt-2 grid gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên…" aria-label="Tìm nhân viên" className={inputClass} />
          <div className="grid max-h-56 gap-1.5 overflow-auto sm:grid-cols-2">
            {shown.map((e) => <label key={e.id} className="flex items-center gap-1.5"><input type="checkbox" checked={l.employeeIds.includes(e.id)} onChange={() => onChange({ employeeIds: toggle(l.employeeIds, e.id) })} className="size-4 accent-[var(--primary)]" />{e.name} <span className="text-xs text-muted">{e.jobTitle}</span></label>)}
          </div>
        </div>
      </details>
    </fieldset>
  );
}
