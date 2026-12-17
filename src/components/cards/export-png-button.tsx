"use client";
import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Xuất thẻ thành ảnh PNG chất lượng cao (mặc định rộng 1080px).
 * Chụp đúng phần tử thẻ trên trang bằng html-to-image (chạy hoàn toàn trên trình duyệt).
 */
export function ExportPngButton({
  targetId,
  fileName,
  outputWidth = 1080,
  variant = "secondary",
  label = "Xuất PNG",
}: {
  targetId: string;
  fileName: string;
  outputWidth?: number;
  variant?: "primary" | "secondary";
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function exportPng() {
    const node = document.getElementById(targetId);
    if (!node) return setError("Không tìm thấy thẻ để xuất.");
    setBusy(true);
    setError("");
    try {
      const { toPng } = await import("html-to-image");
      await document.fonts.ready;
      const width = node.getBoundingClientRect().width || node.offsetWidth;
      const pixelRatio = Math.max(2, outputWidth / width);
      const options = { pixelRatio, cacheBust: true, backgroundColor: undefined, style: { transform: "none", margin: "0", filter: "none" } };
      // Lần chụp đầu để trình duyệt nạp font/ảnh, lần hai cho kết quả ổn định.
      await toPng(node, options);
      const dataUrl = await toPng(node, options);
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${fileName}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      console.error(e);
      setError("Không xuất được ảnh. Vui lòng thử lại hoặc dùng Chrome/Edge bản mới.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-1">
      <Button type="button" variant={variant} onClick={exportPng} disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
        {busy ? "Đang xuất…" : label}
      </Button>
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}
