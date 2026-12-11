import { AssetHolding, DcaFrequency, DcaPlan, DcaStrategy } from "@/types/asset";

export interface SmartDcaEvaluation {
  multiplier: number;
  suggestedAmount: number;
  suggestedQuantity: number;
  ma20: number | null;
  deviationPct: number | null;
  pnlPct: number | null;
  reason: string;
  signalTone: "BOOST" | "NORMAL" | "REDUCE" | "TAKE_PROFIT";
  isDue: boolean;
}

export interface DcaBacktestResult {
  periods: number;
  fixedInvested: number;
  fixedShares: number;
  fixedAvgCost: number;
  fixedReturnPct: number;
  smartInvested: number;
  smartShares: number;
  smartAvgCost: number;
  smartReturnPct: number;
}

export const DCA_FREQUENCY_LABELS: Record<DcaFrequency, string> = {
  DAILY: "每个交易日",
  WEEKLY: "每周",
  BIWEEKLY: "每两周",
  MONTHLY: "每月",
};

export const DCA_STRATEGY_META: Record<
  DcaStrategy,
  { label: string; shortLabel: string; desc: string }
> = {
  MA_DEVIATION: {
    label: "均线偏离加码",
    shortLabel: "均线智能",
    desc: "低于20日均线自动加码(最高1.5×)，高于均线适当减投(最低0.5×)",
  },
  DRAWDOWN_BOOST: {
    label: "成本回撤加码",
    shortLabel: "回撤加码",
    desc: "现价低于持仓成本或近期高点时加码摊薄成本，盈利丰厚时减投",
  },
  FIXED: {
    label: "固定金额定投",
    shortLabel: "固定定投",
    desc: "每期严格按设定基准金额买入，纪律化积累筹码",
  },
};

export const WEEKDAY_LABELS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseDateSafe(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map((n) => Number(n));
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}

/**
 * Compute the next scheduled execution date strictly after `fromDate` (or today).
 */
export function advanceNextRunDate(
  frequency: DcaFrequency,
  fromDateStr: string = getTodayDateStr(),
  dayOfWeek = 1,
  dayOfMonth = 1
): string {
  const base = parseDateSafe(fromDateStr);
  const next = new Date(base);

  if (frequency === "DAILY") {
    next.setDate(next.getDate() + 1);
    while (next.getDay() === 0 || next.getDay() === 6) {
      next.setDate(next.getDate() + 1);
    }
    return formatDate(next);
  }

  if (frequency === "WEEKLY" || frequency === "BIWEEKLY") {
    const stepDays = frequency === "WEEKLY" ? 7 : 14;
    next.setDate(next.getDate() + stepDays);
    const diff = (dayOfWeek - next.getDay() + 7) % 7;
    if (diff !== 0 && frequency === "WEEKLY") {
      next.setDate(next.getDate() + diff - 7);
      if (next <= base) next.setDate(next.getDate() + 7);
    }
    return formatDate(next);
  }

  // MONTHLY
  const clampedDay = Math.min(28, Math.max(1, dayOfMonth));
  next.setMonth(next.getMonth() + 1, clampedDay);
  return formatDate(next);
}

export function computeInitialNextRunDate(
  frequency: DcaFrequency,
  dayOfWeek = 1,
  dayOfMonth = 1
): string {
  const today = new Date();
  if (frequency === "DAILY") {
    if (today.getDay() === 0) today.setDate(today.getDate() + 1);
    if (today.getDay() === 6) today.setDate(today.getDate() + 2);
    return formatDate(today);
  }
  if (frequency === "WEEKLY" || frequency === "BIWEEKLY") {
    const diff = (dayOfWeek - today.getDay() + 7) % 7;
    const target = new Date(today);
    target.setDate(today.getDate() + diff);
    return formatDate(target);
  }
  const clampedDay = Math.min(28, Math.max(1, dayOfMonth));
  const target = new Date(today.getFullYear(), today.getMonth(), clampedDay);
  if (target < today) {
    target.setMonth(target.getMonth() + 1, clampedDay);
  }
  return formatDate(target);
}

