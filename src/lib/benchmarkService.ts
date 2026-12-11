import { AssetHolding, FXRates, PortfolioSnapshot } from "@/types/asset";
import { computePortfolioSummary, convertCurrency } from "@/lib/finance";
import { CandlePoint, requestKlines } from "@/lib/klinesService";

export interface RealHistoryBuildResult {
  snapshots: PortfolioSnapshot[];
  mode: "TWR_LEDGER" | "HOLDINGS_BACKTEST";
  isLiveBacked: boolean;
}

interface BenchmarkSeriesCache {
  csi300: CandlePoint[];
  spx: CandlePoint[];
  hsi: CandlePoint[];
  expiresAt: number;
}

let benchmarkCache: BenchmarkSeriesCache | null = null;

function buildForwardFilledLookup(
  candles: CandlePoint[],
  timeline: string[]
): Map<string, number> {
  const rawByDate = new Map<string, number>();
  for (const c of candles) {
    if (c.time && Number.isFinite(c.close) && c.close > 0) {
      rawByDate.set(c.time, c.close);
    }
  }

  const firstRawDate = candles[0]?.time;
  let lastPrice = candles[0]?.close ?? 0;

  const filled = new Map<string, number>();
  for (const d of timeline) {
    const exact = rawByDate.get(d);
    if (exact !== undefined) {
      lastPrice = exact;
    }
    if (d >= (firstRawDate ?? d) && lastPrice > 0) {
      filled.set(d, lastPrice);
    } else if (candles[0]?.close > 0) {
      filled.set(d, candles[0].close);
    }
  }
  return filled;
}

async function fetchBenchmarks(): Promise<{
  csi300: CandlePoint[];
  spx: CandlePoint[];
  hsi: CandlePoint[];
}> {
  if (benchmarkCache && Date.now() < benchmarkCache.expiresAt) {
    return {
      csi300: benchmarkCache.csi300,
      spx: benchmarkCache.spx,
      hsi: benchmarkCache.hsi,
    };
  }

  const [csiRes, spxRes, hsiRes] = await Promise.all([
    requestKlines("000300.SH", "A_SHARE", "day", "none").catch(() => ({
      ok: false,
      candles: [],
    })),
    requestKlines("SPX", "US_STOCK", "day", "none").catch(() => ({
      ok: false,
      candles: [],
    })),
    requestKlines("HSI", "HK_STOCK", "day", "none").catch(() => ({
      ok: false,
      candles: [],
    })),
  ]);

  const result = {
    csi300: csiRes.candles,
    spx: spxRes.candles,
    hsi: hsiRes.candles,
  };

  if (
    result.csi300.length > 5 ||
    result.spx.length > 5 ||
    result.hsi.length > 5
  ) {
    benchmarkCache = {
      ...result,
      expiresAt: Date.now() + 5 * 60 * 1000,
    };
  }

  return result;
}

function getFxToCny(currency: AssetHolding["currency"], fxRates: FXRates): number {
  if (currency === "CNY") return 1;
  if (currency === "USD") return fxRates.USD_CNY;
  return fxRates.HKD_CNY;
}

