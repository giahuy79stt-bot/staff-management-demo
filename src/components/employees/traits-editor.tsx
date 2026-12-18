"use client";
/** Nhóm năng lực do quản lý đánh giá, dùng để tham khảo trong Staff Tactics. */
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Result, useAction } from "@/components/scheduling/ui";
import { cn } from "@/lib/format";
import { TRAIT_IDS, TRAITS, type TraitId } from "@/domain/tactics/traits";
import { saveTraitsAction } from "@/server/actions/people";

export function TraitsEditor({ employeeId, initial, editable }: { employeeId: string; initial: TraitId[]; editable: boolean }) {
  const { pending, result, run, clear } = useAction();
  const [on, setOn] = useState(initial);
  if (!editable) return <p className="flex flex-wrap gap-1.5 p-5 text-sm text-muted">{initial.length ? initial.map((t) => <Badge key={t} tone="primary">{TRAITS[t].name}</Badge>) : "Chưa được đánh giá."}</p>;
  const changed = on.length !== initial.length || on.some((t) => !initial.includes(t));
  return (
    <div className="grid gap-3 p-5">
      <div className="flex flex-wrap gap-2">
        {TRAIT_IDS.map((t) => (
          <button key={t} type="button" title={TRAITS[t].about} aria-pressed={on.includes(t)} onClick={() => { clear(); setOn(on.includes(t) ? on.filter((x) => x !== t) : [...on, t]); }} className={cn("min-h-10 rounded-full border px-3 text-sm", on.includes(t) ? "border-primary bg-primary/15 font-semibold text-primary" : "border-border text-muted")}>{TRAITS[t].name}</button>
        ))}
      </div>
      <p className="text-xs text-muted">Chỉ để tham khảo khi xếp đội, không cộng lương hay XP.</p>
      <Result result={result} />
      {changed && <Button className="justify-self-start" disabled={pending} onClick={() => run(() => saveTraitsAction({ employeeId, traits: on }))}>{pending ? "Đang lưu…" : "Lưu nhóm năng lực"}</Button>}
    </div>
  );
}