function computeMa20(holding: AssetHolding): number | null {
  const hist = holding.priceHistory;
  if (!hist || hist.length < 3) return null;
  const slice = hist.slice(-20);
  const sum = slice.reduce((acc, p) => acc + p.value, 0);
  return sum / slice.length;
}

function roundQuantityForAsset(rawQty: number, holding: AssetHolding): number {
  if (!Number.isFinite(rawQty) || rawQty <= 0) return 0;
  if (holding.category === "CRYPTO") {
    return Number(rawQty.toFixed(6));
  }
  if (holding.category === "A_SHARE" || holding.category === "HK_STOCK") {
    // Prefer integer shares when >= 1, otherwise 2 decimals
    return rawQty >= 1 ? Math.round(rawQty) : Number(rawQty.toFixed(2));
  }
  return Number(rawQty.toFixed(4));
}

export function evaluateSmartDcaPlan(
  plan: DcaPlan,
  holding: AssetHolding
): SmartDcaEvaluation {
  const price = holding.currentPrice > 0 ? holding.currentPrice : holding.avgCost;
  const ma20 = computeMa20(holding);
  const deviationPct =
    ma20 && ma20 > 0 ? ((price - ma20) / ma20) * 100 : null;
  const pnlPct =
    holding.quantity > 0 && holding.avgCost > 0
      ? ((price - holding.avgCost) / holding.avgCost) * 100
      : null;

  const today = getTodayDateStr();
  const isDue = plan.enabled && plan.nextRunDate <= today;

  // Check optional take-profit trigger first
  if (
    typeof plan.takeProfitPct === "number" &&
    plan.takeProfitPct > 0 &&
    pnlPct !== null &&
    pnlPct >= plan.takeProfitPct
  ) {
    const multiplier = 0.5;
    const suggestedAmount = Number((plan.baseAmount * multiplier).toFixed(2));
    return {
      multiplier,
      suggestedAmount,
      suggestedQuantity: roundQuantityForAsset(
        price > 0 ? suggestedAmount / price : 0,
        holding
      ),
      ma20,
      deviationPct,
      pnlPct,
      reason: `累计收益率 +${pnlPct.toFixed(1)}% 已达止盈阈值 (+${plan.takeProfitPct}%)，建议减投 0.5× 或分批止盈`,
      signalTone: "TAKE_PROFIT",
      isDue,
    };
  }

  let multiplier = 1;
  let reason = "按基准金额纪律定投";
  let signalTone: SmartDcaEvaluation["signalTone"] = "NORMAL";

  if (plan.strategy === "MA_DEVIATION") {
    if (deviationPct !== null) {
      if (deviationPct <= -10) {
        multiplier = 1.5;
        signalTone = "BOOST";
        reason = `现价低于20日均线 ${Math.abs(deviationPct).toFixed(1)}%，深度低估加码 1.5×`;
      } else if (deviationPct <= -3) {
        multiplier = 1.25;
        signalTone = "BOOST";
        reason = `现价低于20日均线 ${Math.abs(deviationPct).toFixed(1)}%，顺势低吸加码 1.25×`;
      } else if (deviationPct >= 15) {
        multiplier = 0.5;
        signalTone = "REDUCE";
        reason = `现价高于20日均线 +${deviationPct.toFixed(1)}%，偏热减投 0.5×`;
      } else if (deviationPct >= 5) {
        multiplier = 0.75;
        signalTone = "REDUCE";
        reason = `现价高于20日均线 +${deviationPct.toFixed(1)}%，温和控仓 0.75×`;
      } else {
        multiplier = 1.0;
        signalTone = "NORMAL";
        reason = `现价贴近20日均线 (${deviationPct >= 0 ? "+" : ""}${deviationPct.toFixed(1)}%)，按 1.0× 正常投入`;
      }
    } else {
      reason = "历史K线样本不足，暂按 1.0× 基准金额投入";
    }
  } else if (plan.strategy === "DRAWDOWN_BOOST") {
    // Compare against avgCost if holding > 0, else 30-day high
    let refPct = pnlPct;
    let refLabel = "持仓均价";
    if (refPct === null && holding.priceHistory.length > 0) {
      const high30 = Math.max(...holding.priceHistory.slice(-30).map((p) => p.value));
      if (high30 > 0) {
        refPct = ((price - high30) / high30) * 100;
        refLabel = "30日高点";
      }
    }
    if (refPct !== null) {
      if (refPct <= -15) {
        multiplier = 1.6;
        signalTone = "BOOST";
        reason = `较${refLabel}回撤 ${Math.abs(refPct).toFixed(1)}%，大幅摊薄成本 1.6×`;
      } else if (refPct <= -5) {
        multiplier = 1.3;
        signalTone = "BOOST";
        reason = `较${refLabel}回撤 ${Math.abs(refPct).toFixed(1)}%，逢跌加码 1.3×`;
      } else if (refPct >= 15) {
        multiplier = 0.7;
        signalTone = "REDUCE";
        reason = `较${refLabel}浮盈 +${refPct.toFixed(1)}%，减投锁定安全边际 0.7×`;
      } else {
        multiplier = 1.0;
        signalTone = "NORMAL";
        reason = `较${refLabel}波动处于常规区间，按 1.0× 正常定投`;
      }
    }
  }

  const suggestedAmount = Number((plan.baseAmount * multiplier).toFixed(2));
  const suggestedQuantity = roundQuantityForAsset(
    price > 0 ? suggestedAmount / price : 0,
    holding
  );

  return {
    multiplier,
    suggestedAmount,
    suggestedQuantity,
    ma20,
    deviationPct,
    pnlPct,
    reason,
    signalTone,
    isDue,
  };
}

