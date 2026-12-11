"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpDown, Check, ChevronDown, Pencil, Plus, Search } from "lucide-react";
import { ColorSchemeMode, Currency } from "@/types/asset";
import {
  CURRENCY_SYMBOL,
  ComputedHolding,
  formatMoney,
  formatPct,
  getTrendColorClass,
} from "@/lib/finance";
import MiniSparkline from "@/components/charts/MiniSparkline";
import RollingNumber from "@/components/RollingNumber";
import AssetIcon from "@/components/AssetIcon";

interface HoldingsTableProps {
  holdings: ComputedHolding[];
  baseCurrency: Currency;
  colorMode: ColorSchemeMode;
  privacyMode: boolean;
  selectedCategory: string;
  showSearch: boolean;
  editMode: boolean;
  onCategoryChange: (cat: string) => void;
  onSelectHolding: (item: ComputedHolding) => void;
  onEditHolding: (item: ComputedHolding) => void;
  onOpenAdd: () => void;
}

const CATEGORY_TABS: { id: string; label: string }[] = [
  { id: "ALL", label: "全部标的" },
  { id: "HOLDINGS", label: "持仓" },
  { id: "A_SHARE", label: "A股" },
  { id: "HK_STOCK", label: "港股" },
  { id: "US_STOCK", label: "美股" },
  { id: "CRYPTO", label: "Crypto" },
  { id: "CASH", label: "现金" },
];

function getSoftPillClass(value: number, mode: ColorSchemeMode): string {
  if (Math.abs(value) < 0.0001) {
    return "bg-zinc-800 text-zinc-400";
  }
  const up = "bg-rose-500/18 text-[#F87171]";
  const down = "bg-emerald-500/18 text-[#4ADE80]";
  if (mode === "CN") return value > 0 ? up : down;
  return value > 0 ? down : up;
}

type SortOption = "DEFAULT" | "VALUE" | "CHANGE_DESC" | "CHANGE_ASC" | "PNL";

const SORT_OPTIONS: { id: SortOption; label: string }[] = [
  { id: "DEFAULT", label: "默认" },
  { id: "VALUE", label: "市值 ↓" },
  { id: "CHANGE_DESC", label: "涨幅 ↓" },
  { id: "CHANGE_ASC", label: "跌幅 ↓" },
  { id: "PNL", label: "盈亏 ↓" },
];

