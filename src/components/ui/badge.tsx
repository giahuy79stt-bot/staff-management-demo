import { cn } from "@/lib/format";
import { STATUS_LABEL } from "@/domain/labels";
import type { EmployeeStatus } from "@/domain/types";

type Tone = "neutral" | "primary" | "xp" | "gold" | "danger" | "warning";
const tones: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted",
  primary: "bg-primary/15 text-primary",
  xp: "bg-xp/15 text-xp",
  gold: "bg-gold/15 text-gold",
  danger: "bg-danger/15 text-danger",
  warning: "bg-warning/15 text-warning",
};

export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", tones[tone], className)}>{children}</span>;
}

const STATUS_TONE: Record<EmployeeStatus, Tone> = { ACTIVE: "xp", PROBATION: "gold", ON_LEAVE: "warning", RESIGNED: "neutral" };
export function StatusBadge({ status }: { status: EmployeeStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>;
}

export function StoreTag({ name, color, muted }: { name: string; color: string; muted?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-xs font-medium", muted && "opacity-75")}>
      <span className="size-2 rounded-full" style={{ background: color }} aria-hidden />
      {name}
    </span>
  );
}
