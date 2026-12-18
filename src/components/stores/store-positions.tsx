"use client";
/** Chủ chọn vị trí nào có ở cửa hàng và tạo vị trí mới. Số người mỗi vị trí đặt theo từng ca. */
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputClass, Result, useAction } from "@/components/scheduling/ui";
import { RANK_META, RANKS } from "@/domain/ranking";
import { createStorePositionAction, setStorePositionAction } from "@/server/actions/stores";

interface Option { id: string; name: string }

export function StorePositions({ storeId, current, positions, skills }: { storeId: string; current: string[]; positions: Option[]; skills: Option[] }) {
  const { pending, result, run } = useAction();
  const [creating, setCreating] = useState(false);
  const toggle = (p: Option, on: boolean) => run(() => setStorePositionAction({ storeId, positionId: p.id, on }));
  const mine = positions.filter((p) => current.includes(p.id));
  const others = positions.filter((p) => !current.includes(p.id));
  return (
    <div className="grid gap-4 p-5 text-sm">
      <ul className="flex flex-wrap gap-2" aria-label="Vị trí đang có">
        {mine.map((p) => (
          <li key={p.id} className="flex items-center rounded-xl border border-border pl-3">
            {p.name}
            <button type="button" disabled={pending} onClick={() => toggle(p, false)} aria-label={`Bỏ vị trí ${p.name}`} className="grid size-11 place-items-center text-muted hover:text-danger disabled:opacity-40"><X className="size-4" aria-hidden /></button>
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <div>
          <p className="mb-2 font-semibold">Thêm vị trí có sẵn</p>
          <div className="flex flex-wrap gap-2">
            {others.map((p) => <Button key={p.id} type="button" variant="secondary" className="min-h-11" disabled={pending} onClick={() => toggle(p, true)}><Plus className="size-4" aria-hidden />{p.name}</Button>)}
          </div>
        </div>
      )}
      <Result result={result} />
      {creating
        ? <NewPosition storeId={storeId} skills={skills} onClose={() => setCreating(false)} />
        : <Button type="button" variant="ghost" className="min-h-11 justify-self-start" onClick={() => setCreating(true)}>Tạo vị trí mới</Button>}
      <p className="text-xs text-muted">Số người cho từng vị trí đặt trong mỗi ca, ở Staff Tactics hoặc Lịch làm việc.</p>
    </div>
  );
}

function NewPosition({ storeId, skills, onClose }: { storeId: string; skills: Option[]; onClose: () => void }) {
  const { pending, result, run } = useAction();
  const [need, setNeed] = useState<Record<string, number>>({});
  return (
    <form
      className="grid gap-3 rounded-xl border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const name = String(new FormData(e.currentTarget).get("name"));
        run(() => createStorePositionAction({ storeId, name, requirements: Object.entries(need).filter(([, n]) => n).map(([skillId, minLevel]) => ({ skillId, minLevel })) }));
      }}
    >
      <label className="grid gap-1">Tên vị trí<input name="name" required minLength={2} maxLength={40} placeholder="Ví dụ: Giao hàng" className={inputClass} /></label>
      <fieldset>
        <legend className="mb-2 font-semibold">Kỹ năng tối thiểu</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {skills.map((s) => (
            <label key={s.id} className="flex items-center justify-between gap-2">{s.name}
              <select value={need[s.id] ?? 0} onChange={(e) => setNeed({ ...need, [s.id]: Number(e.target.value) })} className="min-h-11 rounded-xl border border-border bg-surface px-2">
                <option value={0}>Không cần</option>
                {RANKS.map((r) => <option key={r} value={RANK_META[r].level}>Từ hạng {r}</option>)}
              </select>
            </label>
          ))}
        </div>
      </fieldset>
      <Result result={result} />
      <div className="flex gap-2">
        <Button disabled={pending}>{pending ? "Đang tạo…" : "Tạo vị trí"}</Button>
        <Button type="button" variant="ghost" onClick={onClose}>Đóng</Button>
      </div>
    </form>
  );
}