export default function HoldingsTable({
  holdings,
  baseCurrency,
  colorMode,
  privacyMode,
  selectedCategory,
  showSearch,
  editMode,
  onCategoryChange,
  onSelectHolding,
  onEditHolding,
  onOpenAdd,
}: HoldingsTableProps) {
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("DEFAULT");
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sortMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (
        sortMenuRef.current &&
        !sortMenuRef.current.contains(e.target as Node)
      ) {
        setSortMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [sortMenuOpen]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = holdings.filter((item) => {
      if (selectedCategory === "HOLDINGS") {
        if (item.holding.quantity <= 0) return false;
      } else if (
        selectedCategory !== "ALL" &&
        item.holding.category !== selectedCategory
      ) {
        return false;
      }
      if (q) {
        const hay =
          `${item.holding.symbol} ${item.holding.name} ${item.holding.sector}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const effectiveSort =
      sortBy === "DEFAULT" && selectedCategory === "HOLDINGS"
        ? "VALUE"
        : sortBy;

    if (effectiveSort === "VALUE") {
      return [...list].sort(
        (a, b) => b.displayMarketValue - a.displayMarketValue
      );
    }
    if (effectiveSort === "CHANGE_DESC") {
      return [...list].sort((a, b) => b.dayChangePct - a.dayChangePct);
    }
    if (effectiveSort === "CHANGE_ASC") {
      return [...list].sort((a, b) => a.dayChangePct - b.dayChangePct);
    }
    if (effectiveSort === "PNL") {
      return [...list].sort(
        (a, b) => b.displayUnrealizedPnl - a.displayUnrealizedPnl
      );
    }
    return list;
  }, [holdings, selectedCategory, search, sortBy]);

  const heldStats = useMemo(() => {
    const held = holdings.filter((h) => h.holding.quantity > 0);
    const totalVal = held.reduce((acc, h) => acc + h.displayMarketValue, 0);
    const totalCost = held.reduce((acc, h) => acc + h.displayCostValue, 0);
    const totalUnrealized = totalVal - totalCost;
    const totalPct = totalCost > 0 ? (totalUnrealized / totalCost) * 100 : 0;
    const totalDay = held.reduce((acc, h) => acc + h.displayDayPnl, 0);
    return {
      count: held.length,
      totalVal,
      totalCost,
      totalUnrealized,
      totalPct,
      totalDay,
    };
  }, [holdings]);

  const activeCategoryStats = useMemo(() => {
    if (selectedCategory === "ALL") return null;
    const labelMap: Record<string, string> = {
      HOLDINGS: "持仓",
      A_SHARE: "A股",
      HK_STOCK: "港股",
      US_STOCK: "美股",
      CRYPTO: "Crypto",
      CASH: "现金",
    };
    const items =
      selectedCategory === "HOLDINGS"
        ? holdings.filter((h) => h.holding.quantity > 0)
        : holdings.filter(
            (h) =>
              h.holding.category === selectedCategory && h.holding.quantity > 0
          );

    const totalVal = items.reduce((acc, h) => acc + h.displayMarketValue, 0);
    const totalCost = items.reduce((acc, h) => acc + h.displayCostValue, 0);
    const totalUnrealized = totalVal - totalCost;
    const totalPct = totalCost > 0 ? (totalUnrealized / totalCost) * 100 : 0;
    const totalDay = items.reduce((acc, h) => acc + h.displayDayPnl, 0);
    const totalWeight = items.reduce((acc, h) => acc + h.weightPct, 0);

    return {
      label: labelMap[selectedCategory] ?? "当前分类",
      count: items.length,
      totalVal,
      totalUnrealized,
      totalPct,
      totalDay,
      totalWeight,
    };
  }, [holdings, selectedCategory]);

  return (
    <div className="space-y-3">
      {/* Header row: 全部标的 | 持仓 | A股 | 港股 | 美股 | Crypto | 现金 + "+" */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {CATEGORY_TABS.map((tab) => {
            const active = selectedCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onCategoryChange(tab.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition ${
                  active
                    ? "bg-white text-black font-semibold"
                    : "bg-[#121216] text-zinc-400 hover:text-zinc-200 border border-white/[0.06]"
                }`}
              >
                {tab.label}
                {tab.id === "HOLDINGS" ? ` (${heldStats.count})` : ""}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div ref={sortMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setSortMenuOpen((v) => !v)}
              title="列表排序"
              className="inline-flex items-center gap-1 rounded-full bg-[#16161B] hover:bg-[#202028] border border-white/15 px-3 h-8 text-xs text-zinc-100 font-medium transition"
            >
              <ArrowUpDown className="w-3 h-3 text-zinc-300" />
              <span>
                {SORT_OPTIONS.find((o) => o.id === sortBy)?.label ?? "默认"}
              </span>
              <ChevronDown className="w-3 h-3 text-zinc-400" />
            </button>

            {sortMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-28 rounded-xl bg-[#16161D] border border-white/15 shadow-2xl py-1 z-40">
                {SORT_OPTIONS.map((opt) => {
                  const active = sortBy === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSortBy(opt.id);
                        setSortMenuOpen(false);
                      }}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between transition ${
                        active
                          ? "text-white font-semibold bg-white/10"
                          : "text-zinc-200 hover:bg-white/10"
                      }`}
                    >
                      <span>{opt.label}</span>
                      {active && <Check className="w-3 h-3 text-emerald-400" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenAdd}
            title="新增标的 / 记账"
            className="w-8 h-8 rounded-full bg-[#16161B] hover:bg-[#22222A] border border-white/15 flex items-center justify-center text-zinc-100 shrink-0 transition"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Category Summary Strip for 持仓, A股, 港股, 美股, Crypto, 现金 */}
      {activeCategoryStats && (
        <div className="grid grid-cols-3 gap-2.5 rounded-2xl bg-[#0D0D11] border border-white/[0.08] p-3.5 text-xs tabular-nums">
          <div>
            <div className="text-zinc-500">
              {activeCategoryStats.label}总市值
            </div>
            <div className="text-sm font-bold text-white mt-0.5">
              {formatMoney(
                activeCategoryStats.totalVal,
                baseCurrency,
                privacyMode,
                { compact: true }
              )}
            </div>
          </div>

          {selectedCategory === "CASH" ? (
            <>
              <div>
                <div className="text-zinc-500">占总资产比</div>
                <div className="text-sm font-bold text-zinc-100 mt-0.5">
                  {activeCategoryStats.totalWeight.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-zinc-500">现金账户数</div>
                <div className="text-sm font-bold text-emerald-400 mt-0.5">
                  {activeCategoryStats.count} 项
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <div className="text-zinc-500">
                  {activeCategoryStats.label}今日盈亏
                </div>
                <div
                  className={`text-sm font-bold mt-0.5 ${getTrendColorClass(
                    activeCategoryStats.totalDay,
                    colorMode
                  )}`}
                >
                  {formatMoney(
                    activeCategoryStats.totalDay,
                    baseCurrency,
                    privacyMode,
                    { signed: true, compact: true }
                  )}
                </div>
              </div>
              <div>
                <div className="text-zinc-500">
                  {activeCategoryStats.label}累计浮盈
                </div>
                <div
                  className={`text-sm font-bold mt-0.5 ${getTrendColorClass(
                    activeCategoryStats.totalUnrealized,
                    colorMode
                  )}`}
                >
                  {formatMoney(
                    activeCategoryStats.totalUnrealized,
                    baseCurrency,
                    privacyMode,
                    { signed: true, compact: true }
                  )}{" "}
                  <span className="text-[11px] font-medium">
                    ({formatPct(activeCategoryStats.totalPct)})
                  </span>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {showSearch && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索代码 / 名称（如 NVDA、600519、BTC）..."
            className="w-full bg-[#111115] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
          />
        </div>
      )}

      {/* Pure-black Trend IQ rows */}
      <div className="divide-y divide-white/[0.05]">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-zinc-500">
            {selectedCategory === "HOLDINGS"
              ? "当前暂无持仓（数量 > 0），点击右上角公文包即可编辑持仓数量。"
              : "该分类下暂无标的，点击右上角「+」或搜索图标即可新增。"}
          </div>
        ) : (
          filtered.map((item) => {
            const { holding } = item;
            const sym = CURRENCY_SYMBOL[holding.currency];
            const isCash = holding.category === "CASH";
            const hasPosition = holding.quantity > 0;

            return (
              <div
                key={holding.id}
                onClick={() => onSelectHolding(item)}
                className="flex items-center justify-between gap-2 sm:gap-3 py-3.5 px-1 sm:px-1.5 hover:bg-white/[0.03] active:bg-white/[0.06] rounded-xl transition cursor-pointer group"
              >
                {/* Left: Circular Brand Icon + Symbol + Name / Position P&L */}
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                  <AssetIcon
                    symbol={holding.symbol}
                    name={holding.name}
                    category={holding.category}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="text-[15px] font-bold text-zinc-100 group-hover:text-white truncate">
                      {holding.category === "A_SHARE" ||
                      holding.category === "HK_STOCK" ||
                      holding.category === "CASH"
                        ? holding.name
                        : holding.symbol}
                    </div>
                    <div className="text-xs text-zinc-500 truncate mt-0.5 flex items-center gap-1.5 tabular-nums">
                      {hasPosition ? (
                        isCash ? (
                          <span>
                            {privacyMode
                              ? "••••"
                              : formatMoney(
                                  item.displayMarketValue,
                                  baseCurrency,
                                  false,
                                  { compact: true }
                                )}
                          </span>
                        ) : (
                          <>
                            <span className="text-zinc-400">
                              {privacyMode
                                ? "••"
                                : `${holding.quantity} ${
                                    holding.category === "CRYPTO" ? "枚" : "股"
                                  }`}
                            </span>
                            <span className="text-zinc-600">·</span>
                            <span
                              className={getTrendColorClass(
                                item.unrealizedPnlPct,
                                colorMode
                              )}
                            >
                              {formatPct(item.unrealizedPnlPct)}
                            </span>
                          </>
                        )
                      ) : (
                        <span>
                          {holding.category === "A_SHARE" ||
                          holding.category === "HK_STOCK"
                            ? holding.symbol
                            : holding.name}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Middle: Gradient Sparkline */}
                <div
                  className={`${
                    selectedCategory === "HOLDINGS" ? "hidden sm:flex" : "flex"
                  } items-center justify-center px-0.5 sm:px-1`}
                >
                  <MiniSparkline
                    points={holding.priceHistory}
                    colorMode={colorMode}
                    dayChangePct={item.dayChangePct}
                    prevClosePrice={holding.prevClosePrice}
                  />
                </div>

                {/* Holding Value & P&L Column (prominent in 持仓 tab, responsive on md+) */}
                <div
                  className={`${
                    selectedCategory === "HOLDINGS"
                      ? "block"
                      : "hidden md:block"
                  } text-right tabular-nums min-w-[76px] sm:min-w-[96px]`}
                >
                  <div className="text-xs font-medium text-zinc-200">
                    {hasPosition
                      ? formatMoney(
                          item.displayMarketValue,
                          baseCurrency,
                          privacyMode,
                          { compact: true }
                        )
                      : "自选"}
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      hasPosition && !isCash
                        ? getTrendColorClass(
                            item.displayUnrealizedPnl,
                            colorMode
                          )
                        : "text-zinc-500"
                    }`}
                  >
                    {hasPosition
                      ? isCash
                        ? `占比 ${item.weightPct.toFixed(1)}%`
                        : `${formatMoney(
                            item.displayUnrealizedPnl,
                            baseCurrency,
                            privacyMode,
                            { signed: true, compact: true }
                          )}`
                      : `占比 0%`}
                  </div>
                </div>

                {/* Right: Bold Rolling Price + Tinted % Pill */}
                <div className="text-right tabular-nums shrink-0 min-w-[82px] sm:min-w-[100px]">
                  <div className="text-[15px] font-bold text-zinc-100">
                    {isCash ? (
                      formatMoney(
                        item.nativeMarketValue,
                        holding.currency,
                        privacyMode,
                        { compact: true }
                      )
                    ) : (
                      <RollingNumber
                        value={holding.currentPrice}
                        prefix={sym}
                        decimals={holding.currentPrice < 10 ? 3 : 2}
                        colorMode={colorMode}
                        trendDelta={item.dayChangePct}
                      />
                    )}
                  </div>
                  <div className="mt-1 flex justify-end">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold leading-tight ${getSoftPillClass(
                        item.dayChangePct,
                        colorMode
                      )}`}
                    >
                      {isCash
                        ? "现金"
                        : `${
                            item.dayChangePct > 0
                              ? "+ "
                              : item.dayChangePct < 0
                              ? "- "
                              : ""
                          }${Math.abs(item.dayChangePct).toFixed(2)}%`}
                    </span>
                  </div>
                </div>

                {/* Edit Position Pencil Button (when Briefcase Edit Mode is active) */}
                {editMode && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditHolding(item);
                    }}
                    title="编辑持仓数量与成本"
                    className="w-8 h-8 rounded-full bg-[#18181D] hover:bg-[#272730] border border-white/10 flex items-center justify-center text-zinc-300 hover:text-white shrink-0 transition"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