/**
 * Simulate Smart DCA vs Fixed DCA across recent priceHistory (sampled every 7 points ~ weekly).
 */
export function simulateDcaBacktest(
  holding: AssetHolding,
  baseAmount: number,
  strategy: DcaStrategy
): DcaBacktestResult | null {
  const hist = holding.priceHistory;
  if (!hist || hist.length < 10 || baseAmount <= 0) return null;

  const step = Math.max(1, Math.floor(hist.length / 12));
  let fixedInvested = 0;
  let fixedShares = 0;
  let smartInvested = 0;
  let smartShares = 0;
  let periods = 0;

  for (let i = 0; i < hist.length; i += step) {
    const price = hist[i].value;
    if (price <= 0) continue;
    periods += 1;

    fixedInvested += baseAmount;
    fixedShares += baseAmount / price;

    let mult = 1;
    if (strategy === "MA_DEVIATION") {
      const start = Math.max(0, i - 19);
      const window = hist.slice(start, i + 1);
      const ma = window.reduce((s, p) => s + p.value, 0) / window.length;
      const dev = ma > 0 ? ((price - ma) / ma) * 100 : 0;
      if (dev <= -10) mult = 1.5;
      else if (dev <= -3) mult = 1.25;
      else if (dev >= 15) mult = 0.5;
      else if (dev >= 5) mult = 0.75;
    } else if (strategy === "DRAWDOWN_BOOST") {
      const runningAvg = smartShares > 0 ? smartInvested / smartShares : price;
      const diff = runningAvg > 0 ? ((price - runningAvg) / runningAvg) * 100 : 0;
      if (diff <= -15) mult = 1.6;
      else if (diff <= -5) mult = 1.3;
      else if (diff >= 15) mult = 0.7;
    }

    const amt = baseAmount * mult;
    smartInvested += amt;
    smartShares += amt / price;
  }

  const endPrice =
    holding.currentPrice > 0
      ? holding.currentPrice
      : hist[hist.length - 1].value;

  const fixedValue = fixedShares * endPrice;
  const smartValue = smartShares * endPrice;

  return {
    periods,
    fixedInvested,
    fixedShares,
    fixedAvgCost: fixedShares > 0 ? fixedInvested / fixedShares : 0,
    fixedReturnPct:
      fixedInvested > 0 ? ((fixedValue - fixedInvested) / fixedInvested) * 100 : 0,
    smartInvested,
    smartShares,
    smartAvgCost: smartShares > 0 ? smartInvested / smartShares : 0,
    smartReturnPct:
      smartInvested > 0 ? ((smartValue - smartInvested) / smartInvested) * 100 : 0,
  };
}
