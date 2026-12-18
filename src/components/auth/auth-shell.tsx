/** Khung chung của các trang chưa đăng nhập: bên trái là đội Chibi của ba cửa hàng, bên phải là biểu mẫu. */
import { Chibi } from "@/components/chibi/chibi";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import type { ChibiConfig } from "@/domain/chibi";

const TEAM: { store: string; color: string; chibi: ChibiConfig }[] = [
  { store: "Chicken Talk", color: "#FF8A3D", chibi: { skin: "warm", hair: "spiky", hairColor: "black", eyes: "round", mouth: "grin", outfit: "overalls", outfitColor: "red", accessory: "cap" } },
  { store: "Lean Talk", color: "#FF5FA2", chibi: { skin: "light", hair: "buns", hairColor: "chestnut", eyes: "happy", mouth: "smile", outfit: "tee", outfitColor: "green", accessory: "sprout" } },
  { store: "Net Talk", color: "#3BC4FF", chibi: { skin: "tan", hair: "short", hairColor: "blue", eyes: "sparkle", mouth: "cat", outfit: "hoodie", outfitColor: "purple", accessory: "headphones" } },
];

export function AuthShell({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative flex flex-col justify-end overflow-hidden bg-surface-2 px-6 pt-8 lg:px-12" aria-label="Staff Management">
        <div className="hidden max-w-md lg:block lg:pb-16">
          <p className="font-display text-5xl font-bold leading-tight">Vào ca cùng cả đội</p>
          <p className="mt-4 text-lg text-muted">Lịch làm, chấm công và thông tin cá nhân của bạn ở một chỗ.</p>
        </div>
        <ul className="mx-auto flex w-full max-w-xl items-end justify-center gap-2 lg:mx-0 lg:gap-4">
          {TEAM.map((m) => (
            <li key={m.store} className="flex flex-1 flex-col items-center">
              <Chibi config={m.chibi} className="w-20 sm:w-28 lg:w-40" />
              <span className="w-full rounded-t-lg py-2 text-center text-xs font-bold text-black sm:text-sm lg:py-5" style={{ background: m.color }}>{m.store}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="relative grid content-center justify-items-center px-5 py-8 sm:px-10">
        <div className="absolute right-4 top-4"><ThemeToggle /></div>
        <div className="w-full max-w-sm">
          <h1 className="font-display text-3xl font-bold">{title}</h1>
          <p className="mb-6 mt-1 text-muted">{intro}</p>
          {children}
        </div>
      </section>
    </main>
  );
}
