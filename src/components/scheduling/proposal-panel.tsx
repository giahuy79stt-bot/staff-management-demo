"use client";
/** Xem lại đề xuất của hệ thống trước khi áp dụng, kèm giải thích ca thiếu người. */
import { useState } from "react";
import { AlertTriangle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { formatDayShort } from "@/lib/format";
import { applyProposalAction, discardProposalAction } from "@/server/actions/scheduling";
import type { StoreWeek } from "@/server/services/scheduling/board";
import { HoursGapList, LaborNotes, useAction } from "./ui";

type Act = ReturnType<typeof useAction>;

export function ProposalPanel({ week, act }: { week: StoreWeek; act: Act }) {
  const p = week.proposal!;
  const key = (i: { shiftId: string; employeeId: string }) => `${i.shiftId}|${i.employeeId}`;
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const flagged = p.items.filter((i) => i.notices.length).length;
  const shiftOf = (id: string) => week.shifts.find((s) => s.id === id);
  const order = new Map(week.shifts.map((s, i) => [s.id, i]));
  const items = [...p.items].sort((a, b) => (order.get(a.shiftId) ?? 0) - (order.get(b.shiftId) ?? 0));
  const picks = items.filter((i) => !skip.has(key(i)));
  const missing = p.shortages.reduce((n, s) => n + s.missing, 0);

  return (
    <Card className="border-primary/50">
      <CardHeader
        title={<span className="flex items-center gap-2"><Sparkles className="size-4 text-primary" aria-hidden />Đề xuất của hệ thống</span>}
        subtitle="Chưa ghi vào lịch. Bỏ chọn người không phù hợp rồi áp dụng; bạn vẫn sửa được sau đó."
      />
      <div className="grid gap-5 p-5 lg:grid-cols-2">
        <section className="min-w-0">
          <h3 className="mb-2 text-sm font-semibold">Xếp được {items.length} lượt</h3>
          {flagged > 0 && <p className="mb-2 rounded-xl bg-warning/10 p-3 text-sm">{flagged} lượt có cảnh báo theo luật lao động (dòng vàng) vì máy không tìm được người phù hợp hơn. Hãy xem và bỏ chọn nếu không đồng ý; khi gửi duyệt bạn cần xác nhận đã rà soát.</p>}
          <HoursGapList gaps={p.hoursGaps} title="người nhiều giờ hơn hẳn đồng nghiệp nếu áp dụng toàn bộ" />
          {items.length === 0 ? <p className="text-sm text-muted">Không có ai đủ điều kiện cho các chỗ còn trống.</p> : (
            <ul className="max-h-96 divide-y divide-border overflow-auto rounded-xl border border-border">
              {items.map((i) => {
                const s = shiftOf(i.shiftId);
                return (
                  <li key={key(i)}>
                    <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 text-sm hover:bg-surface-2/60">
                      <input
                        type="checkbox"
                        checked={!skip.has(key(i))}
                        onChange={(e) => setSkip((cur) => { const next = new Set(cur); if (e.target.checked) next.delete(key(i)); else next.add(key(i)); return next; })}
                        className="mt-1 size-4 accent-[var(--primary)]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">{i.name}</span>
                        {s && <span className="text-muted"> · {formatDayShort(s.date)} {s.start}–{s.end} · {s.positionName}</span>}
                        <span className="block text-xs text-muted">{i.reasons.join(" · ")}</span>
                        <LaborNotes notes={i.notices} />
                      </span>
                      <span className="font-display font-bold tabular-nums text-primary" title="Điểm phù hợp trên 100">{i.score}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="min-w-0">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">{missing > 0 && <AlertTriangle className="size-4 text-danger" aria-hidden />}{missing ? `Còn thiếu ${missing} chỗ` : "Không còn chỗ thiếu"}</h3>
          {missing > 0 && (
            <ul className="max-h-96 divide-y divide-border overflow-auto rounded-xl border border-border">
              {p.shortages.map((x) => {
                const s = shiftOf(x.shiftId);
                return (
                  <li key={x.shiftId} className="px-3 py-2.5 text-sm">
                    {s && <p className="font-medium">{formatDayShort(s.date)} {s.start}–{s.end} · {s.positionName} <span className="text-danger">thiếu {x.missing}</span></p>}
                    <p className="text-xs text-muted">{x.summary.join(" · ")}</p>
                    {x.people.length > 0 && (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-primary">Xem từng người</summary>
                        <ul className="mt-1 grid gap-1">{x.people.map((e) => <li key={e.name}><b>{e.name}:</b> <span className="text-muted">{e.messages.join("; ")}</span></li>)}</ul>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
      <div className="flex flex-wrap gap-2 border-t border-border px-5 py-4">
        <Button disabled={act.pending || !picks.length} onClick={() => act.run(() => applyProposalAction({ id: p.id, picks: picks.map(({ shiftId, employeeId }) => ({ shiftId, employeeId })) }))}>
          {act.pending ? "Đang xử lý…" : `Áp dụng ${picks.length} đề xuất`}
        </Button>
        <Button variant="ghost" disabled={act.pending} onClick={() => act.run(() => discardProposalAction({ id: p.id }))}>Bỏ đề xuất</Button>
      </div>
    </Card>
  );
}
