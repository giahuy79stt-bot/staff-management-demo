"use client";
/**
 * Kiểm tra lịch AI đọc từ ảnh, thiết kế cho điện thoại dùng một tay: ô chọn lớn, nút thao tác chính cố định ở cuối màn hình.
 * Mọi sửa đổi chỉ nằm trên máy cho tới khi bấm Lưu nháp hoặc Tạo lịch nháp; máy chủ kiểm tra lại toàn bộ trước khi ghi.
 */
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CalendarPlus, Check, CheckCircle2, ChevronDown, Clock, Eye, ImageIcon, Plus, Save, ShieldCheck, Trash2, UserPlus, X, ZoomIn, ZoomOut } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/states";
import { Toast } from "@/components/scheduling/ui";
import { cn, formatDayShort } from "@/lib/format";
import { MATCH_LABEL, REVIEW_CONFIDENCE, type DraftDay, type DraftIssue, type DraftRow, type ImportDraft } from "@/domain/ai-schedule/types";
import { checkImportAction, confirmImportAction, discardImportAction, purgeImagesAction, saveImportAction } from "@/server/actions/ai-schedule";
import type { ImportView } from "@/server/services/ai-schedule/imports";

const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);
const field = "min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-base outline-none focus:border-primary disabled:opacity-70";
type Result = { ok: boolean; message: string } | null;

