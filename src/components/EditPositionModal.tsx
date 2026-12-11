"use client";

import React, { useEffect, useRef, useState } from "react";
import { Trash2, X } from "lucide-react";
import { ColorSchemeMode } from "@/types/asset";
import {
  CURRENCY_SYMBOL,
  ComputedHolding,
  getTrendColorClass,
} from "@/lib/finance";
import AssetIcon from "@/components/AssetIcon";
import DarkDatePicker from "@/components/DarkDatePicker";

interface EditPositionModalProps {
  item: ComputedHolding | null;
  colorMode: ColorSchemeMode;
  onClose: () => void;
  onSave: (
    assetId: string,
    payload: { quantity: number; avgCost: number; openDate: string }
  ) => void;
  onDelete: (assetId: string) => void;
}

export default function EditPositionModal({
  item,
  colorMode,
  onClose,
  onSave,
  onDelete,
}: EditPositionModalProps) {
  const [quantityStr, setQuantityStr] = useState("");
  const [costStr, setCostStr] = useState("");
  const [openDate, setOpenDate] = useState("");
  const initializedAssetIdRef = useRef<string | null>(null);
  const qtyInputRef = useRef<HTMLInputElement | null>(null);
  const costInputRef = useRef<HTMLInputElement | null>(null);

  // Only initialize form fields when opening a modal or switching to a different asset,
  // never overwrite user typing on incoming live WS/quote ticks.
  const currentItemId = item?.holding.id ?? null;
  useEffect(() => {
    if (!item || !currentItemId) {
      initializedAssetIdRef.current = null;
      return;
    }
    if (initializedAssetIdRef.current === currentItemId) {
      return;
    }
    initializedAssetIdRef.current = currentItemId;
    setQuantityStr(
      item.holding.quantity > 0 ? String(item.holding.quantity) : ""
    );
    setCostStr(item.holding.avgCost > 0 ? String(item.holding.avgCost) : "");
    setOpenDate(
      item.holding.transactions[0]?.date ??
        new Date().toISOString().slice(0, 10)
    );
  }, [currentItemId, item]);

  if (!item) return null;

  const { holding } = item;
  const sym = CURRENCY_SYMBOL[holding.currency];
  const qty = Number(quantityStr);
  const cost = Number(costStr);
  const hasValidQty = quantityStr.trim() !== "" && Number.isFinite(qty) && qty > 0;
  const hasValidCost = costStr.trim() !== "" && Number.isFinite(cost) && cost > 0;

  const liveMarketValue = hasValidQty ? qty * holding.currentPrice : null;
  const livePnl =
    hasValidQty && hasValidCost
      ? qty * (holding.currentPrice - cost)
      : null;
  const livePnlPct =
    hasValidQty && hasValidCost && cost > 0
      ? ((holding.currentPrice - cost) / cost) * 100
      : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextQty =
      quantityStr.trim() !== "" && Number.isFinite(qty) && qty >= 0 ? qty : 0;
    const nextCost =
      costStr.trim() !== "" && Number.isFinite(cost) && cost >= 0 ? cost : 0;
    onSave(holding.id, {
      quantity: nextQty,
      avgCost: nextCost,
      openDate: openDate || new Date().toISOString().slice(0, 10),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-start sm:items-center justify-center p-4 overflow-y-auto overscroll-contain"
      onFocusCapture={(e) => {
        const el = e.target as HTMLElement | null;
        if (el && el.tagName === "INPUT") {
          setTimeout(() => {
            el.scrollIntoView({ block: "center", behavior: "smooth" });
          }, 180);
        }
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md my-auto rounded-3xl bg-[#0A0A0C] border border-white/10 p-5 sm:p-6 flex flex-col gap-5 shadow-2xl"
      >
        {/* Top Close X */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Centered Icon, Title & Live Price */}
        <div className="flex flex-col items-center text-center -mt-3 space-y-2">
          <AssetIcon
            symbol={holding.symbol}
            name={holding.name}
            category={holding.category}
            size="lg"
          />
          <div className="text-lg font-bold text-white">
            {holding.category === "A_SHARE" || holding.category === "HK_STOCK"
              ? holding.name
              : holding.symbol}
          </div>
          <div className="text-xs text-zinc-400 tabular-nums flex items-center gap-2">
            <span>
              {holding.currency}{" "}
              {holding.currentPrice.toLocaleString("en-US", {
                minimumFractionDigits: holding.currentPrice < 10 ? 3 : 2,
                maximumFractionDigits: holding.currentPrice < 10 ? 3 : 2,
              })}
            </span>
            <span
              className={getTrendColorClass(item.dayChangePct, colorMode)}
            >
              {item.dayChangePct >= 0 ? "↗" : "↘"}{" "}
              {Math.abs(item.dayChangePct).toFixed(2)}%
            </span>
          </div>
        </div>

        {/* Group 1: 数量 / 成本 / 开仓日期 */}
        <div className="rounded-2xl bg-[#131317] border border-white/[0.06] divide-y divide-white/[0.06]">
          <div
            onClick={() => qtyInputRef.current?.focus()}
            className="flex items-center justify-between px-4 py-3.5 cursor-text focus-within:bg-white/[0.03] transition"
          >
            <label htmlFor="edit-qty-input" className="text-sm text-zinc-200">
              数量 ({holding.category === "CRYPTO" ? "枚" : "股"})
            </label>
            <input
              id="edit-qty-input"
              ref={qtyInputRef}
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              value={quantityStr}
              onChange={(e) => setQuantityStr(e.target.value)}
              placeholder="输入持仓数量"
              className="w-40 bg-transparent text-right text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none tabular-nums"
            />
          </div>
          <div
            onClick={() => costInputRef.current?.focus()}
            className="flex items-center justify-between gap-2 px-4 py-3.5 cursor-text focus-within:bg-white/[0.03] transition"
          >
            <div className="flex items-center gap-2 shrink-0">
              <label htmlFor="edit-cost-input" className="text-sm text-zinc-200">
                成本
              </label>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCostStr(String(holding.currentPrice));
                }}
                className="px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/10 text-[10px] text-sky-400"
              >
                用现价
              </button>
            </div>
            <input
              id="edit-cost-input"
              ref={costInputRef}
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              value={costStr}
              onChange={(e) => setCostStr(e.target.value)}
              placeholder="输入成本均价"
              className="flex-1 min-w-0 bg-transparent text-right text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none tabular-nums"
            />
          </div>
          <div className="flex items-center justify-between px-4 py-3.5">
            <label className="text-sm text-zinc-200">开仓日期</label>
            <DarkDatePicker
              value={openDate}
              onChange={setOpenDate}
              align="right"
              className="bg-transparent border-white/10 text-zinc-200"
            />
          </div>
        </div>

        {/* Group 2: 市值 / 盈亏 */}
        <div className="rounded-2xl bg-[#131317] border border-white/[0.06] divide-y divide-white/[0.06]">
          <div className="flex items-center justify-between px-4 py-3.5 text-sm">
            <span className="text-zinc-200">市值</span>
            <span className="text-zinc-100 font-medium tabular-nums">
              {liveMarketValue !== null
                ? `${sym}${liveMarketValue.toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`
                : "—"}
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-3.5 text-sm">
            <span className="text-zinc-200">盈亏</span>
            <span
              className={`font-medium tabular-nums ${
                livePnl !== null
                  ? getTrendColorClass(livePnl, colorMode)
                  : "text-zinc-500"
              }`}
            >
              {livePnl !== null && livePnlPct !== null
                ? `${livePnl > 0 ? "+" : livePnl < 0 ? "-" : ""}${sym}${Math.abs(
                    livePnl
                  ).toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })} (${livePnlPct > 0 ? "+" : ""}${livePnlPct.toFixed(2)}%)`
                : "—"}
            </span>
          </div>
        </div>

        {/* Save & Remove Buttons */}
        <div className="space-y-2 mt-1">
          <button
            type="submit"
            className="w-full py-3 rounded-full bg-white hover:bg-zinc-200 text-black text-sm font-semibold transition"
          >
            保存
          </button>
          <button
            type="button"
            onClick={() => {
              onDelete(holding.id);
              onClose();
            }}
            className="w-full py-2 rounded-full text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 inline-flex items-center justify-center gap-1.5 transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            从自选与持仓移除
          </button>
        </div>
      </form>
    </div>
  );
}
