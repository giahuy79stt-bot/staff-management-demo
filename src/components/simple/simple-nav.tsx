"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Camera, CheckCheck, UserPlus, Users } from "lucide-react";
import { cn } from "@/lib/format";

const ITEMS = [
  { href: "/don-gian", label: "Hôm nay", icon: CalendarDays },
  { href: "/don-gian/xep-nguoi", label: "Xếp người", icon: UserPlus },
  { href: "/lich-tu-anh", label: "Từ ảnh", icon: Camera },
  { href: "/don-gian/can-duyet", label: "Cần duyệt", icon: CheckCheck },
  { href: "/don-gian/nhan-vien", label: "Nhân viên", icon: Users },
];

export function SimpleNav({ waiting }: { waiting: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Chọn việc" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const here = href === "/don-gian" ? path === href : path.startsWith(href);
          return (
            <li key={href}>
              <Link href={href} aria-current={here ? "page" : undefined} className={cn("relative grid min-h-18 content-center justify-items-center gap-1 text-sm font-semibold", here ? "bg-primary text-primary-fg" : "text-muted")}>
                <Icon className="size-7" aria-hidden />{label}
                {waiting > 0 && label === "Cần duyệt" && <span className="absolute right-3 top-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-danger px-1 text-sm text-white" aria-label={`${waiting} việc chờ`}>{waiting}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
