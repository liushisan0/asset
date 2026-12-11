import {
  AssetCategory,
  AssetHolding,
  ColorSchemeMode,
  Currency,
  FXRates,
  PortfolioSnapshot,
  PortfolioState,
  TimeRange,
  Transaction,
} from "@/types/asset";

export const CATEGORY_META: Record<
  AssetCategory,
  {
    label: string;
    shortLabel: string;
    color: string;
    marketHours: string;
  }
> = {
  A_SHARE: {
    label: "A股",
    shortLabel: "A股",
    color: "#38BDF8",
    marketHours: "09:30–15:00 CST",
  },
  HK_STOCK: {
    label: "港股",
    shortLabel: "港股",
    color: "#FB7185",
    marketHours: "09:30–16:00 HKT",
  },
  US_STOCK: {
    label: "美股",
    shortLabel: "美股",
    color: "#818CF8",
    marketHours: "21:30–04:00 CST",
  },
  CRYPTO: {
    label: "Crypto",
    shortLabel: "Crypto",
    color: "#F59E0B",
    marketHours: "7×24h 实时",
  },
  CASH: {
    label: "现金",
    shortLabel: "现金",
    color: "#34D399",
    marketHours: "活期/现金",
  },
};

export const CURRENCY_SYMBOL: Record<Currency, string> = {
  CNY: "¥",
  USD: "$",
  HKD: "HK$",
};

export function toCNYRate(currency: Currency, fx: FXRates): number {
  if (currency === "CNY") return 1;
  if (currency === "USD") return fx.USD_CNY;
  return fx.HKD_CNY;
}

export function convertCurrency(
  amount: number,
  from: Currency,
  to: Currency,
  fx: FXRates
): number {
  if (from === to) return amount;
  const inCNY = amount * toCNYRate(from, fx);
  return inCNY / toCNYRate(to, fx);
}

export interface ComputedHolding {
  holding: AssetHolding;
  nativeMarketValue: number;
  nativeCostValue: number;
  nativeDayPnl: number;
  nativeUnrealizedPnl: number;
  nativeTotalPnl: number;
  dayChangePct: number;
  unrealizedPnlPct: number;
  displayMarketValue: number;
  displayCostValue: number;
  displayDayPnl: number;
  displayUnrealizedPnl: number;
  displayTotalPnl: number;
  fxImpactDisplay: number;
  priceImpactDisplay: number;
  weightPct: number;
}

export interface PortfolioSummary {
  totalMarketValue: number;
  dayPnl: number;
  dayPnlPct: number;
  totalUnrealizedPnl: number;
  totalUnrealizedPnlPct: number;
  totalDividends: number;
  totalFxImpact: number;
  computedHoldings: ComputedHolding[];
  categoryBreakdown: {
    category: AssetCategory;
    label: string;
    value: number;
    pct: number;
    dayPnl: number;
    color: string;
  }[];
  currencyExposure: {
    currency: Currency;
    value: number;
    pct: number;
  }[];
}

export function stripCashHoldings(state: PortfolioState): PortfolioState {
  return {
    ...state,
    holdings: state.holdings.filter((h) => h.category !== "CASH"),
  };
}