export async function buildRealPortfolioHistory(
  holdings: AssetHolding[],
  fxRates: FXRates,
  fallbackHistory: PortfolioSnapshot[]
): Promise<RealHistoryBuildResult> {
  const benchmarks = await fetchBenchmarks();

  const activeHoldings = holdings.filter(
    (h) => h.quantity > 0 || h.transactions.length > 0
  );

  // Fetch daily K-lines for all non-cash active holdings
  const klineEntries = await Promise.all(
    activeHoldings.map(async (h) => {
      if (h.category === "CASH") {
        return { id: h.id, candles: [] as CandlePoint[] };
      }
      const res = await requestKlines(h.symbol, h.category, "day", "qfq").catch(
        () => ({ ok: false, candles: [] as CandlePoint[] })
      );
      return { id: h.id, candles: res.candles };
    })
  );

  const klineMap = new Map<string, CandlePoint[]>();
  let anyLiveAssetKlines = false;
  for (const e of klineEntries) {
    if (e.candles.length > 5) anyLiveAssetKlines = true;
    klineMap.set(e.id, e.candles);
  }

  const hasLiveBenchmarks =
    benchmarks.csi300.length > 10 ||
    benchmarks.spx.length > 10 ||
    benchmarks.hsi.length > 10;

  if (!hasLiveBenchmarks && !anyLiveAssetKlines) {
    return {
      snapshots: fallbackHistory,
      mode: "HOLDINGS_BACKTEST",
      isLiveBacked: false,
    };
  }

  // Build unified calendar date list from live benchmark trading dates + today
  const dateSet = new Set<string>();
  for (const c of benchmarks.csi300) dateSet.add(c.time);
  for (const c of benchmarks.spx) dateSet.add(c.time);
  for (const c of benchmarks.hsi) dateSet.add(c.time);
  const todayStr = new Date().toISOString().slice(0, 10);
  dateSet.add(todayStr);

  const timeline = Array.from(dateSet)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort((a, b) => a.localeCompare(b));

  if (timeline.length < 5) {
    return {
      snapshots: fallbackHistory,
      mode: "HOLDINGS_BACKTEST",
      isLiveBacked: false,
    };
  }

  // Keep up to latest 260 trading dates (~1Y+)
  const dates = timeline.slice(-260);
  const csiLookup = buildForwardFilledLookup(benchmarks.csi300, dates);
  const spxLookup = buildForwardFilledLookup(benchmarks.spx, dates);
  const hsiLookup = buildForwardFilledLookup(benchmarks.hsi, dates);

  // Per-holding forward-filled price lookup
  const priceLookups = new Map<string, Map<string, number>>();
  for (const h of activeHoldings) {
    if (h.category === "CASH") {
      const m = new Map<string, number>();
      dates.forEach((d) => m.set(d, 1));
      priceLookups.set(h.id, m);
      continue;
    }

    const liveCandles = klineMap.get(h.id) ?? [];
    const sourceCandles: CandlePoint[] =
      liveCandles.length >= 5
        ? liveCandles
        : h.priceHistory.map((p) => ({
            time: p.time,
            open: p.value,
            high: p.value,
            low: p.value,
            close: p.value,
            volume: 0,
          }));

    const filled = buildForwardFilledLookup(sourceCandles, dates);
    // Anchor yesterday's close & today's live price exactly
    if (dates.length >= 2 && h.prevClosePrice > 0) {
      filled.set(dates[dates.length - 2], h.prevClosePrice);
    }
    if (h.currentPrice > 0) {
      filled.set(dates[dates.length - 1], h.currentPrice);
    }
    priceLookups.set(h.id, filled);
  }

  // Check if ledger transactions have real historical spread (>= 5 days before today)
  const allTxDates = activeHoldings
    .flatMap((h) => h.transactions.map((t) => t.date))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort((a, b) => a.localeCompare(b));
  const earliestTx = allTxDates[0];
  const idxOfEarliest = earliestTx
    ? dates.findIndex((d) => d >= earliestTx)
    : -1;
  const useLedgerTwr =
    idxOfEarliest >= 0 && dates.length - 1 - idxOfEarliest >= 5;

  // Build per-date external cashflows and holding quantities
  const snapshots: PortfolioSnapshot[] = [];
  let prevTotalCNY = 0;
  let twrIndex = 100;

  // Precompute residual initial quantity for each holding (in case transactions don't sum to current quantity)
  const initialQtyMap = new Map<string, number>();
  for (const h of activeHoldings) {
    let txNetQty = 0;
    for (const tx of h.transactions) {
      if (tx.type === "BUY" || tx.type === "DEPOSIT") txNetQty += tx.quantity;
      else if (tx.type === "SELL" || tx.type === "WITHDRAW")
        txNetQty -= tx.quantity;
    }
    initialQtyMap.set(h.id, Math.max(0, h.quantity - txNetQty));
  }

  // Group cashflows & delta quantities by date
  const txByDate = new Map<
    string,
    { holding: AssetHolding; type: string; qty: number; price: number; fee: number }[]
  >();
  if (useLedgerTwr) {
    for (const h of activeHoldings) {
      for (const tx of h.transactions) {
        const list = txByDate.get(tx.date) ?? [];
        list.push({
          holding: h,
          type: tx.type,
          qty: tx.quantity,
          price: tx.price,
          fee: tx.fee ?? 0,
        });
        txByDate.set(tx.date, list);
      }
    }
  }

  const runningQty = new Map<string, number>();
  for (const h of activeHoldings) {
    runningQty.set(
      h.id,
      useLedgerTwr ? initialQtyMap.get(h.id) ?? 0 : h.quantity
    );
  }

  // Also apply any transactions strictly BEFORE dates[0]
  if (useLedgerTwr) {
    for (const h of activeHoldings) {
      for (const tx of h.transactions) {
        if (tx.date < dates[0]) {
          const cur = runningQty.get(h.id) ?? 0;
          if (tx.type === "BUY" || tx.type === "DEPOSIT") {
            runningQty.set(h.id, cur + tx.quantity);
          } else if (tx.type === "SELL" || tx.type === "WITHDRAW") {
            runningQty.set(h.id, Math.max(0, cur - tx.quantity));
          }
        }
      }
    }
  }

  const liveSummaryCNY = computePortfolioSummary(holdings, "CNY", fxRates);

  for (let i = 0; i < dates.length; i++) {
    const d = dates[i];
    let externalCfCNY = 0;
    let dividendCNY = 0;

    if (useLedgerTwr) {
      const dayTxs = txByDate.get(d) ?? [];
      for (const tx of dayTxs) {
        const fx = getFxToCny(tx.holding.currency, fxRates);
        const cur = runningQty.get(tx.holding.id) ?? 0;
        if (tx.type === "BUY" || tx.type === "DEPOSIT") {
          runningQty.set(tx.holding.id, cur + tx.qty);
          externalCfCNY += (tx.qty * tx.price + tx.fee) * fx;
        } else if (tx.type === "SELL" || tx.type === "WITHDRAW") {
          runningQty.set(tx.holding.id, Math.max(0, cur - tx.qty));
          externalCfCNY -= Math.max(0, tx.qty * tx.price - tx.fee) * fx;
        } else if (tx.type === "DIVIDEND") {
          dividendCNY += tx.qty * tx.price * fx;
        }
      }
    }

    let totalCNY = 0;
    for (const h of activeHoldings) {
      const qty = runningQty.get(h.id) ?? 0;
      if (qty <= 0) continue;
      const px = priceLookups.get(h.id)?.get(d) ?? h.currentPrice;
      const fx = getFxToCny(h.currency, fxRates);
      totalCNY += qty * px * fx;
    }

    // Lock final two points to live yesterday & today values
    if (i === dates.length - 1) {
      totalCNY = liveSummaryCNY.totalMarketValue;
    } else if (i === dates.length - 2 && liveSummaryCNY.totalMarketValue > 0) {
      totalCNY = Math.max(
        0,
        liveSummaryCNY.totalMarketValue - liveSummaryCNY.dayPnl
      );
    }

    if (i === 0 || prevTotalCNY <= 0) {
      twrIndex = 100;
    } else {
      const denom = prevTotalCNY + externalCfCNY;
      let dailyReturn = 0;
      if (denom > 1) {
        dailyReturn = (totalCNY + dividendCNY) / denom - 1;
      } else if (externalCfCNY > 1) {
        dailyReturn = (totalCNY + dividendCNY) / externalCfCNY - 1;
      }
      // Guard against bad upstream single-day glitch
      if (Number.isFinite(dailyReturn) && Math.abs(dailyReturn) < 0.45) {
        twrIndex = twrIndex * (1 + dailyReturn);
      }
    }

    prevTotalCNY = totalCNY;

    const csi = csiLookup.get(d) ?? 100;
    const spx = spxLookup.get(d) ?? 100;
    const hsi = hsiLookup.get(d) ?? 100;

    snapshots.push({
      date: d,
      netWorthCNY: Math.round(totalCNY),
      twrIndex: Number(twrIndex.toFixed(4)),
      csi300Index: Number(csi.toFixed(4)),
      sp500Index: Number(spx.toFixed(4)),
      hsiIndex: Number(hsi.toFixed(4)),
    });
  }

  // Trim leading empty days where portfolio didn't exist yet if in ledger mode
  const firstActiveIdx = snapshots.findIndex((s) => s.netWorthCNY > 0);
  const trimmed =
    firstActiveIdx > 0 ? snapshots.slice(firstActiveIdx) : snapshots;

  return {
    snapshots: trimmed.length >= 2 ? trimmed : fallbackHistory,
    mode: useLedgerTwr ? "TWR_LEDGER" : "HOLDINGS_BACKTEST",
    isLiveBacked: hasLiveBenchmarks || anyLiveAssetKlines,
  };
}
