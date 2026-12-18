"use client";
/** Một bản đồ: cảnh nền, ô lục giác theo khu vực, vuốt và phóng to. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/format";
import { levelToRank, type Rank } from "@/domain/ranking";
import { zoneOf, type Arena, type Zone } from "@/domain/tactics/arenas";
import { honeycomb } from "@/domain/tactics/board";
import { Chibi } from "@/components/chibi/chibi";
import type { BoardShift } from "@/server/services/scheduling/board";
import type { Tactics } from "@/server/services/scheduling/tactics";
import { Scene } from "./scenes";

/** Màu viền theo thiết kế Staff Tactics. Employee Card Studio giữ bộ màu riêng của nó. */
const EDGE: Record<Rank, string> = { D: "#9aa3b2", C: "#3ecf7a", B: "#3b9dff", A: "#a66bff", S: "#ffc93c" };
export const edgeOf = (level?: number | null) => (level ? EDGE[levelToRank(level)!] : "#6b7280");
export const rankName = (level?: number | null) => (level ? `hạng ${levelToRank(level)}` : "chưa xếp hạng");
export const edgeStyle = (color: string) => ({ "--edge": color }) as React.CSSProperties;
/** Tên gọi ngắn trên ô: hai chữ cuối, hoặc chỉ tên nếu dài quá. */
export const shortName = (name: string) => {
  const two = name.split(" ").slice(-2).join(" ");
  return two.length > 9 ? name.split(" ").at(-1)! : two;
};
export const DRAG = "text/plain";

/** Một ô = dòng vị trí của ca + thứ tự ô. */
export interface Seat { shiftId: string; index: number }
export const sameSeat = (a: Seat | null, b: Seat) => a?.shiftId === b.shiftId && a.index === b.index;
export const summary = (rows: BoardShift[]) => ({ need: rows.reduce((n, r) => n + r.headcount, 0), filled: rows.reduce((n, r) => n + Math.min(r.headcount, r.assigned.length), 0) });

interface SeatProps {
  rows: BoardShift[];
  people: Tactics["people"];
  seat: Seat | null;
  /** Người đang chờ đổi chỗ. */
  moving: string | null;
  onSeat: (s: Seat) => void;
  onDrop: (s: Seat, employeeId: string) => void;
}

const MAX_ZOOM = 4;

export function ArenaMap({ arena, rows, ...rest }: SeatProps & { arena: Arena }) {
  const inZone = (z: Zone) => rows.filter((r) => zoneOf(arena, r.positionId) === z.id);
  const view = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  /** null = mức mặc định theo thiết bị (xem tactics.css); 1 = vừa khung. */
  const [zoom, setZoom] = useState<number | null>(null);
  /** Điểm giữ ở giữa khung khi đổi mức phóng, tính theo tỷ lệ bản đồ. */
  const first = arena.zones.find((z) => inZone(z).some((r) => r.id === rest.seat?.shiftId)) ?? arena.zones.find((z) => inZone(z).length);
  const center = useRef(first ? [first.x / 100, first.y / 100] : [0.5, 0.45]);

  useLayoutEffect(() => {
    const [v, s] = [view.current!, stage.current!];
    v.scrollTo(center.current[0] * s.clientWidth - v.clientWidth / 2, center.current[1] * s.clientHeight - v.clientHeight / 2);
  }, [zoom]);

  const zoomBy = (next: (now: number) => number) => {
    const [v, s] = [view.current!, stage.current!];
    center.current = [(v.scrollLeft + v.clientWidth / 2) / s.clientWidth, (v.scrollTop + v.clientHeight / 2) / s.clientHeight];
    setZoom(Math.max(1, Math.min(MAX_ZOOM, next(s.clientWidth / v.clientWidth))));
  };
  const goTo = (z: Zone) => {
    const [v, s] = [view.current!, stage.current!];
    v.scrollTo({ left: (z.x / 100) * s.clientWidth - v.clientWidth / 2, top: (z.y / 100) * s.clientHeight - v.clientHeight / 2, behavior: "smooth" });
  };

  // Chụm hai ngón để phóng riêng bản đồ. Cần passive: false nên không dùng onTouchMove của React.
  useEffect(() => {
    const [v, s] = [view.current!, stage.current!];
    let start: { gap: number; scale: number } | null = null;
    const gap = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const down = (e: TouchEvent) => {
      start = e.touches.length === 2 ? { gap: gap(e), scale: s.clientWidth / v.clientWidth } : null;
      if (start) center.current = [(v.scrollLeft + v.clientWidth / 2) / s.clientWidth, (v.scrollTop + v.clientHeight / 2) / s.clientHeight];
    };
    const move = (e: TouchEvent) => {
      if (!start || e.touches.length !== 2) return;
      e.preventDefault();
      setZoom(Math.max(1, Math.min(MAX_ZOOM, (start.scale * gap(e)) / start.gap)));
    };
    v.addEventListener("touchstart", down, { passive: true });
    v.addEventListener("touchmove", move, { passive: false });
    return () => {
      v.removeEventListener("touchstart", down);
      v.removeEventListener("touchmove", move);
    };
  }, []);

  return (
    <div className="relative">
      <div className="flex items-center gap-2 px-3 pb-3 md:absolute md:right-3 md:top-3 md:z-10 md:p-0">
        <nav className="flex min-w-0 flex-1 gap-2 overflow-x-auto [scrollbar-width:none] md:hidden" aria-label="Đi tới khu vực">
          {arena.zones.map((z) => {
            const s = summary(inZone(z));
            return <button key={z.id} type="button" onClick={() => goTo(z)} className="min-h-11 shrink-0 rounded-full border border-[var(--line)] px-4 text-xs font-semibold">{z.name} {s.filled}/{s.need}</button>;
          })}
        </nav>
        <div className="flex shrink-0 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--plate)]">
          <button type="button" className="p-3" aria-label="Thu nhỏ bản đồ" onClick={() => zoomBy((z) => z / 1.3)}><Minus className="size-4" aria-hidden /></button>
          <button type="button" className="p-3" aria-label="Toàn cảnh" title="Toàn cảnh" onClick={() => zoomBy(() => 1)}><Maximize className="size-4" aria-hidden /></button>
          <button type="button" className="p-3" aria-label="Phóng to bản đồ" onClick={() => zoomBy((z) => z * 1.3)}><Plus className="size-4" aria-hidden /></button>
        </div>
      </div>
      <div ref={view} className="tac-view" tabIndex={0} role="region" aria-label="Bàn đấu, vuốt để di chuyển">
        <div ref={stage} className="tac-stage" style={zoom ? { width: `${zoom * 100}%` } : undefined}>
          <Scene id={arena.id} />
          {arena.zones.map((z) => <ZoneSeats key={z.id} zone={z} rows={inZone(z)} {...rest} />)}
        </div>
      </div>
    </div>
  );
}

