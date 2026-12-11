"use client";

import React, { useState } from "react";
import { Currency } from "@/types/asset";
import { PortfolioSummary, formatMoney } from "@/lib/finance";

interface AllocationDonutProps {
  summary: PortfolioSummary;
  baseCurrency: Currency;
  privacyMode: boolean;
  onSelectCategory?: (category: string) => void;
}

const CURRENCY_COLORS: Record<Currency, string> = {
  CNY: "#38BDF8",
  USD: "#818CF8",
  HKD: "#2DD4BF",
};

const CURRENCY_LABEL: Record<Currency, string> = {
  CNY: "人民币 CNY",
  USD: "美元 USD",
  HKD: "港币 HKD",
};

export default function AllocationDonut({
  summary,
  baseCurrency,
  privacyMode,
  onSelectCategory,
}: AllocationDonutProps) {
  const [tab, setTab] = useState<"CATEGORY" | "CURRENCY">("CATEGORY");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const assetItems = summary.categoryBreakdown;
  const currencyItems = summary.currencyExposure.map((c) => ({
    key: c.currency,
    label: CURRENCY_LABEL[c.currency],
    value: c.value,
    pct: c.pct,
    color: CURRENCY_COLORS[c.currency],
  }));

  const items =
    tab === "CATEGORY"
      ? assetItems.map((c) => ({
          key: c.category,
          label: c.label,
          value: c.value,
          pct: c.pct,
          color: c.color,
        }))
      : currencyItems;

  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  let cumulativePct = 0;
  const segments = items.map((item, idx) => {
    const dash = (item.pct / 100) * circumference;
    const offset = -((cumulativePct / 100) * circumference);
    cumulativePct += item.pct;
    return { ...item, dash, offset, idx };
  });

  const activeItem =
    hoveredIdx !== null ? segments[hoveredIdx] : segments[0] ?? null;

  return (
    <div className="flex flex-col h-full justify-between gap-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100">资产配置结构</h3>
        <div className="inline-flex rounded-lg bg-[#0B0F17] p-0.5 border border-white/10 text-xs">
          <button
            type="button"
            onClick={() => {
              setTab("CATEGORY");
              setHoveredIdx(null);
            }}
            className={`px-2.5 py-1 rounded-md transition ${
              tab === "CATEGORY"
                ? "bg-sky-500/20 text-sky-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            按市场
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("CURRENCY");
              setHoveredIdx(null);
            }}
            className={`px-2.5 py-1 rounded-md transition ${
              tab === "CURRENCY"
                ? "bg-sky-500/20 text-sky-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            按币种
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-5">
        <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
          <svg
            viewBox="0 0 144 144"
            className="w-full h-full -rotate-90"
          >
            <circle
              cx="72"
              cy="72"
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="16"
            />
            {segments.map((seg) => (
              <circle
                key={seg.key}
                cx="72"
                cy="72"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={hoveredIdx === seg.idx ? 19 : 16}
                strokeDasharray={`${Math.max(seg.dash - 1.5, 0)} ${circumference}`}
                strokeDashoffset={seg.offset}
                className="transition-all duration-200 cursor-pointer"
                onMouseEnter={() => setHoveredIdx(seg.idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => {
                  if (tab === "CATEGORY" && onSelectCategory) {
                    onSelectCategory(seg.key);
                  }
                }}
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
            <span className="text-[11px] text-slate-400 truncate max-w-[90px]">
              {activeItem ? activeItem.label : "总资产"}
            </span>
            <span className="text-base font-bold text-slate-100 tabular-nums">
              {activeItem ? `${activeItem.pct.toFixed(1)}%` : "0%"}
            </span>
          </div>
        </div>

        <div className="flex-1 w-full space-y-1">
          {segments.map((seg) => (
            <div
              key={seg.key}
              onMouseEnter={() => setHoveredIdx(seg.idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => {
                if (tab === "CATEGORY" && onSelectCategory) {
                  onSelectCategory(seg.key);
                }
              }}
              className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg transition cursor-pointer ${
                hoveredIdx === seg.idx ? "bg-white/10" : "hover:bg-white/5"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="text-xs text-slate-200 truncate">
                  {seg.label}
                </span>
              </div>
              <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                <span className="text-xs text-slate-400">
                  {formatMoney(seg.value, baseCurrency, privacyMode, {
                    compact: true,
                  })}
                </span>
                <span className="text-xs font-semibold text-slate-100 w-12 text-right">
                  {seg.pct.toFixed(1)}%
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
