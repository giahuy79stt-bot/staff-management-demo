import { Card } from "./card";
import { cn } from "@/lib/format";

export function StatCard({
  label,
  value,
  hint,
  icon,
  accent = "primary",
  progress,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  accent?: "primary" | "xp" | "gold" | "danger";
  progress?: number; // 0..1
}) {
  const color = { primary: "text-primary bg-primary/12", xp: "text-xp bg-xp/12", gold: "text-gold bg-gold/12", danger: "text-danger bg-danger/12" }[accent];
  const bar = { primary: "bg-primary", xp: "bg-xp", gold: "bg-gold", danger: "bg-danger" }[accent];
  return (
    <Card className="animate-fade-up p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-muted">{label}</p>
        {icon && <span className={cn("hidden rounded-xl p-2 sm:block", color)}>{icon}</span>}
      </div>
      <p className="mt-2 font-display text-2xl font-bold tabular-nums sm:text-3xl">{value}</p>
      {progress !== undefined && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className={cn("h-full rounded-full", bar)} style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      )}
      {hint && <p className="mt-2 text-xs text-muted">{hint}</p>}
    </Card>
  );
}
