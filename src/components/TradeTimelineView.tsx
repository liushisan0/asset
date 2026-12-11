"use client";

import React, { useMemo, useState } from "react";
import { ArrowDownUp, Trash2 } from "lucide-react";
import { AssetHolding, ColorSchemeMode, TxType } from "@/types/asset";
import { CURRENCY_SYMBOL } from "@/lib/finance";
import AssetIcon from "@/components/AssetIcon";

interface TradeTimelineViewProps {
  holdings: AssetHolding[];
  colorMode: ColorSchemeMode;
  privacyMode: boolean;
  onSelectAsset: (assetId: string) => void;
  onDeleteTransaction: (assetId: string, txId: string) => void;
}

const TYPE_FILTERS: { id: "ALL" | TxType; label: string }[] = [
  { id: "ALL", label: "全部" },
  { id: "BUY", label: "加仓" },
  { id: "SELL", label: "减仓" },
  { id: "DIVIDEND", label: "分红" },
];

const TX_LABEL: Record<TxType, string> = {
  BUY: "加仓",
  SELL: "减仓",
  DIVIDEND: "分红",
  DEPOSIT: "加仓",
  WITHDRAW: "减仓",
};

export default function TradeTimelineView({
  holdings,
  colorMode,
  privacyMode,
  onSelectAsset,
  onDeleteTransaction,
}: TradeTimelineViewProps) {
  const [typeFilter, setTypeFilter] = useState<"ALL" | TxType>("ALL");
  const [sortDesc, setSortDesc] = useState(true);

  const items = useMemo(() => {
    const flat: {
      holding: AssetHolding;
      tx: AssetHolding["transactions"][number];
    }[] = [];

    for (const h of holdings) {
      if (h.category === "CASH") continue;
      for (const tx of h.transactions) {
        if (typeFilter !== "ALL") {
          const normalized =
            tx.type === "DEPOSIT"
              ? "BUY"
              : tx.type === "WITHDRAW"
              ? "SELL"
              : tx.type;
          if (normalized !== typeFilter) continue;
        }
        flat.push({ holding: h, tx });
      }
    }

    flat.sort((a, b) => {
      const cmp = a.tx.date.localeCompare(b.tx.date);
      if (cmp !== 0) return sortDesc ? -cmp : cmp;
      return sortDesc
        ? b.tx.id.localeCompare(a.tx.id)
        : a.tx.id.localeCompare(b.tx.id);
    });

    return flat;
  }, [holdings, typeFilter, sortDesc]);

  // Group by date string YYYY-MM-DD
  const grouped = useMemo(() => {
    const groups: { date: string; rows: typeof items }[] = [];
    for (const row of items) {
      const last = groups[groups.length - 1];
      if (last && last.date === row.tx.date) {
        last.rows.push(row);
      } else {
        groups.push({ date: row.tx.date, rows: [row] });
      }
    }
    return groups;
  }, [items]);

  return (
    <div className="space-y-3.5">
      {/* Filter & Sort Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {TYPE_FILTERS.map((f) => {
            const active = typeFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setTypeFilter(f.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition ${
                  active
                    ? "bg-white text-black font-semibold"
                    : "bg-[#121216] text-zinc-400 hover:text-zinc-200 border border-white/[0.06]"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setSortDesc((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#121216] hover:bg-[#1C1C22] border border-white/10 text-[11px] text-zinc-300 shrink-0 transition"
        >
          <ArrowDownUp className="w-3 h-3 text-zinc-400" />
          <span>{sortDesc ? "最新优先" : "最早优先"}</span>
        </button>
      </div>

      {/* Chronological Timeline */}
      {grouped.length === 0 ? (
        <div className="rounded-2xl bg-[#0D0D11] border border-white/10 py-14 px-4 text-center text-xs text-zinc-500">
          暂无加仓 / 减仓记录。点击任意标的进入详情页即可记录买卖流水。
        </div>
      ) : (
        <div className="space-y-4">
          {grouped.map((g) => (
            <div key={g.date} className="space-y-1.5">
              <div className="flex items-center justify-between px-1 text-[11px] text-zinc-500 tabular-nums">
                <span className="font-mono font-medium text-zinc-400">
                  {g.date}
                </span>
                <span>{g.rows.length} 笔操作</span>
              </div>

              <div className="rounded-2xl bg-[#0D0D11] border border-white/[0.08] divide-y divide-white/[0.05] overflow-hidden">
                {g.rows.map(({ holding, tx }) => {
                  const sym = CURRENCY_SYMBOL[holding.currency];
                  const isBuy = tx.type === "BUY" || tx.type === "DEPOSIT";
                  const isSell = tx.type === "SELL" || tx.type === "WITHDRAW";
                  const unit = holding.category === "CRYPTO" ? "枚" : "股";
                  const title =
                    holding.category === "A_SHARE" ||
                    holding.category === "HK_STOCK"
                      ? holding.name
                      : holding.symbol;

                  const badgeClass = isBuy
                    ? colorMode === "CN"
                      ? "bg-rose-500/15 text-rose-300 border-rose-500/25"
                      : "bg-emerald-500/15 text-emerald-300 border-emerald-500/25"
                    : isSell
                    ? colorMode === "CN"
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/25"
                      : "bg-rose-500/15 text-rose-300 border-rose-500/25"
                    : "bg-violet-500/15 text-violet-300 border-violet-500/25";

                  const totalAmt = tx.quantity * tx.price;

                  return (
                    <div
                      key={`${holding.id}-${tx.id}`}
                      onClick={() => onSelectAsset(holding.id)}
                      className="flex items-center justify-between gap-2.5 px-3.5 py-3 hover:bg-white/[0.03] active:bg-white/[0.06] cursor-pointer transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <AssetIcon
                          symbol={holding.symbol}
                          name={holding.name}
                          category={holding.category}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-zinc-100 truncate">
                              {title}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${badgeClass}`}
                            >
                              {TX_LABEL[tx.type]}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-400 tabular-nums mt-0.5 truncate">
                            {privacyMode
                              ? "••••"
                              : `${tx.quantity} ${unit} × ${sym}${tx.price}${
                                  tx.fee > 0 ? ` · 费 ${sym}${tx.fee}` : ""
                                }`}
                            {tx.note ? (
                              <span className="text-zinc-500 ml-1.5">
                                · {tx.note}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right tabular-nums">
                          <div className="text-xs sm:text-sm font-semibold text-zinc-100">
                            {privacyMode
                              ? "••••"
                              : `${sym}${totalAmt.toLocaleString("en-US", {
                                  maximumFractionDigits: 2,
                                })}`}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteTransaction(holding.id, tx.id);
                          }}
                          title="撤销该笔流水"
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
