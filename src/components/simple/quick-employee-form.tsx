"use client";
/** Biểu mẫu ngắn để thêm hoặc sửa nhân viên trên điện thoại. Các mục khác giữ nguyên như trong hồ sơ đầy đủ. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { inputClass, Result, useAction } from "@/components/scheduling/ui";
import { RemoveEmployee } from "@/components/employees/remove-employee";
import { CONTRACT_LABEL, GENDER_LABEL, PAY_TYPE_LABEL } from "@/domain/labels";
import { cn } from "@/lib/format";
import type { ContractType, Gender, PayType } from "@/domain/types";
import { quickSaveEmployeeAction } from "@/server/actions/people";

interface Value { id: string; fullName: string; phone: string; birthDate: string; gender: Gender; primaryStoreId: string; crossStoreIds: string[]; positionIds: string[]; contractType: ContractType; payType: PayType; contractSalary: number }
const EMPTY: Value = { id: "", fullName: "", phone: "", birthDate: "", gender: "FEMALE", primaryStoreId: "", crossStoreIds: [], positionIds: [], contractType: "PART_TIME", payType: "HOURLY", contractSalary: 0 };
const field = cn(inputClass, "min-h-14 text-lg!");

function Choice({ on, label, onChange, name, multi }: { on: boolean; label: string; onChange: () => void; name: string; multi?: boolean }) {
  return (
    <label className={cn("flex min-h-12 cursor-pointer items-center gap-2 rounded-2xl border px-4", on ? "border-primary bg-primary/15 font-semibold" : "border-border")}>
      <input type={multi ? "checkbox" : "radio"} name={name} checked={on} onChange={onChange} className="size-5 accent-[var(--primary)]" />{label}
    </label>
  );
}

export function QuickEmployeeForm({ stores, employee, shifts, canRemove }: { stores: { id: string; name: string; positions: { id: string; name: string }[] }[]; employee: Value | null; shifts: number; canRemove: boolean }) {
  const router = useRouter();
  const { pending, result, run } = useAction();
  const [v, setV] = useState<Value>(employee ?? EMPTY);
  const [trained, setTrained] = useState(false);
  const set = <K extends keyof Value>(k: K, x: Value[K]) => setV({ ...v, [k]: x });
  const toggle = (k: "crossStoreIds" | "positionIds", id: string) => set(k, v[k].includes(id) ? v[k].filter((x) => x !== id) : [...v[k], id]);
  const positions = [...new Map(stores.filter((s) => s.id === v.primaryStoreId || v.crossStoreIds.includes(s.id)).flatMap((s) => s.positions.map((p) => [p.id, p.name] as const)))];
  const positionIds = v.positionIds.filter((id) => positions.some(([p]) => p === id));
  const need = !v.primaryStoreId ? "Chọn cửa hàng trước" : !positionIds.length ? "Chọn ít nhất một việc" : "";
  const back = () => router.push("/don-gian/nhan-vien");
  return (
    <>
      <h1 className="font-display text-3xl font-bold">{employee ? employee.fullName : "Nhân viên mới"}</h1>
      <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); run(() => quickSaveEmployeeAction({ ...v, id: v.id || undefined, positionIds, trained }), back); }}>
        <label className="grid gap-1">Họ và tên<input required minLength={2} maxLength={80} autoComplete="off" value={v.fullName} onChange={(e) => set("fullName", e.target.value)} className={field} /></label>
        <label className="grid gap-1">Số điện thoại<input required type="tel" inputMode="numeric" pattern="0[0-9]{9,10}" title="10 hoặc 11 số, bắt đầu bằng 0" autoComplete="off" value={v.phone} onChange={(e) => set("phone", e.target.value.replace(/\D/g, ""))} className={field} /></label>
        <label className="grid gap-1">Ngày sinh<input required type="date" value={v.birthDate} onChange={(e) => set("birthDate", e.target.value)} className={field} /></label>
        <fieldset><legend className="mb-2">Giới tính</legend><div className="flex flex-wrap gap-2">{(Object.keys(GENDER_LABEL) as Gender[]).map((g) => <Choice key={g} name="gender" on={v.gender === g} label={GENDER_LABEL[g]} onChange={() => set("gender", g)} />)}</div></fieldset>
        <fieldset><legend className="mb-2">Làm ở cửa hàng nào</legend><div className="grid gap-2">{stores.map((s) => <Choice key={s.id} name="store" on={v.primaryStoreId === s.id} label={s.name} onChange={() => setV({ ...v, primaryStoreId: s.id, crossStoreIds: v.crossStoreIds.filter((x) => x !== s.id) })} />)}</div></fieldset>
        {v.primaryStoreId && <fieldset><legend className="mb-2">Có làm thêm ở cửa hàng khác không?</legend><div className="grid gap-2">{stores.filter((s) => s.id !== v.primaryStoreId).map((s) => <Choice key={s.id} multi name="cross" on={v.crossStoreIds.includes(s.id)} label={s.name} onChange={() => toggle("crossStoreIds", s.id)} />)}</div></fieldset>}
        {positions.length > 0 && <fieldset><legend className="mb-2">Làm việc gì (chọn một hoặc nhiều)</legend><div className="grid gap-2">{positions.map(([id, name]) => <Choice key={id} multi name="position" on={v.positionIds.includes(id)} label={name} onChange={() => toggle("positionIds", id)} />)}</div></fieldset>}
        <label className="flex items-start gap-3 rounded-2xl bg-surface-2/60 p-4 text-base"><input type="checkbox" checked={trained} onChange={(e) => setTrained(e.target.checked)} className="mt-1 size-6 shrink-0 accent-[var(--primary)]" /><span><b className="block text-lg">Đã biết làm các việc này</b>{employee ? "Đánh dấu khi bạn vừa thêm việc mới mà người này đã làm được." : "Chỉ đánh dấu nếu bạn chắc chắn. Nếu chưa, người này sẽ không được gợi ý xếp ca cho tới khi có đánh giá kỹ năng."}</span></label>
        <label className="grid gap-1">Hợp đồng<select value={v.contractType} onChange={(e) => set("contractType", e.target.value as ContractType)} className={field}>{Object.entries(CONTRACT_LABEL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label className="grid gap-1">Cách trả lương<select value={v.payType} onChange={(e) => set("payType", e.target.value as PayType)} className={field}>{Object.entries(PAY_TYPE_LABEL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label className="grid gap-1">{v.payType === "HOURLY" ? "Lương một giờ (đồng)" : "Lương theo hợp đồng (đồng)"}<input inputMode="numeric" value={v.contractSalary ? v.contractSalary.toLocaleString("vi-VN") : ""} placeholder="Để trống nếu chưa biết" onChange={(e) => set("contractSalary", Number(e.target.value.replace(/\D/g, "").slice(0, 10)))} className={field} /></label>
        <Result result={result} />
        <Button className="min-h-14 text-lg!" disabled={pending || !!need}>{pending ? "Đang lưu…" : need || "Lưu"}</Button>
        <Button type="button" variant="secondary" className="min-h-14 text-lg!" onClick={back}>Quay lại</Button>
      </form>
      {employee && canRemove && <RemoveEmployee id={employee.id} name={employee.fullName} shifts={shifts} onDone={back} large />}
    </>
  );
}
