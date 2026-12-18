"use client";
/** Cấu hình lương: hệ số, ngày lễ, quy tắc chung. Quản lý chỉ xem. */
import { useState } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { Drawer, inputClass, Result, useAction } from "@/components/scheduling/ui";
import { OVERTIME_LABEL, PRORATION_LABEL, TIME_KIND_LABEL, TIME_KINDS, type OvertimeBasis, type PayTimeKind, type Proration } from "@/domain/payroll/types";
import { formatDate } from "@/lib/format";
import { addHolidayAction, endRateAction, removeHolidayAction, savePolicyAction, saveRateAction } from "@/server/actions/payroll";
import type { PayConfig } from "@/server/services/payroll/config";

type Rate = PayConfig["rates"][number];
const WEEKDAYS = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
const num = (v: FormDataEntryValue | null) => (v === null || v === "" ? undefined : Number(v));
const times = (p: number) => (p / 100).toLocaleString("vi-VN", { maximumFractionDigits: 2 });

export function ConfigView({ data: d }: { data: PayConfig }) {
  const [form, setForm] = useState<{ replace?: Rate } | null>(null);
  const live = d.rates.filter((r) => !r.replacedAt);
  const old = d.rates.filter((r) => r.replacedAt);
  return (
    <div className="grid gap-6">
      {!d.canEdit && <p className="rounded-xl bg-surface-2 p-4 text-sm">Bạn chỉ xem được cấu hình này. Chủ doanh nghiệp là người thay đổi.</p>}
      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-lg font-semibold">Hệ số lương</h2>{d.canEdit && <Button className="min-h-11" onClick={() => setForm({})}><Plus className="size-4" aria-hidden />Thêm bộ hệ số</Button>}</div>
        {!live.length ? <Card><EmptyState title="Chưa có hệ số lương" description="Chưa nhập hệ số thì hệ thống không tính lương." /></Card> : <div className="grid gap-4 lg:grid-cols-2">{live.map((r) => <RateCard key={r.id} r={r} onEdit={d.canEdit ? () => setForm({ replace: r }) : undefined} />)}</div>}
        {old.length > 0 && <details className="text-sm"><summary className="cursor-pointer py-2 text-muted">Lịch sử: {old.length} bộ đã được thay</summary><div className="mt-2 grid gap-4 lg:grid-cols-2">{old.map((r) => <RateCard key={r.id} r={r} />)}</div></details>}
      </section>
      <Holidays d={d} />
      <Policy d={d} key={d.policy?.version ?? 0} />
      {form && <Drawer title={form.replace ? "Đổi bộ hệ số" : "Thêm bộ hệ số"} subtitle={form.replace ? "Bộ cũ được giữ trong lịch sử" : undefined} onClose={() => setForm(null)}><RateForm d={d} replace={form.replace} onDone={() => setForm(null)} /></Drawer>}
    </div>
  );
}

function RateCard({ r, onEdit }: { r: Rate; onEdit?: () => void }) {
  const { pending, result, run } = useAction();
  const [ending, setEnding] = useState(false);
  return (
    <Card className="grid content-start gap-3 p-5 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-base font-semibold">{r.name}</h3><p className="text-muted">{formatDate(r.from)} – {r.to ? formatDate(r.to) : "chưa kết thúc"}</p></div><span className="flex gap-1"><Badge tone={r.storeId ? "primary" : "neutral"}>{r.storeName || "Dùng chung"}</Badge>{r.replacedAt && <Badge>Đã thay</Badge>}</span></div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-1">{TIME_KINDS.map((k) => <div key={k} className="flex justify-between gap-2"><dt className="text-muted">{TIME_KIND_LABEL[k]}</dt><dd className="font-semibold tabular-nums">× {times(r.values[k])}</dd></div>)}</dl>
      <p className="text-muted">Tăng ca: {r.overtimeBasis === "OVER_DAILY_MINUTES" ? `quá ${times(r.overtimeAfter! * 100 / 60)} giờ mỗi ngày` : OVERTIME_LABEL[r.overtimeBasis].toLowerCase()}. Ngày nghỉ: {r.restWeekdays.length ? r.restWeekdays.map((x) => WEEKDAYS[x]).join(", ") : "không áp dụng"}. Ca đêm: {r.nightPercent ? `cộng ${r.nightPercent}% (${r.nightFrom}–${r.nightTo})` : "không cộng thêm"}.</p>
      <p className="text-xs text-muted">{r.by}, {new Date(r.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}. {r.reason}</p>
      {onEdit && <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={onEdit}>Đổi hệ số</Button>{!r.to && <Button variant="ghost" onClick={() => setEnding(!ending)}>Đặt ngày kết thúc</Button>}</div>}
      {ending && <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(() => endRateAction({ id: r.id, to: f.get("to"), reason: f.get("reason") }), () => setEnding(false)); }}><label className="grid gap-1">Ngày cuối cùng áp dụng<input type="date" name="to" required min={r.from} className={inputClass} /></label><label className="grid gap-1">Lý do<input name="reason" required minLength={3} className={inputClass} /></label><Button disabled={pending}>Lưu ngày kết thúc</Button></form>}
      <Result result={result} />
    </Card>
  );
}

