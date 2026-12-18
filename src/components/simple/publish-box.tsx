"use client";
/** Một nút "báo nhân viên": cho xem chỗ thiếu người và cảnh báo giờ làm trước, rồi mới gửi. */
import { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Result, useAction } from "@/components/scheduling/ui";
import { publishShiftsAction } from "@/server/actions/scheduling";

export function PublishBox({ ids, missing, labor, label }: { ids: string[]; missing: number; labor: { id: string; name: string; messages: string[] }[]; label: string }) {
  const { pending, result, run } = useAction();
  const [asking, setAsking] = useState(false);
  return (
    <div className="grid gap-3">
      {asking && (
        <div className="grid gap-2 rounded-2xl bg-surface-2 p-4 text-base">
          <p className="font-semibold">Nhân viên sẽ nhận được lịch ngay. Gửi nhé?</p>
          {missing > 0 && <p className="text-danger">Vẫn còn thiếu {missing} người.</p>}
          {labor.length > 0 && <details><summary className="cursor-pointer py-1 text-warning">{labor.length} người cần chú ý giờ làm (bấm để xem)</summary><ul className="mt-1 grid gap-2">{labor.map((x) => <li key={x.id}><b>{x.name}</b>: {x.messages.join(". ")}</li>)}</ul></details>}
        </div>
      )}
      <Result result={result} />
      <Button className="min-h-14 w-full text-lg!" disabled={pending} onClick={() => (asking ? run(() => publishShiftsAction({ workShiftIds: ids, laborReviewed: true }), () => setAsking(false)) : setAsking(true))}>
        <Send className="size-5" aria-hidden />{pending ? "Đang gửi…" : asking ? (labor.length ? "Tôi đã xem, gửi đi" : "Gửi đi") : label}
      </Button>
      {asking && <Button variant="secondary" className="min-h-12 text-lg!" onClick={() => setAsking(false)}>Khoan đã</Button>}
    </div>
  );
}
