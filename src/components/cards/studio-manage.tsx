"use client";
import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge, StoreTag } from "@/components/ui/badge";
import { Notice } from "@/components/ui/states";
import { EmployeeCardFace } from "./employee-card";
import { CARD_PATTERN_LABEL, CARD_STYLE_LABEL, defaultCardConfig } from "@/domain/cards";
import { removeStatProfileAction, saveStatProfileAction, saveTemplateAction } from "@/server/actions/cards";
import type { CardPattern, CardStyle, CardTemplate, SkillLevel, StatProfile } from "@/domain/types";
import type { StudioData } from "./card-studio";

const input = "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm";

/** Thẻ mẫu dùng để xem trước template (dữ liệu minh họa, không phải nhân viên thật). */
const SAMPLE = {
  code: "NV0000",
  fullName: "Mẫu Thẻ",
  storeName: "Cửa hàng",
  storeColor: "#8B6CFF",
  jobTitle: "Nhân viên",
  roleAbbr: "NV",
  overall: 3 as SkillLevel,
  stats: ["SPEED", "SERVICE", "TEAMWORK", "DISCIPLINE"].map((code, i) => ({ statId: code, code, label: code, level: ((i % 4) + 2) as SkillLevel })),
  xp: 1200,
  level: 4,
};

export function StudioManage({ data }: { data: StudioData }) {
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader title="Mẫu thẻ" subtitle="Chỉ chủ doanh nghiệp quản lý. Mẫu ngừng dùng vẫn giữ cho thẻ đang dùng nó." />
        <div className="grid gap-4 p-5 xl:grid-cols-2">
          {data.templates.map((t) => <TemplateForm key={t.id} template={t} />)}
          <TemplateForm />
        </div>
      </Card>

      <Card>
        <CardHeader title="Bộ chỉ số theo cửa hàng và vị trí" subtitle="Mỗi bộ 3–6 chỉ số. Bộ riêng theo vị trí được ưu tiên hơn bộ mặc định của cửa hàng." />
        <div className="grid gap-6 p-5">
          {data.stores.map((s) => (
            <section key={s.id} className="grid gap-3 rounded-2xl border border-border p-4">
              <div><StoreTag name={s.name} color={s.color} /></div>
              {data.profiles.filter((p) => p.storeId === s.id).sort((a, b) => (a.positionId ? 1 : 0) - (b.positionId ? 1 : 0)).map((p) => (
                <ProfileForm key={p.id} data={data} storeId={s.id} profile={p} />
              ))}
              <ProfileForm data={data} storeId={s.id} />
            </section>
          ))}
        </div>
      </Card>
    </div>
  );
}

