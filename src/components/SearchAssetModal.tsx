"use client";

import React, { useEffect, useState } from "react";
import { Check, ListFilter, Plus, Search, X } from "lucide-react";
import AssetIcon from "@/components/AssetIcon";
import { CATEGORY_META } from "@/lib/finance";
import {
  requestAssetSearch,
  SearchResultItem,
} from "@/lib/searchService";

export type { SearchResultItem };

interface SearchAssetModalProps {
  open: boolean;
  existingSymbols: Set<string>;
  onClose: () => void;
  onSelectForDetail: (item: SearchResultItem) => void;
  onAddAndEdit: (item: SearchResultItem) => void;
}

const FILTER_OPTIONS: { id: string; label: string }[] = [
  { id: "ALL", label: "全部" },
  { id: "A_SHARE", label: "A股" },
  { id: "HK_STOCK", label: "港股" },
  { id: "US_STOCK", label: "美股" },
  { id: "CRYPTO", label: "Crypto" },
];

export default function SearchAssetModal({
  open,
  existingSymbols,
  onClose,
  onSelectForDetail,
  onAddAndEdit,
}: SearchAssetModalProps) {
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState("ALL");
  const [showFilters, setShowFilters] = useState(false);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [isHot, setIsHot] = useState(true);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      requestAssetSearch(query, catFilter)
        .then((data) => {
          if (!active) return;
          setIsHot(Boolean(data.isHot));
          setResults(Array.isArray(data.results) ? data.results : []);
        })
        .catch(() => {
          if (active) setResults([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, query ? 220 : 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query, catFilter]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black text-zinc-100 flex flex-col">
      <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 flex flex-col h-full">
        {/* Top Search Bar matching Trend IQ screenshot */}
        <div className="pt-4 pb-3 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            title="关闭搜索"
            className="w-10 h-10 rounded-full bg-[#141418] hover:bg-[#1E1E24] border border-white/10 flex items-center justify-center text-zinc-200 shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="代码或名称（支持 A股 / 港股 / 美股 / Crypto）"
              className="w-full bg-[#141418] border border-white/10 rounded-full pl-10 pr-9 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            title="筛选市场"
            className={`w-10 h-10 rounded-full border flex items-center justify-center shrink-0 transition ${
              showFilters || catFilter !== "ALL"
                ? "bg-white text-black border-white"
                : "bg-[#141418] hover:bg-[#1E1E24] border-white/10 text-zinc-200"
            }`}
          >
            <ListFilter className="w-4 h-4" />
          </button>
        </div>

        {/* Market Filter Pills */}
        {(showFilters || catFilter !== "ALL") && (
          <div className="flex items-center gap-2 pb-3 overflow-x-auto">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCatFilter(opt.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition whitespace-nowrap ${
                  catFilter === opt.id
                    ? "bg-white text-black font-semibold"
                    : "bg-[#141418] text-zinc-400 hover:text-zinc-200 border border-white/10"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {/* Section Label */}
        <div className="flex items-center justify-between py-1.5 text-xs text-zinc-500">
          <span>{isHot ? "热门" : `搜索结果 (${results.length})`}</span>
          {loading && <span>搜索中...</span>}
        </div>

        {/* Scrollable Search Results with Brand Icons */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.04] pb-8">
          {results.length === 0 && !loading ? (
            <div className="py-16 text-center text-xs text-zinc-500">
              未找到匹配的标的，试试输入代码如 `300750`、`01810`、`MSFT` 或 `SOL`。
            </div>
          ) : (
            results.map((item) => {
              const exists = existingSymbols.has(item.symbol.toUpperCase());
              const isChineseMarket =
                item.category === "A_SHARE" || item.category === "HK_STOCK";
              const titleText = isChineseMarket ? item.name : item.symbol;
              const marketLabel = CATEGORY_META[item.category].label;
              const subText = isChineseMarket
                ? `${item.symbol} · ${marketLabel}`
                : `${item.name} · ${marketLabel}`;

              return (
                <div
                  key={`${item.category}-${item.symbol}`}
                  onClick={() => onSelectForDetail(item)}
                  className="flex items-center justify-between gap-3 py-3 px-1.5 hover:bg-white/[0.04] rounded-xl transition cursor-pointer group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <AssetIcon
                      symbol={item.symbol}
                      name={item.name}
                      category={item.category}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="text-[15px] font-bold text-zinc-100 group-hover:text-white truncate">
                        {titleText}
                      </div>
                      <div className="text-xs text-zinc-500 truncate mt-0.5">
                        {subText}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddAndEdit(item);
                    }}
                    title={exists ? "编辑持仓" : "添加到持仓"}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1 shrink-0 transition ${
                      exists
                        ? "bg-white/10 text-zinc-300 hover:bg-white/20"
                        : "bg-[#18181D] text-zinc-200 hover:bg-white hover:text-black border border-white/10"
                    }`}
                  >
                    {exists ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        已加入
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        加入
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