function ZoneSeats({ zone, rows: list, people, seat, moving, onSeat, onDrop }: SeatProps & { zone: Zone }) {
  const slots = list.flatMap((row) => Array.from({ length: Math.max(row.headcount, row.assigned.length) }, (_, index) => ({ row, index, who: row.assigned[index] })));
  const { need, filled } = summary(list);
  const rows = honeycomb(slots.length);
  const hex = slots.length <= 3 ? 8.4 : slots.length <= 7 ? 6.8 : slots.length <= 10 ? 5 : 3.6;
  return (
    <div role="group" aria-label={`${zone.name}: ${filled} trên ${need} người`} className="tac-zone" style={{ left: `${zone.x}%`, top: `${zone.y}%`, "--hex": `${hex}cqw` } as React.CSSProperties}>
      <span className="tac-plate">{zone.name} <b>{filled}/{need}</b></span>
      <div>
        {rows.map((size, r) => {
          const from = rows.slice(0, r).reduce((a, b) => a + b, 0);
          return (
            <div key={r} className="tac-row" style={r % 2 ? { paddingLeft: "calc((var(--hex) + 0.35cqw) / 2)" } : undefined}>
              {slots.slice(from, from + size).map(({ row, index, who }) => {
                const target = { shiftId: row.id, index };
                const p = who && people[who.employeeId];
                const bad = !!who?.problems.length;
                const warn = bad || !!who?.notices.length;
                return (
                  <button
                    key={`${row.id}-${index}`}
                    type="button"
                    onClick={() => onSeat(target)}
                    draggable={!!who && row.editable}
                    onDragStart={(e) => who && e.dataTransfer.setData(DRAG, who.employeeId)}
                    onDragOver={(e) => row.editable && e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const id = e.dataTransfer.getData(DRAG);
                      if (id in people && id !== who?.employeeId) onDrop(target, id);
                    }}
                    title={who ? [who.name, ...who.problems, ...who.notices].join(". ") : undefined}
                    aria-label={`${row.positionName}, ô ${index + 1}: ${who ? `${who.name}, ${rankName(p?.level)}${warn ? ", cần xem lại" : ""}` : "còn trống"}`}
                    aria-pressed={sameSeat(seat, target)}
                    className={cn("tac-hex", who && "is-filled", bad && "is-bad", (sameSeat(seat, target) || (moving && row.editable && moving !== who?.employeeId)) && "is-on")}
                    style={who && edgeStyle(edgeOf(p?.level))}
                  >
                    <span>
                      {who ? <>{p && <Chibi config={p.chibi} className="tac-chibi" />}<i>{shortName(who.name)}</i>{warn && <b className="tac-warn" aria-hidden>!</b>}</> : <><Plus aria-hidden /><i>{row.positionName}</i></>}
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
