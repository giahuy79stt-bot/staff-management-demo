"use client";
/** Hồ sơ lương của một nhân viên: phiên bản đang dùng, lịch sử và biểu mẫu đổi lương (chỉ Chủ). */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Drawer, inputClass, Result, useAction } from "@/components/scheduling/ui";
import { PAY_TYPE_LABEL } from "@/domain/labels";
import { BASIS_LABEL, COMPONENT_LABEL, type ComponentBasis, type ComponentKind, type PayComponent, type PayProfile } from "@/domain/payroll/types";
import type { PayType } from "@/domain/types";
import { formatDate, formatVnd } from "@/lib/format";
import { saveProfileAction } from "@/server/actions/payroll";
import { MoneyInput, useMoney } from "./money-input";

const describe = (p: PayProfile) => [p.monthlySalary && `${formatVnd(p.monthlySalary)}/tháng`, p.includedHours !== undefined && `đã gồm ${p.includedHours} giờ`, p.hourlyRate && `${formatVnd(p.hourlyRate)}/giờ`].filter(Boolean).join(", ");

export function ProfileCard({ employeeId, profiles, today, canEdit }: { employeeId: string; profiles: PayProfile[]; today: string; canEdit: boolean }) {
  const [open, setOpen] = useState(false);
  const current = profiles.find((p) => p.from <= today);
  return (
    <div className="grid gap-3 p-5 text-sm">
      {!profiles.length && <p className="text-muted">Chưa có hồ sơ lương nên chưa tính lương được cho người này.</p>}
      {profiles.map((p) => (
        <div key={p.id} className={p === current ? "rounded-xl border border-primary p-3" : "rounded-xl border border-border p-3 text-muted"}>
          <p><b>{PAY_TYPE_LABEL[p.payType]}</b>: {describe(p)}</p>
          <p className="text-xs">Phiên bản {p.version}, hiệu lực {formatDate(p.from)}{p === current ? ", đang dùng" : p.from > today ? ", sắp áp dụng" : ""}</p>
          {p.components.length > 0 && <ul className="mt-1 text-xs">{p.components.map((c, i) => <li key={i}>{COMPONENT_LABEL[c.kind]} {c.name}: {formatVnd(c.amount)} {BASIS_LABEL[c.basis]}</li>)}</ul>}
        </div>
      ))}
      {canEdit && <Button variant="secondary" className="min-h-11 justify-self-start" onClick={() => setOpen(true)}>Đổi hồ sơ lương</Button>}
      {open && <Drawer title="Đổi hồ sơ lương" subtitle="Bản cũ được giữ để đối chiếu" onClose={() => setOpen(false)}><ProfileForm employeeId={employeeId} base={current ?? profiles[0]} today={today} onDone={() => setOpen(false)} /></Drawer>}
    </div>
  );
}

function ProfileForm({ employeeId, base, today, onDone }: { employeeId: string; base?: PayProfile; today: string; onDone: () => void }) {
  const { pending, result, run } = useAction();
  const [type, setType] = useState<PayType>(base?.payType ?? "HOURLY");
  const [hourly, setHourly] = useMoney(base?.hourlyRate);
  const [monthly, setMonthly] = useMoney(base?.monthlySalary);
  const [parts, setParts] = useState<(Omit<PayComponent, "amount"> & { amount?: number })[]>(base?.components ?? []);
  const change = (i: number, over: Partial<PayComponent>) => setParts(parts.map((p, n) => (n === i ? { ...p, ...over } : p)));
  return (
    <form className="grid gap-4 text-sm" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const inc = f.get("includedHours"); run(() => saveProfileAction({ employeeId, payType: type, from: f.get("from"), hourlyRate: hourly, monthlySalary: type === "HOURLY" ? undefined : monthly, includedHours: type === "MIXED" && inc !== "" ? Number(inc) : undefined, components: parts, note: f.get("note") }), onDone); }}>
      <label className="grid gap-1">Hình thức<select value={type} onChange={(e) => setType(e.target.value as PayType)} className={inputClass}>{(Object.keys(PAY_TYPE_LABEL) as PayType[]).map((t) => <option key={t} value={t}>{PAY_TYPE_LABEL[t]}</option>)}</select></label>
      <label className="grid gap-1">Áp dụng từ ngày<input type="date" name="from" required defaultValue={today} className={inputClass} /></label>
      {type !== "HOURLY" && <MoneyInput label="Lương cố định mỗi tháng (đồng)" required value={monthly} onChange={setMonthly} />}
      <MoneyInput label="Lương giờ (đồng)" required={type !== "MONTHLY"} value={hourly} onChange={setHourly} hint={type === "MONTHLY" ? "Không bắt buộc. Dùng để tính tăng ca, ngày lễ." : undefined} />
      {type === "MIXED" && <label className="grid gap-1">Số giờ ngày thường đã nằm trong lương cố định mỗi kỳ<input type="number" name="includedHours" required min={0} max={744} step={0.5} defaultValue={base?.includedHours} className={inputClass} /><span className="text-xs text-muted">Chỉ giờ vượt số này mới trả theo giờ, để không tính trùng.</span></label>}
      <fieldset className="grid gap-3"><legend className="mb-2 font-semibold">Khoản lặp lại mỗi kỳ</legend>
        {parts.map((p, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 rounded-xl border border-border p-3">
            <select aria-label="Loại khoản" value={p.kind} onChange={(e) => change(i, { kind: e.target.value as ComponentKind })} className={inputClass}>{(Object.keys(COMPONENT_LABEL) as ComponentKind[]).map((k) => <option key={k} value={k}>{COMPONENT_LABEL[k]}</option>)}</select>
            <select aria-label="Cách tính" value={p.basis} onChange={(e) => change(i, { basis: e.target.value as ComponentBasis })} className={inputClass}>{(Object.keys(BASIS_LABEL) as ComponentBasis[]).map((k) => <option key={k} value={k}>{BASIS_LABEL[k]}</option>)}</select>
            <label className="grid gap-1">Tên<input required minLength={2} maxLength={60} value={p.name} onChange={(e) => change(i, { name: e.target.value })} className={inputClass} /></label>
            <MoneyInput label="Số tiền" required value={p.amount} onChange={(n) => change(i, { amount: n })} />
            <Button type="button" variant="ghost" className="justify-self-start text-danger" onClick={() => setParts(parts.filter((_, n) => n !== i))}>Bỏ khoản này</Button>
          </div>
        ))}
        <Button type="button" variant="secondary" className="justify-self-start" onClick={() => setParts([...parts, { kind: "ALLOWANCE", basis: "PER_MONTH", name: "" }])}>Thêm khoản</Button>
      </fieldset>
      <label className="grid gap-1">Ghi chú<input name="note" maxLength={300} className={inputClass} /></label>
      <Result result={result} />
      <Button className="min-h-11" disabled={pending}>{pending ? "Đang lưu…" : "Lưu phiên bản mới"}</Button>
    </form>
  );
}
