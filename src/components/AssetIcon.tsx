"use client";

import React from "react";
import { AssetCategory } from "@/types/asset";

interface AssetIconProps {
  symbol: string;
  name?: string;
  category: AssetCategory;
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASS = {
  sm: "w-7 h-7 text-xs",
  md: "w-10 h-10 text-sm",
  lg: "w-12 h-12 text-lg",
};

export default function AssetIcon({
  symbol,
  name = "",
  category,
  size = "md",
}: AssetIconProps) {
  const sym = symbol.toUpperCase();
  const base = sym.replace(/\.(SH|SZ|BJ|HK|US|OQ|N)$/i, "").replace(/\/USDT?$/i, "").replace(/-USDT?$/i, "");
  const sz = SIZE_CLASS[size];

  // Bitcoin
  if (base === "BTC") {
    return (
      <div className={`${sz} rounded-full bg-[#F7931A] text-white flex items-center justify-center font-bold shrink-0 shadow-sm`}>
        <svg viewBox="0 0 24 24" className="w-[58%] h-[58%] fill-current">
          <path d="M14.8 11.4c1.1-.5 1.7-1.4 1.5-2.7-.2-1.6-1.4-2.3-3.2-2.5V4h-1.4v2.1h-1.1V4H9.2v2.1H6.5v1.5h1c.6 0 .8.3.8.7v7.4c0 .4-.2.7-.8.7h-1V18h2.7v2h1.4v-2h1.1v2h1.4v-2c2.2-.1 3.7-.9 3.9-3 .2-1.6-.6-2.8-2.2-3.6zM10.6 7.6h1.6c1 0 1.8.4 1.8 1.4 0 1-.8 1.5-1.8 1.5h-1.6V7.6zm1.9 8.8h-1.9v-3.3h1.9c1.2 0 2.1.5 2.1 1.6s-.9 1.7-2.1 1.7z" />
        </svg>
      </div>
    );
  }

  // Ethereum
  if (base === "ETH") {
    return (
      <div className={`${sz} rounded-full bg-[#627EEA] text-white flex items-center justify-center shrink-0 shadow-sm`}>
        <svg viewBox="0 0 24 24" className="w-[56%] h-[56%] fill-current">
          <path d="M12 2L5.5 12.2 12 16l6.5-3.8L12 2zm0 15.4L5.5 13.6 12 22l6.5-8.4-6.5 3.8z" />
        </svg>
      </div>
    );
  }

  // Solana
  if (base === "SOL") {
    return (
      <div className={`${sz} rounded-full bg-[#11131A] border border-white/15 flex items-center justify-center shrink-0`}>
        <svg viewBox="0 0 24 24" className="w-[56%] h-[56%]">
          <defs>
            <linearGradient id="solGrad" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#00FFA3" />
              <stop offset="100%" stopColor="#DC1FFF" />
            </linearGradient>
          </defs>
          <path fill="url(#solGrad)" d="M5 16.5h11.8l2.2-2.2H7.2L5 16.5zm0-8.8L7.2 5.5H19l-2.2 2.2H5zm14 4.4H7.2L5 9.9h11.8l2.2 2.2z" />
        </svg>
      </div>
    );
  }

  // NVIDIA
  if (base === "NVDA") {
    return (
      <div className={`${sz} rounded-full bg-[#182906] border border-[#76B900]/45 text-[#76B900] flex items-center justify-center shrink-0`}>
        <svg viewBox="0 0 24 24" className="w-[58%] h-[58%] fill-none stroke-current" strokeWidth="2.1">
          <path d="M3 12c2.5-4 6-6 9.5-6 4 0 7 2.5 8.5 6-1.5 3.5-4.5 6-8.5 6-3 0-5.8-1.5-7.5-4" strokeLinecap="round" />
          <path d="M7.5 12c1.2-2 3-3 5-3 2.2 0 3.8 1.2 4.5 3-.8 1.8-2.3 3-4.5 3-1.5 0-2.8-.7-3.6-1.8" strokeLinecap="round" />
          <circle cx="12.5" cy="12" r="1.3" className="fill-current stroke-none" />
        </svg>
      </div>
    );
  }

  // Apple
  if (base === "AAPL") {
    return (
      <div className={`${sz} rounded-full bg-[#1C1C21] border border-white/15 text-white flex items-center justify-center shrink-0`}>
        <svg viewBox="0 0 24 24" className="w-[52%] h-[52%] fill-current">
          <path d="M16.5 12.6c0-2.1 1.7-3.1 1.8-3.2-1-1.4-2.5-1.6-3-1.7-1.3-.1-2.5.8-3.1.8s-1.6-.8-2.7-.7c-1.4 0-2.7.8-3.4 2.1-1.5 2.5-.4 6.3 1 8.3.7 1 1.5 2.1 2.6 2 1-.1 1.4-.7 2.7-.7 1.3 0 1.6.7 2.7.6 1.1 0 1.8-1 2.5-2 .8-1.1 1.1-2.2 1.1-2.3-.1 0-2.2-.8-2.2-3.2zM14.4 6.4c.6-.7 1-1.7.9-2.7-.9 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6 1 .1 2-.5 2.5-1.2z" />
        </svg>
      </div>
    );
  }

  // Microsoft
  if (base === "MSFT") {
    return (
      <div className={`${sz} rounded-full bg-white flex items-center justify-center shrink-0`}>
        <svg viewBox="0 0 24 24" className="w-[52%] h-[52%]">
          <rect x="3" y="3" width="8.2" height="8.2" fill="#F25022" />
          <rect x="12.8" y="3" width="8.2" height="8.2" fill="#7FBA00" />
          <rect x="3" y="12.8" width="8.2" height="8.2" fill="#00A4EF" />
          <rect x="12.8" y="12.8" width="8.2" height="8.2" fill="#FFB900" />
        </svg>
      </div>
    );
  }

  // Tesla
  if (base === "TSLA") {
    return (
      <div className={`${sz} rounded-full bg-[#E31937] text-white flex items-center justify-center shrink-0`}>
        <svg viewBox="0 0 24 24" className="w-[56%] h-[56%] fill-current">
          <path d="M12 5.2c3.5 0 6.5.7 7.8 1.6l-.9 1.6c-1.5-.7-3.6-1.1-5.8-1.2L12 19l-1.1-11.8c-2.2.1-4.3.5-5.8 1.2l-.9-1.6C5.5 5.9 8.5 5.2 12 5.2z" />
        </svg>
      </div>
    );
  }

  // Google / Alphabet
  if (base === "GOOGL" || base === "GOOG") {
    return (
      <div className={`${sz} rounded-full bg-white flex items-center justify-center shrink-0`}>
        <svg viewBox="0 0 24 24" className="w-[54%] h-[54%]">
          <path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4c-.2 1.2-.9 2.3-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z" />
          <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 .9-3.4.9-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6C4.8 19.8 8.1 22 12 22z" />
          <path fill="#FBBC05" d="M6.4 13.9c-.2-.6-.3-1.2-.3-1.9s.1-1.3.3-1.9V7.5H3.1C2.4 8.9 2 10.4 2 12s.4 3.1 1.1 4.5l3.3-2.6z" />
          <path fill="#EA4335" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9C16.9 3 14.7 2 12 2 8.1 2 4.8 4.2 3.1 7.5l3.3 2.6C7.2 7.8 9.4 6 12 6z" />
        </svg>
      </div>
    );
  }

  // Amazon
  if (base === "AMZN") {
    return (
      <div className={`${sz} rounded-full bg-[#FF6600] text-white flex items-center justify-center shrink-0`}>
        <svg viewBox="0 0 24 24" className="w-[58%] h-[58%] fill-none stroke-current" strokeWidth="2.2">
          <path d="M5 13.5c4.2 3.2 9.8 3.2 14 0" strokeLinecap="round" />
          <path d="M16.5 11.8l2.8 1.6-1.2 2.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    );
  }

  // QQQ / ETF peaks
  if (base === "QQQ" || base === "510300" || base === "03033") {
    const bg = base === "QQQ" ? "bg-[#1D4ED8]" : base === "03033" ? "bg-[#0284C7]" : "bg-[#0369A1]";
    return (
      <div className={`${sz} rounded-full ${bg} text-white flex items-center justify-center shrink-0`}>
        <svg viewBox="0 0 24 24" className="w-[56%] h-[56%] fill-none stroke-current" strokeWidth="2">
          <path d="M4 17l5-7 4 4 7-8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M16 6h4v4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    );
  }

  // Tencent
  if (base === "00700" || base === "0700") {
    return (
      <div className={`${sz} rounded-full bg-[#0EA5E9] text-white flex items-center justify-center font-bold shrink-0`}>
        <svg viewBox="0 0 24 24" className="w-[56%] h-[56%] fill-current">
          <path d="M12 4C8.7 4 6 6.7 6 10c0 2 .9 3.7 2.4 4.8L7 20h10l-1.4-5.2C17.1 13.7 18 12 18 10c0-3.3-2.7-6-6-6zm-1.5 5.2c.6 0 1 .4 1 1s-.4 1-1 1-1-.4-1-1 .4-1 1-1zm3 0c.6 0 1 .4 1 1s-.4 1-1 1-1-.4-1-1 .4-1 1-1z" />
        </svg>
      </div>
    );
  }

  // Xiaomi
  if (base === "01810" || base === "1810") {
    return (
      <div className={`${sz} rounded-full bg-[#FF6900] text-white flex items-center justify-center font-bold shrink-0`}>
        <span className="text-[0.82em] tracking-tighter font-extrabold">mi</span>
      </div>
    );
  }

  // Moutai 600519
  if (base === "600519") {
    return (
      <div className={`${sz} rounded-full bg-[#B91C1C] border border-amber-400/50 text-amber-200 flex items-center justify-center font-bold shrink-0`}>
        茅
      </div>
    );
  }

  // CATL 300750
  if (base === "300750") {
    return (
      <div className={`${sz} rounded-full bg-[#0284C7] text-white flex items-center justify-center shrink-0`}>
        <svg viewBox="0 0 24 24" className="w-[54%] h-[54%] fill-current">
          <path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" />
        </svg>
      </div>
    );
  }

  // Cash
  if (category === "CASH") {
    return (
      <div className={`${sz} rounded-full bg-[#10B981] text-black flex items-center justify-center font-extrabold shrink-0`}>
        {sym.includes("USD") ? "$" : "¥"}
      </div>
    );
  }

  // Default crisp colored monogram badge for any dynamically searched asset
  const palette: Record<AssetCategory, string> = {
    A_SHARE: "bg-gradient-to-br from-rose-500 to-red-700 text-white",
    HK_STOCK: "bg-gradient-to-br from-sky-500 to-blue-700 text-white",
    US_STOCK: "bg-gradient-to-br from-indigo-500 to-violet-700 text-white",
    CRYPTO: "bg-gradient-to-br from-amber-400 to-orange-600 text-black",
    CASH: "bg-gradient-to-br from-emerald-400 to-teal-600 text-black",
  };

  const label =
    category === "US_STOCK" || category === "CRYPTO"
      ? base.slice(0, 2)
      : (name || base).slice(0, 1);

  return (
    <div
      className={`${sz} rounded-full ${palette[category]} flex items-center justify-center font-bold shrink-0`}
    >
      {label}
    </div>
  );
}
