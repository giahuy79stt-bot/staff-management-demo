"use client";
/** Xóa (ẩn) và khôi phục nhân viên. Chỉ chủ doanh nghiệp thấy; máy chủ kiểm tra lại quyền. */
import { useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Result, useAction } from "@/components/scheduling/ui";
import { cn } from "@/lib/format";
import { removeEmployeeAction, restoreEmployeeAction } from "@/server/actions/people";

export function RemoveEmployee({ id, name, shifts, onDone, large }: { id: string; name: string; shifts: number; onDone?: () => void; large?: boolean }) {
  const { pending, result, run } = useAction();
  const [asking, setAsking] = useState(false);
  const size = large && "min-h-14 text-lg!";
  if (!asking) return <Button variant="ghost" className={cn("text-danger", size)} onClick={() => setAsking(true)}><Trash2 className="size-4" aria-hidden />Xóa nhân viên</Button>;
  return (
    <div className={cn("grid gap-3 rounded-2xl border border-danger/40 bg-danger/10 p-4", !large && "text-sm")} role="group" aria-label={`Xác nhận xóa ${name}`}>
      <p className="font-semibold">Xóa {name}?</p>
      <ul className="list-disc pl-5">
        <li>{shifts ? `Bỏ khỏi ${shifts} ca sắp tới, các ca này sẽ trống chỗ.` : "Không có ca nào sắp tới."}</li>
        <li>Không đăng nhập được nữa.</li>
        <li>Giờ đã làm và lịch sử vẫn giữ. Bạn có thể khôi phục bất cứ lúc nào.</li>
      </ul>
      <Result result={result} />
      <div className="flex flex-wrap gap-2">
        <Button variant="danger" className={cn(size)} disabled={pending} onClick={() => run(() => removeEmployeeAction({ id }), onDone)}>{pending ? "Đang xóa…" : "Xóa nhân viên"}</Button>
        <Button variant="secondary" className={cn(size)} onClick={() => setAsking(false)}>Giữ lại</Button>
      </div>
    </div>
  );
}

export function RestoreEmployee({ id }: { id: string }) {
  const { pending, result, run } = useAction();
  return <div className="grid gap-2"><Button variant="secondary" disabled={pending} onClick={() => run(() => restoreEmployeeAction({ id }))}><RotateCcw className="size-4" aria-hidden />{pending ? "Đang khôi phục…" : "Khôi phục"}</Button><Result result={result} /></div>;
}
