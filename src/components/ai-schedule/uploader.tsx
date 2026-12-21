"use client";
/**
 * Nhập lịch: dán chữ, hoặc chụp / chọn ảnh rồi tự nhập hay gửi cho AI đọc.
 * Ảnh được thu nhỏ và lưu lại thành JPG ngay trên điện thoại: gửi nhanh hơn, và mất luôn thông tin vị trí (GPS) có trong ảnh gốc.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, ClipboardPaste, FileText, ImagePlus, Loader2, PenLine, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/states";
import { cn } from "@/lib/format";

const MAX_IMAGES = 6;
/** Cạnh dài tối đa sau khi thu nhỏ: đủ rõ chữ viết tay, vẫn nhẹ. */
const MAX_EDGE = 2400;

interface Picked {
  key: string;
  file: File;
  url: string;
}

async function decode(file: File): Promise<CanvasImageSource & { width: number; height: number }> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Safari cũ: dùng thẻ ảnh (cũng đọc được ảnh HEIC của iPhone).
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return Object.assign(img, { width: img.naturalWidth, height: img.naturalHeight });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/** Thu nhỏ và đổi sang JPG. Không đọc được ảnh thì gửi nguyên bản nếu là định dạng máy chủ nhận. */
async function prepare(file: File): Promise<Blob> {
  try {
    const img = await decode(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const g = canvas.getContext("2d");
    if (!g) throw new Error("canvas");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.88));
    if (blob) return blob;
  } catch {
    /* gửi ảnh gốc bên dưới */
  }
  if (["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) return file;
  throw new Error(`Không đọc được ảnh “${file.name}”. Hãy chụp màn hình rồi chọn lại.`);
}

type Tab = "chu" | "anh";
const field = "min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-base outline-none focus:border-primary";
const EXAMPLE = `Thứ 2 23/12
Chicken Talk
Khoa 10h-14h, 17h-22h
Linh (thu ngân) 10-14
Ca tối 17h-22h: Duy, Phúc
Net Talk
Ngân 14h-22h`;

/**
 * Ba cách đưa lịch vào, dùng chung một màn hình kiểm tra:
 *  - Dán chữ: chép từ Notes (hoặc chép chữ trong ảnh bằng Live Text) – miễn phí, không cần AI.
 *  - Ảnh + Tự nhập: lưu ảnh, tự gõ lịch với ảnh hiện bên cạnh – miễn phí.
 *  - Ảnh + AI: AI đọc ảnh (chỉ khi máy chủ đã cài khóa AI).
 */
export function Uploader({ configured, stores, tomorrow }: { configured: boolean; stores: { id: string; name: string }[]; tomorrow: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(configured ? "anh" : "chu");
  const [picked, setPicked] = useState<Picked[]>([]);
  const [text, setText] = useState("");
  const [date, setDate] = useState(tomorrow);
  const [storeId, setStoreId] = useState(stores.length === 1 ? stores[0].id : "");
  const [busy, setBusy] = useState<"" | "ai" | "manual" | "text">("");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<{ message: string; id?: string } | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => {
    if (busy !== "ai") return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  const add = (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    const next = [...files].filter((f) => f.type.startsWith("image/") || /\.(heic|heif|jpe?g|png|webp|gif)$/i.test(f.name));
    if (next.length < files.length) setError({ message: "Chỉ chọn được ảnh." });
    const room = MAX_IMAGES - picked.length;
    if (next.length > room) setError({ message: `Mỗi lần tối đa ${MAX_IMAGES} ảnh. Đã bỏ bớt ${next.length - room} ảnh.` });
    const items = next.slice(0, Math.max(0, room)).map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { key: `${file.name}-${file.size}-${Math.random()}`, file, url };
    });
    setPicked((p) => [...p, ...items]);
  };
  const remove = (key: string) => setPicked((p) => p.filter((x) => x.key !== key));

  async function send(mode: "ai" | "manual" | "text") {
    setError(null);
    setSeconds(0);
    setBusy(mode);
    try {
      const form = new FormData();
      form.append("mode", mode);
      if (mode === "text") {
        form.append("text", text);
        form.append("date", date);
        form.append("storeId", storeId);
      } else {
        for (const [i, p] of picked.entries()) form.append("images", await prepare(p.file), `anh-${i + 1}.jpg`);
      }
      const res = await fetch("/api/lich-ai/phan-tich", { method: "POST", body: form });
      const body = (await res.json().catch(() => null)) as { ok: boolean; message: string; id?: string } | null;
      // Có mã lần nhập thì mở trang chi tiết – kể cả khi AI lỗi, trang đó cho biết lý do.
      if (body?.id) return router.push(`/lich-tu-anh/${body.id}`);
      setError({ message: body?.message ?? "Máy chủ không phản hồi. Hãy thử lại." });
    } catch (e) {
      setError({ message: e instanceof Error && e.message.startsWith("Không đọc được ảnh") ? e.message : "Mất kết nối khi gửi. Hãy kiểm tra mạng rồi thử lại." });
    } finally {
      setBusy("");
    }
  }

  async function pasteFromClipboard() {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) setText((t) => (t.trim() ? `${t.trimEnd()}\n${clip}` : clip));
    } catch {
      setError({ message: "Trình duyệt chưa cho đọc bộ nhớ tạm. Hãy chạm giữ vào ô chữ rồi chọn Dán." });
    }
  }

  const tabButton = (key: Tab, label: string, Icon: typeof Camera) => (
    <button type="button" role="tab" aria-selected={tab === key} onClick={() => (setTab(key), setError(null))} disabled={!!busy}
      className={cn("flex min-h-12 items-center justify-center gap-2 rounded-xl text-base font-semibold transition", tab === key ? "bg-surface text-text shadow-card" : "text-muted")}>
      <Icon className="size-5" aria-hidden />{label}
    </button>
  );

  return (
    <div className="grid gap-4">
      <div role="tablist" aria-label="Cách nhập lịch" className="grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1">
        {tabButton("chu", "Dán chữ", ClipboardPaste)}
        {tabButton("anh", "Ảnh", Camera)}
      </div>

      {tab === "chu" ? (
        <div className="grid gap-3" role="tabpanel" aria-label="Dán chữ">
          <p className="text-sm text-muted">
            Mở Notes → chạm giữ → <b>Chọn tất cả</b> → <b>Sao chép</b>, rồi dán vào đây. Lịch viết tay: mở ảnh trong app <b>Ảnh</b>, chạm giữ lên chữ → <b>Chọn tất cả</b> → <b>Sao chép</b>. Không dùng AI, không tốn phí.
          </p>
          <div className="relative">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} maxLength={20000} disabled={!!busy} spellCheck={false}
              aria-label="Lịch dạng chữ" placeholder={EXAMPLE}
              className="min-h-64 w-full rounded-2xl border border-border bg-surface p-4 font-mono text-base leading-relaxed outline-none focus:border-primary" />
            {!text && (
              <button type="button" onClick={pasteFromClipboard} className="absolute bottom-3 right-3 flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-fg">
                <ClipboardPaste className="size-4" aria-hidden />Dán
              </button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-medium">
              Ngày (khi chữ không ghi ngày)
              <input type="date" className={field} value={date} onChange={(e) => setDate(e.target.value)} disabled={!!busy} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Cửa hàng (khi chữ không ghi)
              <select className={field} value={storeId} onChange={(e) => setStoreId(e.target.value)} disabled={!!busy}>
                <option value="">— Theo chữ đã dán —</option>
                {stores.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
              </select>
            </label>
          </div>
          <details className="rounded-xl bg-surface-2 p-3 text-sm">
            <summary className="cursor-pointer font-semibold">Cách viết hệ thống hiểu được</summary>
            <ul className="mt-2 grid list-disc gap-1 pl-5">
              <li>Dòng ngày: <code>23/12</code>, <code>Thứ 2 23/12</code>, <code>T4</code>, <code>CN</code></li>
              <li>Dòng cửa hàng: <code>Chicken Talk</code>, <code>CT</code>, <code>Net Talk 23/12</code></li>
              <li>Một người nhiều khung giờ: <code>Khoa 10h-14h, 17h-22h</code></li>
              <li>Kèm kỹ năng: <code>Linh (thu ngân) 10-14</code> hoặc <code>Linh - PV 10-14</code></li>
              <li>Nhiều người cùng giờ: <code>17h-22h: Duy, Phúc</code></li>
              <li>Khối giờ rồi tên ở các dòng dưới: <code>Ca sáng 10-14</code> ↵ <code>Khoa</code> ↵ <code>Linh</code></li>
            </ul>
            <p className="mt-2 text-muted">Dòng không hiểu được sẽ được liệt kê để bạn tự nhập. Hệ thống không đoán.</p>
          </details>
        </div>
      ) : (
        <div className="grid gap-4" role="tabpanel" aria-label="Ảnh">
          <div className="grid grid-cols-2 gap-3">
            <button type="button" disabled={!!busy || picked.length >= MAX_IMAGES} onClick={() => camera.current?.click()}
              className="grid min-h-28 place-items-center gap-1 rounded-2xl border-2 border-dashed border-primary/50 bg-primary/10 p-4 text-base font-semibold text-primary transition active:scale-[0.98] disabled:opacity-50">
              <Camera className="size-8" aria-hidden />Chụp ảnh
            </button>
            <button type="button" disabled={!!busy || picked.length >= MAX_IMAGES} onClick={() => library.current?.click()}
              className="grid min-h-28 place-items-center gap-1 rounded-2xl border-2 border-dashed border-border bg-surface p-4 text-base font-semibold transition active:scale-[0.98] disabled:opacity-50">
              <ImagePlus className="size-8" aria-hidden />Chọn từ Ảnh
            </button>
          </div>
          {/* capture="environment": mở thẳng camera sau trên iPhone. */}
          <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => (add(e.target.files), (e.target.value = ""))} />
          <input ref={library} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => (add(e.target.files), (e.target.value = ""))} />

          <p className="text-sm text-muted">
            Chụp rõ cả trang, đủ sáng, không bị nghiêng. Tối đa {MAX_IMAGES} ảnh mỗi lần.{" "}
            {configured
              ? "AI đọc giúp, hoặc bấm Tự nhập để tự gõ lịch với ảnh hiện bên cạnh."
              : "Ảnh hiện bên cạnh để bạn tự gõ lịch (AI chưa bật). Lịch trong Notes thì dùng thẻ Dán chữ sẽ nhanh hơn."}
          </p>

          {picked.length > 0 && (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Ảnh đã chọn">
              {picked.map((p, i) => (
                <li key={p.key} className="relative overflow-hidden rounded-xl border border-border bg-surface-2">
                  {/* eslint-disable-next-line @next/next/no-img-element -- ảnh xem trước trên máy, không qua máy chủ */}
                  <img src={p.url} alt={`Ảnh ${i + 1}`} className="aspect-[3/4] w-full object-cover" />
                  <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">Ảnh {i + 1}</span>
                  <button type="button" disabled={!!busy} onClick={() => remove(p.key)} aria-label={`Bỏ ảnh ${i + 1}`}
                    className="absolute right-1.5 top-1.5 grid size-10 place-items-center rounded-full bg-black/60 text-white">
                    <X className="size-5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {error && <Notice tone="error">{error.message}</Notice>}

      <div className="sticky bottom-0 z-10 -mx-4 grid gap-2 border-t border-border bg-bg/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        {tab === "chu" ? (
          <Button className="min-h-14 w-full text-lg!" disabled={!!busy || !text.trim()} onClick={() => send("text")}>
            {busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <FileText className="size-5" aria-hidden />}
            {busy ? "Đang đọc chữ…" : text.trim() ? "Đọc chữ và kiểm tra" : "Hãy dán lịch vào ô trên"}
          </Button>
        ) : (
          <>
            {configured && (
              <Button className="min-h-14 w-full text-lg!" disabled={!!busy || !picked.length} onClick={() => send("ai")}>
                {busy === "ai" ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Sparkles className="size-5" aria-hidden />}
                {busy === "ai" ? `AI đang đọc ảnh… ${seconds} giây` : picked.length ? `Đọc ${picked.length} ảnh bằng AI` : "Hãy chụp hoặc chọn ảnh"}
              </Button>
            )}
            <Button variant={configured ? "secondary" : "primary"} className={cn("w-full", configured ? "min-h-12" : "min-h-14 text-lg!")} disabled={!!busy || !picked.length} onClick={() => send("manual")}>
              {busy === "manual" ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <PenLine className="size-5" aria-hidden />}
              {busy === "manual" ? "Đang lưu ảnh…" : picked.length ? "Tự nhập, xem ảnh bên cạnh" : configured ? "Tự nhập (chọn ảnh trước)" : "Hãy chụp hoặc chọn ảnh"}
            </Button>
          </>
        )}
        {busy === "ai" && <p className="text-center text-sm text-muted" role="status">Thường mất 20–90 giây. Đừng tắt màn hình hay rời trang.</p>}
      </div>
    </div>
  );
}