function RateForm({ d, replace: r, onDone }: { d: PayConfig; replace?: Rate; onDone: () => void }) {
  const { pending, result, run } = useAction();
  const [basis, setBasis] = useState<OvertimeBasis | "">(r?.overtimeBasis ?? "");
  const [night, setNight] = useState(!!r?.nightPercent);
  const [range, setRange] = useState({ from: r?.from ?? "", to: r?.to ?? "" });
  const hit = range.from ? d.periods.filter((p) => p.from <= (range.to || "9999") && range.from <= p.to) : [];
  return (
    <form
      className="grid gap-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const hours = num(f.get("overtimeAfter"));
        run(() => saveRateAction({
          replacesId: r?.id, storeId: (r ? r.storeId : String(f.get("storeId") ?? "")) || undefined, name: f.get("name"), from: range.from, to: range.to || undefined, overtimeBasis: basis || undefined, overtimeAfter: hours && Math.round(hours * 60),
          restWeekdays: f.getAll("rest").map(Number), nightPercent: night ? num(f.get("nightPercent")) : undefined, nightFrom: night ? f.get("nightFrom") : undefined, nightTo: night ? f.get("nightTo") : undefined,
          values: Object.fromEntries(TIME_KINDS.map((k) => [k, Math.round(Number(f.get(k)) * 100)])) as Record<PayTimeKind, number>, reason: f.get("reason"), confirmed: f.get("confirmed") === "on",
        }), onDone);
      }}
    >
      <label className="grid gap-1">Tên bộ hệ số<input name="name" required minLength={2} maxLength={60} defaultValue={r?.name} className={inputClass} /></label>
      {r ? <p className="text-muted">Áp dụng: {r.storeName || "dùng chung"}</p> : <label className="grid gap-1">Áp dụng cho<select name="storeId" className={inputClass}><option value="">Mọi cửa hàng (dùng chung)</option>{d.stores.map((s) => <option key={s.id} value={s.id}>Riêng {s.name}</option>)}</select></label>}
      <div className="grid grid-cols-2 gap-3"><label className="grid gap-1">Từ ngày<input type="date" required value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className={inputClass} /></label><label className="grid gap-1">Đến ngày<input type="date" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value })} className={inputClass} /><span className="text-xs text-muted">Bỏ trống nếu chưa kết thúc</span></label></div>
      <fieldset className="grid grid-cols-2 gap-3"><legend className="mb-2 font-semibold">Hệ số nhân với lương giờ</legend>{TIME_KINDS.map((k) => <label key={k} className="grid gap-1">{TIME_KIND_LABEL[k]}<input type="number" name={k} required min={0.01} max={10} step={0.01} inputMode="decimal" placeholder="Ví dụ 1.5" defaultValue={r ? r.values[k] / 100 : undefined} className={inputClass} /></label>)}</fieldset>
      <label className="grid gap-1">Thế nào là tăng ca<select required value={basis} onChange={(e) => setBasis(e.target.value as OvertimeBasis)} className={inputClass}><option value="">Chọn cách tính</option>{(Object.keys(OVERTIME_LABEL) as OvertimeBasis[]).map((b) => <option key={b} value={b}>{OVERTIME_LABEL[b]}</option>)}</select></label>
      {basis === "OVER_DAILY_MINUTES" && <label className="grid gap-1">Quá bao nhiêu giờ mỗi ngày (gộp mọi cửa hàng)<input type="number" name="overtimeAfter" required min={1} max={24} step={0.5} defaultValue={r?.overtimeAfter ? r.overtimeAfter / 60 : undefined} className={inputClass} /></label>}
      <fieldset><legend className="mb-2 font-semibold">Ngày nghỉ hằng tuần</legend><div className="flex flex-wrap gap-3">{WEEKDAYS.map((w, i) => <label key={w} className="flex min-h-9 items-center gap-1.5"><input type="checkbox" name="rest" value={i} defaultChecked={r?.restWeekdays.includes(i)} className="size-4 accent-[var(--primary)]" />{w}</label>)}</div><p className="text-xs text-muted">Bỏ trống nếu nhân viên nghỉ xoay ca.</p></fieldset>
      <label className="flex items-center gap-2"><input type="checkbox" checked={night} onChange={(e) => setNight(e.target.checked)} className="size-4 accent-[var(--primary)]" />Cộng thêm cho giờ làm ban đêm</label>
      {night && <div className="grid grid-cols-3 gap-3"><label className="grid gap-1">Cộng thêm (%)<input type="number" name="nightPercent" required min={1} max={1000} defaultValue={r?.nightPercent} className={inputClass} /></label><label className="grid gap-1">Từ<input type="time" name="nightFrom" required defaultValue={r?.nightFrom} className={inputClass} /></label><label className="grid gap-1">Đến<input type="time" name="nightTo" required defaultValue={r?.nightTo} className={inputClass} /></label></div>}
      <label className="grid gap-1">Lý do<input name="reason" required minLength={3} maxLength={300} className={inputClass} /></label>
      {hit.length > 0 && <div className="rounded-xl bg-surface-2 p-3"><p>Kỳ phải tính lại: {hit.filter((p) => !p.locked).map((p) => p.name).join(", ") || "không có"}.</p><p>Kỳ đã khóa, không thay đổi: {hit.filter((p) => p.locked).map((p) => p.name).join(", ") || "không có"}.</p></div>}
      <label className="flex items-start gap-2"><input type="checkbox" name="confirmed" className="mt-0.5 size-4 accent-[var(--primary)]" />Tôi đã kiểm tra với kế toán nếu có hệ số thấp hơn mức tối thiểu của luật</label>
      <Result result={result} />
      <Button className="min-h-11" disabled={pending}>{pending ? "Đang lưu…" : "Lưu hệ số"}</Button>
    </form>
  );
}

