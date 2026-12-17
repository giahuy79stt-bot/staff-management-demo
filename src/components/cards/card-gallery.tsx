"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { EmployeeCardFace } from "./employee-card";
import { CardTilt } from "./card-tilt";
import { RANK_META, RANKS, levelToRank, type Rank } from "@/domain/ranking";
import type { CardTemplate } from "@/domain/types";
import type { CardView } from "@/server/services/cards";

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();

export function CardGallery({
  cards,
  stores,
  jobTitles,
  templates,
  myEmployeeId,
}: {
  cards: CardView[];
  stores: { id: string; name: string; color: string }[];
  jobTitles: string[];
  templates: CardTemplate[];
  myEmployeeId?: string;
}) {
  const [q, setQ] = useState("");
  const [store, setStore] = useState("");
  const [job, setJob] = useState("");
  const [rank, setRank] = useState<Rank | "" | "NONE">("");
  const tpl = useMemo(() => Object.fromEntries(templates.map((t) => [t.id, t])), [templates]);

  const shown = cards
    .filter((c) => {
      const r = c.overall ? levelToRank(c.overall) : null;
      return (
        (!q || fold(`${c.fullName} ${c.config.displayName} ${c.code}`).includes(fold(q))) &&
        (!store || c.storeId === store) &&
        (!job || c.jobTitle === job) &&
        (!rank || (rank === "NONE" ? !r : r === rank))
      );
    })
    .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0) || a.fullName.localeCompare(b.fullName, "vi"));

  const select = "rounded-xl border border-border bg-surface px-3 py-2 text-sm";
  const counts = Object.fromEntries(RANKS.map((r) => [r, cards.filter((c) => c.overall && levelToRank(c.overall) === r).length]));

  return (
    <div className="grid gap-5">
      <Card className="flex flex-wrap items-center gap-2 p-4">
        <label className="relative min-w-52 flex-1 sm:flex-none">
          <span className="sr-only">Tìm theo tên</span>
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên hoặc mã…" className="w-full rounded-xl border border-border bg-surface py-2 pl-9 pr-3 text-sm sm:w-56" />
        </label>
        <select aria-label="Lọc theo cửa hàng" value={store} onChange={(e) => setStore(e.target.value)} className={select}>
          <option value="">Tất cả cửa hàng</option>
          {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select aria-label="Lọc theo chức vụ" value={job} onChange={(e) => setJob(e.target.value)} className={select}>
          <option value="">Tất cả chức vụ</option>
          {jobTitles.map((j) => <option key={j} value={j}>{j}</option>)}
        </select>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Lọc theo hạng">
          <button type="button" onClick={() => setRank("")} aria-pressed={rank === ""} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${rank === "" ? "bg-primary text-primary-fg" : "bg-surface-2 text-muted hover:text-text"}`}>Tất cả</button>
          {RANKS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRank(rank === r ? "" : r)}
              aria-pressed={rank === r}
              title={`${RANK_META[r].tier} · ${RANK_META[r].label}`}
              className={`rounded-lg px-3 py-1.5 font-display text-sm font-bold transition ${rank === r ? "text-white" : "bg-surface-2 text-muted hover:text-text"}`}
              style={rank === r ? { background: RANK_META[r].color } : undefined}
            >
              {r} <span className="text-xs font-medium opacity-80">{counts[r]}</span>
            </button>
          ))}
        </div>
        <span className="ml-auto text-sm text-muted">{shown.length} thẻ</span>
      </Card>

      {shown.length === 0 ? (
        <Card>
          <EmptyState title="Không có thẻ phù hợp" description="Thử bỏ bớt bộ lọc hoặc tìm bằng tên khác." />
        </Card>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] justify-items-center gap-x-4 gap-y-7">
          {shown.map((c) => (
            <li key={c.employeeId} className="grid justify-items-center gap-2">
              <Link href={`/the-nhan-vien/${c.employeeId}`} className="rounded-2xl" aria-label={`Xem thẻ ${c.fullName}`}>
                <CardTilt>
                  <EmployeeCardFace data={c} config={c.config} style={tpl[c.config.templateId]?.style} pattern={tpl[c.config.templateId]?.pattern} width={200} />
                </CardTilt>
              </Link>
              <p className="text-center text-xs text-muted">
                {c.employeeId === myEmployeeId && <span className="mr-1 rounded-full bg-primary/15 px-2 py-0.5 font-semibold text-primary">Thẻ của tôi</span>}
                {c.savedVersion ? `Phiên bản ${c.savedVersion}` : "Thẻ mặc định"}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
