"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ColorType,
  CrosshairMode,
  IChartApi,
  ISeriesApi,
  LineStyle,
  SeriesMarker,
  TickMarkType,
  Time,
  createChart,
} from "lightweight-charts";
import { SlidersHorizontal } from "lucide-react";
import { AssetHolding, ColorSchemeMode } from "@/types/asset";
import {
  CURRENCY_SYMBOL,
  getTrendColorClass,
  getTrendHex,
} from "@/lib/finance";
import { requestKlines } from "@/lib/klinesService";

export type KlinePeriod = "day" | "week" | "month" | "year";
export type ChartStyleMode = "CANDLE" | "LINE";
export type AdjustMode = "qfq" | "none" | "hfq";

export interface CandlePoint {
  time: string | number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface AssetDetailChartProps {
  holding: AssetHolding;
  colorMode: ColorSchemeMode;
  showTrendOverlays: boolean;
  showMA: boolean;
  chartStyle: ChartStyleMode;
  period: KlinePeriod;
  fqMode: AdjustMode;
  onToggleMA: () => void;
  onToggleOverlays: () => void;
  onChangeChartStyle: (style: ChartStyleMode) => void;
  onCandlesLoaded?: (candles: CandlePoint[]) => void;
}

function computeMA(candles: CandlePoint[], windowSize: number) {
  const out: { time: Time; value: number }[] = [];
  let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    sum += candles[i].close;
    if (i >= windowSize) {
      sum -= candles[i - windowSize].close;
    }
    if (i >= windowSize - 1) {
      out.push({
        time: candles[i].time as Time,
        value: Number((sum / windowSize).toFixed(4)),
      });
    }
  }
  return out;
}

