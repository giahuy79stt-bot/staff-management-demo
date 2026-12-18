"use client";
/** Lịch cá nhân (chỉ bản đã công bố) và đổi ca. */
import { useEffect, useState } from "react";
import { ArrowLeftRight, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { formatDayShort } from "@/lib/format";
import { SWAP_STATUS_LABEL } from "@/domain/labels";
import { hoursText } from "@/domain/scheduling/time";
import { cancelSwapAction, createSwapAction, replySwapAction, swapPeersAction } from "@/server/actions/scheduling";
import type { getMyHours } from "@/server/services/scheduling/hours";
import type { getMySchedule } from "@/server/services/scheduling/requests";
import { Drawer, inputClass, NETWORK_ERROR, Result, Toast, useAction } from "./ui";

type Data = Awaited<ReturnType<typeof getMySchedule>>;
type MyShift = Data["shifts"][number];
type Swap = Data["swaps"][number];
const SWAP_TONE = { PENDING_PEER: "gold", PENDING_MANAGER: "gold", APPROVED: "xp", REJECTED: "danger", DECLINED: "danger", CANCELLED: "neutral" } as const;

export function MySchedule({ data, hours }: { data: Data; hours: Awaited<ReturnType<typeof getMyHours>> }) {
  const act = useAction();
  const [swapping, setSwapping] = useState<MyShift | null>(null);
  const days = Object.entries(Object.groupBy(data.shifts, (s) => s.date));
  return (
    <div className="grid grid-cols-1 gap-6">
      <Card>
        <CardHeader title="Ca của tôi" subtitle={data.shifts.length ? `${data.shifts.length} ca · dự kiến ${hoursText(hours.planned)} · thực tế ${hoursText(hours.actual)}${hours.waiting ? ` · ${hours.waiting} ca cần quản lý xác nhận giờ` : ""}` : undefined} />
        {days.length === 0 ? <EmptyState title="Chưa có ca nào được công bố" description="Khi lịch được công bố, ca của bạn sẽ hiện ở đây và bạn nhận được thông báo." /> : (
          <ul className="divide-y divide-border">
            {days.map(([date, list]) => (
              <li key={date} className="grid gap-3 px-5 py-4 sm:grid-cols-[6rem_1fr]">
                <p className="font-display font-semibold">{formatDayShort(date)}</p>
                <div className="grid gap-2">
                  {list!.map((s) => (
                    <div key={s.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3 text-sm">
                      <CalendarDays className="size-5 shrink-0 text-primary" aria-hidden />
                      <div className="min-w-40 flex-1">
                        <p className="font-display font-semibold tabular-nums">{s.start}–{s.end} <span className="font-sans font-normal text-muted">{s.name}</span></p>
                        <p className="flex items-center gap-1.5 text-muted"><span className="size-2 rounded-full" style={{ background: s.color }} aria-hidden />{s.storeName} · {s.positionName}</p>
                        {hours.records[s.id] && <p className="text-xs text-muted">{hours.records[s.id].absent ? "Ghi nhận: vắng" : `Giờ thực tế ${hours.records[s.id].start}–${hours.records[s.id].end} (${hoursText(hours.records[s.id].hours)})`}{hours.records[s.id].note && ` · ${hours.records[s.id].note}`}</p>}
                      </div>
                      {s.swapPending && <Badge tone="gold">Đang xin đổi ca</Badge>}
                      {s.canSwap && <Button variant="secondary" className="px-3 py-1.5" onClick={() => setSwapping(s)}><ArrowLeftRight className="size-4" aria-hidden />Đổi ca</Button>}
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Yêu cầu đổi ca" subtitle="Đồng nghiệp đồng ý trước, sau đó quản lý duyệt" />
        {data.swaps.length === 0 ? <EmptyState title="Chưa có yêu cầu đổi ca" /> : (
          <ul className="divide-y divide-border">{data.swaps.map((r) => <SwapRow key={r.id} swap={r} act={act} />)}</ul>
        )}
      </Card>

      {swapping && <SwapDrawer shift={swapping} onClose={() => setSwapping(null)} />}
      <Toast result={act.result} onClose={act.clear} />
    </div>
  );
}

function SwapRow({ swap: r, act }: { swap: Swap; act: ReturnType<typeof useAction> }) {
  const [back, setBack] = useState("");
  const needsReply = r.incoming && r.status === "PENDING_PEER";
  return (
    <li className="grid gap-2 px-5 py-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{r.incoming ? `${r.otherName} nhờ bạn nhận ca` : `Bạn nhờ ${r.otherName} nhận ca`}</span>
        <Badge tone={SWAP_TONE[r.status]}>{SWAP_STATUS_LABEL[r.status]}</Badge>
      </div>
      <p className="text-muted">{r.shift}{r.returnShift && ` ⇄ ${r.returnShift}`} · Lý do: {r.reason}</p>
      {needsReply && (
        <div className="flex flex-wrap items-center gap-2">
          {r.options.length > 0 && (
            <select value={back} onChange={(e) => setBack(e.target.value)} aria-label="Ca đổi lại" className={`${inputClass} sm:w-72`}>
              <option value="">{r.direct ? "Nhận ca, không đổi lại" : "Chọn ca của bạn để đổi lại"}</option>
              {r.options.map((o) => <option key={o.id} value={o.id}>Đổi lại {o.label}</option>)}
            </select>
          )}
          {!r.direct && r.options.length === 0 && <p className="text-danger">Bạn không còn đủ điều kiện nhận ca này.</p>}
          <Button className="px-3 py-1.5" disabled={act.pending || (!r.direct && !back)} onClick={() => act.run(() => replySwapAction({ id: r.id, accept: true, returnShiftId: back || undefined }))}>Đồng ý</Button>
          <Button variant="secondary" className="px-3 py-1.5" disabled={act.pending} onClick={() => act.run(() => replySwapAction({ id: r.id, accept: false }))}>Từ chối</Button>
        </div>
      )}
      {!r.incoming && r.status.startsWith("PENDING") && <Button variant="ghost" className="justify-self-start px-3 py-1.5" disabled={act.pending} onClick={() => act.run(() => cancelSwapAction({ id: r.id }))}>Hủy yêu cầu</Button>}
    </li>
  );
}

function SwapDrawer({ shift, onClose }: { shift: MyShift; onClose: () => void }) {
  const { pending, result, run } = useAction();
  const [peers, setPeers] = useState<{ id: string; name: string; direct: boolean }[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    swapPeersAction({ id: shift.id })
      .then((r) => {
        if (!alive) return;
        if (r.ok && r.data) setPeers(r.data);
        else setError(r.message);
      })
      .catch(() => alive && setError(NETWORK_ERROR));
    return () => {
      alive = false;
    };
  }, [shift.id]);
  return (
    <Drawer title="Xin đổi ca" subtitle={`${formatDayShort(shift.date)} · ${shift.start}–${shift.end} · ${shift.storeName}`} onClose={onClose}>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {!peers && !error && <Skeleton className="h-24" />}
      {peers?.length === 0 && <EmptyState title="Chưa có đồng nghiệp phù hợp" description="Không ai vừa đủ kỹ năng vừa trống lịch cho ca này. Hãy liên hệ quản lý." />}
      {!!peers?.length && (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(() => createSwapAction({ shiftId: shift.id, peerId: f.get("peerId"), allowExchange: f.get("allowExchange") === "on", reason: f.get("reason") }), onClose);
          }}
        >
          <Result result={result} />
          <label className="grid gap-1 text-sm">Đồng nghiệp nhận ca
            <select name="peerId" required className={inputClass}>{peers.map((p) => <option key={p.id} value={p.id}>{p.name}{p.direct ? "" : " (cần đổi lại một ca)"}</option>)}</select>
          </label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="allowExchange" defaultChecked className="mt-0.5 size-4 accent-[var(--primary)]" />Sẵn sàng nhận lại một ca của đồng nghiệp</label>
          <label className="grid gap-1 text-sm">Lý do<textarea name="reason" required minLength={3} maxLength={200} rows={3} className={inputClass} /></label>
          <Button disabled={pending}>{pending ? "Đang gửi…" : "Gửi yêu cầu"}</Button>
        </form>
      )}
    </Drawer>
  );
}
