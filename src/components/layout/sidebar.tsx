"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LayoutDashboard, Users, Grid3x3, Store, ShieldCheck, CalendarDays, Clock, Wallet, Menu, X, UserRound, GalleryHorizontalEnd, Wand2, IdCard, CalendarCheck, CalendarPlus, Inbox, SlidersHorizontal, Banknote, Timer, Swords, Smile, Smartphone, ScanLine, KeyRound, Lock, Percent, Camera } from "lucide-react";
import { cn } from "@/lib/format";

export type NavKey = "dashboard" | "me" | "employees" | "skills" | "cards" | "studio" | "myCard" | "stores" | "access" | "schedule" | "aiSchedule" | "mySchedule" | "declare" | "inbox" | "schedulePolicy" | "hours" | "salaries" | "tactics" | "myChibi" | "simple" | "attendance" | "myAttendance" | "accounts" | "myAccount" | "payroll" | "payConfig" | "myPay";
const ITEMS: Record<NavKey, { href: string; label: string; icon: React.ElementType }> = {
  dashboard: { href: "/", label: "Tổng quan", icon: LayoutDashboard },
  me: { href: "/ho-so", label: "Hồ sơ của tôi", icon: UserRound },
  schedule: { href: "/lich-lam-viec", label: "Lịch làm việc", icon: CalendarDays },
  aiSchedule: { href: "/lich-tu-anh", label: "Lịch từ ảnh (AI)", icon: Camera },
  tactics: { href: "/staff-tactics", label: "Staff Tactics", icon: Swords },
  inbox: { href: "/yeu-cau-ca", label: "Yêu cầu ca", icon: Inbox },
  attendance: { href: "/cham-cong", label: "Chấm công", icon: Clock },
  myAttendance: { href: "/quet", label: "Chấm công của tôi", icon: ScanLine },
  hours: { href: "/gio-lam", label: "Giờ làm", icon: Timer },
  payroll: { href: "/bang-luong", label: "Tính lương", icon: Wallet },
  payConfig: { href: "/cau-hinh-luong", label: "Cấu hình lương", icon: Percent },
  myPay: { href: "/luong-cua-toi", label: "Lương của tôi", icon: Wallet },
  salaries: { href: "/luong", label: "Mức lương", icon: Banknote },
  mySchedule: { href: "/lich-cua-toi", label: "Lịch của tôi", icon: CalendarCheck },
  declare: { href: "/dang-ky-lich", label: "Đăng ký lịch", icon: CalendarPlus },
  schedulePolicy: { href: "/cau-hinh-xep-ca", label: "Cấu hình xếp ca", icon: SlidersHorizontal },
  employees: { href: "/nhan-vien", label: "Nhân viên", icon: Users },
  skills: { href: "/skill-matrix", label: "Skill Matrix", icon: Grid3x3 },
  cards: { href: "/the-nhan-vien", label: "Employee Cards", icon: GalleryHorizontalEnd },
  studio: { href: "/card-studio", label: "Card Studio", icon: Wand2 },
  myCard: { href: "/the-cua-toi", label: "My Card", icon: IdCard },
  myChibi: { href: "/chibi-cua-toi", label: "Chibi của tôi", icon: Smile },
  simple: { href: "/don-gian", label: "Bản đơn giản", icon: Smartphone },
  stores: { href: "/cua-hang", label: "Cửa hàng", icon: Store },
  accounts: { href: "/tai-khoan", label: "Tài khoản", icon: KeyRound },
  myAccount: { href: "/tai-khoan-cua-toi", label: "Mật khẩu của tôi", icon: Lock },
  access: { href: "/phan-quyen", label: "Phân quyền", icon: ShieldCheck },
};
export function Sidebar({ items }: { items: NavKey[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

  const nav = (
    <nav className="flex h-full flex-col gap-1 p-4" aria-label="Điều hướng chính">
      <Link href="/" className="mb-6 flex items-center gap-2 px-2" onClick={() => setOpen(false)}>
        <span className="grid size-9 place-items-center rounded-xl bg-primary font-display text-lg font-bold text-primary-fg">S</span>
        <span className="font-display text-sm font-bold leading-tight tracking-wider">
          STAFF
          <br />
          MANAGEMENT
        </span>
      </Link>
      {items.map((key) => {
        const { href, label, icon: Icon } = ITEMS[key];
        const active = isActive(href);
        return (
          <Link
            key={key}
            href={href}
            onClick={() => setOpen(false)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
              active ? "bg-primary/15 text-primary" : "text-muted hover:bg-surface-2 hover:text-text",
            )}
          >
            <Icon className="size-4.5" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <>
      <button type="button" className="fixed left-3 top-3 z-40 rounded-xl border border-border bg-surface p-2 lg:hidden" onClick={() => setOpen(true)} aria-label="Mở menu">
        <Menu className="size-5" aria-hidden />
      </button>
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 overflow-y-auto border-r border-border bg-surface lg:block">{nav}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 overflow-y-auto border-r border-border bg-surface pt-[env(safe-area-inset-top)]">
            <button type="button" className="absolute right-3 top-3 rounded-xl p-2 hover:bg-surface-2" onClick={() => setOpen(false)} aria-label="Đóng menu">
              <X className="size-5" aria-hidden />
            </button>
            {nav}
          </aside>
        </div>
      )}
    </>
  );
}