function Holidays({ d }: { d: PayConfig }) {
  const { pending, result, run } = useAction();
  return (
    <Card className="grid gap-3 p-5 text-sm">
      <h2 className="font-display text-lg font-semibold">Ngày lễ, Tết</h2>
      {d.holidays.length ? <ul className="divide-y divide-border">{d.holidays.map((h) => <li key={h.id} className="flex items-center justify-between gap-3 py-2"><span><b>{formatDate(h.date)}</b>, {h.name}<span className="block text-xs text-muted">{h.paidMinutes ? `Người lương giờ được hưởng ${times(h.paidMinutes * 100 / 60)} giờ lương dù không đi làm` : "Chỉ trả khi có đi làm"}</span></span>{d.canEdit && <Button variant="ghost" disabled={pending} onClick={() => run(() => removeHolidayAction({ id: h.id }))} aria-label={`Bỏ ${h.name}`}>Bỏ</Button>}</li>)}</ul> : <p className="text-muted">Chưa có ngày lễ nào.</p>}
      {d.canEdit && (
        <form className="grid gap-3 border-t border-border pt-3 sm:grid-cols-[10rem_1fr_12rem_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); run(() => addHolidayAction({ date: f.get("date"), name: f.get("name"), paidMinutes: Math.round(Number(f.get("hours") || 0) * 60) }), () => form.reset()); }}>
          <label className="grid gap-1">Ngày<input type="date" name="date" required className={inputClass} /></label>
          <label className="grid gap-1">Tên<input name="name" required minLength={2} maxLength={60} className={inputClass} /></label>
          <label className="grid gap-1">Giờ hưởng lương khi nghỉ<input type="number" name="hours" min={0} max={24} step={0.5} placeholder="0" className={inputClass} /></label>
          <Button variant="secondary" className="min-h-10" disabled={pending}>Thêm</Button>
        </form>
      )}
      <Result result={result} />
    </Card>
  );
}

