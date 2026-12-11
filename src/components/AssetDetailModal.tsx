"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  Account,
  ColorSchemeMode,
  Currency,
  DcaPlan,
  DcaStrategy,
  FXRates,
  TxType,
} from "@/types/asset";
import {
  DCA_STRATEGY_META,
  SmartDcaEvaluation,
  computeInitialNextRunDate,
  evaluateSmartDcaPlan,
  getTodayDateStr,
  simulateDcaBacktest,
} from "@/lib/smartDca";
import {
  CATEGORY_META,
  CURRENCY_SYMBOL,
  ComputedHolding,
  formatMoney,
  formatPct,
  getTrendColorClass,
} from "@/lib/finance";
import AssetDetailChart, {
  AdjustMode,
  ChartStyleMode,
  KlinePeriod,
} from "@/components/charts/AssetDetailChart";
import RollingNumber from "@/components/RollingNumber";
import AssetIcon from "@/components/AssetIcon";
import DarkSelect from "@/components/DarkSelect";
import DarkDatePicker from "@/components/DarkDatePicker";

interface AssetDetailModalProps {
  item: ComputedHolding | null;
  allHoldings: ComputedHolding[];
  accounts: Account[];
  baseCurrency: Currency;
  fxRates: FXRates;
  colorMode: ColorSchemeMode;
  privacyMode: boolean;
  onClose: () => void;
  onSelectAsset: (assetId: string) => void;
  onAddTransaction: (
    assetId: string,
    tx: {
      type: TxType;
      date: string;
      quantity: number;
      price: number;
      fee: number;
      note: string;
    }
  ) => void;
  onDeleteTransaction: (assetId: string, txId: string) => void;
  onUpdatePrice: (assetId: string, newPrice: number) => void;
  onDeleteHolding: (assetId: string) => void;
  dcaPlan?: DcaPlan | null;
  onSaveDcaPlan?: (plan: DcaPlan) => void;
  onToggleDcaPlan?: (planId: string) => void;
  onDeleteDcaPlan?: (planId: string) => void;
  onExecuteDcaPlan?: (plan: DcaPlan, evaluation: SmartDcaEvaluation) => void;
}

type DetailTab = "TRADE" | "DCA" | "HISTORY";

const PERIOD_PILLS: { id: KlinePeriod; label: string }[] = [
  { id: "day", label: "日" },
  { id: "week", label: "周" },
  { id: "month", label: "月" },
  { id: "year", label: "年" },
];

const TX_TYPE_LABEL: Record<TxType, string> = {
  BUY: "加仓",
  SELL: "减仓",
  DIVIDEND: "分红",
  DEPOSIT: "存入",
  WITHDRAW: "转出",
};