export function computePortfolioSummary(
  holdings: AssetHolding[],
  baseCurrency: Currency,
  fx: FXRates
): PortfolioSummary {
  let totalMarketValue = 0;
  let dayPnl = 0;
  let totalUnrealizedPnl = 0;
  let totalCostValue = 0;
  let totalDividends = 0;
  let totalFxImpact = 0;

  const nonCashHoldings = holdings.filter((h) => h.category !== "CASH");

  const rawComputed = nonCashHoldings.map((h) => {
    const nativeMarketValue = h.quantity * h.currentPrice;
    const nativeCostValue = h.quantity * h.avgCost;
    const nativeDayPnl = h.quantity * (h.currentPrice - h.prevClosePrice);
    const nativeUnrealizedPnl = nativeMarketValue - nativeCostValue;
    const nativeTotalPnl =
      nativeUnrealizedPnl + h.dividendsReceived + h.realizedPnl;

    const dayChangePct =
      h.prevClosePrice > 0
        ? ((h.currentPrice - h.prevClosePrice) / h.prevClosePrice) * 100
        : 0;
    const unrealizedPnlPct =
      nativeCostValue > 0 ? (nativeUnrealizedPnl / nativeCostValue) * 100 : 0;

    const displayMarketValue = convertCurrency(
      nativeMarketValue,
      h.currency,
      baseCurrency,
      fx
    );
    const displayCostValue = convertCurrency(
      nativeCostValue,
      h.currency,
      baseCurrency,
      fx
    );
    const displayDayPnl = convertCurrency(
      nativeDayPnl,
      h.currency,
      baseCurrency,
      fx
    );
    const displayUnrealizedPnl = convertCurrency(
      nativeUnrealizedPnl,
      h.currency,
      baseCurrency,
      fx
    );
    const displayTotalPnl = convertCurrency(
      nativeTotalPnl,
      h.currency,
      baseCurrency,
      fx
    );

    const currentFxToCNY = toCNYRate(h.currency, fx);
    const fxImpactCNY = nativeMarketValue * (currentFxToCNY - h.avgBuyFxToCNY);
    const fxImpactDisplay = convertCurrency(
      fxImpactCNY,
      "CNY",
      baseCurrency,
      fx
    );
    const priceImpactDisplay = convertCurrency(
      nativeUnrealizedPnl * h.avgBuyFxToCNY,
      "CNY",
      baseCurrency,
      fx
    );

    totalMarketValue += displayMarketValue;
    dayPnl += displayDayPnl;
    totalUnrealizedPnl += convertCurrency(
      nativeUnrealizedPnl,
      h.currency,
      baseCurrency,
      fx
    );
    totalCostValue += displayCostValue;
    totalDividends += convertCurrency(
      h.dividendsReceived,
      h.currency,
      baseCurrency,
      fx
    );
    totalFxImpact += fxImpactDisplay;

    return {
      holding: h,
      nativeMarketValue,
      nativeCostValue,
      nativeDayPnl,
      nativeUnrealizedPnl,
      nativeTotalPnl,
      dayChangePct,
      unrealizedPnlPct,
      displayMarketValue,
      displayCostValue,
      displayDayPnl,
      displayUnrealizedPnl,
      displayTotalPnl,
      fxImpactDisplay,
      priceImpactDisplay,
      weightPct: 0,
    };
  });

  const computedHoldings = rawComputed.map((item) => ({
    ...item,
    weightPct:
      totalMarketValue <= 0
        ? 0
        : (item.displayMarketValue / totalMarketValue) * 100,
  }));

  const prevTotal = totalMarketValue - dayPnl;
  const dayPnlPct = prevTotal > 0 ? (dayPnl / prevTotal) * 100 : 0;
  const totalUnrealizedPnlPct =
    totalCostValue > 0 ? (totalUnrealizedPnl / totalCostValue) * 100 : 0;

  const categoryMap = new Map<
    AssetCategory,
    { value: number; dayPnl: number }
  >();
  const currencyMap = new Map<Currency, number>();

  for (const item of computedHoldings) {
    const cat = item.holding.category;
    const prev = categoryMap.get(cat) ?? { value: 0, dayPnl: 0 };
    categoryMap.set(cat, {
      value: prev.value + item.displayMarketValue,
      dayPnl: prev.dayPnl + item.displayDayPnl,
    });

    const curPrev = currencyMap.get(item.holding.currency) ?? 0;
    currencyMap.set(item.holding.currency, curPrev + item.displayMarketValue);
  }

  const categoryBreakdown = Array.from(categoryMap.entries())
    .map(([category, stats]) => {
      const meta = CATEGORY_META[category];
      return {
        category,
        label: meta.shortLabel,
        value: stats.value,
        pct: totalMarketValue <= 0 ? 0 : (stats.value / totalMarketValue) * 100,
        dayPnl: stats.dayPnl,
        color: meta.color,
      };
    })
    .sort((a, b) => b.value - a.value);

  const currencyExposure = Array.from(currencyMap.entries())
    .map(([currency, value]) => ({
      currency,
      value,
      pct: totalMarketValue > 0 ? (value / totalMarketValue) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);

  return {
    totalMarketValue,
    dayPnl,
    dayPnlPct,
    totalUnrealizedPnl,
    totalUnrealizedPnlPct,
    totalDividends,
    totalFxImpact,
    computedHoldings,
    categoryBreakdown,
    currencyExposure,
  };
}

export function filterHistoryByRange(
  history: PortfolioSnapshot[],
  range: TimeRange
): PortfolioSnapshot[] {
  if (history.length === 0 || range === "ALL") return history;
  const counts: Record<Exclude<TimeRange, "ALL">, number> = {
    "1D": 2,
    "1W": 7,
    "1M": 30,
    YTD: 90,
    "1Y": 180,
  };
  const take = counts[range];
  return history.slice(-Math.min(take, history.length));
}

export function formatMoney(
  value: number,
  currency: Currency,
  privacyMode: boolean,
  options?: { signed?: boolean; compact?: boolean }
): string {
  if (privacyMode) return `${CURRENCY_SYMBOL[currency]}••••••`;
  const sign =
    options?.signed && value > 0 ? "+" : value < 0 ? "-" : "";
  const absVal = Math.abs(value);

  if (options?.compact) {
    if (absVal >= 1_000_000) {
      return `${sign}${CURRENCY_SYMBOL[currency]}${(absVal / 1_000_000).toFixed(2)}M`;
    }
    if (absVal >= 10_000 && currency === "CNY") {
      return `${sign}${CURRENCY_SYMBOL[currency]}${(absVal / 10_000).toFixed(2)}万`;
    }
    if (absVal >= 10_000) {
      return `${sign}${CURRENCY_SYMBOL[currency]}${(absVal / 1_000).toFixed(1)}K`;
    }
  }

  return `${sign}${CURRENCY_SYMBOL[currency]}${absVal.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPct(value: number, signed = true): string {
  const prefix = signed && value > 0 ? "+" : "";
  return `${prefix}${value.toFixed(2)}%`;
}

export function getTrendColorClass(
  value: number,
  mode: ColorSchemeMode
): string {
  if (Math.abs(value) < 0.0001) return "text-zinc-400";
  const isPositive = value > 0;
  if (mode === "CN") {
    return isPositive ? "text-rose-400" : "text-emerald-400";
  }
  return isPositive ? "text-emerald-400" : "text-rose-400";
}

export function getTrendHex(value: number, mode: ColorSchemeMode): string {
  const isPositive = value >= 0;
  if (mode === "CN") return isPositive ? "#EF4444" : "#22C55E";
  return isPositive ? "#22C55E" : "#EF4444";
}

export function recomputeHoldingFromLedger(transactions: Transaction[]): {
  quantity: number;
  avgCost: number;
  realizedPnl: number;
  dividendsReceived: number;
} {
  // Transactions are stored newest-first; reverse before stable date sort so same-day trades replay in creation order
  const ordered = [...transactions]
    .reverse()
    .sort((a, b) => a.date.localeCompare(b.date));

  let qty = 0;
  let totalCost = 0;
  let realizedPnl = 0;
  let dividendsReceived = 0;

  for (const tx of ordered) {
    const q = Math.max(0, Number(tx.quantity) || 0);
    const p = Math.max(0, Number(tx.price) || 0);
    const fee = Math.max(0, Number(tx.fee) || 0);

    if (tx.type === "BUY" || tx.type === "DEPOSIT") {
      totalCost += q * p + fee;
      qty += q;
    } else if (tx.type === "SELL" || tx.type === "WITHDRAW") {
      if (qty <= 0) continue;
      const soldQty = Math.min(qty, q);
      const avgUnitCost = totalCost / qty;
      realizedPnl += soldQty * (p - avgUnitCost) - fee;
      totalCost = Math.max(0, totalCost - soldQty * avgUnitCost);
      qty = Math.max(0, qty - soldQty);
    } else if (tx.type === "DIVIDEND") {
      dividendsReceived += q * p - fee;
    }
  }

  const avgCost = qty > 0 ? totalCost / qty : 0;
  return {
    quantity: Number(qty.toFixed(6)),
    avgCost: Number(avgCost.toFixed(4)),
    realizedPnl: Number(realizedPnl.toFixed(2)),
    dividendsReceived: Number(dividendsReceived.toFixed(2)),
  };
}
