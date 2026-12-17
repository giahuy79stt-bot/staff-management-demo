import { LogOut } from "lucide-react";
import { ThemeToggle } from "./theme-toggle";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ROLE_LABEL } from "@/domain/labels";
import { signOut } from "@/server/actions/auth";
import type { UserAccount } from "@/domain/types";

export function Topbar({ user }: { user: UserAccount }) {
  return (
    <header className="sticky top-0 z-30 flex items-center justify-end gap-3 border-b border-border bg-bg/85 px-4 py-3 backdrop-blur sm:px-8">
      <span className="ml-12 mr-auto hidden sm:block lg:ml-0"><Badge tone="gold">Chế độ demo · dữ liệu mẫu</Badge></span>
      <ThemeToggle />
      <div className="flex items-center gap-2">
        <Avatar name={user.displayName} size={34} />
        <div className="hidden leading-tight sm:block">
          <p className="text-sm font-semibold">{user.displayName}</p>
          <p className="text-xs text-muted">{ROLE_LABEL[user.role]}</p>
        </div>
      </div>
      <form action={signOut}>
        <button className="rounded-xl border border-border p-2 hover:bg-surface-2" aria-label="Đăng xuất" title="Đăng xuất">
          <LogOut className="size-4" aria-hidden />
        </button>
      </form>
    </header>
  );
}
