"use client";
/** Hồ sơ nhanh của một người khi xếp đội: kỹ năng, nhóm năng lực, lịch cả tuần ở mọi cửa hàng, lý do gợi ý hoặc lý do không xếp được. */
import { Phone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { RankChip } from "@/components/ui/rank";
import { Chibi } from "@/components/chibi/chibi";
import { Drawer, LaborNotes } from "@/components/scheduling/ui";
import { formatDayShort } from "@/lib/format";
import { hoursText } from "@/domain/scheduling/time";
import { WEIGHT_KEYS, WEIGHT_LABEL } from "@/domain/scheduling/scoring";
import type { ScoreWeights } from "@/domain/scheduling/types";
import { TRAITS } from "@/domain/tactics/traits";
import type { Candidate } from "@/components/scheduling/use-candidates";
import type { Person } from "@/server/services/scheduling/tactics";
import { edgeOf, edgeStyle } from "./arena-map";

export function PersonDrawer({ person, storeId, positions, candidate, blocked, children, onClose }: {
  person: Person; storeId: string; positions: { id: string; name: string }[]; candidate?: Candidate; blocked?: string[]; children?: React.ReactNode; onClose: () => void;
}) {
  const skills = person.skills.filter((s) => s.storeId === storeId);
  return (
    <Drawer title={person.name} subtitle={person.jobTitle} onClose={onClose}>
      <div className="tac-card" style={edgeStyle(edgeOf(person.level))}>
        <div className="tac-card-art"><Chibi config={person.chibi} className="tac-chibi" /></div>
        <div className="flex flex-wrap items-center gap-2 p-3 text-sm">
          <RankChip level={person.level} color={edgeOf(person.level)} withLabel />
          <span className="ml-auto text-muted">Tuần này {hoursText(person.hours)}</span>
          {!person.declared && <Badge tone="warning">Chưa khai báo lịch rảnh</Badge>}
        </div>
      </div>

      {blocked && <div className="rounded-xl bg-danger/10 p-3 text-sm"><b>Không thể xếp vào vị trí này</b><ul className="mt-1 list-disc pl-5">{blocked.map((m) => <li key={m}>{m}</li>)}</ul></div>}
      {candidate && candidate.notices.length > 0 && <div className="grid gap-1 rounded-xl bg-warning/10 p-3 text-sm"><b>Cảnh báo, cần bạn xác nhận</b><LaborNotes notes={candidate.notices} /></div>}
      {children}

      {candidate && (
        <section>
          <h3 className="mb-1 font-semibold">Vì sao được gợi ý ({Math.round(candidate.breakdown.total)}/100 điểm)</h3>
          <p className="text-sm text-muted">{candidate.reasons.join(". ")}.</p>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 text-xs text-muted">
            {WEIGHT_KEYS.filter((k) => k in candidate.breakdown).map((k) => <div key={k} className="flex justify-between gap-2"><dt>{WEIGHT_LABEL[k]}</dt><dd className="tabular-nums">{Math.round(((candidate.breakdown as Partial<ScoreWeights>)[k] ?? 0) * 100)}</dd></div>)}
          </dl>
        </section>
      )}

      <section>
        <h3 className="mb-2 font-semibold">Lịch tuần này ở mọi cửa hàng</h3>
        {person.week.length === 0 ? <p className="text-sm text-muted">Chưa có ca nào.</p> : (
          <ul className="grid gap-1.5 text-sm">
            {person.week.map((x) => <li key={x.id} className="rounded-xl bg-surface-2/60 px-3 py-2"><b>{formatDayShort(x.date)}</b> {x.start}–{x.end}<span className="block text-xs text-muted">{x.storeName}, {x.positionName}</span></li>)}
          </ul>
        )}
      </section>

      <section>
        <h3 className="mb-2 font-semibold">Kỹ năng tại cửa hàng này</h3>
        {skills.length === 0 ? <p className="text-sm text-muted">Chưa có đánh giá kỹ năng ở đây.</p> : (
          <ul className="grid gap-1 text-sm">{skills.map((s) => <li key={s.id} className="flex items-center justify-between gap-2">{s.name}<RankChip level={s.level} size="sm" /></li>)}</ul>
        )}
      </section>

      <section className="grid gap-2 text-sm">
        <h3 className="font-semibold">Vị trí, cửa hàng, nhóm năng lực</h3>
        <p className="text-muted">{positions.filter((p) => person.positionIds.includes(p.id)).map((p) => p.name).join(", ") || "Không giữ vị trí nào ở đây"}. Làm ở {person.stores.map((s) => s.name).join(", ")}.</p>
        <p className="flex flex-wrap gap-1.5">{person.traits.length ? person.traits.map((t) => <Badge key={t} tone="primary">{TRAITS[t].name}</Badge>) : <span className="text-muted">Quản lý chưa đánh giá nhóm năng lực.</span>}</p>
      </section>
      {person.phone && <a href={`tel:${person.phone}`} className="flex items-center justify-center gap-2 rounded-xl border border-border py-2.5 text-sm font-semibold"><Phone className="size-4" aria-hidden />Gọi {person.phone}</a>}
    </Drawer>
  );
}