function formatTimeLabel(t: string | number, period: KlinePeriod): string {
  if (typeof t === "string") {
    if (period === "year") return `${t.slice(0, 4)}年`;
    if (period === "month") return t.slice(0, 7);
    return t;
  }
  const d = new Date(t * 1000);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

function sanitizeFallbackCandles(
  hist: { time: string; value: number }[]
): CandlePoint[] {
  const byTime = new Map<string, CandlePoint>();
  for (let i = 0; i < hist.length; i++) {
    const pt = hist[i];
    if (!pt?.time || !Number.isFinite(pt.value) || pt.value <= 0) continue;
    const prev = i > 0 && hist[i - 1].value > 0 ? hist[i - 1].value : pt.value;
    byTime.set(pt.time, {
      time: pt.time,
      open: prev,
      high: Math.max(prev, pt.value),
      low: Math.min(prev, pt.value),
      close: pt.value,
      volume: 0,
    });
  }
  return Array.from(byTime.values()).sort((a, b) =>
    String(a.time).localeCompare(String(b.time))
  );
}

export default function AssetDetailChart({
  holding,
  colorMode,
  showTrendOverlays,
  showMA,
  chartStyle,
  period,
  fqMode,
  onToggleMA,
  onToggleOverlays,
  onChangeChartStyle,
  onCandlesLoaded,
}: AssetDetailChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<
    ISeriesApi<"Candlestick"> | ISeriesApi<"Area"> | null
  >(null);
  const lastCandleRef = useRef<CandlePoint | null>(null);
  const priceHistoryRef = useRef(holding.priceHistory);
  priceHistoryRef.current = holding.priceHistory;
  const [candles, setCandles] = useState<CandlePoint[]>([]);
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);
  const [isFallbackData, setIsFallbackData] = useState(false);
  const [hoveredCandle, setHoveredCandle] = useState<CandlePoint | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const supportsMarketKlines =
    holding.category === "A_SHARE" ||
    holding.category === "US_STOCK" ||
    holding.category === "HK_STOCK" ||
    holding.category === "CRYPTO";

  useEffect(() => {
    let active = true;
    const fallback = sanitizeFallbackCandles(priceHistoryRef.current);

    if (!supportsMarketKlines) {
      setCandles(fallback);
      setIsFallbackData(true);
      lastCandleRef.current = fallback[fallback.length - 1] ?? null;
      setHoveredCandle(fallback[fallback.length - 1] ?? null);
      onCandlesLoaded?.(fallback);
      return;
    }

    loadingRef.current = true;
    setLoading(true);
    requestKlines(holding.symbol, holding.category, period, fqMode)
      .then((data) => {
        if (!active) return;
        if (data.ok && Array.isArray(data.candles) && data.candles.length > 0) {
          setCandles(data.candles);
          setIsFallbackData(false);
          lastCandleRef.current = data.candles[data.candles.length - 1];
          setHoveredCandle(data.candles[data.candles.length - 1]);
          onCandlesLoaded?.(data.candles);
        } else {
          setCandles(fallback);
          setIsFallbackData(true);
          lastCandleRef.current = fallback[fallback.length - 1] ?? null;
          setHoveredCandle(fallback[fallback.length - 1] ?? null);
          onCandlesLoaded?.(fallback);
        }
      })
      .catch(() => {
        if (!active) return;
        setCandles(fallback);
        setIsFallbackData(true);
        lastCandleRef.current = fallback[fallback.length - 1] ?? null;
        setHoveredCandle(fallback[fallback.length - 1] ?? null);
        onCandlesLoaded?.(fallback);
      })
      .finally(() => {
        loadingRef.current = false;
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    holding.id,
    holding.symbol,
    holding.category,
    period,
    fqMode,
    supportsMarketKlines,
    onCandlesLoaded,
  ]);

  const ma5Data = useMemo(() => computeMA(candles, 5), [candles]);
  const ma10Data = useMemo(() => computeMA(candles, 10), [candles]);
  const ma20Data = useMemo(() => computeMA(candles, 20), [candles]);

  const upColor = colorMode === "CN" ? "#EF4444" : "#22C55E";
  const downColor = colorMode === "CN" ? "#22C55E" : "#EF4444";

  useEffect(() => {
    const el = containerRef.current;
    if (!el || candles.length === 0) return;

    const candleByTime = new Map<string, CandlePoint>();
    candles.forEach((c) => candleByTime.set(String(c.time), c));

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: "#000000" },
        textColor: "#71717A",
        fontFamily: "Inter, system-ui, sans-serif",
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "rgba(255,255,255,0.035)" },
        horzLines: { color: "rgba(255,255,255,0.035)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "rgba(161,161,170,0.4)",
          style: LineStyle.Dashed,
        },
        horzLine: {
          color: "rgba(161,161,170,0.4)",
          style: LineStyle.Dashed,
        },
      },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: {
          top: 0.08,
          bottom: 0.14,
        },
      },
      timeScale: {
        borderVisible: false,
        timeVisible: false,
        secondsVisible: false,
        rightOffset: 4,
        minBarSpacing: 3,
        tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) => {
          const s = String(time);
          if (period === "year") {
            return s.slice(0, 4);
          }
          if (period === "month") {
            return tickMarkType === TickMarkType.Year
              ? s.slice(0, 4)
              : s.slice(2, 7);
          }
          return tickMarkType === TickMarkType.Year
            ? s.slice(0, 4)
            : s.slice(5, 10);
        },
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        mouseWheel: true,
        pinch: true,
        axisPressedMouseMove: true,
      },
      localization: {
        priceFormatter: (p: number) =>
          p.toLocaleString("en-US", {
            minimumFractionDigits: p < 10 ? 3 : 2,
            maximumFractionDigits: p < 10 ? 3 : 2,
          }),
      },
    });

    chartRef.current = chart;

    const firstClose = candles[0].close;
    const lastClose = candles[candles.length - 1].close;
    const lineColor = getTrendHex(lastClose - firstClose, colorMode);

    const mainSeries =
      chartStyle === "CANDLE" && holding.category !== "CASH"
        ? chart.addCandlestickSeries({
            upColor,
            downColor,
            borderUpColor: upColor,
            borderDownColor: downColor,
            wickUpColor: upColor,
            wickDownColor: downColor,
          })
        : chart.addAreaSeries({
            lineColor,
            topColor:
              lineColor === "#EF4444"
                ? "rgba(239, 68, 68, 0.22)"
                : "rgba(34, 197, 94, 0.22)",
            bottomColor: "rgba(0, 0, 0, 0.0)",
            lineWidth: 2,
          });

    mainSeriesRef.current = mainSeries;
    lastCandleRef.current = candles[candles.length - 1] ?? null;

    if (chartStyle === "CANDLE" && holding.category !== "CASH") {
      mainSeries.setData(
        candles.map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
    } else {
      mainSeries.setData(
        candles.map((c) => ({
          time: c.time as Time,
          value: c.close,
        }))
      );
    }

    // Optional MA5/10/20
    if (showMA && candles.length >= 10) {
      const ma5 = chart.addLineSeries({
        color: "#F59E0B",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      ma5.setData(ma5Data);

      const ma10 = chart.addLineSeries({
        color: "#38BDF8",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      ma10.setData(ma10Data);

      if (ma20Data.length > 0) {
        const ma20 = chart.addLineSeries({
          color: "#A78BFA",
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        ma20.setData(ma20Data);
      }
    }

    // Holding cost basis dashed line (only when same price scale)
    if (holding.avgCost > 0 && fqMode !== "hfq") {
      mainSeries.createPriceLine({
        price: holding.avgCost,
        color: "#38BDF8",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "成本",
      });
    }

    // Support & Resistance lines when overlays enabled
    if (showTrendOverlays && candles.length > 10) {
      const recent = candles.slice(-60);
      const minVal = Math.min(...recent.map((c) => c.low));
      const maxVal = Math.max(...recent.map((c) => c.high));
      const support = minVal + (maxVal - minVal) * 0.14;
      const resistance = maxVal - (maxVal - minVal) * 0.04;

      mainSeries.createPriceLine({
        price: resistance,
        color: "rgba(245, 158, 11, 0.72)",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: "阻力位",
      });
      mainSeries.createPriceLine({
        price: support,
        color: "rgba(45, 212, 191, 0.72)",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: "支撑位",
      });
    }

    // Trade markers on daily/weekly/monthly candles (avoid crowding on annual bars)
    if (period !== "year") {
      const validDates = new Set(candles.map((c) => String(c.time)));
      const markerByKey = new Map<string, SeriesMarker<Time>>();
      for (const tx of holding.transactions) {
        let targetDate = tx.date;
        if (!validDates.has(targetDate)) {
          const nearest = candles.find((c) => String(c.time) >= tx.date);
          if (!nearest) continue;
          targetDate = String(nearest.time);
        }
        const key = `${targetDate}|${tx.type}`;
        if (tx.type === "BUY" || tx.type === "DEPOSIT") {
          markerByKey.set(key, {
            time: targetDate as Time,
            position: "belowBar",
            color: "#38BDF8",
            shape: "arrowUp",
            text: `买${tx.quantity}`,
          });
        } else if (tx.type === "SELL") {
          markerByKey.set(key, {
            time: targetDate as Time,
            position: "aboveBar",
            color: "#F59E0B",
            shape: "arrowDown",
            text: `卖${tx.quantity}`,
          });
        } else if (tx.type === "DIVIDEND") {
          markerByKey.set(key, {
            time: targetDate as Time,
            position: "aboveBar",
            color: "#A78BFA",
            shape: "circle",
            text: "分红",
          });
        }
      }
      const markers = Array.from(markerByKey.values()).sort((a, b) =>
        String(a.time).localeCompare(String(b.time))
      );
      if (markers.length > 0) {
        mainSeries.setMarkers(markers);
      }
    }

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoveredCandle(candles[candles.length - 1] ?? null);
        return;
      }
      const match = candleByTime.get(String(param.time));
      if (match) setHoveredCandle(match);
    });

    // Smart initial viewport: avoid ultra-thin slivers on 260 daily bars or giant blocks on 8 yearly bars
    if (candles.length <= 24) {
      const width = el.clientWidth || 360;
      const barSpacing = Math.min(
        22,
        Math.max(10, Math.floor((width * 0.72) / Math.max(candles.length, 6)))
      );
      chart.timeScale().applyOptions({ barSpacing, rightOffset: 4 });
      chart.timeScale().scrollToRealTime();
    } else if (candles.length > 85) {
      chart.timeScale().setVisibleLogicalRange({
        from: candles.length - 70,
        to: candles.length + 3,
      });
    } else {
      chart.timeScale().fitContent();
    }

    const observer = new ResizeObserver(() => {
      if (containerRef.current) {
        chart.applyOptions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
      mainSeriesRef.current = null;
    };
  }, [
    candles,
    period,
    holding.avgCost,
    holding.category,
    holding.transactions,
    colorMode,
    showTrendOverlays,
    showMA,
    chartStyle,
    fqMode,
    upColor,
    downColor,
    ma5Data,
    ma10Data,
    ma20Data,
  ]);

  // Smoothly stream live ticks onto the latest candle without recreating chart
  useEffect(() => {
    const series = mainSeriesRef.current;
    const last = lastCandleRef.current;
    if (!series || !last || loadingRef.current || fqMode === "hfq") return;
    if (holding.currentPrice <= 0) return;

    const updated: CandlePoint = {
      ...last,
      close: holding.currentPrice,
      high: Math.max(last.high, holding.currentPrice),
      low: Math.min(last.low, holding.currentPrice),
    };
    lastCandleRef.current = updated;

    if (chartStyle === "CANDLE" && holding.category !== "CASH") {
      (series as ISeriesApi<"Candlestick">).update({
        time: updated.time as Time,
        open: updated.open,
        high: updated.high,
        low: updated.low,
        close: updated.close,
      });
    } else {
      (series as ISeriesApi<"Area">).update({
        time: updated.time as Time,
        value: updated.close,
      });
    }
    setHoveredCandle(updated);
  }, [holding.currentPrice, holding.category, chartStyle, fqMode]);

  const active = hoveredCandle ?? candles[candles.length - 1] ?? null;
  const sym = CURRENCY_SYMBOL[holding.currency];
  const candleChangePct =
    active && active.open > 0
      ? ((active.close - active.open) / active.open) * 100
      : 0;

  return (
    <div className="space-y-1.5">
      {/* Compact OHLC Bar visible on BOTH Mobile and Desktop */}
      <div className="flex items-center justify-between gap-2 min-h-[28px]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            title="图表指标与样式"
            className="w-7 h-7 rounded-full bg-[#16161B] hover:bg-[#22222A] border border-white/10 flex items-center justify-center text-zinc-300 shrink-0 transition"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          {active && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] sm:text-[11px] text-zinc-400 tabular-nums">
              <span className="font-mono text-zinc-500">
                {formatTimeLabel(active.time, period)}
              </span>
              <span>
                开{" "}
                <span className="text-zinc-200">
                  {sym}
                  {active.open.toFixed(active.open < 10 ? 3 : 2)}
                </span>
              </span>
              <span>
                高{" "}
                <span className="text-zinc-200">
                  {sym}
                  {active.high.toFixed(active.high < 10 ? 3 : 2)}
                </span>
              </span>
              <span>
                低{" "}
                <span className="text-zinc-200">
                  {sym}
                  {active.low.toFixed(active.low < 10 ? 3 : 2)}
                </span>
              </span>
              <span>
                收{" "}
                <span className="text-white font-semibold">
                  {sym}
                  {active.close.toFixed(active.close < 10 ? 3 : 2)}
                </span>
              </span>
              <span
                className={getTrendColorClass(candleChangePct, colorMode)}
              >
                {candleChangePct >= 0 ? "+" : ""}
                {candleChangePct.toFixed(2)}%
              </span>
            </div>
          )}
        </div>

        <div className="shrink-0 flex items-center gap-1.5">
          {loading ? (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-900 text-zinc-400 border border-white/10">
              同步K线...
            </span>
          ) : isFallbackData && supportsMarketKlines ? (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
              缓存序列
            </span>
          ) : null}
        </div>
      </div>

      <div className="relative">
        {/* Floating chart options popover */}
        {menuOpen && (
          <div className="absolute top-1 left-0 z-30 w-52 rounded-xl bg-[#141418] border border-white/15 p-3 shadow-2xl space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">图表类型</span>
              <div className="inline-flex rounded-lg bg-black p-0.5 border border-white/10">
                <button
                  type="button"
                  onClick={() => onChangeChartStyle("CANDLE")}
                  className={`px-2 py-0.5 rounded-md ${
                    chartStyle === "CANDLE"
                      ? "bg-white text-black font-semibold"
                      : "text-zinc-400"
                  }`}
                >
                  蜡烛图
                </button>
                <button
                  type="button"
                  onClick={() => onChangeChartStyle("LINE")}
                  className={`px-2 py-0.5 rounded-md ${
                    chartStyle === "LINE"
                      ? "bg-white text-black font-semibold"
                      : "text-zinc-400"
                  }`}
                >
                  折线
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleMA}
              className="w-full flex items-center justify-between py-1 text-zinc-200"
            >
              <span>MA5 / 10 / 20 均线</span>
              <span className={showMA ? "text-emerald-400" : "text-zinc-500"}>
                {showMA ? "开启" : "关闭"}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleOverlays}
              className="w-full flex items-center justify-between py-1 text-zinc-200"
            >
              <span>支撑 / 阻力区</span>
              <span
                className={
                  showTrendOverlays ? "text-emerald-400" : "text-zinc-500"
                }
              >
                {showTrendOverlays ? "开启" : "关闭"}
              </span>
            </button>
          </div>
        )}

        <div ref={containerRef} className="w-full h-[300px] sm:h-[330px] bg-black" />
      </div>
    </div>
  );
}
