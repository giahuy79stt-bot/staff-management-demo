"use client";
/** Quản lý xử lý: thời gian rảnh của cả nhóm, đăng ký ca, đổi ca, nghỉ phép. */
import { useState } from "react";
import { BellRing, ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { cn, formatDate, formatDayShort } from "@/lib/format";
import { LEAVE_STATUS_LABEL, REQUEST_STATUS_LABEL, SWAP_STATUS_LABEL } from "@/domain/labels";
import { addDays, weekDates, weekText } from "@/domain/scheduling/time";
import { decideLeaveAction, decideRequestAction, decideSwapAction, remindAction, type ActionResult } from "@/server/actions/scheduling";
import type { getInbox, getTeamAvailability } from "@/server/services/scheduling/requests";
import { inputClass, Tabs, Toast, useAction } from "./ui";

export type InboxTab = "lich-ranh" | "dang-ky" | "doi-ca" | "nghi-phep";
type Data = Awaited<ReturnType<typeof getInbox>>;
type Team = Awaited<ReturnType<typeof getTeamAvailability>>;
const tone = (status: string) => (status.startsWith("PENDING") ? "gold" : status === "APPROVED" ? "xp" : "danger");

export function Inbox({ data, team, weekStart, tab, stores }: { data: Data; team: Team; weekStart: string; tab: InboxTab; stores: { id: string; name: string }[] }) {
  const router = useRouter();
  const act = useAction();
  const go = (t: InboxTab, week = weekStart) => router.push(`/yeu-cau-ca?tab=${t}&tuan=${week}`, { scroll: false });
  const decide = (action: (input: unknown) => Promise<ActionResult>, id: string) => (approve: boolean) => act.run(() => action({ id, approve }));
  return (
    <div className="grid grid-cols-1 gap-4">
      <Tabs
        label="Loại yêu cầu"
        value={tab}
        onChange={(t) => go(t)}
        options={[
          ["lich-ranh", "Thời gian rảnh"],
          ["dang-ky", "Đăng ký ca", data.requests.filter((r) => r.status === "PENDING").length],
          ["doi-ca", "Đổi ca", data.swaps.filter((r) => r.status === "PENDING_MANAGER").length],
          ["nghi-phep", "Nghỉ phép", data.leaves.filter((r) => r.status === "PENDING").length],
        ]}
      />
      {tab === "lich-ranh" && <TeamTable team={team} weekStart={weekStart} stores={stores} act={act} onWeek={(w) => go("lich-ranh", w)} />}
      {tab === "dang-ky" && (
        <List title="Đăng ký ca" subtitle="Duyệt để ưu tiên người này khi hệ thống đề xuất. Điều kiện bắt buộc vẫn được kiểm tra." empty="Chưa có đăng ký ca nào">
          {data.requests.map((r) => <Row key={r.id} title={`${r.employeeName} · ${r.shift}`} detail={`${formatDayShort(r.date)} · ${r.storeName}${r.note ? ` · “${r.note}”` : ""}`} status={REQUEST_STATUS_LABEL[r.status]} tone={tone(r.status)} canDecide={r.status === "PENDING" && !r.isMine} pending={act.pending} onDecide={decide(decideRequestAction, r.id)} />)}
        </List>
      )}
      {tab === "doi-ca" && (
        <List title="Đổi ca" subtitle="Duyệt xong lịch công bố được cập nhật ngay và hai nhân viên nhận thông báo." empty="Chưa có yêu cầu đổi ca">
          {data.swaps.map((r) => <Row key={r.id} title={`${r.requesterName} → ${r.peerName}`} detail={`${r.shift}${r.returnShift ? ` ⇄ ${r.returnShift}` : ""} · ${r.storeName} · Lý do: ${r.reason}`} status={SWAP_STATUS_LABEL[r.status]} tone={tone(r.status)} canDecide={r.status === "PENDING_MANAGER" && !r.isMine} pending={act.pending} onDecide={decide(decideSwapAction, r.id)} />)}
        </List>
      )}
      {tab === "nghi-phep" && (
        <List title="Nghỉ phép" subtitle="Đơn đã duyệt sẽ chặn xếp ca trong những ngày đó." empty="Chưa có đơn nghỉ">
          {data.leaves.map((r) => <Row key={r.id} title={r.employeeName} detail={`${formatDate(r.from)}${r.to !== r.from ? ` – ${formatDate(r.to)}` : ""} · ${r.storeName} · ${r.reason}`} status={LEAVE_STATUS_LABEL[r.status]} tone={tone(r.status)} canDecide={r.status === "PENDING" && !r.isMine} pending={act.pending} onDecide={decide(decideLeaveAction, r.id)} />)}
        </List>
      )}
      <Toast result={act.result} onClose={act.clear} />
    </div>
  );
}

function List({ title, subtitle, empty, children }: { title: string; subtitle: string; empty: string; children: React.ReactNode[] }) {
  return <Card><CardHeader title={title} subtitle={subtitle} />{children.length ? <ul className="divide-y divide-border">{children}</ul> : <EmptyState title={empty} />}</Card>;
}

function Row({ title, detail, status, tone, canDecide, pending, onDecide }: { title: string; detail: string; status: string; tone: "gold" | "xp" | "danger"; canDecide: boolean; pending: boolean; onDecide: (approve: boolean) => void }) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
      <div className="min-w-56 flex-1"><p className="font-medium">{title}</p><p className="text-muted">{detail}</p></div>
      <Badge tone={tone}>{status}</Badge>
      {canDecide && (
        <div className="flex gap-2">
          <Button className="px-3 py-1.5" disabled={pending} onClick={() => onDecide(true)} aria-label={`Duyệt: ${title}`}>Duyệt</Button>
          <Button variant="secondary" className="px-3 py-1.5" disabled={pending} onClick={() => onDecide(false)} aria-label={`Từ chối: ${title}`}>Từ chối</Button>
        </div>
      )}
    </li>
  );
}

