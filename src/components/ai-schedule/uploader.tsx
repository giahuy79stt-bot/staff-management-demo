"use client";
/**
 * Chụp hoặc chọn ảnh lịch rồi gửi cho AI đọc.
 * Ảnh được thu nhỏ và lưu lại thành JPG ngay trên điện thoại: gửi nhanh hơn, và mất luôn thông tin vị trí (GPS) có trong ảnh gốc.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, ImagePlus, Loader2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/states";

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

export function Uploader({ configured }: { configured: boolean }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<{ message: string; id?: string } | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => {
    if (!busy) return;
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

  async function analyze() {
    setError(null);
    setSeconds(0);
    setBusy(true);
    try {
      const form = new FormData();
      for (const [i, p] of picked.entries()) form.append("images", await prepare(p.file), `anh-${i + 1}.jpg`);
      const res = await fetch("/api/lich-ai/phan-tich", { method: "POST", body: form });
      const body = (await res.json().catch(() => null)) as { ok: boolean; message: string; id?: string } | null;
      // Có mã lần nhập thì mở trang chi tiết – kể cả khi AI lỗi, trang đó cho biết lý do.
      if (body?.id) return router.push(`/lich-tu-anh/${body.id}`);
      setError({ message: body?.message ?? "Máy chủ không phản hồi. Hãy thử lại.", id: body?.id });
    } catch (e) {
      setError({ message: e instanceof Error && e.message.startsWith("Không đọc được ảnh") ? e.message : "Mất kết nối khi gửi ảnh. Hãy kiểm tra mạng rồi thử lại." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      {!configured && (
        <Notice tone="error">Máy chủ chưa được cấu hình AI nên chưa đọc được ảnh. Người quản trị cần đặt ANTHROPIC_API_KEY (xem tài liệu hướng dẫn Lịch từ ảnh).</Notice>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button type="button" disabled={busy || picked.length >= MAX_IMAGES} onClick={() => camera.current?.click()}
          className="grid min-h-28 place-items-center gap-1 rounded-2xl border-2 border-dashed border-primary/50 bg-primary/10 p-4 text-base font-semibold text-primary transition active:scale-[0.98] disabled:opacity-50">
          <Camera className="size-8" aria-hidden />Chụp ảnh
        </button>
        <button type="button" disabled={busy || picked.length >= MAX_IMAGES} onClick={() => library.current?.click()}
          className="grid min-h-28 place-items-center gap-1 rounded-2xl border-2 border-dashed border-border bg-surface p-4 text-base font-semibold transition active:scale-[0.98] disabled:opacity-50">
          <ImagePlus className="size-8" aria-hidden />Chọn từ Ảnh
        </button>
      </div>
      {/* capture="environment": mở thẳng camera sau trên iPhone. */}
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => (add(e.target.files), (e.target.value = ""))} />
      <input ref={library} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => (add(e.target.files), (e.target.value = ""))} />

      <p className="text-sm text-muted">
        Chụp rõ cả trang, đủ sáng, không bị nghiêng. Dùng được ảnh chụp màn hình Notes, chữ viết tay hoặc bảng lịch. Tối đa {MAX_IMAGES} ảnh mỗi lần; một ảnh có thể gồm nhiều ngày và nhiều cửa hàng.
      </p>

      {picked.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Ảnh đã chọn">
          {picked.map((p, i) => (
            <li key={p.key} className="relative overflow-hidden rounded-xl border border-border bg-surface-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- ảnh xem trước trên máy, không qua máy chủ */}
              <img src={p.url} alt={`Ảnh ${i + 1}`} className="aspect-[3/4] w-full object-cover" />
              <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">Ảnh {i + 1}</span>
              <button type="button" disabled={busy} onClick={() => remove(p.key)} aria-label={`Bỏ ảnh ${i + 1}`}
                className="absolute right-1.5 top-1.5 grid size-10 place-items-center rounded-full bg-black/60 text-white">
                <X className="size-5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <Notice tone="error">
          {error.message}
          {error.id && <> <a className="underline" href={`/lich-tu-anh/${error.id}`}>Xem chi tiết</a></>}
        </Notice>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 border-t border-border bg-bg/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <Button className="min-h-14 w-full text-lg!" disabled={busy || !picked.length || !configured} onClick={analyze}>
          {busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Sparkles className="size-5" aria-hidden />}
          {busy ? `AI đang đọc ảnh… ${seconds} giây` : picked.length ? `Đọc ${picked.length} ảnh bằng AI` : "Hãy chụp hoặc chọn ảnh"}
        </Button>
        {busy && <p className="mt-2 text-center text-sm text-muted" role="status">Thường mất 20–90 giây. Đừng tắt màn hình hay rời trang.</p>}
      </div>
    </div>
  );
}
