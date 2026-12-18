/** Chi tiết phép tính của một phiếu lương: từng dòng có công thức và nguồn. Dùng cho Chủ, quản lý và nhân viên. */
import { TIME_KIND_LABEL, type PayLine, type Payslip } from "@/domain/payroll/types";
import { formatVnd } from "@/lib/format";

const GROUPS: { title: string; pick: (l: PayLine) => boolean }[] = [
  { title: "Điều chỉnh", pick: (l) => l.kind === "CORRECTION" },
  { title: "Lương cố định", pick: (l) => l.kind === "BASE" },
  { title: "Theo giờ làm", pick: (l) => l.kind === "HOURLY" || l.kind === "NIGHT" },
  { title: "Hưởng lương ngày lễ", pick: (l) => l.kind === "HOLIDAY_PAY" },
  { title: "Phụ cấp", pick: (l) => l.kind === "ALLOWANCE" },
  { title: "Thưởng", pick: (l) => l.kind === "BONUS" },
  { title: "Khấu trừ", pick: (l) => l.kind === "DEDUCTION" },
];
export const hm = (m: number) => { const a = Math.abs(m); return `${m < 0 ? "-" : ""}${Math.floor(a / 60)} giờ${a % 60 ? ` ${a % 60} phút` : ""}`; };

export function SlipView({ slip: s, storeNames }: { slip: Payslip; storeNames: Record<string, string> }) {
  const correction = s.lines.some((l) => l.kind === "CORRECTION");
  return (
    <div className="grid gap-5 text-sm">
      <dl className="grid gap-2 rounded-xl bg-surface-2 p-4">
        <Row label="Giờ chấm công" value={hm(s.actualMinutes)} />
        <Row label="Giờ được tính lương" value={hm(s.paidMinutes)} />
        <Row label="Tổng thu nhập" value={formatVnd(s.gross)} />
        <Row label="Khấu trừ" value={s.deductions ? `-${formatVnd(s.deductions)}` : formatVnd(0)} />
        <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2"><dt className="font-semibold">Thực nhận</dt><dd className="font-display text-2xl font-bold tabular-nums">{formatVnd(s.net)}</dd></div>
      </dl>
      {correction && <p className="text-muted">Đây là phiếu điều chỉnh sau duyệt: chỉ gồm phần chênh lệch. Các dòng ghi (Tính lại) là phép tính mới để đối chiếu.</p>}
      {GROUPS.map((g) => {
        const lines = s.lines.filter(g.pick);
        if (!lines.length) return null;
        return (
          <section key={g.title}>
            <h3 className="mb-2 flex justify-between gap-3 font-semibold"><span>{g.title}</span><span className="tabular-nums">{formatVnd(lines.reduce((n, l) => n + l.amount, 0))}</span></h3>
            <ul className="divide-y divide-border rounded-xl border border-border">
              {lines.map((l, i) => (
                <li key={`${l.sourceId}${l.kind}${l.timeKind ?? ""}${i}`} className="grid gap-0.5 px-3 py-2">
                  <span className="flex justify-between gap-3"><span className="font-medium">{l.label}{l.timeKind && l.kind === "HOURLY" && <span className="font-normal text-muted">, {TIME_KIND_LABEL[l.timeKind].toLowerCase()}</span>}</span><b className="shrink-0 tabular-nums">{formatVnd(l.amount)}</b></span>
                  <span className="text-xs text-muted">{l.formula}</span>
                  {l.evidence && <span className="text-xs text-muted">{l.storeId && `${storeNames[l.storeId] ?? ""}. `}{l.evidence}</span>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {Object.keys(s.byStore).length > 1 && <p className="text-xs text-muted">Chi phí chia theo cửa hàng: {Object.entries(s.byStore).map(([id, n]) => `${storeNames[id] ?? id} ${formatVnd(n)}`).join(", ")}.</p>}
    </div>
  );
}
const Row = ({ label, value }: { label: string; value: string }) => <div className="flex justify-between gap-3"><dt className="text-muted">{label}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>;