export default function AssetDetailModal({
  item,
  allHoldings,
  accounts,
  baseCurrency,
  colorMode,
  privacyMode,
  onClose,
  onSelectAsset,
  onAddTransaction,
  onDeleteTransaction,
  onUpdatePrice,
  onDeleteHolding,
  dcaPlan = null,
  onSaveDcaPlan,
  onToggleDcaPlan,
  onDeleteDcaPlan,
  onExecuteDcaPlan,
}: AssetDetailModalProps) {
  const [detailTab, setDetailTab] = useState<DetailTab>("TRADE");
  const [dcaEditing, setDcaEditing] = useState(false);
  const [dcaStrategy, setDcaStrategy] = useState<DcaStrategy>("MA_DEVIATION");
  const [dcaAmountInput, setDcaAmountInput] = useState("1000");
  const [dcaTakeProfitInput, setDcaTakeProfitInput] = useState("");
  const [period, setPeriod] = useState<KlinePeriod>("day");
  const [fqMode, setFqMode] = useState<AdjustMode>("qfq");
  const [chartStyle, setChartStyle] = useState<ChartStyleMode>("CANDLE");
  const [showMA, setShowMA] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  // Add/Reduce position form state
  const [txType, setTxType] = useState<TxType>("BUY");
  const [txDate, setTxDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [txQty, setTxQty] = useState("");
  const [txPrice, setTxPrice] = useState("");
  const [txFee, setTxFee] = useState("");
  const [txNote, setTxNote] = useState("");
  const [txFeedback, setTxFeedback] = useState<string | null>(null);
  const [manualPrice, setManualPrice] = useState("");

  const currentHolding = item?.holding ?? null;
  const currentAssetId = currentHolding?.id ?? "";
  const currentCurrency = currentHolding?.currency ?? "CNY";

  useEffect(() => {
    setDcaEditing(false);
    if (dcaPlan) {
      setDcaStrategy(dcaPlan.strategy);
      setDcaAmountInput(String(dcaPlan.baseAmount));
      setDcaTakeProfitInput(
        dcaPlan.takeProfitPct ? String(dcaPlan.takeProfitPct) : ""
      );
    } else {
      setDcaStrategy("MA_DEVIATION");
      setDcaAmountInput(currentCurrency === "USD" ? "100" : "1000");
      setDcaTakeProfitInput("");
    }
  }, [currentAssetId, currentCurrency, dcaPlan]);

  const dcaEvaluation = useMemo(() => {
    if (!currentHolding || !dcaPlan) return null;
    return evaluateSmartDcaPlan(dcaPlan, currentHolding);
  }, [currentHolding, dcaPlan]);

  const parsedDcaAmount = Number(dcaAmountInput) || 0;
  const dcaBacktest = useMemo(() => {
    if (!currentHolding || parsedDcaAmount <= 0) return null;
    return simulateDcaBacktest(currentHolding, parsedDcaAmount, dcaStrategy);
  }, [currentHolding, parsedDcaAmount, dcaStrategy]);

  if (!item) return null;

  const { holding } = item;
  const sym = CURRENCY_SYMBOL[holding.currency];
  const priceDiff = holding.currentPrice - holding.prevClosePrice;
  const isPositive = priceDiff >= 0;
  const isStock =
    holding.category === "A_SHARE" ||
    holding.category === "US_STOCK" ||
    holding.category === "HK_STOCK";
  const unitLabel = holding.category === "CRYPTO" ? "枚" : "股";

  // Live preview of the pending add/reduce operation
  const parsedQty = Number(txQty);
  const parsedPrice = Number(txPrice !== "" ? txPrice : holding.currentPrice);
  const parsedFee = Math.max(0, Number(txFee) || 0);
  const isSellInvalid =
    txType === "SELL" &&
    Number.isFinite(parsedQty) &&
    parsedQty > holding.quantity;

  const priceStep =
    holding.currentPrice < 10
      ? 0.01
      : holding.currentPrice < 500
      ? 0.1
      : 1;
  const qtyStep =
    holding.category === "A_SHARE" || holding.category === "HK_STOCK"
      ? 100
      : holding.category === "CRYPTO"
      ? 0.1
      : 1;

  const stepPrice = (dir: 1 | -1) => {
    const base =
      Number.isFinite(parsedPrice) && parsedPrice > 0
        ? parsedPrice
        : holding.currentPrice;
    const next = Math.max(0, Number((base + dir * priceStep).toFixed(4)));
    setTxPrice(String(next));
  };

  const stepQty = (dir: 1 | -1) => {
    const base = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 0;
    let next = Math.max(0, Number((base + dir * qtyStep).toFixed(4)));
    if (txType === "SELL" && holding.quantity > 0) {
      next = Math.min(holding.quantity, next);
    }
    setTxQty(next > 0 ? String(next) : "");
  };

  const quickQtyOptions: { label: string; value: number }[] =
    txType === "SELL" && holding.quantity > 0
      ? [
          { label: "1/4", value: Number((holding.quantity * 0.25).toFixed(4)) },
          { label: "1/3", value: Number((holding.quantity / 3).toFixed(4)) },
          { label: "1/2", value: Number((holding.quantity * 0.5).toFixed(4)) },
          { label: "全部", value: holding.quantity },
        ]
      : holding.category === "A_SHARE" || holding.category === "HK_STOCK"
      ? [
          { label: "+100", value: 100 },
          { label: "+500", value: 500 },
          { label: "+1000", value: 1000 },
          ...(holding.quantity > 0
            ? [{ label: "同仓", value: holding.quantity }]
            : []),
        ]
      : holding.category === "CRYPTO"
      ? [
          { label: "+0.01", value: 0.01 },
          { label: "+0.1", value: 0.1 },
          { label: "+1", value: 1 },
          { label: "+10", value: 10 },
        ]
      : [
          { label: "+1", value: 1 },
          { label: "+5", value: 5 },
          { label: "+10", value: 10 },
          { label: "+50", value: 50 },
        ];

  const orderStats = (() => {
    if (!Number.isFinite(parsedQty) || parsedQty <= 0 || parsedPrice < 0) {
      return null;
    }
    const grossAmount = parsedQty * parsedPrice;
    if (txType === "BUY") {
      const nextQty = holding.quantity + parsedQty;
      const nextCost =
        nextQty > 0
          ? (holding.quantity * holding.avgCost + grossAmount + parsedFee) /
            nextQty
          : parsedPrice;
      return {
        grossAmount,
        nextQty,
        nextCost,
        estRealized: null as number | null,
      };
    }
    if (txType === "SELL") {
      const nextQty = Math.max(0, holding.quantity - parsedQty);
      const estRealized =
        parsedQty * (parsedPrice - holding.avgCost) - parsedFee;
      return {
        grossAmount: Math.max(0, grossAmount - parsedFee),
        nextQty,
        nextCost: holding.avgCost,
        estRealized,
      };
    }
    return {
      grossAmount: Math.max(0, grossAmount - parsedFee),
      nextQty: holding.quantity,
      nextCost: holding.avgCost,
      estRealized: null as number | null,
    };
  })();

  const buyBtnClass =
    colorMode === "CN"
      ? "bg-rose-500 hover:bg-rose-400 text-white"
      : "bg-emerald-500 hover:bg-emerald-400 text-black";
  const sellBtnClass =
    colorMode === "CN"
      ? "bg-emerald-500 hover:bg-emerald-400 text-black"
      : "bg-rose-500 hover:bg-rose-400 text-white";

  const handleTxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(parsedQty) || parsedQty <= 0 || parsedPrice < 0) {
      return;
    }
    if (isSellInvalid) return;

    onAddTransaction(holding.id, {
      type: txType,
      date: txDate || new Date().toISOString().slice(0, 10),
      quantity: parsedQty,
      price: parsedPrice,
      fee: parsedFee,
      note:
        txNote.trim() ||
        (txType === "BUY"
          ? "手动加仓"
          : txType === "SELL"
          ? "手动减仓"
          : "分红派息"),
    });

    setTxQty("");
    setTxPrice("");
    setTxFee("");
    setTxNote("");
    setTxFeedback(
      `已记录${TX_TYPE_LABEL[txType]} ${parsedQty} ${
        txType === "DIVIDEND" ? "单位" : unitLabel
      }，持仓均价与流水已同步更新`
    );
    setTimeout(() => setTxFeedback(null), 2600);
  };

  const handlePriceUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(manualPrice);
    if (!val || val < 0) return;
    onUpdatePrice(holding.id, val);
    setManualPrice("");
  };

  const sortedTransactions = [...holding.transactions].sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black text-zinc-100 flex flex-col overflow-hidden"
      onFocusCapture={(e) => {
        const el = e.target as HTMLElement | null;
        if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) {
          setTimeout(() => {
            el.scrollIntoView({ block: "center", behavior: "smooth" });
          }, 180);
        }
      }}
    >
      <div
        className={`flex-1 overflow-y-auto pb-10 ${
          expanded ? "max-w-5xl" : "max-w-3xl"
        } w-full mx-auto px-4 sm:px-6`}
      >
        {/* Top Bar */}
        <div className="sticky top-0 z-30 bg-black/90 backdrop-blur-xl py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              title="返回总览"
              className="w-9 h-9 rounded-full bg-[#141418] hover:bg-[#1E1E24] border border-white/10 flex items-center justify-center text-zinc-200 transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2.5">
              <AssetIcon
                symbol={holding.symbol}
                name={holding.name}
                category={holding.category}
                size="sm"
              />
              <div>
                <div className="text-sm font-bold text-white leading-tight">
                  {holding.symbol}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {holding.name} · {CATEGORY_META[holding.category].label}
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSwitcherOpen((v) => !v)}
            title="快速切换标的"
            className="w-9 h-9 rounded-full bg-[#141418] hover:bg-[#1E1E24] border border-white/10 flex items-center justify-center text-zinc-200 transition"
          >
            <Search className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Asset Switcher */}
        {switcherOpen && (
          <div className="mb-3 rounded-xl bg-[#111116] border border-white/15 p-2 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {allHoldings.map((h) => (
              <button
                key={h.holding.id}
                type="button"
                onClick={() => {
                  onSelectAsset(h.holding.id);
                  setSwitcherOpen(false);
                }}
                className={`text-left px-2.5 py-1.5 rounded-lg text-xs transition ${
                  h.holding.id === holding.id
                    ? "bg-white text-black font-semibold"
                    : "hover:bg-white/10 text-zinc-300"
                }`}
              >
                <div className="truncate">{h.holding.name}</div>
                <div className="text-[10px] opacity-70">{h.holding.symbol}</div>
              </button>
            ))}
          </div>
        )}

        {/* Hero Price Row */}
        <div className="flex items-start justify-between gap-3 pt-1 pb-3">
          <div>
            <div className="text-3xl sm:text-4xl font-bold tracking-tight text-white tabular-nums">
              <RollingNumber
                value={holding.currentPrice}
                prefix={sym}
                decimals={holding.currentPrice < 10 ? 3 : 2}
                colorMode={colorMode}
                trendDelta={priceDiff}
              />
            </div>
            <div
              className={`text-xs sm:text-sm font-medium mt-0.5 tabular-nums ${getTrendColorClass(
                priceDiff,
                colorMode
              )}`}
            >
              {isPositive ? "+" : ""}
              {priceDiff.toFixed(holding.currentPrice < 10 ? 3 : 2)} (
              {formatPct(item.dayChangePct)})
              <span className="text-zinc-500 ml-1.5">
                {holding.category === "CRYPTO" ? "24h" : "今日"}
              </span>
            </div>
          </div>
        </div>

        {/* Clean Timeframe Bar: 日 | 周 | 月 | 年 (+ 复权 for stocks) */}
        <div className="flex items-center gap-2 pb-2">
          <div className="flex-1 flex items-center justify-between rounded-full bg-[#111115] border border-white/[0.07] p-1">
            <div className="flex items-center gap-1">
              {PERIOD_PILLS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriod(p.id)}
                  className={`px-4 py-1 rounded-full text-xs font-medium transition whitespace-nowrap ${
                    period === p.id
                      ? "bg-[#222229] text-white font-semibold"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {isStock && (
              <DarkSelect
                value={fqMode}
                onChange={setFqMode}
                options={[
                  { value: "qfq", label: "前复权" },
                  { value: "none", label: "不复权" },
                  { value: "hfq", label: "后复权" },
                ]}
                className="rounded-full bg-white/5 hover:bg-white/10 border-white/10 px-3 py-1 text-[11px] font-medium text-zinc-200"
              />
            )}
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title="切换宽屏"
            className="w-8 h-8 rounded-full bg-[#111115] border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white shrink-0"
          >
            {expanded ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Pure-Black Candlestick Chart */}
        <AssetDetailChart
          holding={holding}
          colorMode={colorMode}
          showMA={showMA}
          chartStyle={chartStyle}
          period={period}
          fqMode={fqMode}
          onToggleMA={() => setShowMA((v) => !v)}
          onChangeChartStyle={setChartStyle}
        />

        {/* 3-Tab Strip: 加减仓 | 每日定投 | 交易记录 */}
        <div className="border-t border-b border-white/10 mt-2 grid grid-cols-3 text-center">
          {(
            [
              { id: "TRADE", label: "加减仓" },
              {
                id: "DCA",
                label: "每日定投",
                badge: Boolean(dcaEvaluation?.isDue),
              },
              {
                id: "HISTORY",
                label: `交易记录 (${holding.transactions.length})`,
              },
            ] as { id: DetailTab; label: string; badge?: boolean }[]
          ).map((t) => {
            const active = detailTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setDetailTab(t.id)}
                className={`relative py-3 text-xs sm:text-sm font-medium transition ${
                  active
                    ? "text-white font-semibold"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                <span className="inline-flex items-center gap-1">
                  {t.label}
                  {t.badge && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />
                  )}
                </span>
                {active && (
                  <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-10 h-0.5 bg-white rounded-full" />
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Contents */}
        <div className="py-4 space-y-4">
          {detailTab === "TRADE" && (
            <>
              {/* Position KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl bg-[#0E0E12] border border-white/10 p-3">
                  <div className="text-[11px] text-zinc-500">
                    持仓市值 ({baseCurrency})
                  </div>
                  <div className="text-sm font-bold text-white mt-1 tabular-nums">
                    {formatMoney(
                      item.displayMarketValue,
                      baseCurrency,
                      privacyMode
                    )}
                  </div>
                  <div className="text-[10px] text-zinc-500 mt-0.5">
                    占比 {item.weightPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded-xl bg-[#0E0E12] border border-white/10 p-3">
                  <div className="text-[11px] text-zinc-500">持仓均价 / 数量</div>
                  <div className="text-sm font-bold text-white mt-1 tabular-nums">
                    {sym}
                    {holding.avgCost.toLocaleString("en-US", {
                      maximumFractionDigits: 3,
                    })}
                  </div>
                  <div className="text-[10px] text-zinc-500 mt-0.5 tabular-nums">
                    持仓 {privacyMode ? "••••" : `${holding.quantity} ${unitLabel}`}
                  </div>
                </div>
                <div className="rounded-xl bg-[#0E0E12] border border-white/10 p-3">
                  <div className="text-[11px] text-zinc-500">当前浮盈 (含汇兑)</div>
                  <div
                    className={`text-sm font-bold mt-1 tabular-nums ${getTrendColorClass(
                      item.displayUnrealizedPnl,
                      colorMode
                    )}`}
                  >
                    {formatMoney(
                      item.displayUnrealizedPnl,
                      baseCurrency,
                      privacyMode,
                      { signed: true }
                    )}
                  </div>
                  <div className="text-[10px] text-zinc-500 mt-0.5">
                    收益率 {formatPct(item.unrealizedPnlPct)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#0E0E12] border border-white/10 p-3">
                  <div className="text-[11px] text-zinc-500">已实现盈亏 & 分红</div>
                  <div
                    className={`text-sm font-bold mt-1 tabular-nums ${getTrendColorClass(
                      holding.realizedPnl + holding.dividendsReceived,
                      colorMode
                    )}`}
                  >
                    {privacyMode
                      ? `${sym}••••`
                      : `${
                          holding.realizedPnl + holding.dividendsReceived >= 0
                            ? "+"
                            : "-"
                        }${sym}${Math.abs(
                          holding.realizedPnl + holding.dividendsReceived
                        ).toLocaleString("en-US", { maximumFractionDigits: 2 })}`}
                  </div>
                  <div className="text-[10px] text-zinc-500 mt-0.5 tabular-nums">
                    分红 {sym}
                    {holding.dividendsReceived.toLocaleString("en-US", {
                      maximumFractionDigits: 2,
                    })}
                  </div>
                </div>
              </div>

              {/* Longbridge-style Add / Reduce Position Order Pad */}
              <form
                onSubmit={handleTxSubmit}
                className="rounded-2xl bg-[#0E0E12] border border-white/10 p-3.5 sm:p-4 space-y-3.5"
              >
                {/* Segmented Buy / Sell / Dividend Switcher */}
                <div className="grid grid-cols-3 gap-1.5 bg-black p-1 rounded-xl border border-white/[0.08]">
                  {(
                    [
                      { id: "BUY", label: "买入加仓" },
                      { id: "SELL", label: "卖出减仓" },
                      { id: "DIVIDEND", label: "记录分红" },
                    ] as { id: TxType; label: string }[]
                  ).map((m) => {
                    const active = txType === m.id;
                    const activeClass =
                      m.id === "BUY"
                        ? buyBtnClass
                        : m.id === "SELL"
                        ? sellBtnClass
                        : "bg-violet-500 text-white";
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setTxType(m.id)}
                        className={`py-2 rounded-lg text-xs font-semibold transition ${
                          active
                            ? activeClass
                            : "text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                {/* Price Stepper Row */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400">
                      {txType === "DIVIDEND"
                        ? `每股分红 (${holding.currency})`
                        : `成交单价 (${holding.currency})`}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setTxPrice(String(holding.currentPrice))}
                        className="px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/10 text-sky-400 tabular-nums"
                      >
                        现价 {sym}
                        {holding.currentPrice}
                      </button>
                      {holding.avgCost > 0 && txType !== "DIVIDEND" && (
                        <button
                          type="button"
                          onClick={() => setTxPrice(String(holding.avgCost))}
                          className="px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/10 text-zinc-300 tabular-nums"
                        >
                          均价 {sym}
                          {holding.avgCost.toFixed(holding.avgCost < 10 ? 3 : 2)}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center bg-black border border-white/10 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => stepPrice(-1)}
                      className="w-11 h-10 flex items-center justify-center text-zinc-300 hover:bg-white/10 active:bg-white/15 border-r border-white/10 transition"
                      aria-label="减少价格"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={txPrice}
                      onChange={(e) => setTxPrice(e.target.value)}
                      placeholder={`${holding.currentPrice}`}
                      className="flex-1 bg-transparent px-3 h-10 text-center text-sm font-semibold text-white tabular-nums focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => stepPrice(1)}
                      className="w-11 h-10 flex items-center justify-center text-zinc-300 hover:bg-white/10 active:bg-white/15 border-l border-white/10 transition"
                      aria-label="增加价格"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Quantity Stepper + Longbridge Quick Position Pills */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400">
                      {txType === "DIVIDEND"
                        ? "分红基数/股数"
                        : `交易数量 (${unitLabel})`}
                    </span>
                    <span className="text-zinc-500 tabular-nums">
                      可操作持仓{" "}
                      {privacyMode
                        ? "••••"
                        : `${holding.quantity} ${unitLabel}`}
                    </span>
                  </div>
                  <div className="flex items-center bg-black border border-white/10 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => stepQty(-1)}
                      className="w-11 h-10 flex items-center justify-center text-zinc-300 hover:bg-white/10 active:bg-white/15 border-r border-white/10 transition"
                      aria-label="减少数量"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      required
                      value={txQty}
                      onChange={(e) => setTxQty(e.target.value)}
                      placeholder="0"
                      className="flex-1 bg-transparent px-3 h-10 text-center text-sm font-semibold text-white tabular-nums focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => stepQty(1)}
                      className="w-11 h-10 flex items-center justify-center text-zinc-300 hover:bg-white/10 active:bg-white/15 border-l border-white/10 transition"
                      aria-label="增加数量"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Quick Fraction / Lot Pills */}
                  <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                    {quickQtyOptions.map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => {
                          if (txType === "SELL") {
                            setTxQty(String(opt.value));
                          } else {
                            const cur =
                              Number.isFinite(parsedQty) && parsedQty > 0
                                ? parsedQty
                                : 0;
                            const next =
                              opt.label === "同仓"
                                ? opt.value
                                : Number((cur + opt.value).toFixed(4));
                            setTxQty(String(next));
                          }
                        }}
                        className="py-1.5 rounded-lg bg-[#16161C] hover:bg-[#22222B] border border-white/[0.08] text-[11px] font-medium text-zinc-200 tabular-nums transition"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Date, Fee & Note compact row */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-zinc-500 mb-1">
                      交易日期
                    </label>
                    <DarkDatePicker
                      value={txDate}
                      onChange={setTxDate}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-500 mb-1">
                      手续费 ({holding.currency})
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={txFee}
                      onChange={(e) => setTxFee(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-black border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white tabular-nums"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[10px] text-zinc-500 mb-1">
                      备注
                    </label>
                    <input
                      type="text"
                      value={txNote}
                      onChange={(e) => setTxNote(e.target.value)}
                      placeholder="回调加仓 / 止盈"
                      className="w-full bg-black border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                </div>

                {/* Longbridge Pre-Trade Summary Strip */}
                {orderStats && (
                  <div
                    className={`rounded-xl border px-3 py-2.5 text-[11px] tabular-nums space-y-1 ${
                      isSellInvalid
                        ? "bg-rose-500/10 border-rose-500/25 text-rose-300"
                        : "bg-black/70 border-white/[0.08] text-zinc-300"
                    }`}
                  >
                    {isSellInvalid ? (
                      <div>
                        超出当前持仓数量（最多可减仓 {holding.quantity}{" "}
                        {unitLabel}）
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-500">
                            {txType === "DIVIDEND" ? "分红净额" : "成交总额"}
                          </span>
                          <span className="text-white font-semibold">
                            {sym}
                            {orderStats.grossAmount.toLocaleString("en-US", {
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-500">操作后持仓</span>
                          <span className="text-zinc-100">
                            {Number(orderStats.nextQty.toFixed(4))} {unitLabel}
                          </span>
                        </div>
                        {txType === "BUY" && (
                          <div className="col-span-2 flex items-center justify-between pt-0.5 border-t border-white/[0.05]">
                            <span className="text-zinc-500">加仓后新均价</span>
                            <span className="text-sky-300 font-medium">
                              {sym}
                              {orderStats.nextCost.toFixed(
                                orderStats.nextCost < 10 ? 3 : 2
                              )}
                            </span>
                          </div>
                        )}
                        {txType === "SELL" &&
                          orderStats.estRealized !== null && (
                            <div className="col-span-2 flex items-center justify-between pt-0.5 border-t border-white/[0.05]">
                              <span className="text-zinc-500">预计实现盈亏</span>
                              <span
                                className={`font-semibold ${getTrendColorClass(
                                  orderStats.estRealized,
                                  colorMode
                                )}`}
                              >
                                {orderStats.estRealized >= 0 ? "+" : "-"}
                                {sym}
                                {Math.abs(orderStats.estRealized).toFixed(2)}
                              </span>
                            </div>
                          )}
                      </div>
                    )}
                  </div>
                )}

                {/* Longbridge Bold Full-Width Action Button */}
                <button
                  type="submit"
                  disabled={isSellInvalid}
                  className={`w-full py-3 rounded-xl text-sm font-bold transition disabled:opacity-40 ${
                    txType === "BUY"
                      ? buyBtnClass
                      : txType === "SELL"
                      ? sellBtnClass
                      : "bg-violet-500 hover:bg-violet-400 text-white"
                  }`}
                >
                  确认{TX_TYPE_LABEL[txType]}
                  {orderStats && !isSellInvalid
                    ? ` · ${sym}${orderStats.grossAmount.toLocaleString(
                        "en-US",
                        { maximumFractionDigits: 2 }
                      )}`
                    : ""}
                </button>

                {txFeedback && (
                  <div className="text-xs text-emerald-400 font-medium text-center">
                    {txFeedback}
                  </div>
                )}
              </form>

              {/* Manual price fallback */}
              <form
                onSubmit={handlePriceUpdate}
                className="rounded-xl bg-[#0E0E12] border border-white/10 p-3 flex items-center justify-between gap-3"
              >
                <span className="text-xs text-zinc-400 shrink-0">
                  手动校准现价 ({holding.currency})
                </span>
                <div className="flex items-center gap-2 flex-1 max-w-xs">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={manualPrice}
                    onChange={(e) => setManualPrice(e.target.value)}
                    placeholder={`当前 ${holding.currentPrice}`}
                    className="flex-1 bg-black border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-white/30"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-200 text-xs font-medium transition"
                  >
                    校准
                  </button>
                </div>
              </form>
            </>
          )}

          {detailTab === "DCA" && (
            <div className="space-y-3">
              {dcaPlan && !dcaEditing && dcaEvaluation ? (
                <div className="rounded-2xl bg-[#0E0E12] border border-white/10 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-amber-300" />
                        <span className="text-sm font-semibold text-white">
                          每日智能定投 · {DCA_STRATEGY_META[dcaPlan.strategy].shortLabel}
                        </span>
                        {dcaEvaluation.isDue ? (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 font-medium">
                            今日待投
                          </span>
                        ) : !dcaPlan.enabled ? (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-zinc-400">
                            已暂停
                          </span>
                        ) : (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                            今日已投
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400 mt-1">
                        每个交易日 · 基准 {sym}
                        {dcaPlan.baseAmount.toLocaleString()} · 下次 {dcaPlan.nextRunDate}
                      </div>
                    </div>

                    <span
                      className={`shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-full border tabular-nums ${
                        dcaEvaluation.signalTone === "BOOST"
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          : dcaEvaluation.signalTone === "REDUCE"
                          ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                          : dcaEvaluation.signalTone === "TAKE_PROFIT"
                          ? "bg-amber-500/20 text-amber-300 border-amber-400/40"
                          : "bg-white/10 text-zinc-300 border-white/15"
                      }`}
                    >
                      {dcaEvaluation.multiplier.toFixed(2).replace(/\.00$/, "")}×
                    </span>
                  </div>

                  <div className="rounded-xl bg-[#15151B] border border-white/[0.07] p-3 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-zinc-400">今日建议定投</span>
                      <div className="text-right tabular-nums">
                        <span className="text-base font-bold text-white">
                          {privacyMode
                            ? "••••"
                            : `${sym}${dcaEvaluation.suggestedAmount.toLocaleString()}`}
                        </span>
                        <span className="text-[11px] text-zinc-400 ml-1.5">
                          ≈ {privacyMode ? "••" : `${dcaEvaluation.suggestedQuantity} ${unitLabel}`}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      {dcaEvaluation.reason}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="text-[11px] text-zinc-500 tabular-nums">
                      累计执行 {dcaPlan.executedCount} 次 · 累计投入{" "}
                      {privacyMode
                        ? "••••"
                        : `${sym}${dcaPlan.totalInvested.toLocaleString()}`}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={dcaEvaluation.suggestedQuantity <= 0}
                        onClick={() => onExecuteDcaPlan?.(dcaPlan, dcaEvaluation)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-white text-black text-xs font-semibold hover:bg-zinc-200 disabled:opacity-40 transition"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        立即定投一笔
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleDcaPlan?.(dcaPlan.id)}
                        title={dcaPlan.enabled ? "暂停定投" : "恢复定投"}
                        className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-300"
                      >
                        {dcaPlan.enabled ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDcaEditing(true)}
                        title="修改定投参数"
                        className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-300"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteDcaPlan?.(dcaPlan.id)}
                        title="删除定投计划"
                        className="w-8 h-8 rounded-full bg-white/5 hover:bg-rose-500/20 flex items-center justify-center text-zinc-400 hover:text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!onSaveDcaPlan || parsedDcaAmount <= 0) return;
                    const tp = Number(dcaTakeProfitInput);
                    const nextPlan: DcaPlan = {
                      id: dcaPlan?.id || `dca-${holding.id}-${Date.now()}`,
                      assetId: holding.id,
                      frequency: "DAILY",
                      baseAmount: parsedDcaAmount,
                      strategy: dcaStrategy,
                      takeProfitPct:
                        Number.isFinite(tp) && tp > 0 ? tp : undefined,
                      enabled: dcaPlan?.enabled ?? true,
                      nextRunDate:
                        dcaPlan?.nextRunDate ||
                        computeInitialNextRunDate("DAILY"),
                      lastExecutedDate: dcaPlan?.lastExecutedDate,
                      executedCount: dcaPlan?.executedCount ?? 0,
                      totalInvested: dcaPlan?.totalInvested ?? 0,
                      createdAt: dcaPlan?.createdAt || getTodayDateStr(),
                    };
                    onSaveDcaPlan(nextPlan);
                    setDcaEditing(false);
                  }}
                  className="rounded-2xl bg-[#0E0E12] border border-white/10 p-4 space-y-3.5"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      <span className="text-sm font-semibold text-white">
                        {dcaPlan ? "调整每日定投参数" : "开启每日智能定投"}
                      </span>
                    </div>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-zinc-400">
                      每个交易日
                    </span>
                  </div>

                  {/* Strategy pills */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] text-zinc-400">智能策略</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        ["MA_DEVIATION", "DRAWDOWN_BOOST", "FIXED"] as DcaStrategy[]
                      ).map((st) => {
                        const active = dcaStrategy === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setDcaStrategy(st)}
                            className={`py-2 px-2 rounded-xl text-[11px] font-medium border transition ${
                              active
                                ? "bg-amber-400/15 border-amber-300/60 text-amber-200 font-semibold"
                                : "bg-[#15151B] border-white/10 text-zinc-400 hover:text-zinc-200"
                            }`}
                          >
                            {DCA_STRATEGY_META[st].shortLabel}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      {DCA_STRATEGY_META[dcaStrategy].desc}
                    </p>
                  </div>

                  {/* Daily Amount & Optional Take-Profit */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] text-zinc-400">
                        每日基准金额 ({holding.currency})
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400">
                          {sym}
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={dcaAmountInput}
                          onChange={(e) =>
                            setDcaAmountInput(
                              e.target.value.replace(/[^0-9.]/g, "")
                            )
                          }
                          placeholder="1000"
                          className="w-full rounded-xl bg-[#15151B] border border-white/15 pl-7 pr-3 py-2 text-xs sm:text-sm text-white tabular-nums focus:outline-none focus:border-amber-300/60"
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-zinc-400">
                        止盈减投阈值 (可选)
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={dcaTakeProfitInput}
                          onChange={(e) =>
                            setDcaTakeProfitInput(
                              e.target.value.replace(/[^0-9.]/g, "")
                            )
                          }
                          placeholder="如 25"
                          className="w-full rounded-xl bg-[#15151B] border border-white/15 px-3 pr-7 py-2 text-xs sm:text-sm text-white tabular-nums focus:outline-none focus:border-amber-300/60"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400">
                          %
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Quick amount presets */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(holding.currency === "USD"
                      ? [50, 100, 300, 500]
                      : [200, 500, 1000, 2000]
                    ).map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setDcaAmountInput(String(amt))}
                        className={`px-2.5 py-1 rounded-lg text-[11px] border tabular-nums transition ${
                          Number(dcaAmountInput) === amt
                            ? "bg-white text-black border-white font-semibold"
                            : "bg-[#15151B] border-white/10 text-zinc-400 hover:text-white"
                        }`}
                      >
                        {sym}
                        {amt}
                      </button>
                    ))}
                  </div>

                  {/* Backtest preview */}
                  {dcaBacktest && (
                    <div className="rounded-xl bg-[#15151B] border border-white/[0.07] p-3 grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <div className="text-zinc-500">普通每日定投</div>
                        <div className="text-zinc-200 font-semibold tabular-nums mt-0.5">
                          均价 {sym}
                          {dcaBacktest.fixedAvgCost.toFixed(2)} (
                          {dcaBacktest.fixedReturnPct >= 0 ? "+" : ""}
                          {dcaBacktest.fixedReturnPct.toFixed(1)}%)
                        </div>
                      </div>
                      <div>
                        <div className="text-amber-300">
                          {DCA_STRATEGY_META[dcaStrategy].shortLabel}
                        </div>
                        <div className="text-white font-semibold tabular-nums mt-0.5">
                          均价 {sym}
                          {dcaBacktest.smartAvgCost.toFixed(2)} (
                          {dcaBacktest.smartReturnPct >= 0 ? "+" : ""}
                          {dcaBacktest.smartReturnPct.toFixed(1)}%)
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    {dcaPlan && (
                      <button
                        type="button"
                        onClick={() => setDcaEditing(false)}
                        className="px-3.5 py-1.5 rounded-full text-xs text-zinc-300 bg-white/5 hover:bg-white/10"
                      >
                        取消
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={parsedDcaAmount <= 0}
                      className="px-4 py-1.5 rounded-full text-xs font-semibold bg-white text-black hover:bg-zinc-200 disabled:opacity-40"
                    >
                      {dcaPlan ? "保存设置" : "开启每日定投"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {detailTab === "HISTORY" && (
            <div className="rounded-2xl bg-[#0E0E12] border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200">
                  全部加仓 / 减仓 / 分红流水 ({sortedTransactions.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteHolding(holding.id);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  移除标的
                </button>
              </div>
              {sortedTransactions.length === 0 ? (
                <p className="text-xs text-zinc-500 py-6 text-center">
                  暂无流水记录，切到「加减仓」即可记一笔，系统会自动补全初始底仓并重算成本。
                </p>
              ) : (
                <div className="space-y-2">
                  {sortedTransactions.map((tx) => {
                    const badgeClass =
                      tx.type === "BUY" || tx.type === "DEPOSIT"
                        ? "bg-rose-500/15 text-rose-300 border-rose-500/25"
                        : tx.type === "SELL" || tx.type === "WITHDRAW"
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/25"
                        : "bg-violet-500/15 text-violet-300 border-violet-500/25";
                    const totalAmt = tx.quantity * tx.price;
                    return (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between gap-2 text-xs bg-black border border-white/10 rounded-xl px-3 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`px-2 py-0.5 rounded border font-medium shrink-0 ${badgeClass}`}
                          >
                            {TX_TYPE_LABEL[tx.type]}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-zinc-300 font-medium tabular-nums">
                                {tx.date}
                              </span>
                              <span className="text-zinc-500 truncate max-w-[160px]">
                                {tx.note}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-500 tabular-nums mt-0.5">
                              {privacyMode
                                ? "••••"
                                : `${tx.quantity} × ${sym}${tx.price}${
                                    tx.fee > 0 ? ` · 费 ${sym}${tx.fee}` : ""
                                  }`}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <div className="tabular-nums text-right">
                            <div className="text-zinc-100 font-semibold">
                              {privacyMode
                                ? "••••"
                                : `${sym}${totalAmt.toLocaleString("en-US", {
                                    maximumFractionDigits: 2,
                                  })}`}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteTransaction(holding.id, tx.id)}
                            title="撤销该笔记录并重算持仓"
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
