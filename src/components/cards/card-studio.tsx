"use client";
import { useActionState, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, RotateCcw, Save, Trash2, History } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge, StoreTag } from "@/components/ui/badge";
import { EmptyState, Notice } from "@/components/ui/states";
import { EmployeeCardFace } from "./employee-card";
import { CardTilt } from "./card-tilt";
import { ExportPngButton } from "./export-png-button";
import { RankPanel } from "./rank-panel";
import { StudioManage } from "./studio-manage";
import { BADGE_BY_ID, CARD_PATTERN_LABEL, CARD_STYLE_LABEL, COLOR_THEME_LABEL, MAX_CARD_BADGES } from "@/domain/cards";
import { RANK_META } from "@/domain/ranking";
import { MAX_CARD_AVATAR_CHARS } from "@/domain/schemas";
import { saveCardAction } from "@/server/actions/cards";
import { cn, formatDate } from "@/lib/format";
import type { CardColorTheme, CardConfig } from "@/domain/types";
import type { getStudioData } from "@/server/services/cards";

export type StudioData = Awaited<ReturnType<typeof getStudioData>>;
type Tab = "design" | "rank" | "manage";

export function CardStudio({ data, initialTab }: { data: StudioData; initialTab: Tab }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(initialTab === "manage" && !data.canManage ? "design" : initialTab);
  const storeById = Object.fromEntries(data.stores.map((s) => [s.id, s]));
  const tabs: [Tab, string, number?][] = [
    ["design", "Thiết kế thẻ"],
    ["rank", "Xếp hạng", data.toReview.length],
    ...(data.canManage ? ([["manage", "Mẫu thẻ & bộ chỉ số"]] as [Tab, string][]) : []),
  ];

  function pick(id: string) {
    const params = new URLSearchParams();
    if (id) params.set("nv", id);
    if (tab !== "design") params.set("tab", tab);
    router.push(`/card-studio${params.size ? `?${params}` : ""}`);
  }

  return (
    <div className="grid gap-4">
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="flex rounded-xl border border-border p-1" role="tablist" aria-label="Chức năng">
          {tabs.map(([k, label, count]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium", tab === k ? "bg-primary text-primary-fg" : "text-muted hover:text-text")}>
              {label}
              {!!count && <span className="rounded-full bg-gold px-1.5 text-[11px] font-bold text-black">{count}</span>}
            </button>
          ))}
        </div>
        {tab !== "manage" && (
          <label className="flex min-w-64 flex-1 items-center gap-2 text-sm sm:flex-none">
            <span className="shrink-0 text-muted">Nhân viên</span>
            <select value={data.selected?.employeeId ?? ""} onChange={(e) => pick(e.target.value)} className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm sm:w-72">
              <option value="">— Chọn nhân viên —</option>
              {data.stores.map((s) => {
                const list = data.employees.filter((e) => e.storeId === s.id);
                return list.length ? (
                  <optgroup key={s.id} label={s.name}>
                    {list.map((e) => <option key={e.id} value={e.id}>{e.fullName} · {e.code}</option>)}
                  </optgroup>
                ) : null;
              })}
            </select>
          </label>
        )}
        {data.selected && tab !== "manage" && <StoreTag name={storeById[data.selected.storeId]?.name ?? ""} color={storeById[data.selected.storeId]?.color ?? "#888"} />}
      </Card>

      {tab === "manage" && data.canManage && <StudioManage data={data} />}
      {tab === "rank" && <RankPanel data={data} />}
      {tab === "design" &&
        (data.selected ? (
          <Designer key={data.selected.employeeId} data={data} />
        ) : (
          <Card>
            <EmptyState
              title={data.employees.length ? "Chọn một nhân viên để bắt đầu thiết kế thẻ" : "Chưa có nhân viên trong phạm vi của bạn"}
              description={data.employees.length ? "Danh sách gồm nhân viên thuộc cửa hàng bạn được giao." : "Liên hệ chủ doanh nghiệp để được giao cửa hàng."}
            />
          </Card>
        ))}
    </div>
  );
}

/* ---------------- Thiết kế thẻ ---------------- */

/** So sánh cấu hình không phụ thuộc thứ tự khóa; bỏ qua khoảng trắng thừa mà máy chủ tự cắt. */
function sameConfig(a: CardConfig, b: CardConfig) {
  const norm = (c: CardConfig) =>
    JSON.stringify(
      Object.entries({ ...c, avatarDataUrl: c.avatarDataUrl || "", displayName: c.displayName.trim(), tagline: c.tagline.trim() }).sort(([x], [y]) => x.localeCompare(y)),
    );
  return norm(a) === norm(b);
}