function TeamTable({ team, weekStart, stores, act, onWeek }: { team: Team; weekStart: string; stores: { id: string; name: string }[]; act: ReturnType<typeof useAction>; onWeek: (w: string) => void }) {
  const [store, setStore] = useState("");
  const [query, setQuery] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const missing = team.filter((e) => !e.submittedAt).length;
  const rows = team.filter((e) => (!store || e.primaryStoreId === store || e.crossStoreIds.includes(store)) && (!onlyMissing || !e.submittedAt) && e.name.toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi")));
  return (
    <Card>
      <CardHeader
        title={`Tuần ${weekText(weekStart)}`}
        subtitle={`${team.length - missing}/${team.length} người đã khai báo`}
        action={
          <div className="flex items-center gap-1">
            <Button variant="ghost" className="px-2" onClick={() => onWeek(addDays(weekStart, -7))} aria-label="Tuần trước"><ChevronLeft className="size-4" aria-hidden /></Button>
            <Button variant="ghost" className="px-2" onClick={() => onWeek(addDays(weekStart, 7))} aria-label="Tuần sau"><ChevronRight className="size-4" aria-hidden /></Button>
          </div>
        }
      />
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-3">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm tên nhân viên" aria-label="Tìm tên nhân viên" className={cn(inputClass, "sm:w-52")} />
        {stores.length > 1 && <select value={store} onChange={(e) => setStore(e.target.value)} aria-label="Cửa hàng" className={cn(inputClass, "sm:w-44")}><option value="">Tất cả cửa hàng</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} className="size-4 accent-[var(--primary)]" />Chỉ người chưa khai báo</label>
        {missing > 0 && <Button className="ml-auto px-3 py-1.5" disabled={act.pending} onClick={() => act.run(() => remindAction({ weekStart }))}><BellRing className="size-4" aria-hidden />Nhắc tất cả ({missing})</Button>}
      </div>
      {rows.length === 0 ? <EmptyState title="Không có nhân viên phù hợp bộ lọc" /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[64rem] text-sm">
            <thead className="text-left text-xs text-muted"><tr><th className="sticky left-0 bg-surface px-5 py-2">Nhân viên</th>{weekDates(weekStart).map((d) => <th key={d} className="px-2 py-2">{formatDayShort(d)}</th>)}<th className="px-5 py-2">Khai báo</th></tr></thead>
            <tbody className="divide-y divide-border">
              {rows.map((e) => (
                <tr key={e.id}>
                  <th scope="row" className="sticky left-0 bg-surface px-5 py-2.5 text-left font-medium">{e.name}<span className="block text-xs font-normal text-muted">{e.jobTitle} · {e.storeName}</span></th>
                  {e.days.map((d) => <td key={d.date} className="px-2 py-2.5 align-top text-xs"><DayCell day={d} /></td>)}
                  <td className="px-5 py-2.5">
                    {e.submittedAt ? <Badge tone="xp">Đã gửi</Badge> : e.hasAccount ? (
                      <Button variant="secondary" className="px-3 py-1" disabled={act.pending} onClick={() => act.run(() => remindAction({ weekStart, employeeId: e.id }))} aria-label={`Nhắc ${e.name}`}>Nhắc</Button>
                    ) : <span className="text-xs text-muted">Chưa có tài khoản</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-border px-5 py-3 text-xs text-muted">Chữ xám là lịch rảnh thường lệ, dùng khi nhân viên chưa khai báo riêng cho ngày đó.</p>
    </Card>
  );
}

function DayCell({ day }: { day: Team[number]["days"][number] }) {
  if (day.onLeave) return <Badge tone="danger">Nghỉ phép</Badge>;
  if (!day.entries.length) return <span className="text-muted">{day.weekly.map((w) => `${w.from}–${w.to}`).join(", ") || "–"}</span>;
  return day.entries.map((x) => {
    const all = x.from === "00:00" && x.to === "24:00";
    const free = x.kind === "AVAILABLE";
    return <span key={x.from} title={x.note || undefined} className={cn("block rounded-lg px-1.5 py-1 font-medium", free ? "bg-xp/15 text-xp" : "bg-danger/15 text-danger")}>{free ? "Rảnh" : "Bận"} {all ? "cả ngày" : `${x.from}–${x.to}`}{x.note && <span className="block font-normal">{x.note}</span>}</span>;
  });
}
