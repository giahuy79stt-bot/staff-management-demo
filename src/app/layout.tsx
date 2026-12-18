import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, Chakra_Petch } from "next/font/google";
import "./globals.css";

const body = Be_Vietnam_Pro({
  variable: "--font-body",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const heading = Chakra_Petch({
  variable: "--font-heading",
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  // Ứng dụng nội bộ: không cho công cụ tìm kiếm lập chỉ mục.
  robots: { index: false, follow: false },
  title: { default: "Staff Management System", template: "%s · Staff Management" },
  description: "Hệ thống quản lý nhân sự tập trung cho Chicken Talk, Lean Talk, Net Talk",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f3ff" },
    { media: "(prefers-color-scheme: dark)", color: "#14112a" },
  ],
};

/** Áp dụng giao diện sáng/tối đã lưu trước khi trang hiển thị, tránh nháy màn hình. */
const themeScript = `(function(){try{var t=localStorage.getItem('theme');var d=t?t==='dark':true;document.documentElement.classList.toggle('dark',d);}catch(e){document.documentElement.classList.add('dark');}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${body.variable} ${heading.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
