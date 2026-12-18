"use client";
import { useState } from "react";
import { Calculator, Check, Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { Drawer, inputClass, Result, useAction } from "@/components/scheduling/ui";
import { PAY_TYPE_LABEL } from "@/domain/labels";
import { COMPONENT_LABEL, PAYROLL_STATUS, PAYROLL_STATUSES, type ComponentKind, type Payslip } from "@/domain/payroll/types";
import { cn, formatDate, formatVnd } from "@/lib/format";
import { addEntryAction, approvePayrollAction, calculateAction, payAction, reviewAction, sendReviewAction, voidEntryAction } from "@/server/actions/payroll";
import type { PeriodDetail as Data } from "@/server/services/payroll/periods";
import { MoneyInput, useMoney } from "./money-input";
import { hm, SlipView } from "./slip-view";

const STEP: Record<Data["history"][number]["step"], string> = { CALCULATE: "Tính lương", SEND: "Gửi quản lý kiểm tra", REVIEW_OK: "Quản lý xác nhận đúng", REVIEW_ISSUE: "Quản lý báo cần xem lại", APPROVE: "Chủ duyệt và khóa", RETURN: "Trả lại", PAID: "Đã trả xong" };
const when = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
const part = (s: Payslip, ...kinds: string[]) => s.lines.filter((l) => kinds.includes(l.kind) && !l.label.startsWith("(Tính lại)")).reduce((n, l) => n + l.amount, 0);

export function PeriodDetail({ data: d }: { data: Data }) {
  const { period, run } = d;
  const at = PAYROLL_STATUSES.indexOf(period.status);
  return (
    <div className="grid gap-5">
      <ol className="flex flex-wrap gap-x-2 gap-y-2 text-sm" aria-label="Tiến trình kỳ lương">
        {PAYROLL_STATUSES.map((s, i) => <li key={s} aria-current={i === at ? "step" : undefined} className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1.5", i === at ? "border-primary bg-primary/15 font-semibold text-primary" : i < at ? "border-border" : "border-border text-muted")}>{i < at && <Check className="size-3.5 text-xp" aria-hidden />}{PAYROLL_STATUS[s].label}</li>)}
      </ol>
      <Actions key={`${run?.id}${run?.status}${run?.fresh}`} d={d} />
      {run && run.problems.length > 0 && (
        <Card className="p-5 text-sm"><h2 className="font-semibold text-danger">{run.problems.length} chỗ thiếu dữ liệu, chưa gửi kiểm tra được</h2><ul className="mt-2 grid max-h-64 gap-1.5 overflow-y-auto">{run.problems.map((p, i) => <li key={i}><b>{p.name}:</b> {p.message}</li>)}</ul></Card>
      )}
      {d.totals && (
        <Card className="grid gap-3 p-5 text-sm sm:grid-cols-3">
          <div><p className="text-muted">Tổng thu nhập</p><p className="font-display text-xl font-bold tabular-nums">{formatVnd(d.totals.gross)}</p></div>
          <div><p className="text-muted">Khấu trừ</p><p className="font-display text-xl font-bold tabular-nums">{formatVnd(d.totals.deductions)}</p></div>
          <div><p className="text-muted">Tổng thực nhận</p><p className="font-display text-xl font-bold tabular-nums">{formatVnd(d.totals.net)}</p></div>
          <p className="text-xs text-muted sm:col-span-3">Chi phí theo cửa hàng: {d.totals.byStore.filter((s) => s.amount).map((s) => `${s.name} ${formatVnd(s.amount)}`).join(", ") || "chưa có"}. Chỉ Chủ thấy phần này.</p>
        </Card>
      )}
      {run ? <Slips d={d} /> : <Card><EmptyState title="Kỳ này chưa tính lương" description={d.isOwner ? "Thêm thưởng, khấu trừ nếu có, rồi bấm Tính lương." : "Chủ doanh nghiệp chưa tính lương kỳ này."} /></Card>}
      <Entries d={d} />
      <Card className="p-5 text-sm">
        <details><summary className="cursor-pointer font-semibold">Lịch sử duyệt và các phiên bản</summary>
          <ul className="mt-3 grid gap-2">{d.history.map((h) => <li key={h.id}><b>{STEP[h.step]}</b>, {h.by}, {when(h.at)}{h.note && <span className="text-muted">. {h.note}</span>}</li>)}</ul>
          <ul className="mt-4 grid gap-1 border-t border-border pt-3 text-muted">{d.versions.map((v) => <li key={v.version}>Phiên bản {v.version}{v.correction && " (điều chỉnh)"}: {PAYROLL_STATUS[v.status].label}, {v.by}, {when(v.at)}{v.reason && `. ${v.reason}`}</li>)}</ul>
        </details>
      </Card>
    </div>
  );
}

function Actions({ d }: { d: Data }) {
  const { period, run } = d;
  const { pending, result, run: act } = useAction();
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const done = period.status === "OWNER_APPROVED" || period.status === "PAID";
  if (!d.isOwner) {
    if (!d.isManager || run?.status !== "MANAGER_REVIEW") return null;
    return (
      <Card className="grid gap-3 p-5 text-sm">
        <h2 className="font-semibold">Đối chiếu giờ làm và từng khoản của nhân viên cửa hàng bạn, rồi báo Chủ</h2>
        {d.run?.review.mine && <p className="text-muted">Bạn đã gửi ý kiến cho phiên bản này. Gửi lại sẽ thay ý kiến cũ.</p>}
        <label className="grid gap-1">Ghi chú<textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} placeholder="Bắt buộc khi báo cần xem lại" className={inputClass} /></label>
        <Result result={result} />
        <div className="flex flex-wrap gap-2"><Button className="min-h-11" disabled={pending} onClick={() => act(() => reviewAction({ runId: run.id, ok: true, note }))}>Xác nhận đúng</Button><Button variant="secondary" className="min-h-11" disabled={pending} onClick={() => act(() => reviewAction({ runId: run.id, ok: false, note }))}>Báo cần xem lại</Button></div>
      </Card>
    );
  }
  return (
    <Card className="grid gap-3 p-5 text-sm">
      {run?.fresh === false && <p className="rounded-xl bg-warning/10 p-3"><b>Cần tính lại.</b> Chấm công, hồ sơ lương hoặc hệ số đã thay đổi sau lần tính này.</p>}
      {done && <><p>Bảng lương đã khóa. Muốn sửa, hãy sửa dữ liệu gốc (chấm công, hồ sơ lương, hệ số) rồi tạo bản điều chỉnh. Bản cũ giữ nguyên, bản mới chỉ gồm phần chênh lệch.</p><label className="grid max-w-lg gap-1">Lý do điều chỉnh<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={inputClass} /></label></>}
      {run?.status === "MANAGER_REVIEW" && (run.review.waiting.length ? <><p>Quản lý chưa xác nhận: <b>{run.review.waiting.join(", ")}</b>.</p><label className="flex items-start gap-2"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />Tôi vẫn muốn duyệt khi chưa đủ xác nhận</label></> : <p className="text-xp">Quản lý các cửa hàng đã xác nhận.</p>)}
      <Result result={result} />
      <div className="flex flex-wrap gap-2">
        {run?.status === "MANAGER_REVIEW" && <Button className="min-h-11" disabled={pending || run.fresh === false} onClick={() => act(() => approvePayrollAction({ runId: run.id, confirmed, note: "" }))}><Check className="size-4" aria-hidden />Duyệt và khóa</Button>}
        {run?.status === "CALCULATED" && <Button className="min-h-11" disabled={pending || run.fresh === false || run.problems.length > 0} onClick={() => act(() => sendReviewAction({ runId: run.id }))}><Send className="size-4" aria-hidden />Gửi quản lý kiểm tra</Button>}
        <Button variant={run && !(run.fresh === false) ? "secondary" : "primary"} className="min-h-11" disabled={pending || (done && note.trim().length < 3)} onClick={() => act(() => calculateAction({ periodId: period.id, reason: done ? note : "" }))}><Calculator className="size-4" aria-hidden />{pending ? "Đang xử lý…" : done ? "Tạo bản điều chỉnh" : run ? "Tính lại" : "Tính lương"}</Button>
      </div>
    </Card>
  );
}

function Slips({ d }: { d: Data }) {
  const run = d.run!;
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState("");
  const [paying, setPaying] = useState(false);
  const list = run.slips.filter((s) => fold(`${s.name} ${s.code}`).includes(fold(q.trim())));
  const open = run.slips.find((s) => s.employeeId === openId);
  const paid = (id: string) => d.payments.find((p) => p.employeeId === id);
  const unpaid = run.slips.filter((s) => !paid(s.employeeId));
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên hoặc mã nhân viên" aria-label="Tìm nhân viên" className={`${inputClass} sm:w-64`} />
        {d.isOwner && run.status === "OWNER_APPROVED" && unpaid.length > 0 && <Button className="min-h-11" onClick={() => setPaying(true)}>Ghi nhận đã trả lương</Button>}
      </div>
      {run.correctsRunId && <p className="border-b border-border px-4 py-3 text-sm text-warning">Phiên bản điều chỉnh: số tiền dưới đây là phần chênh lệch so với các lần đã duyệt.</p>}
      {!list.length ? <EmptyState title="Không có ai khớp" /> : (
        <>
          <ul className="divide-y divide-border lg:hidden">{list.map((s) => <li key={s.employeeId}><button type="button" onClick={() => setOpenId(s.employeeId)} className="flex w-full items-center justify-between gap-3 p-4 text-left text-sm"><span><b className="block">{s.name}</b><span className="text-xs text-muted">{s.code}, {PAY_TYPE_LABEL[s.payType]}, {hm(s.paidMinutes)}</span></span><span className="text-right"><b className="block tabular-nums">{formatVnd(s.net)}</b>{paid(s.employeeId) && <Badge tone="xp">Đã trả</Badge>}</span></button></li>)}</ul>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[78rem] text-sm">
              <thead className="text-left text-xs text-muted"><tr>{["Nhân viên", "Cửa hàng", "Hình thức", "Giờ thực tế", "Giờ tính lương", "Lương cố định", "Lương giờ", "Phụ cấp", "Thưởng", "Khấu trừ", "Tổng thu nhập", "Thực nhận"].map((h, i) => <th key={h} className={cn("px-3 py-3", i > 2 && "text-right")}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-border tabular-nums">
                {list.map((s) => (
                  <tr key={s.employeeId} className="hover:bg-surface-2/60">
                    <td className="px-3 py-3"><button type="button" onClick={() => setOpenId(s.employeeId)} className="text-left font-semibold hover:text-primary hover:underline">{s.name}</button><span className="block text-xs text-muted">{s.code}</span></td>
                    <td className="px-3 py-3 text-xs">{Object.keys(s.byStore).map((id) => d.storeNames[id]).join(", ")}</td>
                    <td className="px-3 py-3 text-xs">{PAY_TYPE_LABEL[s.payType]}</td>
                    <td className="px-3 py-3 text-right">{hm(s.actualMinutes)}</td><td className="px-3 py-3 text-right">{hm(s.paidMinutes)}</td>
                    <td className="px-3 py-3 text-right">{formatVnd(part(s, "BASE"))}</td><td className="px-3 py-3 text-right">{formatVnd(part(s, "HOURLY", "NIGHT", "HOLIDAY_PAY"))}</td>
                    <td className="px-3 py-3 text-right">{formatVnd(part(s, "ALLOWANCE"))}</td><td className="px-3 py-3 text-right">{formatVnd(part(s, "BONUS"))}</td><td className="px-3 py-3 text-right">{formatVnd(s.deductions)}</td>
                    <td className="px-3 py-3 text-right">{formatVnd(s.gross)}</td><td className="px-3 py-3 text-right font-bold">{formatVnd(s.net)}{paid(s.employeeId) && <span className="block text-xs font-normal text-xp">Đã trả {formatDate(paid(s.employeeId)!.paidOn)}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="border-t border-border px-4 py-3 text-sm text-muted">{list.length} người. Bấm tên để xem từng ca và từng phép tính.</p>
      {open && <Drawer title={open.name} subtitle={`${open.code}, ${PAY_TYPE_LABEL[open.payType]}`} onClose={() => setOpenId("")}><SlipView slip={open} storeNames={d.storeNames} /></Drawer>}
      {paying && <Drawer title="Ghi nhận đã trả lương" subtitle="Hệ thống chỉ ghi nhận, không chuyển tiền" onClose={() => setPaying(false)}><Pay runId={run.id} people={unpaid} onDone={() => setPaying(false)} /></Drawer>}
    </Card>
  );
}

function Pay({ runId, people, onDone }: { runId: string; people: Payslip[]; onDone: () => void }) {
  const { pending, result, run } = useAction();
  const [picked, setPicked] = useState(() => people.map((p) => p.employeeId));
  return (
    <form className="grid gap-4 text-sm" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(() => payAction({ runId, employeeIds: picked, paidOn: f.get("paidOn"), method: f.get("method"), reference: f.get("reference") }), onDone); }}>
      <ul className="grid max-h-[45vh] gap-1 overflow-y-auto">{people.map((p) => <li key={p.employeeId}><label className="flex min-h-11 items-center gap-3 rounded-lg border border-border px-3"><input type="checkbox" checked={picked.includes(p.employeeId)} onChange={() => setPicked(picked.includes(p.employeeId) ? picked.filter((x) => x !== p.employeeId) : [...picked, p.employeeId])} className="size-4 accent-[var(--primary)]" /><span className="flex-1">{p.name}</span><b className="tabular-nums">{formatVnd(p.net)}</b></label></li>)}</ul>
      <p className="flex justify-between font-semibold"><span>{picked.length} người</span><span className="tabular-nums">{formatVnd(people.filter((p) => picked.includes(p.employeeId)).reduce((n, p) => n + p.net, 0))}</span></p>
      <label className="grid gap-1">Ngày trả<input type="date" name="paidOn" required className={inputClass} /></label>
      <label className="grid gap-1">Cách trả<select name="method" className={inputClass}><option value="TRANSFER">Chuyển khoản</option><option value="CASH">Tiền mặt</option></select></label>
      <label className="grid gap-1">Mã giao dịch hoặc ghi chú (không bắt buộc)<input name="reference" maxLength={100} className={inputClass} /></label>
      <Result result={result} />
      <Button className="min-h-11" disabled={pending || !picked.length}>{pending ? "Đang ghi…" : "Ghi nhận đã trả"}</Button>
    </form>
  );
}

function Entries({ d }: { d: Data }) {
  const { pending, result, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [amount, setAmount] = useMoney();
  const editable = d.isOwner && d.period.status !== "OWNER_APPROVED" && d.period.status !== "PAID";
  if (!d.entries.length && !editable) return null;
  return (
    <Card className="grid gap-3 p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Thưởng, phụ cấp, khấu trừ một lần trong kỳ</h2>{editable && !adding && <Button variant="secondary" className="min-h-11" onClick={() => setAdding(true)}>Thêm khoản</Button>}</div>
      {d.entries.length > 0 && <ul className="divide-y divide-border">{d.entries.map((e) => <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><b>{e.name}</b>, {COMPONENT_LABEL[e.kind].toLowerCase()}: {e.label}<span className="block text-xs text-muted">{e.reason}</span></span><span className="flex items-center gap-2"><b className="tabular-nums">{e.kind === "DEDUCTION" && "-"}{formatVnd(e.amount)}</b>{editable && <Button variant="ghost" disabled={pending} onClick={() => run(() => voidEntryAction({ id: e.id }))} aria-label={`Bỏ ${e.label} của ${e.name}`}>Bỏ</Button>}</span></li>)}</ul>}
      {adding && (
        <form className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(() => addEntryAction({ periodId: d.period.id, employeeId: f.get("employeeId"), kind: f.get("kind") as ComponentKind, name: f.get("name"), amount, reason: f.get("reason") }), () => { setAdding(false); setAmount(undefined); }); }}>
          <label className="grid gap-1">Nhân viên<select name="employeeId" required className={inputClass}><option value="">Chọn nhân viên</option>{d.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="grid gap-1">Loại<select name="kind" className={inputClass}>{(Object.keys(COMPONENT_LABEL) as ComponentKind[]).map((k) => <option key={k} value={k}>{COMPONENT_LABEL[k]}</option>)}</select></label>
          <label className="grid gap-1">Tên khoản<input name="name" required minLength={2} maxLength={60} placeholder="Ví dụ: Tạm ứng" className={inputClass} /></label>
          <MoneyInput label="Số tiền (đồng)" required value={amount} onChange={setAmount} />
          <label className="grid gap-1 sm:col-span-2">Lý do<input name="reason" required minLength={3} maxLength={300} className={inputClass} /></label>
          <div className="flex gap-2 sm:col-span-2"><Button className="min-h-11" disabled={pending}>Thêm</Button><Button type="button" variant="ghost" onClick={() => setAdding(false)}>Đóng</Button></div>
        </form>
      )}
      <Result result={result} />
    </Card>
  );
}
