"use client";

import React, { useCallback, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Maximize2,
  Minimize2,
  PlusCircle,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  Account,
  ColorSchemeMode,
  Currency,
  FXRates,
  TxType,
} from "@/types/asset";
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
  CandlePoint,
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
}

type DetailTab = "TRADE" | "HISTORY" | "DIAGNOSIS";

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
}: AssetDetailModalProps) {
  const [detailTab, setDetailTab] = useState<DetailTab>("TRADE");
  const [period, setPeriod] = useState<KlinePeriod>("day");
  const [fqMode, setFqMode] = useState<AdjustMode>("qfq");
  const [chartStyle, setChartStyle] = useState<ChartStyleMode>("CANDLE");
  const [showMA, setShowMA] = useState(false);
  const [showTrendOverlays, setShowTrendOverlays] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [taMenuOpen, setTaMenuOpen] = useState(false);
  const [candles, setCandles] = useState<CandlePoint[]>([]);
  const [analysisTimestamp, setAnalysisTimestamp] = useState<string | null>(
    null
  );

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

  const handleCandlesLoaded = useCallback((pts: CandlePoint[]) => {
    setCandles(pts);
  }, []);

  const iqSignals = useMemo(() => {
    if (!item || candles.length < 10) return null;
    const recent = candles.slice(-60);
    const minVal = Math.min(...recent.map((c) => c.low));
    const maxVal = Math.max(...recent.map((c) => c.high));
    const support = minVal + (maxVal - minVal) * 0.14;
    const resistance = maxVal - (maxVal - minVal) * 0.04;

    const last = candles[candles.length - 1].close;
    const avg5 =
      candles.slice(-5).reduce((a, c) => a + c.close, 0) /
      Math.min(5, candles.length);
    const avg20 =
      candles.slice(-20).reduce((a, c) => a + c.close, 0) /
      Math.min(20, candles.length);

    const trend =
      last > avg5 && avg5 > avg20
        ? "多头排列上行"
        : last < avg5 && avg5 < avg20
        ? "空头承压下行"
        : "区间震荡整理";

    return { support, resistance, avg5, avg20, trend };
  }, [item, candles]);

  if (!item) return null;

  const { holding } = item;
  const sym = CURRENCY_SYMBOL[holding.currency];
  const acc = accounts.find((a) => a.id === holding.accountId);
  const priceDiff = holding.currentPrice - holding.prevClosePrice;
  const isPositive = priceDiff >= 0;
  const isStock =
    holding.category === "A_SHARE" ||
    holding.category === "US_STOCK" ||
    holding.category === "HK_STOCK";
  const unitLabel = holding.category === "CRYPTO" ? "枚" : "股";

  // Live preview of the pending add/reduce operation
  const parsedQty = Number(txQty);
  const parsedPrice = Number(txPrice || holding.currentPrice);
  const parsedFee = Math.max(0, Number(txFee) || 0);
  const isSellInvalid =
    txType === "SELL" &&
    Number.isFinite(parsedQty) &&
    parsedQty > holding.quantity;

  const tradePreview = (() => {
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
          : 0;
      return `预计支出 ${sym}${(grossAmount + parsedFee).toLocaleString(
        "en-US",
        { maximumFractionDigits: 2 }
      )} · 加仓后 ${Number(nextQty.toFixed(4))} ${unitLabel} · 新均价 ${sym}${nextCost.toFixed(
        nextCost < 10 ? 3 : 2
      )}`;
    }
    if (txType === "SELL") {
      if (isSellInvalid) {
        return `超出当前持仓数量（最多可减仓 ${holding.quantity} ${unitLabel}）`;
      }
      const nextQty = Math.max(0, holding.quantity - parsedQty);
      const estRealized =
        parsedQty * (parsedPrice - holding.avgCost) - parsedFee;
      return `预计回笼 ${sym}${(grossAmount - parsedFee).toLocaleString(
        "en-US",
        { maximumFractionDigits: 2 }
      )} · 减仓后剩余 ${Number(nextQty.toFixed(4))} ${unitLabel} · 本笔实现盈亏 ${
        estRealized >= 0 ? "+" : "-"
      }${sym}${Math.abs(estRealized).toFixed(2)}`;
    }
    return `预计分红净收入 ${sym}${Math.max(0, grossAmount - parsedFee).toFixed(
      2
    )}`;
  })();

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

  const handleRunAnalysis = () => {
    setShowTrendOverlays(true);
    setShowMA(true);
    setDetailTab("DIAGNOSIS");
    setAnalysisTimestamp(
      new Date().toLocaleTimeString("zh-CN", {
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    );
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
        className={`flex-1 overflow-y-auto pb-24 ${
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
          showTrendOverlays={showTrendOverlays}
          showMA={showMA}
          chartStyle={chartStyle}
          period={period}
          fqMode={fqMode}
          onToggleMA={() => setShowMA((v) => !v)}
          onToggleOverlays={() => setShowTrendOverlays((v) => !v)}
          onChangeChartStyle={setChartStyle}
          onCandlesLoaded={handleCandlesLoaded}
        />

        {/* 3-Tab Strip: 加减仓 | 交易记录 | 技术诊断 */}
        <div className="border-t border-b border-white/10 mt-2 grid grid-cols-3 text-center">
          {(
            [
              { id: "TRADE", label: "加减仓" },
              {
                id: "HISTORY",
                label: `交易记录 (${holding.transactions.length})`,
              },
              { id: "DIAGNOSIS", label: "技术诊断" },
            ] as { id: DetailTab; label: string }[]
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
                {t.label}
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
                    占比 {item.weightPct.toFixed(1)}% · {acc?.name ?? "本地"}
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

              {/* Dedicated Add / Reduce / Dividend Recorder */}
              <form
                onSubmit={handleTxSubmit}
                className="rounded-2xl bg-[#0E0E12] border border-white/10 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                    <PlusCircle className="w-3.5 h-3.5 text-zinc-400" />
                    记录加仓 / 减仓 / 分红（自动重算均价与盈亏）
                  </div>
                  <div className="inline-flex rounded-full bg-black p-0.5 border border-white/10 text-xs">
                    {(
                      [
                        { id: "BUY", label: "+ 加仓" },
                        { id: "SELL", label: "- 减仓" },
                        { id: "DIVIDEND", label: "$ 分红" },
                      ] as { id: TxType; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setTxType(m.id)}
                        className={`px-3 py-1 rounded-full font-medium transition ${
                          txType === m.id
                            ? m.id === "BUY"
                              ? "bg-white text-black font-semibold"
                              : m.id === "SELL"
                              ? "bg-amber-400 text-black font-semibold"
                              : "bg-violet-400 text-black font-semibold"
                            : "text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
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
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] text-zinc-500">
                        {txType === "DIVIDEND"
                          ? "分红基数/股数"
                          : `数量 (${unitLabel})`}
                      </label>
                      {txType === "SELL" && holding.quantity > 0 && (
                        <div className="flex items-center gap-1 text-[10px]">
                          <button
                            type="button"
                            onClick={() =>
                              setTxQty(
                                String(Number((holding.quantity * 0.5).toFixed(4)))
                              )
                            }
                            className="text-amber-400 hover:underline"
                          >
                            半仓
                          </button>
                          <button
                            type="button"
                            onClick={() => setTxQty(String(holding.quantity))}
                            className="text-amber-400 hover:underline"
                          >
                            全仓
                          </button>
                        </div>
                      )}
                    </div>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      required
                      value={txQty}
                      onChange={(e) => setTxQty(e.target.value)}
                      placeholder="输入数量"
                      className="w-full bg-black border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white tabular-nums"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] text-zinc-500">
                        {txType === "DIVIDEND"
                          ? `每股分红 (${holding.currency})`
                          : `成交单价 (${holding.currency})`}
                      </label>
                      <button
                        type="button"
                        onClick={() => setTxPrice(String(holding.currentPrice))}
                        className="text-[10px] text-sky-400 hover:underline"
                      >
                        用现价
                      </button>
                    </div>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={txPrice}
                      onChange={(e) => setTxPrice(e.target.value)}
                      placeholder={`${holding.currentPrice}`}
                      className="w-full bg-black border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-500 mb-1">
                      手续费/税费 (可选)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={txFee}
                      onChange={(e) => setTxFee(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-black border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={txNote}
                    onChange={(e) => setTxNote(e.target.value)}
                    placeholder="备注（如：回调加仓、分批止盈、中报分红）"
                    className="flex-1 bg-black border border-white/10 rounded-lg px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={isSellInvalid}
                    className="px-4 py-2 rounded-lg bg-white disabled:opacity-40 text-black text-xs font-semibold hover:bg-zinc-200 transition shrink-0"
                  >
                    确认记录{TX_TYPE_LABEL[txType]}
                  </button>
                </div>

                {tradePreview && (
                  <div
                    className={`text-[11px] tabular-nums ${
                      isSellInvalid ? "text-rose-400" : "text-zinc-400"
                    }`}
                  >
                    {tradePreview}
                  </div>
                )}

                {txFeedback && (
                  <div className="text-xs text-emerald-400 font-medium">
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

          {detailTab === "DIAGNOSIS" && (
            <div className="rounded-2xl bg-[#0E0E12] border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  技术与持仓诊断
                </div>
                {analysisTimestamp && (
                  <span className="text-[11px] text-zinc-500">
                    分析于 {analysisTimestamp}
                  </span>
                )}
              </div>

              {iqSignals ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl bg-black border border-white/10 p-3">
                    <div className="text-zinc-500">均线趋势判定</div>
                    <div className="text-sm font-bold text-white mt-1">
                      {iqSignals.trend}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-1 tabular-nums">
                      MA5 {sym}
                      {iqSignals.avg5.toFixed(2)} · MA20 {sym}
                      {iqSignals.avg20.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-black border border-white/10 p-3">
                    <div className="text-zinc-500">近期支撑 / 阻力区</div>
                    <div className="text-sm font-bold text-teal-400 mt-1 tabular-nums">
                      支撑 {sym}
                      {iqSignals.support.toFixed(2)}
                    </div>
                    <div className="text-[11px] text-amber-400 mt-1 tabular-nums">
                      阻力 {sym}
                      {iqSignals.resistance.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-black border border-white/10 p-3">
                    <div className="text-zinc-500">成本安全垫</div>
                    <div
                      className={`text-sm font-bold mt-1 tabular-nums ${getTrendColorClass(
                        item.unrealizedPnlPct,
                        colorMode
                      )}`}
                    >
                      {formatPct(item.unrealizedPnlPct)}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-1">
                      占总市值 {item.weightPct.toFixed(1)}%
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-zinc-400">
                  点击底部「运行分析」，自动计算当前周期的支撑阻力与均线状态。
                </p>
              )}
              <p className="text-[11px] text-zinc-500">
                提示：以上技术信号基于历史 K 线统计自动生成，仅作复盘参考，不构成投资建议。
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Fixed Action Bar */}
      <div className="sticky bottom-0 z-30 bg-black/90 backdrop-blur-xl border-t border-white/10">
        <div
          className={`${
            expanded ? "max-w-5xl" : "max-w-3xl"
          } mx-auto px-4 sm:px-6 py-3 flex items-center gap-3`}
        >
          <div className="relative">
            <button
              type="button"
              onClick={() => setTaMenuOpen((v) => !v)}
              className="inline-flex items-center gap-2 bg-[#141418] hover:bg-[#1E1E24] border border-white/15 rounded-full px-4 py-2.5 text-xs font-medium text-zinc-100 transition"
            >
              <span>
                {isStock
                  ? fqMode === "qfq"
                    ? "经典TA · 前复权"
                    : fqMode === "none"
                    ? "经典TA · 不复权"
                    : "经典TA · 后复权"
                  : chartStyle === "CANDLE"
                  ? "经典TA · 蜡烛图"
                  : "经典TA · 走势线"}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
            </button>

            {taMenuOpen && (
              <div className="absolute bottom-full left-0 mb-2 w-40 rounded-xl bg-[#16161D] border border-white/15 shadow-2xl py-1 z-40">
                {(isStock
                  ? [
                      { id: "qfq", label: "经典TA · 前复权" },
                      { id: "none", label: "经典TA · 不复权" },
                      { id: "hfq", label: "经典TA · 后复权" },
                    ]
                  : [
                      { id: "CANDLE", label: "经典TA · 蜡烛图" },
                      { id: "LINE", label: "经典TA · 走势线" },
                    ]
                ).map((opt) => {
                  const active = isStock
                    ? fqMode === opt.id
                    : chartStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        if (isStock) setFqMode(opt.id as AdjustMode);
                        else setChartStyle(opt.id as ChartStyleMode);
                        setTaMenuOpen(false);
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
            onClick={handleRunAnalysis}
            className="flex-1 py-2.5 rounded-full bg-white hover:bg-zinc-200 text-black text-sm font-semibold transition"
          >
            运行分析
          </button>
        </div>
      </div>
    </div>
  );
}
