"use client";
/** Màn hình QR đặt tại quán. Mã do máy chủ tạo, tự đổi theo chu kỳ. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Result, useAction } from "@/components/scheduling/ui";
import { closeQrAction, openQrAction } from "@/server/actions/attendance";

interface Code { svg: string; msLeft: number; seconds: number }

export function QrScreen({ storeId, storeName, color, sessionId }: { storeId: string; storeName: string; color: string; sessionId: string | null }) {
  const { pending, result, run } = useAction();
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-bg p-4 text-text">
      <div className="grid w-full max-w-lg justify-items-center gap-5 text-center">
        <h1 className="flex items-center gap-3 font-display text-3xl font-bold"><span className="size-4 rounded-full" style={{ background: color }} aria-hidden />{storeName}</h1>
        {sessionId ? <LiveCode key={sessionId} sessionId={sessionId} /> : <p className="text-muted">Màn hình chấm công đang đóng. Mở lên để nhân viên quét mã.</p>}
        <Result result={result && !result.ok ? result : null} />
        <div className="flex flex-wrap justify-center gap-3">
          {sessionId
            ? <Button variant="secondary" className="min-h-11" disabled={pending} onClick={() => run(() => closeQrAction({ storeId }))}>Đóng màn hình QR</Button>
            : <Button className="min-h-12 px-6 text-base" disabled={pending} onClick={() => run(() => openQrAction({ storeId }))}>{pending ? "Đang mở…" : "Mở màn hình QR"}</Button>}
          <Link href={`/cham-cong?tab=cua-hang&ch=${storeId}`} className="grid min-h-11 place-items-center px-4 text-sm text-muted underline">Về trang chấm công</Link>
        </div>
      </div>
    </div>
  );
}

function LiveCode({ sessionId }: { sessionId: string }) {
  const [code, setCode] = useState<Code | null>(null);
  const [problem, setProblem] = useState("");
  const [now, setNow] = useState("");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let live = true;
    const load = async () => {
      let wait = 3000;
      try {
        const r = await fetch(`/api/cham-cong/${sessionId}`, { cache: "no-store" });
        const data = await r.json();
        if (!live) return;
        if (r.ok) {
          setCode(data);
          setProblem("");
          wait = data.msLeft + 50;
        } else {
          setCode(null);
          setProblem(data.message);
          wait = 15_000;
        }
      } catch {
        if (!live) return;
        setCode(null);
        setProblem("Mất kết nối tới máy chủ. Đang thử lại…");
      }
      timer = setTimeout(load, wait);
    };
    load();
    const clock = setInterval(() => setNow(new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" })), 1000);
    return () => { live = false; clearTimeout(timer); clearInterval(clock); };
  }, [sessionId]);
  if (!code) return <p role="status" className="grid aspect-square w-72 place-items-center rounded-2xl border border-border p-6">{problem || "Đang tạo mã…"}</p>;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh SVG tạo sẵn, không cần tối ưu */}
      <img src={`data:image/svg+xml;utf8,${encodeURIComponent(code.svg)}`} alt="Mã QR chấm công" className="aspect-square w-[min(80vw,60vh)] rounded-2xl bg-white p-3" />
      <div className="grid gap-1">
        <p className="text-lg font-semibold">Mở camera điện thoại và quét mã để vào ca, ra ca</p>
        <p className="text-sm text-muted">Mã đổi mỗi {code.seconds} giây.{now && ` Bây giờ là ${now}.`}</p>
      </div>
    </>
  );
}