/** Thu nhỏ và cắt vuông ảnh ngay trên trình duyệt (tối đa 640px, JPEG) để thẻ nhẹ mà vẫn nét. */
async function resizeImage(file: File, size = 640): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("bad image"));
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(size, side);
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    for (const q of [0.88, 0.8, 0.7, 0.6]) {
      const out = canvas.toDataURL("image/jpeg", q);
      if (out.length <= MAX_CARD_AVATAR_CHARS) return out;
    }
    throw new Error("too large");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Designer({ data }: { data: StudioData }) {
  const card = data.selected!;
  const [draft, setDraft] = useState<CardConfig>(card.config);
  const [note, setNote] = useState("");
  const [avatarError, setAvatarError] = useState("");
  const [state, action, pending] = useActionState(saveCardAction, { ok: false });
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof CardConfig>(k: K, v: CardConfig[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const templates = data.templates.filter((t) => t.active || t.id === card.config.templateId);
  const tpl = data.templates.find((t) => t.id === draft.templateId);
  const dirty = useMemo(() => sameConfig(draft, card.config) === false, [draft, card.config]);
  const nameError = draft.displayName.trim().length < 2 ? "Tên trên thẻ cần ít nhất 2 ký tự." : draft.displayName.length > 24 ? "Tối đa 24 ký tự." : "";
  const input = "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm";

  async function onFile(file?: File) {
    setAvatarError("");
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return setAvatarError("Chỉ nhận ảnh PNG, JPG hoặc WEBP.");
    if (file.size > 10 * 1024 * 1024) return setAvatarError("Ảnh quá lớn (tối đa 10MB).");
    try {
      set("avatarDataUrl", await resizeImage(file));
    } catch {
      setAvatarError("Không đọc được ảnh này, vui lòng chọn ảnh khác.");
    }
  }

  function toggleBadge(id: string) {
    setDraft((d) => {
      if (d.badgeIds.includes(id)) return { ...d, badgeIds: d.badgeIds.filter((b) => b !== id) };
      if (d.badgeIds.length >= MAX_CARD_BADGES) return d;
      return { ...d, badgeIds: [...d.badgeIds, id] };
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
      {/* BÊN TRÁI: cấu hình */}
      <form action={action} className="order-2 grid content-start gap-4 lg:order-1">
        <input type="hidden" name="employeeId" value={card.employeeId} />
        <input type="hidden" name="config" value={JSON.stringify(draft)} />

        <Card>
          <CardHeader title="Ảnh đại diện trên thẻ" subtitle="Ảnh được cắt vuông và nén ngay trên máy bạn. Không thay ảnh hồ sơ gốc." />
          <div className="flex flex-wrap items-center gap-3 p-5">
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" id="card-avatar" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
            <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}><ImagePlus className="size-4" aria-hidden />Tải ảnh lên</Button>
            {draft.avatarDataUrl && <Button type="button" variant="ghost" onClick={() => set("avatarDataUrl", undefined)}><Trash2 className="size-4" aria-hidden />Dùng ảnh hồ sơ</Button>}
            <span className="text-xs text-muted">{draft.avatarDataUrl ? "Đang dùng ảnh riêng cho thẻ" : card.profileAvatarDataUrl ? "Đang dùng ảnh hồ sơ" : "Chưa có ảnh – thẻ hiển thị chữ viết tắt"}</span>
            {avatarError && <p role="alert" className="w-full text-xs text-danger">{avatarError}</p>}
          </div>
        </Card>

        <Card>
          <CardHeader title="Mẫu thẻ" />
          <div className="grid gap-3 p-5 sm:grid-cols-3">
            {templates.map((t) => (
              <label key={t.id} className={cn("cursor-pointer rounded-xl border p-3 text-sm transition", draft.templateId === t.id ? "border-primary bg-primary/10 ring-2 ring-primary/40" : "border-border hover:bg-surface-2")}>
                <input type="radio" name="tpl" value={t.id} checked={draft.templateId === t.id} onChange={() => set("templateId", t.id)} className="sr-only" />
                <span className="block font-semibold">{t.name}</span>
                <span className="block text-xs text-muted">{CARD_STYLE_LABEL[t.style].split(" – ")[0]} · {CARD_PATTERN_LABEL[t.pattern]}</span>
                {!t.active && <Badge tone="warning" className="mt-1">Đã ngừng dùng</Badge>}
              </label>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Màu thẻ" subtitle="Mặc định theo hạng tổng thể. Chọn màu khác không làm thay đổi hạng." />
          <div className="flex flex-wrap gap-2 p-5" role="radiogroup" aria-label="Màu thẻ">
            {(Object.keys(COLOR_THEME_LABEL) as CardColorTheme[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={draft.colorTheme === k}
                onClick={() => set("colorTheme", k)}
                title={COLOR_THEME_LABEL[k]}
                className={cn("flex items-center gap-2 rounded-xl border px-3 py-2 text-sm", draft.colorTheme === k ? "border-primary ring-2 ring-primary/40" : "border-border hover:bg-surface-2")}
              >
                <span className="size-4 rounded-full" style={{ background: k === "AUTO" ? "conic-gradient(#9AA3B2,#3BA7FF,#E8B530,#A06BFF,#FFC93C,#9AA3B2)" : RANK_META[k].color }} aria-hidden />
                {k === "AUTO" ? "Tự động" : `${k} · ${RANK_META[k].tier}`}
              </button>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Nội dung hiển thị" subtitle="Thẻ không bao giờ hiển thị SĐT, địa chỉ, ngày sinh, lương hay hợp đồng." />
          <div className="grid gap-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">Tên trên thẻ
                <input value={draft.displayName} onChange={(e) => set("displayName", e.target.value)} maxLength={24} className={input} aria-invalid={!!nameError} />
                {nameError && <span className="text-xs text-danger">{nameError}</span>}
              </label>
              <label className="grid gap-1 text-sm">Khẩu hiệu (không bắt buộc)
                <input value={draft.tagline} onChange={(e) => set("tagline", e.target.value)} maxLength={40} placeholder="Tối đa 40 ký tự" className={input} />
              </label>
            </div>
            <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
              <legend className="mb-2 text-sm">Hiện trên thẻ</legend>
              {([["showStore", "Cửa hàng"], ["showJobTitle", "Chức vụ"], ["showXp", "XP"], ["showLevel", "Level"], ["showBadges", "Huy hiệu"]] as [keyof CardConfig, string][]).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2">
                  <input type="checkbox" checked={!!draft[k]} onChange={(e) => set(k, e.target.checked as never)} className="size-4 accent-[var(--primary)]" />
                  {label}
                </label>
              ))}
            </fieldset>
            <p className="text-xs text-muted">Hạng tổng thể và hạng từng chỉ số lấy từ đánh giá đã duyệt – không chỉnh được ở đây (xem tab Xếp hạng).</p>
          </div>
        </Card>

        <Card>
          <CardHeader title="Huy hiệu" subtitle={`Chọn tối đa ${MAX_CARD_BADGES} huy hiệu nhân viên đã đạt`} action={<Badge>{draft.badgeIds.length}/{MAX_CARD_BADGES}</Badge>} />
          {card.earnedBadgeIds.length === 0 ? <EmptyState title="Nhân viên chưa có huy hiệu" /> : (
            <div className="flex flex-wrap gap-2 p-5">
              {card.earnedBadgeIds.map((b) => {
                const on = draft.badgeIds.includes(b);
                const full = !on && draft.badgeIds.length >= MAX_CARD_BADGES;
                return (
                  <button key={b} type="button" disabled={full || !draft.showBadges} onClick={() => toggleBadge(b)} aria-pressed={on}
                    className={cn("rounded-full border px-3 py-1.5 text-sm transition disabled:opacity-40", on ? "border-gold bg-gold/15 font-semibold text-gold" : "border-border hover:bg-surface-2")}
                    title={BADGE_BY_ID[b]?.description}>
                    {BADGE_BY_ID[b]?.name}
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="grid gap-3 p-5">
          {state.message && <Notice tone={state.ok ? "success" : "error"}>{state.message}</Notice>}
          {state.errors && Object.values(state.errors).map((m) => <p key={m} className="text-xs text-danger">{m}</p>)}
          <label className="grid gap-1 text-sm">Ghi chú phiên bản
            <input name="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="VD: Đổi ảnh mới, thêm huy hiệu" className={input} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button disabled={pending || !!nameError}><Save className="size-4" aria-hidden />{pending ? "Đang lưu…" : "Lưu thẻ vào hồ sơ"}</Button>
            <Button type="button" variant="ghost" disabled={!dirty} onClick={() => setDraft(card.config)}><RotateCcw className="size-4" aria-hidden />Hoàn tác</Button>
            {dirty && <span className="self-center text-xs text-warning">Có thay đổi chưa lưu</span>}
          </div>
        </Card>

        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><History className="size-4" aria-hidden />Lịch sử phiên bản</span>} subtitle="Bấm “Mở lại” để nạp phiên bản cũ vào bản nháp, rồi lưu để dùng lại" />
          {data.versions.length === 0 ? <EmptyState title="Chưa có phiên bản" description="Lưu thẻ lần đầu để tạo phiên bản 1." /> : (
            <ul className="divide-y divide-border">
              {data.versions.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <Badge tone={v.version === card.savedVersion ? "xp" : "primary"}>v{v.version}{v.version === card.savedVersion && " · đang dùng"}</Badge>
                  <span className="min-w-40 flex-1">{v.note}<span className="block text-xs text-muted">{v.savedByName} · {formatDate(v.savedAt)}</span></span>
                  <Button type="button" variant="ghost" onClick={() => setDraft({ ...v.config, badgeIds: v.config.badgeIds.filter((b) => card.earnedBadgeIds.includes(b)) })}>Mở lại</Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </form>

      {/* BÊN PHẢI: xem trước trực tiếp */}
      <div className="order-1 lg:order-2">
        <div className="grid justify-items-center gap-4 lg:sticky lg:top-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Xem trước trực tiếp</p>
          <CardTilt>
            <EmployeeCardFace id="studio-preview" data={card} config={draft} style={tpl?.style} pattern={tpl?.pattern} width={340} />
          </CardTilt>
          <ExportPngButton targetId="studio-preview" fileName={`the-${card.code}${dirty ? "-ban-nhap" : ""}`} label="Xuất PNG (1080 × 1620)" />
        </div>
      </div>
    </div>
  );
}
