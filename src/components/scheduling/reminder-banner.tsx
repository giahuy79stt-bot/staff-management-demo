import Link from "next/link";
import { BellRing } from "lucide-react";
import { getActiveReminders } from "@/server/services/scheduling/notifications";
import type { UserAccount } from "@/domain/types";

/** Dải nhắc việc ở trang chủ – tự mất khi đã làm xong. */
export async function ReminderBanner({ user }: { user: UserAccount }) {
  const reminders = await getActiveReminders(user);
  if (!reminders.length) return null;
  return (
    <ul className="mb-6 grid gap-2" aria-label="Việc cần làm">
      {reminders.map((r) => (
        <li key={r.id}>
          <Link href={r.href} className="flex items-center gap-3 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm transition hover:border-gold">
            <BellRing className="size-5 shrink-0 text-gold" aria-hidden />
            <span className="min-w-0 flex-1"><b>{r.title}</b><span className="block text-muted">{r.body}</span></span>
            <span className="shrink-0 font-semibold text-primary">Mở</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
