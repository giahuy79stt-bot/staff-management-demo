import { ChevronLeft, ChevronRight } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { addDays, weekText } from "@/domain/scheduling/time";

export function WeekNav({ path, weekStart }: { path: string; weekStart: string }) {
  return (
    <div className="flex items-center gap-1">
      <ButtonLink href={`${path}?tuan=${addDays(weekStart, -7)}`} variant="ghost" className="px-2" aria-label="Tuần trước"><ChevronLeft className="size-4" aria-hidden /></ButtonLink>
      <span className="min-w-36 text-center font-display font-semibold">Tuần {weekText(weekStart)}</span>
      <ButtonLink href={`${path}?tuan=${addDays(weekStart, 7)}`} variant="ghost" className="px-2" aria-label="Tuần sau"><ChevronRight className="size-4" aria-hidden /></ButtonLink>
    </div>
  );
}
