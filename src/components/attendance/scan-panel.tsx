"use client";
/** Sau khi quét QR: hiện đúng thao tác có thể làm. Mở trang chưa ghi gì, phải bấm nút. */
import { useEffect, useState } from "react";
import { CheckCircle2, LogIn, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/states";
import { NETWORK_ERROR, Result, useAction } from "@/components/scheduling/ui";
import { openScanAction, submitScanAction } from "@/server/actions/attendance";
import type { ScanView } from "@/server/services/attendance/scan";

type Option = ScanView["options"][number];

export function ScanPanel({ token }: { token: string }) {
  const { pending, result, run } = useAction();
  const [view, setView] = useState<ScanView | null>(null);
  const [problem, setProblem] = useState("");
  const [confirm, setConfirm] = useState<Option | null>(null);
  useEffect(() => {
    let live = true;
    openScanAction({ token }).then((r) => live && (r.ok ? setView(r.data!) : setProblem(r.message)), () => live && setProblem(NETWORK_ERROR));
    return () => { live = false; };
  }, [token]);

  if (problem) return <Notice tone="error">{problem}</Notice>;
  if (!view) return <Card className="p-6 text-center text-muted">Đang kiểm tra mã…</Card>;
  if (result?.ok) {
    return (
      <Card className="grid justify-items-center gap-3 p-8 text-center">
        <CheckCircle2 className="size-14 text-xp" aria-hidden />
        <p role="status" className="font-display text-xl font-bold">{result.message}</p>
        <p className="text-muted">Bạn có thể đóng trang này.</p>
      </Card>
    );
  }
  const send = (o: Option) => (o.early && confirm !== o ? setConfirm(o) : run(() => submitScanAction({ ticket: view.ticket, kind: o.kind, key: o.key })));
  return (
    <Card className="grid gap-4 p-5">
      <div>
        <h2 className="font-display text-2xl font-bold">{view.storeName}</h2>
        <p className="text-muted">Chào {view.employeeName}, bây giờ là {view.time}.{view.since && ` Bạn đã vào ca lúc ${view.since}.`}</p>
      </div>
      {confirm ? (
        <div className="grid gap-3 rounded-xl bg-warning/10 p-4">
          <p className="font-semibold">{confirm.name} tới {confirm.planned.split("–")[1]} mới hết. Bạn ra ca bây giờ?</p>
          <Button variant="danger" className="min-h-14 text-lg!" disabled={pending} onClick={() => send(confirm)}>{pending ? "Đang ghi…" : "Đúng, tôi ra ca"}</Button>
          <Button variant="secondary" className="min-h-12" disabled={pending} onClick={() => setConfirm(null)}>Chưa, quay lại</Button>
        </div>
      ) : view.options.map((o) => (
        <div key={`${o.kind}${o.key}`} className="grid gap-1.5">
          <Button variant={o.kind === "CHECK_IN" ? "primary" : "secondary"} className="min-h-16 text-lg!" disabled={pending} onClick={() => send(o)}>
            {o.kind === "CHECK_IN" ? <LogIn className="size-5" aria-hidden /> : <LogOut className="size-5" aria-hidden />}{o.kind === "CHECK_IN" ? "Vào ca" : "Ra ca"}
          </Button>
          <p className="text-center text-sm text-muted">{o.name}{o.planned && `, ${o.planned}`}. {o.note}</p>
        </div>
      ))}
      <Result result={result} />
    </Card>
  );
}
