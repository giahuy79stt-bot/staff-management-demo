"use client";
/** Employee Shop: 5 người hợp nhất cho ô đang chọn, lấy từ dữ liệu mới nhất. Không bao giờ chọn ngẫu nhiên. */
import { useState } from "react";
import { Pin, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RankChip } from "@/components/ui/rank";
import { Skeleton } from "@/components/ui/states";
import { Chibi } from "@/components/chibi/chibi";
import { Drawer, inputClass } from "@/components/scheduling/ui";
import { useCandidates, type Candidate } from "@/components/scheduling/use-candidates";
import { cn } from "@/lib/format";
import { hoursText } from "@/domain/scheduling/time";
import type { BoardShift } from "@/server/services/scheduling/board";
import type { Tactics } from "@/server/services/scheduling/tactics";
import { DRAG, edgeOf, edgeStyle } from "./arena-map";

export interface Option { id: string; candidate?: Candidate; blocked?: string[] }
interface Props {
  row: BoardShift;
  stamp: string;
  people: Tactics["people"];
  positions: { id: string; name: string }[];
  stores: { id: string; name: string }[];
  pinned: string[];
  busy: boolean;
  onPin: (id: string) => void;
  onOpen: (o: Option) => void;
  onPick: (o: Option) => void;
  onDrag: (o: Option) => void;
  onRefresh: () => void;
}
const statusOf = (o: Option) => (o.blocked ? "Không thể xếp" : o.candidate!.notices.length ? "Cần xác nhận" : "Xếp được");
const TONE = { "Không thể xếp": "text-danger", "Cần xác nhận": "text-warning", "Xếp được": "text-xp" } as const;