function TemplateForm({ template }: { template?: CardTemplate }) {
  const [state, action, pending] = useActionState(saveTemplateAction, { ok: false });
  const [style, setStyle] = useState<CardStyle>(template?.style ?? "prism");
  const [pattern, setPattern] = useState<CardPattern>(template?.pattern ?? "holo");
  const [open, setOpen] = useState(!!template);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="grid min-h-40 place-items-center rounded-2xl border border-dashed border-border text-sm text-muted hover:bg-surface-2">
        <span className="flex items-center gap-2"><Plus className="size-4" aria-hidden />Thêm mẫu thẻ mới</span>
      </button>
    );
  }
  return (
    <form action={action} key={template ? undefined : state.ts} className="flex flex-wrap gap-4 rounded-2xl border border-border p-4">
      <EmployeeCardFace data={SAMPLE} config={defaultCardConfig("Mẫu Thẻ", "", [])} style={style} pattern={pattern} width={120} />
      <div className="grid min-w-56 flex-1 content-start gap-2">
        {template && <input type="hidden" name="id" value={template.id} />}
        {state.message && <Notice tone={state.ok ? "success" : "error"}>{state.message}</Notice>}
        <label className="grid gap-1 text-sm">Tên mẫu<input name="name" defaultValue={template?.name} maxLength={40} required className={input} /></label>
        <label className="grid gap-1 text-sm">Mô tả<input name="description" defaultValue={template?.description} maxLength={120} className={input} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-sm">Kiểu
            <select name="style" value={style} onChange={(e) => setStyle(e.target.value as CardStyle)} className={input}>
              {(Object.keys(CARD_STYLE_LABEL) as CardStyle[]).map((k) => <option key={k} value={k}>{CARD_STYLE_LABEL[k].split(" – ")[0]}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">Họa tiết
            <select name="pattern" value={pattern} onChange={(e) => setPattern(e.target.value as CardPattern)} className={input}>
              {(Object.keys(CARD_PATTERN_LABEL) as CardPattern[]).map((k) => <option key={k} value={k}>{CARD_PATTERN_LABEL[k]}</option>)}
            </select>
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={template?.active ?? true} className="size-4 accent-[var(--primary)]" />Đang sử dụng</label>
        {state.errors && Object.values(state.errors).map((m) => <p key={m} className="text-xs text-danger">{m}</p>)}
        <Button variant={template ? "secondary" : "primary"} disabled={pending}>{pending ? "Đang lưu…" : template ? "Lưu mẫu" : "Thêm mẫu"}</Button>
      </div>
    </form>
  );
}

function ProfileForm({ data, storeId, profile }: { data: StudioData; storeId: string; profile?: StatProfile }) {
  const [state, action, pending] = useActionState(saveStatProfileAction, { ok: false });
  const [removeState, removeAction, removing] = useActionState(removeStatProfileAction, { ok: false });
  const store = data.stores.find((s) => s.id === storeId)!;
  const used = new Set(data.profiles.filter((p) => p.storeId === storeId && p.positionId).map((p) => p.positionId));
  const freePositions = store.positionIds.filter((id) => !used.has(id));
  const posName = Object.fromEntries(data.positions.map((p) => [p.id, p.name]));
  const isNew = !profile;
  const [selected, setSelected] = useState<string[]>(profile?.statIds ?? []);

  if (isNew && freePositions.length === 0) return null;
  return (
    <form action={action} className="grid gap-2 rounded-xl bg-surface-2/50 p-3" key={isNew ? state.ts : undefined}>
      <input type="hidden" name="storeId" value={storeId} />
      <div className="flex flex-wrap items-center gap-2">
        {isNew ? (
          <label className="flex items-center gap-2 text-sm">Thêm bộ riêng cho vị trí
            <select name="positionId" required className="rounded-xl border border-border bg-surface px-3 py-1.5 text-sm">
              {freePositions.map((id) => <option key={id} value={id}>{posName[id]}</option>)}
            </select>
          </label>
        ) : profile.positionId ? (
          <>
            <input type="hidden" name="positionId" value={profile.positionId} />
            <Badge tone="primary">Vị trí: {posName[profile.positionId]}</Badge>
          </>
        ) : (
          <Badge tone="xp">Mặc định của cửa hàng</Badge>
        )}
        <span className="ml-auto text-xs text-muted">{selected.length}/6 chỉ số</span>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {data.stats.filter((s) => s.active).map((s) => (
          <label key={s.id} className="flex items-center gap-1.5 text-sm" title={s.label}>
            <input
              type="checkbox"
              name="statIds"
              value={s.id}
              checked={selected.includes(s.id)}
              disabled={!selected.includes(s.id) && selected.length >= 6}
              onChange={(e) => setSelected((cur) => (e.target.checked ? [...cur, s.id] : cur.filter((x) => x !== s.id)))}
              className="size-4 accent-[var(--primary)]"
            />
            <span className="font-display text-xs font-semibold tracking-wide">{s.code}</span>
          </label>
        ))}
      </div>
      {(state.message || removeState.message) && <Notice tone={(state.message ? state.ok : removeState.ok) ? "success" : "error"}>{state.message || removeState.message}</Notice>}
      {state.errors && Object.values(state.errors).map((m) => <p key={m} className="text-xs text-danger">{m}</p>)}
      <div className="flex gap-2">
        <Button variant="secondary" disabled={pending || selected.length < 3}>{pending ? "Đang lưu…" : isNew ? "Thêm bộ chỉ số" : "Lưu"}</Button>
        {profile?.positionId && (
          <Button type="submit" formAction={removeAction} variant="ghost" disabled={removing} name="id" value={profile.id}>
            <Trash2 className="size-4" aria-hidden />Bỏ bộ riêng
          </Button>
        )}
      </div>
    </form>
  );
}
