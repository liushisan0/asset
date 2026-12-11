import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "全资产统计终端",
  description:
    "极简纯黑全资产统计终端：覆盖 A股、港股、美股、Crypto 与现金资产，支持实盘行情与 K 线蜡烛图。",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#000000",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="dark">
      <body className="min-h-screen bg-black text-zinc-100 selection:bg-white/20 selection:text-white">
        {children}
      </body>
    </html>
  );
}
