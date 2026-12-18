"use client";
/** Cấu hình chấm công của một cửa hàng (chỉ Chủ). */
import { Button } from "@/components/ui/button";
import { inputClass, Result, useAction } from "@/components/scheduling/ui";
import type { AttendanceSettings } from "@/domain/attendance/types";
import { saveAttendanceSettingsAction } from "@/server/actions/attendance";

export function AttendanceSettingsForm({ settings: s }: { settings: AttendanceSettings }) {
  const { pending, result, run } = useAction();
  const field = (name: "qrSeconds" | "earlyOpenMinutes" | "graceMinutes", label: string, hint: string) => (
    <label className="grid content-start gap-1">{label}<input type="number" inputMode="numeric" name={name} required defaultValue={s[name]} className={inputClass} /><span className="text-xs text-muted">{hint}</span></label>
  );
  return (
    <form
      className="grid gap-3 pt-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(() => saveAttendanceSettingsAction({ storeId: s.storeId, qrSeconds: Number(f.get("qrSeconds")), earlyOpenMinutes: Number(f.get("earlyOpenMinutes")), graceMinutes: Number(f.get("graceMinutes")) }));
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        {field("qrSeconds", "Đổi mã sau (giây)", "Áp dụng từ lần mở màn hình kế tiếp.")}
        {field("earlyOpenMinutes", "Vào ca sớm tối đa (phút)", "Quét sớm hơn thì ghi là ngoài lịch.")}
        {field("graceMinutes", "Châm chước trễ, về sớm (phút)", "Chỉ để đánh dấu, không đổi số giờ tính lương.")}
      </div>
      <Result result={result} />
      <Button className="justify-self-start" disabled={pending}>{pending ? "Đang lưu…" : "Lưu cấu hình"}</Button>
    </form>
  );
}
