"use client";
/** Đơn từ và lịch chờ duyệt, mỗi việc hai nút. */
import { useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputClass, Toast, useAction } from "@/components/scheduling/ui";
import { cn, formatDayShort } from "@/lib/format";
import { decideLeaveAction, decideRequestAction, decideSwapAction, transitionAction } from "@/server/actions/scheduling";
import type { Approvals } from "@/server/services/scheduling/simple";
import { PublishBox } from "./publish-box";

const box = "grid gap-3 rounded-2xl border border-border bg-surface p-4";
const day = (from: string, to: string) => (from === to ? formatDayShort(from) : `${formatDayShort(from)} đến ${formatDayShort(to)}`);

export function ApprovalList({ data }: { data: Approvals }) {
  const act = useAction();
  const items = [
    ...data.leaves.map((x) => ({ id: x.id, isMine: x.isMine, title: `${x.employeeName} xin nghỉ`, lines: [day(x.from, x.to), x.storeName, `Lý do: ${x.reason}`], decide: decideLeaveAction })),
    ...data.swaps.map((x) => ({ id: x.id, isMine: x.isMine, title: `${x.requesterName} đổi ca với ${x.peerName}`, lines: [x.storeName, x.shift, x.returnShift ? `Đổi lại: ${x.returnShift}` : `${x.peerName} làm thay`, `Lý do: ${x.reason}`], decide: decideSwapAction })),
    ...data.requests.map((x) => ({ id: x.id, isMine: x.isMine, title: `${x.employeeName} muốn làm ca`, lines: [`${x.shift}, ${formatDayShort(x.date)}`, x.storeName, ...(x.note ? [x.note] : [])], decide: decideRequestAction })),
  ];
  const total = items.length + data.groups.length;
  return (
    <>
      <header><h1 className="font-display text-3xl font-bold">Cần duyệt</h1><p className="text-muted">{total ? `${total} việc đang chờ bạn` : "Không còn việc nào đang chờ."}</p></header>
      {data.groups.map((g) => <ShiftGroup key={g.scheduleId} group={g} act={act} />)}
      {items.map((x) => (
        <article key={x.id} className={box}>
          <h2 className="text-xl font-bold">{x.title}</h2>
          <div className="text-base">{x.lines.map((l) => <p key={l}>{l}</p>)}</div>
          {x.isMine ? <p className="text-base text-muted">Đây là yêu cầu của bạn, người khác sẽ duyệt.</p> : (
            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" className="min-h-14 text-lg!" disabled={act.pending} onClick={() => act.run(() => x.decide({ id: x.id, approve: false }))}><X className="size-5" aria-hidden />Từ chối</Button>
              <Button className="min-h-14 text-lg!" disabled={act.pending} onClick={() => act.run(() => x.decide({ id: x.id, approve: true }))}><Check className="size-5" aria-hidden />Đồng ý</Button>
            </div>
          )}
        </article>
      ))}
      <Toast result={act.result} onClose={act.clear} />
    </>
  );
}

function ShiftGroup({ group: g, act }: { group: Approvals["groups"][number]; act: ReturnType<typeof useAction> }) {
  const [reason, setReason] = useState<string | null>(null);
  return (
    <article className={box}>
      <h2 className="flex items-center gap-2 text-xl font-bold"><span className="size-4 rounded-full" style={{ background: g.color }} aria-hidden />Lịch {g.storeName}</h2>
      <p className="text-base">Tuần {g.week}, {g.works.length} ca. {g.missing ? <b className="text-danger">Thiếu {g.missing} người.</b> : <b className="text-xp">Đủ người.</b>}</p>
      <details className="text-base">
        <summary className="cursor-pointer py-2 font-semibold text-primary">Xem ai làm ca nào</summary>
        <ul className="grid gap-3">{g.works.map((w) => <li key={w.id} className="rounded-2xl bg-surface-2/60 p-3"><b>{formatDayShort(w.date)}, {w.name} {w.start}–{w.end}</b><span className="block">{w.people.join(", ") || "Chưa có ai"}</span></li>)}</ul>
      </details>
      <PublishBox ids={g.works.map((w) => w.id)} missing={g.missing} labor={g.labor} label="Đồng ý và báo nhân viên" />
      {g.returnable.length > 0 && (reason === null ? <Button variant="secondary" className="min-h-14 text-lg!" onClick={() => setReason("")}>Trả lại cho quản lý sửa</Button> : (
        <div className="grid gap-3">
          <label className="grid gap-1 text-base">Cần sửa gì?<textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={200} className={cn(inputClass, "text-lg!")} placeholder="Ví dụ: tối thứ 7 cần thêm người" /></label>
          <Button variant="danger" className="min-h-14 text-lg!" disabled={act.pending || reason.trim().length < 3} onClick={() => act.run(() => transitionAction({ scheduleId: g.scheduleId, workShiftIds: g.returnable, action: "REJECT", reason, laborReviewed: false }))}>Trả lại</Button>
        </div>
      ))}
    </article>
  );
}