export function Review({ view }: { view: ImportView }) {
  const router = useRouter();
  const { refs, images } = view;
  const imp = view.import;
  const editable = imp.status === "NEEDS_REVIEW";
  const [draft, setDraft] = useState<ImportDraft>(imp.draft);
  const [revision, setRevision] = useState(imp.revision);
  const [issues, setIssues] = useState<DraftIssue[]>(view.issues);
  const [dirty, setDirty] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const [asking, setAsking] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const [pending, start] = useTransition();

  const employees = useMemo(() => new Map(refs.employees.map((e) => [e.id, e])), [refs.employees]);
  const stores = useMemo(() => new Map(refs.stores.map((s) => [s.id, s])), [refs.stores]);
  const positions = useMemo(() => new Map(refs.positions.map((p) => [p.id, p])), [refs.positions]);

  // Kiểm tra lại trên máy chủ mỗi khi bản nháp đổi (chờ người dùng ngừng gõ).
  const first = useRef(true);
  useEffect(() => {
    if (!editable) return;
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(async () => {
      const r = await checkImportAction({ id: imp.id, revision, draft }).catch(() => null);
      if (r?.ok && r.data) setIssues(r.data);
    }, 700);
    return () => clearTimeout(t);
  }, [draft, editable, imp.id, revision]);

  // Nhắc khi rời trang mà chưa lưu.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const change = (fn: (d: ImportDraft) => ImportDraft) => {
    setDraft((d) => fn(structuredClone(d)));
    setDirty(true);
  };
  const editDay = (dayId: string, fn: (d: DraftDay) => void) => change((d) => (fn(d.days.find((x) => x.id === dayId)!), d));
  const editRow = (dayId: string, rowId: string, fn: (r: DraftRow, day: DraftDay) => void) =>
    change((d) => {
      const day = d.days.find((x) => x.id === dayId)!;
      fn(day.rows.find((x) => x.id === rowId)!, day);
      return d;
    });

  const errors = issues.filter((x) => x.level === "error");
  const general = issues.filter((x) => !x.dayId);
  const slots = draft.days.reduce((n, d) => n + d.rows.reduce((m, r) => m + r.shifts.length, 0), 0);
  const toReview = draft.days.reduce((n, d) => n + d.rows.filter((r) => r.needsReview && !r.reviewed).length, 0);

  const act = (work: () => Promise<{ ok: boolean; message: string }>, onOk?: () => void) =>
    start(async () => {
      setResult(null);
      try {
        const r = await work();
        setResult(r);
        if (r.ok) onOk?.();
      } catch {
        setResult({ ok: false, message: "Mất kết nối. Hãy kiểm tra mạng rồi thử lại." });
      }
    });
  const save = () => act(() => saveImportAction({ id: imp.id, revision, draft }), () => (setRevision((r) => r + 1), setDirty(false)));
  const confirm = () => act(() => confirmImportAction({ id: imp.id, revision, draft }), () => (setDirty(false), setAsking(false), router.refresh()));
  const check = () =>
    start(async () => {
      const r = await checkImportAction({ id: imp.id, revision, draft }).catch(() => null);
      if (!r?.ok || !r.data) return setResult({ ok: false, message: r?.message || "Không kiểm tra được. Hãy thử lại." });
      setIssues(r.data);
      const n = r.data.filter((x) => x.level === "error").length;
      setResult({ ok: !n, message: n ? `Còn ${n} lỗi cần sửa (tô đỏ bên dưới).` : "Không còn lỗi. Có thể tạo lịch nháp." });
      if (n) document.querySelector("[data-has-error]")?.scrollIntoView({ behavior: "smooth", block: "center" });
    });

  return (
    <div className={cn("grid gap-5", images.length > 0 && "lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start")}>
      {images.length > 0 && <ImagePanel images={images} onOpen={setViewer} />}

      <div className="grid min-w-0 gap-4 pb-40 lg:pb-28">
        <Summary view={view} days={draft.days.length} slots={slots} toReview={toReview} errors={errors.length} />

        {imp.status === "CONFIRMED" && (
          <Notice tone="success">
            Đã tạo lịch ở trạng thái <b>Nháp</b>, nhân viên chưa thấy. Sửa, gửi duyệt và công bố trong Lịch làm việc:
            <span className="mt-2 flex flex-wrap gap-2">
              {view.state.weeks.map((w) => (
                <Link key={`${w.storeId}${w.weekStart}`} href={`/lich-lam-viec?xem=tuan&ngay=${w.weekStart}&ch=${w.storeId}`} className="rounded-lg bg-surface px-3 py-2 font-semibold text-text underline">
                  {stores.get(w.storeId)?.name ?? "Cửa hàng"} – tuần {formatDayShort(w.weekStart)}
                </Link>
              ))}
            </span>
          </Notice>
        )}
        {imp.status === "DISCARDED" && <Notice>Lần nhập này đã bị bỏ, không tạo lịch.</Notice>}

        {general.map((x, i) => (
          <Notice key={i} tone={x.level === "error" ? "error" : "info"}>{x.message}</Notice>
        ))}

        {draft.days.map((day) => (
          <DayCard
            key={day.id}
            day={day}
            days={draft.days}
            issues={issues.filter((x) => x.dayId === day.id)}
            editable={editable && !pending}
            refs={{ employees, stores, positions, list: refs, source: imp.source }}
            onOpenImage={images.length ? (n) => setViewer(Math.max(0, images.findIndex((x) => x.position === n))) : undefined}
            editDay={(fn) => editDay(day.id, fn)}
            editRow={(rowId, fn) => editRow(day.id, rowId, fn)}
            removeDay={() => change((d) => ({ ...d, days: d.days.filter((x) => x.id !== day.id) }))}
            moveRow={(rowId, toDayId) => change((d) => {
              const from = d.days.find((x) => x.id === day.id)!;
              const row = from.rows.find((r) => r.id === rowId)!;
              from.rows = from.rows.filter((r) => r.id !== rowId);
              let to = d.days.find((x) => x.id === toDayId);
              if (!to) d.days.push((to = { id: newId(), date: from.date, dateText: "", storeId: undefined, storeText: "", image: from.image, rows: [] }));
              row.positionId = undefined;
              to.rows.push(row);
              return d;
            })}
          />
        ))}

        {editable && (
          <button type="button" disabled={pending} onClick={() => change((d) => ({ ...d, days: [...d.days, { id: newId(), date: "", dateText: "", storeId: refs.stores.length === 1 ? refs.stores[0].id : undefined, storeText: "", image: 0, rows: [] }] }))}
            className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border text-base font-semibold text-muted active:scale-[0.99]">
            <CalendarPlus className="size-5" aria-hidden />Thêm ngày mới
          </button>
        )}

        {draft.unreadable.length > 0 && (
          <Card className="p-4">
            <h3 className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle className="size-4 text-warning" aria-hidden />{imp.source === "text" ? "Dòng chưa hiểu được – hãy tự nhập nếu cần" : "Phần AI không đọc được"}</h3>
            <ul className="grid gap-2 text-sm">
              {draft.unreadable.map((u, i) => (
                <li key={i} className="rounded-xl bg-surface-2 p-3">{u.image > 0 ? `Ảnh ${u.image}, ` : ""}{u.location}: <span className="font-mono">“{u.raw_text}”</span></li>
              ))}
            </ul>
          </Card>
        )}

        <Extras view={view} draft={draft} pending={pending} act={act} />
      </div>

      {editable && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-bg/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:left-64">
          <div className="mx-auto grid max-w-3xl gap-2">
            {asking ? (
              <div className="grid gap-2 rounded-2xl bg-surface-2 p-3 text-base">
                <p>
                  Tạo <b>{slots}</b> lượt làm việc ở trạng thái <b>Nháp</b>. Nhân viên <b>chưa</b> thấy cho tới khi chủ duyệt và công bố trong Lịch làm việc.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" className="min-h-12 text-base!" onClick={() => setAsking(false)}>Khoan đã</Button>
                  <Button className="min-h-12 text-base!" disabled={pending} onClick={confirm}><Check className="size-5" aria-hidden />{pending ? "Đang tạo…" : "Tạo lịch nháp"}</Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-[auto_auto_1fr] gap-2">
                <Button variant="secondary" className="min-h-14 px-3" disabled={pending || !dirty} onClick={save} aria-label="Lưu nháp"><Save className="size-5" aria-hidden /><span className="hidden sm:inline">Lưu nháp</span></Button>
                <Button variant="secondary" className="min-h-14 px-3" disabled={pending} onClick={check} aria-label="Kiểm tra lỗi"><ShieldCheck className="size-5" aria-hidden /><span className="hidden sm:inline">Kiểm tra</span></Button>
                <Button className="min-h-14 text-base!" disabled={pending || errors.length > 0} onClick={() => setAsking(true)}>
                  <CheckCircle2 className="size-5" aria-hidden />{errors.length ? `Còn ${errors.length} lỗi cần sửa` : "Tạo lịch nháp"}
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {viewer !== null && <Viewer images={images} index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} />}
      <Toast result={result} onClose={() => setResult(null)} />
    </div>
  );
}

/* ---------------- Tóm tắt ---------------- */

function Summary({ view, days, slots, toReview, errors }: { view: ImportView; days: number; slots: number; toReview: number; errors: number }) {
  const imp = view.import;
  return (
    <Card className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={imp.status === "CONFIRMED" ? "xp" : imp.status === "NEEDS_REVIEW" ? "warning" : imp.status === "FAILED" ? "danger" : "neutral"}>
          {{ ANALYZING: "Đang phân tích", FAILED: "Phân tích lỗi", NEEDS_REVIEW: "Chờ kiểm tra", CONFIRMED: "Đã tạo lịch nháp", DISCARDED: "Đã bỏ" }[imp.status]}
        </Badge>
        <Badge>{SOURCE_LABEL[imp.source]}</Badge>
        {view.state.label && <Badge tone={view.state.label === "Đã công bố" ? "xp" : "primary"}>Lịch: {view.state.label}</Badge>}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <div><dt className="text-muted">Số ngày</dt><dd className="text-lg font-bold">{days}</dd></div>
        <div><dt className="text-muted">Khung giờ</dt><dd className="text-lg font-bold">{slots}</dd></div>
        <div><dt className="text-muted">Cần xác nhận</dt><dd className={cn("text-lg font-bold", toReview > 0 && "text-warning")}>{toReview}</dd></div>
        <div><dt className="text-muted">Lỗi</dt><dd className={cn("text-lg font-bold", errors > 0 && "text-danger")}>{errors}</dd></div>
      </dl>
      <p className="text-xs text-muted">
        Tải lên bởi {imp.createdByName || "—"} lúc {new Date(imp.createdAt).toLocaleString("vi-VN")}
        {imp.source === "ai" && imp.durationMs ? ` · AI đọc trong ${Math.round(imp.durationMs / 1000)} giây` : ""}
        {imp.confirmedAt ? ` · Duyệt bởi ${imp.confirmedByName} lúc ${new Date(imp.confirmedAt).toLocaleString("vi-VN")}` : ""}
      </p>
    </Card>
  );
}

/* ---------------- Một ngày ở một cửa hàng ---------------- */

interface Refs {
  employees: Map<string, ImportView["refs"]["employees"][number]>;
  stores: Map<string, ImportView["refs"]["stores"][number]>;
  positions: Map<string, ImportView["refs"]["positions"][number]>;
  list: ImportView["refs"];
  /** Nguồn: AI đọc ảnh, dán chữ hay tự nhập – để hiển thị đúng nhãn. */
  source: ImportView["import"]["source"];
}

const SOURCE_LABEL = { ai: "AI đọc ảnh", text: "Dán chữ", manual: "Tự nhập" } as const;

function DayCard({ day, days, issues, editable, refs, onOpenImage, editDay, editRow, removeDay, moveRow }: {
  day: DraftDay; days: DraftDay[]; issues: DraftIssue[]; editable: boolean; refs: Refs; onOpenImage?: (image: number) => void;
  editDay: (fn: (d: DraftDay) => void) => void; editRow: (rowId: string, fn: (r: DraftRow, d: DraftDay) => void) => void; removeDay: () => void; moveRow: (rowId: string, toDayId: string) => void;
}) {
  const store = day.storeId ? refs.stores.get(day.storeId) : undefined;
  const own = issues.filter((x) => !x.rowId);
  return (
    <Card className="overflow-hidden" data-has-error={own.some((x) => x.level === "error") || undefined}>
      <div className="grid gap-3 border-b border-border p-4" style={store ? { borderTop: `4px solid ${store.color}` } : undefined}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold">{day.date ? formatDayShort(day.date) : "Chưa có ngày"}{store ? ` · ${store.name}` : ""}</h2>
          <div className="flex items-center gap-1">
            {day.image > 0 && onOpenImage && (
              <button type="button" onClick={() => onOpenImage(day.image)} className="flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-primary hover:bg-surface-2"><ImageIcon className="size-4" aria-hidden />Ảnh {day.image}</button>
            )}
            {editable && <button type="button" onClick={removeDay} aria-label="Xóa ngày này" className="grid size-11 place-items-center rounded-xl text-danger hover:bg-danger/10"><Trash2 className="size-5" aria-hidden /></button>}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-medium">
            Ngày làm việc{day.dateText && <span className="font-normal text-muted">Ảnh ghi: “{day.dateText}”</span>}
            <input type="date" className={field} value={day.date} disabled={!editable} onChange={(e) => editDay((d) => void (d.date = e.target.value))} />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Cửa hàng{day.storeText && <span className="font-normal text-muted">Ảnh ghi: “{day.storeText}”</span>}
            <select className={field} value={day.storeId ?? ""} disabled={!editable}
              onChange={(e) => editDay((d) => {
                d.storeId = e.target.value || undefined;
                // Vị trí phải thuộc cửa hàng mới.
                const allowed = refs.stores.get(d.storeId ?? "")?.positionIds ?? [];
                for (const r of d.rows) if (r.positionId && !allowed.includes(r.positionId)) r.positionId = undefined;
              })}>
              <option value="">— Chọn cửa hàng —</option>
              {refs.list.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        </div>
        <IssueList issues={own} />
      </div>

      <ul className="divide-y divide-border">
        {day.rows.map((row) => (
          <RowEditor key={row.id} row={row} day={day} days={days} issues={issues.filter((x) => x.rowId === row.id)} editable={editable} refs={refs}
            edit={(fn) => editRow(row.id, fn)} move={(to) => moveRow(row.id, to)} />
        ))}
      </ul>
      {editable && (
        <div className="p-3">
          <button type="button" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-surface-2 text-base font-semibold"
            onClick={() => editDay((d) => void d.rows.push({ id: newId(), nameText: "", match: "manual", candidateIds: [], skillText: "", shifts: [{ id: newId(), start: "", end: "", raw: "" }], confidence: 1, needsReview: false, reviewed: false, notes: [], rawText: "", location: "" }))}>
            <UserPlus className="size-5" aria-hidden />Thêm người
          </button>
        </div>
      )}
    </Card>
  );
}

/* ---------------- Một người ---------------- */

function RowEditor({ row, day, days, issues, editable, refs, edit, move }: {
  row: DraftRow; day: DraftDay; days: DraftDay[]; issues: DraftIssue[]; editable: boolean; refs: Refs;
  edit: (fn: (r: DraftRow, d: DraftDay) => void) => void; move: (toDayId: string) => void;
}) {
  const [open, setOpen] = useState(row.needsReview);
  const store = day.storeId ? refs.stores.get(day.storeId) : undefined;
  const hasError = issues.some((x) => x.level === "error");
  const employee = row.employeeId ? refs.employees.get(row.employeeId) : undefined;
  const suggested = row.candidateIds.flatMap((id) => refs.employees.get(id) ?? []);
  const here = refs.list.employees.filter((e) => !row.candidateIds.includes(e.id) && (!day.storeId || e.storeIds.includes(day.storeId)));
  const others = refs.list.employees.filter((e) => !row.candidateIds.includes(e.id) && !here.includes(e));
  const storePositions = (store?.positionIds ?? []).flatMap((id) => refs.positions.get(id) ?? []);
  const low = row.confidence < REVIEW_CONFIDENCE;

  return (
    <li className={cn("grid gap-3 p-4", hasError && "bg-danger/5")} data-has-error={hasError || undefined}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">{employee?.name ?? (row.nameText || "Người mới thêm")}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {row.nameText && <Badge>Ảnh ghi: {row.nameText}</Badge>}
            <Badge tone={["fuzzy", "ambiguous", "none"].includes(row.match) ? "warning" : "xp"}>{MATCH_LABEL[row.match]}</Badge>
            {row.nameText && refs.source === "ai" && <Badge tone={low ? "danger" : "neutral"}>AI chắc {Math.round(row.confidence * 100)}%</Badge>}
            {row.needsReview && (row.reviewed ? <Badge tone="xp"><Check className="size-3" aria-hidden />Đã kiểm tra</Badge> : <Badge tone="warning"><AlertTriangle className="size-3" aria-hidden />Cần xác nhận</Badge>)}
          </div>
        </div>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? "Thu gọn" : "Xem chi tiết"} className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-surface-2">
          <ChevronDown className={cn("size-5 transition", open && "rotate-180")} aria-hidden />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium">
          Nhân viên
          <select className={field} value={row.employeeId ?? ""} disabled={!editable}
            onChange={(e) => edit((r) => {
              r.employeeId = e.target.value || undefined;
              r.match = "manual";
              const own = (store?.positionIds ?? []).filter((p) => refs.employees.get(r.employeeId ?? "")?.positionIds.includes(p));
              if (!r.positionId && own.length === 1) r.positionId = own[0];
            })}>
            <option value="">— Chọn nhân viên —</option>
            {suggested.length > 0 && <optgroup label="Gợi ý theo tên trên ảnh">{suggested.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.code})</option>)}</optgroup>}
            {here.length > 0 && <optgroup label={store ? `Làm được ở ${store.name}` : "Nhân viên"}>{here.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.code}){e.working ? "" : " – đang nghỉ"}</option>)}</optgroup>}
            {others.length > 0 && <optgroup label="Cửa hàng khác">{others.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.code})</option>)}</optgroup>}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Kỹ năng / vị trí{row.skillText && <span className="font-normal text-muted">Ảnh ghi: “{row.skillText}”</span>}
          <select className={field} value={row.positionId ?? ""} disabled={!editable || !store} onChange={(e) => edit((r) => void (r.positionId = e.target.value || undefined))}>
            <option value="">{store ? "— Chọn vị trí —" : "Chọn cửa hàng trước"}</option>
            {storePositions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      </div>

      <div className="grid gap-2">
        <p className="flex items-center gap-1.5 text-sm font-medium"><Clock className="size-4" aria-hidden />Khung giờ{row.shifts.length > 1 ? ` (${row.shifts.length} khung, giờ nghỉ ở giữa không tính)` : ""}</p>
        {row.shifts.map((s, i) => {
          const bad = issues.some((x) => x.shiftId === s.id && x.level === "error");
          return (
            <div key={s.id} className={cn("grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2 rounded-xl", bad && "ring-2 ring-danger")}>
              <input type="time" aria-label={`Giờ bắt đầu khung ${i + 1}`} className={field} value={s.start} disabled={!editable} onChange={(e) => edit((r) => void (r.shifts[i].start = e.target.value))} />
              <span className="text-muted">–</span>
              <input type="time" aria-label={`Giờ kết thúc khung ${i + 1}`} className={field} value={s.end} disabled={!editable} onChange={(e) => edit((r) => void (r.shifts[i].end = e.target.value))} />
              {editable ? (
                <button type="button" aria-label={`Xóa khung ${i + 1}`} onClick={() => edit((r) => void r.shifts.splice(i, 1))} className="grid size-12 place-items-center rounded-xl text-danger hover:bg-danger/10"><X className="size-5" aria-hidden /></button>
              ) : <span />}
              {s.raw && <p className="col-span-4 -mt-1 px-1 text-xs text-muted">Ảnh ghi: “{s.raw}”</p>}
            </div>
          );
        })}
        {editable && row.shifts.length < 6 && (
          <button type="button" onClick={() => edit((r) => void r.shifts.push({ id: newId(), start: "", end: "", raw: "" }))} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-dashed border-border text-sm font-semibold">
            <Plus className="size-4" aria-hidden />Thêm khung giờ
          </button>
        )}
      </div>

      <IssueList issues={issues} />

      {open && (
        <div className="grid gap-2 rounded-xl bg-surface-2 p-3 text-sm">
          {row.notes.length > 0 && <ul className="grid list-disc gap-1 pl-5 text-warning">{row.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
          {row.rawText && <p>Nguyên văn trên ảnh: <span className="font-mono">“{row.rawText}”</span></p>}
          {row.location && <p className="text-muted">Vị trí trên ảnh: {row.location}</p>}
          {editable && (
            <div className="flex flex-wrap gap-2 pt-1">
              <label className="flex min-h-11 flex-1 items-center gap-2">
                <span className="shrink-0">Chuyển sang</span>
                <select className={cn(field, "min-h-11")} value="" onChange={(e) => e.target.value && move(e.target.value)}>
                  <option value="">— Ngày / cửa hàng khác —</option>
                  {days.filter((d) => d.id !== day.id).map((d) => <option key={d.id} value={d.id}>{d.date ? formatDayShort(d.date) : "Chưa có ngày"} · {refs.stores.get(d.storeId ?? "")?.name ?? "chưa chọn cửa hàng"}</option>)}
                  <option value="new">Cửa hàng khác, cùng ngày (thêm nhóm mới)</option>
                </select>
              </label>
              <button type="button" onClick={() => edit((r, d) => void d.rows.splice(d.rows.indexOf(r), 1))} className="flex min-h-11 items-center gap-1 rounded-xl px-3 font-semibold text-danger hover:bg-danger/10"><Trash2 className="size-4" aria-hidden />Xóa dòng</button>
            </div>
          )}
        </div>
      )}

      {row.needsReview && editable && (
        <label className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 px-4 text-base font-semibold", row.reviewed ? "border-xp bg-xp/10 text-xp" : "border-warning bg-warning/10")}>
          <input type="checkbox" className="size-6 accent-current" checked={row.reviewed} onChange={(e) => edit((r) => void (r.reviewed = e.target.checked))} />
          Tôi đã kiểm tra dòng này
        </label>
      )}
    </li>
  );
}

function IssueList({ issues }: { issues: DraftIssue[] }) {
  if (!issues.length) return null;
  return (
    <ul className="grid gap-1.5 text-sm" aria-live="polite">
      {issues.map((x, i) => (
        <li key={i} className={cn("flex gap-2 rounded-lg px-3 py-2", x.level === "error" ? "bg-danger/10 text-danger" : "bg-warning/10 text-warning")}>
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />{x.message}
        </li>
      ))}
    </ul>
  );
}

/* ---------------- Ảnh gốc ---------------- */

type Img = ImportView["images"][number];

function ImagePanel({ images, onOpen }: { images: Img[]; onOpen: (i: number) => void }) {
  return (
    <aside className="grid gap-3 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
      <div className="flex gap-3 overflow-x-auto pb-1 lg:grid lg:overflow-visible">
        {images.map((img, i) => (
          <button key={img.id} type="button" onClick={() => onOpen(i)} className="relative w-36 shrink-0 overflow-hidden rounded-xl border border-border bg-surface-2 text-left lg:w-full">
            {img.purgedAt ? (
              <span className="grid aspect-[3/4] place-items-center p-3 text-center text-xs text-muted lg:aspect-auto lg:py-8">Ảnh {img.position} đã được xóa theo chính sách lưu trữ</span>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- ảnh riêng tư, cần cookie đăng nhập
              <img src={`/api/lich-ai/anh/${img.id}`} alt={`Ảnh gốc ${img.position}`} className="aspect-[3/4] w-full object-cover object-top lg:aspect-auto lg:object-contain" loading="lazy" />
            )}
            <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white"><Eye className="size-3" aria-hidden />Ảnh {img.position}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-muted lg:hidden">Chạm vào ảnh để phóng to và đối chiếu.</p>
    </aside>
  );
}

function Viewer({ images, index, onIndex, onClose }: { images: Img[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const [zoom, setZoom] = useState(1);
  const img = images[index];
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  if (!img) return null;
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-modal="true" aria-label={`Ảnh gốc ${img.position}`}>
      <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-white">
        <span className="font-semibold">Ảnh {img.position}/{images.length}</span>
        <div className="flex gap-1">
          <button type="button" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} aria-label="Thu nhỏ" className="grid size-12 place-items-center rounded-xl hover:bg-white/10"><ZoomOut className="size-6" aria-hidden /></button>
          <button type="button" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} aria-label="Phóng to" className="grid size-12 place-items-center rounded-xl hover:bg-white/10"><ZoomIn className="size-6" aria-hidden /></button>
          <button type="button" onClick={onClose} aria-label="Đóng" className="grid size-12 place-items-center rounded-xl hover:bg-white/10"><X className="size-6" aria-hidden /></button>
        </div>
      </div>
      <div className="flex-1 overflow-auto">
        {img.purgedAt ? (
          <p className="p-6 text-center text-white">Ảnh này đã được xóa theo chính sách lưu trữ.</p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- ảnh riêng tư, cần cookie đăng nhập
          <img src={`/api/lich-ai/anh/${img.id}`} alt={`Ảnh gốc ${img.position}`} style={{ width: `${zoom * 100}%`, maxWidth: "none" }} className="mx-auto block" />
        )}
      </div>
      {images.length > 1 && (
        <div className="grid grid-cols-2 gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button variant="secondary" className="min-h-12" disabled={index === 0} onClick={() => (onIndex(index - 1), setZoom(1))}>Ảnh trước</Button>
          <Button variant="secondary" className="min-h-12" disabled={index === images.length - 1} onClick={() => (onIndex(index + 1), setZoom(1))}>Ảnh sau</Button>
        </div>
      )}
    </div>
  );
}

/* ---------------- Lịch sử, dữ liệu gốc, xóa ảnh ---------------- */

function Extras({ view, draft, pending, act }: { view: ImportView; draft: ImportDraft; pending: boolean; act: (w: () => Promise<{ ok: boolean; message: string }>, ok?: () => void) => void }) {
  const router = useRouter();
  const imp = view.import;
  const hasImages = view.images.some((x) => !x.purgedAt);
  return (
    <Card className="grid gap-3 p-4 text-sm">
      <details>
        <summary className="cursor-pointer py-2 font-semibold">Lịch sử thao tác ({view.history.length})</summary>
        <ol className="mt-2 grid gap-2">
          {view.history.map((h) => (
            <li key={h.id} className="rounded-xl bg-surface-2 p-3">
              <p className="font-medium">{h.summary}</p>
              <p className="text-xs text-muted">{h.by || "Hệ thống"} · {new Date(h.at).toLocaleString("vi-VN")}</p>
            </li>
          ))}
        </ol>
      </details>
      {view.aiResult?.text && (
        <details>
          <summary className="cursor-pointer py-2 font-semibold">Chữ đã dán (nguyên văn)</summary>
          <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-xl bg-surface-2 p-3 text-sm">{view.aiResult.text}</pre>
        </details>
      )}
      {view.aiResult && (
        <details>
          <summary className="cursor-pointer py-2 font-semibold">{imp.source === "ai" ? "Kết quả gốc của AI (JSON)" : "Kết quả đọc chữ (JSON)"}</summary>
          <pre className="mt-2 max-h-96 overflow-auto rounded-xl bg-surface-2 p-3 text-xs">{JSON.stringify({ ...view.aiResult, text: undefined }, null, 2)}</pre>
        </details>
      )}
      {view.images.length > 0 && (
        <p className="text-xs text-muted">
          Ảnh gốc {hasImages ? `được giữ tới ${new Date(imp.imagesExpireAt).toLocaleDateString("vi-VN")} rồi tự xóa` : "đã được xóa"}. Kết quả và lịch sử vẫn được giữ.
        </p>
      )}
      {draft.days.length === 0 && <p className="text-xs text-muted">Bản nháp đang trống.</p>}
      <div className="flex flex-wrap gap-2">
        {hasImages && imp.status !== "ANALYZING" && (
          <Button variant="secondary" disabled={pending} onClick={() => window.confirm("Xóa ảnh gốc ngay? Không khôi phục được.") && act(() => purgeImagesAction({ id: imp.id }), () => router.refresh())}>
            <Trash2 className="size-4" aria-hidden />Xóa ảnh gốc ngay
          </Button>
        )}
        {(imp.status === "NEEDS_REVIEW" || imp.status === "FAILED") && (
          <Button variant="danger" disabled={pending} onClick={() => window.confirm("Bỏ lần nhập này? Không có lịch nào được tạo.") && act(() => discardImportAction({ id: imp.id }), () => router.refresh())}>
            Bỏ lần nhập này
          </Button>
        )}
      </div>
    </Card>
  );
}