function Policy({ d }: { d: PayConfig }) {
  const { pending, result, run } = useAction();
  const p = d.policy;
  const [proration, setProration] = useState<Proration | "">(p?.proration ?? "");
  return (
    <Card className="p-5 text-sm">
      <h2 className="mb-1 font-display text-lg font-semibold">Quy tắc chung</h2>
      <p className="mb-4 text-muted">{p ? `Phiên bản ${p.version}. Đổi quy tắc không ảnh hưởng kỳ lương đã duyệt.` : "Chưa đặt. Hệ thống chưa tính lương cho tới khi có quy tắc này."}</p>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(() => savePolicyAction({ proration: proration || undefined, standardDays: num(f.get("standardDays")), standardHours: num(f.get("standardHours")), roundTo: Number(f.get("roundTo")), breakMinutes: Number(f.get("breakMinutes") || 0), breakOver: Math.round(Number(f.get("breakOver") || 0) * 60) })); }}>
        <fieldset disabled={!d.canEdit} className="contents">
          <label className="grid content-start gap-1">Chia lương tháng khi không làm đủ<select required value={proration} onChange={(e) => setProration(e.target.value as Proration)} className={inputClass}><option value="">Chọn cách chia</option>{(Object.keys(PRORATION_LABEL) as Proration[]).map((k) => <option key={k} value={k}>{PRORATION_LABEL[k]}</option>)}</select></label>
          {proration === "STANDARD_DAYS" ? <label className="grid content-start gap-1">Số ngày công đủ lương<input type="number" name="standardDays" required min={1} max={31} defaultValue={p?.standardDays} className={inputClass} /></label> : <span className="hidden sm:block" />}
          <label className="grid content-start gap-1">Số giờ chuẩn mỗi tháng<input type="number" name="standardHours" min={1} max={744} defaultValue={p?.standardHours} className={inputClass} /><span className="text-xs text-muted">Để đổi lương tháng ra lương giờ khi tính tăng ca, ngày lễ.</span></label>
          <label className="grid content-start gap-1">Làm tròn giờ mỗi lượt<select name="roundTo" defaultValue={p?.roundTo ?? 1} className={inputClass}><option value={1}>Tính đúng từng phút</option>{[5, 10, 15, 30].map((n) => <option key={n} value={n}>Về {n} phút gần nhất</option>)}</select></label>
          <label className="grid content-start gap-1">Trừ nghỉ giữa ca (phút)<input type="number" name="breakMinutes" min={0} max={180} defaultValue={p?.breakMinutes ?? 0} className={inputClass} /></label>
          <label className="grid content-start gap-1">Chỉ trừ khi ca dài từ (giờ)<input type="number" name="breakOver" min={0} max={24} step={0.5} defaultValue={p ? p.breakOver / 60 : 0} className={inputClass} /></label>
        </fieldset>
        <div className="grid gap-3 sm:col-span-2"><p className="text-xs text-muted">Hệ thống chưa tự tính bảo hiểm xã hội và thuế thu nhập cá nhân. Hãy nhập số kế toán đã tính vào phần khấu trừ của từng người.</p><Result result={result} />{d.canEdit && <Button className="min-h-11 justify-self-start" disabled={pending}>{pending ? "Đang lưu…" : "Lưu quy tắc"}</Button>}</div>
      </form>
    </Card>
  );
}