export function EmployeeShop(p: Props) {
  const { data, error } = useCandidates(p.row.id, p.stamp);
  const [all, setAll] = useState(false);
  const options: Option[] = data ? [...data.eligible.map((c) => ({ id: c.id, candidate: c })), ...data.blocked.map((b) => ({ id: b.id, blocked: b.messages }))].filter((o) => p.people[o.id]) : [];
  const isPinned = (o: Option) => p.pinned.includes(o.id);
  // Người đã ghim luôn giữ chỗ trong hàng, kể cả khi ô này không xếp được họ.
  const top = [...options.filter(isPinned), ...options.filter((o) => !isPinned(o) && o.candidate)].slice(0, Math.max(5, options.filter(isPinned).length));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 flex-1 basis-48 font-display text-lg font-bold">Người hợp nhất cho {p.row.positionName}</h3>
        <Button variant="ghost" className="px-3" onClick={p.onRefresh}><RefreshCw className="size-4" aria-hidden />Làm mới</Button>
        <Button variant="secondary" className="px-3" disabled={!data} onClick={() => setAll(true)}>Xem tất cả{data ? ` (${options.length})` : ""}</Button>
      </div>
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : !data ? <div className="flex gap-3 overflow-hidden" aria-label="Đang tìm người">{[1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-52 w-44 shrink-0" />)}</div> : top.length === 0 ? (
        <p className="rounded-xl bg-danger/10 p-3 text-sm">Không có ai xếp được vào vị trí này. Bấm Xem tất cả để xem lý do của từng người.</p>
      ) : (
        <ul className="grid auto-cols-[10.5rem] grid-flow-col gap-3 overflow-x-auto pb-1 xl:grid-flow-row xl:grid-cols-5">
          {top.map((o) => {
            const who = p.people[o.id];
            const status = statusOf(o);
            return (
              <li key={o.id} className={cn("tac-card", o.blocked && "opacity-75")} style={edgeStyle(edgeOf(who.level))} draggable={!o.blocked} onDragStart={(e) => { e.dataTransfer.setData(DRAG, o.id); p.onDrag(o); }}>
                <button type="button" onClick={() => p.onOpen(o)} className="tac-card-art w-full" aria-label={`Xem hồ sơ ${who.name}`}>
                  <Chibi config={who.chibi} className="tac-chibi" />
                  <RankChip level={who.level} color={edgeOf(who.level)} className="absolute left-2 top-2" />
                </button>
                <button type="button" onClick={() => p.onPin(o.id)} aria-pressed={isPinned(o)} aria-label={`Ghim ${who.name}`} title="Ghim để giữ người này trong hàng khi đổi ô" className={cn("absolute right-1 top-1 grid size-10 place-items-center rounded-full text-white", isPinned(o) && "bg-primary")}><Pin className="size-4" aria-hidden /></button>
                <div className="grid content-start gap-1 p-2.5 text-xs">
                  <b className="truncate text-sm" title={who.name}>{who.name}</b>
                  <span className="text-muted">{o.candidate ? `${Math.round(o.candidate.breakdown.total)} điểm, ` : ""}{hoursText(who.hours)}/tuần</span>
                  <span className={cn("font-semibold", TONE[status])}>{status}</span>
                  <span className="line-clamp-2 text-muted">{o.blocked?.[0] ?? o.candidate!.notices[0] ?? o.candidate!.reasons[0]}</span>
                  {o.candidate && <Button className="mt-1 w-full px-2" disabled={p.busy} onClick={() => p.onPick(o)} aria-label={`Xếp ${who.name}`}>Xếp</Button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {all && <AllPeople {...p} options={options} onClose={() => setAll(false)} />}
    </div>
  );
}

const PAGE = 20;
function AllPeople({ options, people, positions, stores, row, onOpen, onClose }: Props & { options: Option[]; onClose: () => void }) {
  const [f, setF] = useState({ q: "", position: "", skill: "", store: "", status: "" });
  const [shown, setShown] = useState(PAGE);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setShown(PAGE); };
  const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
  const skills = [...new Map(options.flatMap((o) => people[o.id].skills.map((s) => [s.id, s.name] as const)))].sort((a, b) => a[1].localeCompare(b[1], "vi"));
  const list = options.filter((o) => {
    const w = people[o.id];
    return plain(w.name).includes(plain(f.q)) && (!f.position || w.positionIds.includes(f.position)) && (!f.skill || w.skills.some((s) => s.id === f.skill)) && (!f.store || w.stores.some((s) => s.id === f.store)) && (!f.status || statusOf(o) === f.status);
  });
  const select = (k: "position" | "skill" | "store" | "status", label: string, items: (readonly [string, string])[]) => (
    <select aria-label={label} value={f[k]} onChange={set(k)} className={inputClass}><option value="">{label}</option>{items.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
  );
  return (
    <Drawer title="Tất cả nhân viên" subtitle={`${row.name}, ${row.positionName}`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        <input type="search" aria-label="Tìm theo tên" placeholder="Tìm theo tên" value={f.q} onChange={set("q")} className={cn(inputClass, "col-span-2")} />
        {select("status", "Mọi tình trạng", ["Xếp được", "Cần xác nhận", "Không thể xếp"].map((x) => [x, x] as const))}
        {select("position", "Mọi vị trí", positions.map((x) => [x.id, x.name] as const))}
        {select("skill", "Mọi kỹ năng", skills)}
        {select("store", "Mọi cửa hàng", stores.map((x) => [x.id, x.name] as const))}
      </div>
      <p className="text-sm text-muted" role="status">{list.length} người</p>
      <ul className="grid gap-2">
        {list.slice(0, shown).map((o) => {
          const w = people[o.id];
          const status = statusOf(o);
          return (
            <li key={o.id}>
              <button type="button" onClick={() => { onClose(); onOpen(o); }} className="flex w-full items-center gap-3 rounded-xl border border-border p-2 text-left text-sm hover:bg-surface-2">
                <Chibi config={w.chibi} className="h-14 w-auto shrink-0" />
                <span className="min-w-0 flex-1"><b className="block truncate">{w.name}</b><span className="block text-xs text-muted">{hoursText(w.hours)}/tuần{o.candidate && `, ${Math.round(o.candidate.breakdown.total)} điểm`}</span><span className={cn("block text-xs", TONE[status])}>{status}{o.blocked ? `: ${o.blocked[0]}` : o.candidate!.notices[0] ? `: ${o.candidate!.notices[0]}` : ""}</span></span>
                <RankChip level={w.level} color={edgeOf(w.level)} size="sm" />
              </button>
            </li>
          );
        })}
      </ul>
      {list.length > shown && <Button variant="secondary" onClick={() => setShown(shown + PAGE)}>Xem thêm {Math.min(PAGE, list.length - shown)} người</Button>}
    </Drawer>
  );
}
