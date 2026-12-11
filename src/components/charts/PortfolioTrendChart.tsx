"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ColorType,
  CrosshairMode,
  IChartApi,
  ISeriesApi,
  LineStyle,
  Time,
  createChart,
} from "lightweight-charts";
import {
  ColorSchemeMode,
  Currency,
  FXRates,
  PortfolioSnapshot,
  TimeRange,
} from "@/types/asset";
import {
  CURRENCY_SYMBOL,
  convertCurrency,
  filterHistoryByRange,
  getTrendHex,
} from "@/lib/finance";

interface PortfolioTrendChartProps {
  history: PortfolioSnapshot[];
  baseCurrency: Currency;
  fxRates: FXRates;
  colorMode: ColorSchemeMode;
  privacyMode: boolean;
  range: TimeRange;
  dayPnl?: number;
  mode?: "HERO_LINE" | "BENCHMARK";
  height?: number;
}

interface BenchmarkReadout {
  date: string;
  portfolioPct: number;
  csi300Pct: number;
  spxPct: number;
  hsiPct: number;
}

export default function PortfolioTrendChart({
  history,
  baseCurrency,
  fxRates,
  colorMode,
  privacyMode,
  range,
  dayPnl,
  mode = "HERO_LINE",
  height = 175,
}: PortfolioTrendChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const heroSeriesRef = useRef<ISeriesApi<"Area"> | null>(null);
  const lastHeroTimeRef = useRef<Time | null>(null);

  const filtered = useMemo(
    () =>
      filterHistoryByRange(
        history,
        mode === "BENCHMARK" && range === "1D" ? "1W" : range
      ),
    [history, range, mode]
  );

  // Build structural digest so chart cleanly rebuilds when real history resolves,
  // without flickering on every 1s live tick (last point updates in-place via heroSeriesRef.update)
  const seriesDigest = useMemo(() => {
    if (filtered.length === 0) return "empty";
    const first = filtered[0];
    const last = filtered[filtered.length - 1];
    const mid = filtered[Math.floor(filtered.length / 2)];
    return `${filtered.length}:${first.date}:${first.twrIndex}:${first.csi300Index}:${mid.twrIndex}:${last.date}:${last.csi300Index}`;
  }, [filtered]);

  const firstSnap = filtered[0];
  const lastSnap = filtered[filtered.length - 1];
  const periodReturnPct =
    range === "1D" && typeof dayPnl === "number"
      ? dayPnl
      : firstSnap && lastSnap && firstSnap.netWorthCNY > 0
      ? ((lastSnap.netWorthCNY - firstSnap.netWorthCNY) /
          firstSnap.netWorthCNY) *
        100
      : 0;

  const isPositive = periodReturnPct >= 0;
  const anchorDayKey = lastSnap?.date ?? "2026-12-11";

  const latestDisplayValue = useMemo(() => {
    if (!lastSnap) return 0;
    return Number(
      convertCurrency(
        lastSnap.netWorthCNY,
        "CNY",
        baseCurrency,
        fxRates
      ).toFixed(2)
    );
  }, [lastSnap, baseCurrency, fxRates]);

  const benchmarkPoints = useMemo(() => {
    if (mode !== "BENCHMARK" || filtered.length === 0) return [];
    const baseTwr = filtered[0].twrIndex || 100;
    const baseCsi = filtered[0].csi300Index || 100;
    const baseSpx = filtered[0].sp500Index || 100;
    const baseHsi = filtered[0].hsiIndex || 100;

    return filtered.map((s) => ({
      date: s.date,
      portfolioPct: Number((((s.twrIndex - baseTwr) / baseTwr) * 100).toFixed(2)),
      csi300Pct: Number((((s.csi300Index - baseCsi) / baseCsi) * 100).toFixed(2)),
      spxPct: Number((((s.sp500Index - baseSpx) / baseSpx) * 100).toFixed(2)),
      hsiPct: Number((((s.hsiIndex - baseHsi) / baseHsi) * 100).toFixed(2)),
    }));
  }, [filtered, mode]);

  const [hoveredReadout, setHoveredReadout] =
    useState<BenchmarkReadout | null>(null);

  useEffect(() => {
    setHoveredReadout(
      benchmarkPoints.length > 0
        ? benchmarkPoints[benchmarkPoints.length - 1]
        : null
    );
  }, [benchmarkPoints]);

  const initialFilteredRef = useRef(filtered);
  initialFilteredRef.current = filtered;
  const fxRatesRef = useRef(fxRates);
  fxRatesRef.current = fxRates;
  const benchmarkPointsRef = useRef(benchmarkPoints);
  benchmarkPointsRef.current = benchmarkPoints;

  useEffect(() => {
    const el = containerRef.current;
    const snaps = initialFilteredRef.current;
    if (!el || snaps.length === 0) return;

    const lineColor =
      mode === "BENCHMARK"
        ? "#38BDF8"
        : getTrendHex(isPositive ? 1 : -1, colorMode);

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#71717A",
        fontFamily: "Inter, system-ui, sans-serif",
      },
      grid: {
        vertLines: { visible: false },
        horzLines: {
          visible: mode === "BENCHMARK",
          color: "rgba(255,255,255,0.05)",
        },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "rgba(161, 161, 170, 0.35)",
          style: LineStyle.Dashed,
        },
        horzLine: {
          visible: mode === "BENCHMARK",
          color: "rgba(161, 161, 170, 0.2)",
          style: LineStyle.Dashed,
        },
      },
      rightPriceScale: {
        visible: mode === "BENCHMARK",
        borderVisible: false,
      },
      leftPriceScale: {
        visible: false,
      },
      timeScale: {
        visible: mode === "BENCHMARK",
        borderVisible: false,
      },
      localization: {
        priceFormatter: (price: number) => {
          if (mode === "BENCHMARK") {
            return `${price >= 0 ? "+" : ""}${price.toFixed(2)}%`;
          }
          if (privacyMode) return "••••";
          const sym = CURRENCY_SYMBOL[baseCurrency];
          if (baseCurrency === "CNY" && Math.abs(price) >= 10000) {
            return `${sym}${(price / 10000).toFixed(1)}万`;
          }
          return `${sym}${price.toLocaleString("en-US", {
            maximumFractionDigits: 0,
          })}`;
        },
      },
      handleScroll: {
        mouseWheel: false,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: { mouseWheel: false, pinch: true },
    });

    chartRef.current = chart;

    if (mode === "HERO_LINE") {
      const series = chart.addAreaSeries({
        lineColor,
        topColor:
          lineColor === "#EF4444"
            ? "rgba(239, 68, 68, 0.16)"
            : "rgba(34, 197, 94, 0.16)",
        bottomColor: "rgba(0, 0, 0, 0.0)",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      heroSeriesRef.current = series;

      let data = snaps.map((s) => ({
        time: s.date as Time,
        value: Number(
          convertCurrency(
            s.netWorthCNY,
            "CNY",
            baseCurrency,
            fxRatesRef.current
          ).toFixed(2)
        ),
      }));

      if (range === "1D" && data.length >= 2) {
        const yest = data[data.length - 2].value;
        const curr = data[data.length - 1].value;
        const baseSec = Math.floor(
          new Date(`${anchorDayKey}T01:30:00Z`).getTime() / 1000
        );
        data = [
          { time: baseSec as Time, value: yest },
          { time: (baseSec + 3600 * 6.5) as Time, value: curr },
        ];
      }

      series.setData(data);
      lastHeroTimeRef.current =
        data.length > 0 ? data[data.length - 1].time : null;

      if (data.length > 0) {
        series.createPriceLine({
          price: data[0].value,
          color: "rgba(161, 161, 170, 0.35)",
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: false,
        });
      }
    } else {
      heroSeriesRef.current = null;
      lastHeroTimeRef.current = null;

      const pts = benchmarkPointsRef.current;
      const byDate = new Map<string, BenchmarkReadout>();
      pts.forEach((p) => byDate.set(p.date, p));

      const portfolioLine = chart.addAreaSeries({
        lineColor: "#38BDF8",
        topColor: "rgba(56, 189, 248, 0.18)",
        bottomColor: "rgba(0, 0, 0, 0)",
        lineWidth: 2,
        title: "我的组合",
      });
      portfolioLine.setData(
        pts.map((p) => ({
          time: p.date as Time,
          value: p.portfolioPct,
        }))
      );

      // 0% zero baseline for clean relative comparison
      portfolioLine.createPriceLine({
        price: 0,
        color: "rgba(161, 161, 170, 0.28)",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: false,
      });

      const csiSeries = chart.addLineSeries({
        color: "#F59E0B",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        title: "沪深300",
      });
      csiSeries.setData(
        pts.map((p) => ({
          time: p.date as Time,
          value: p.csi300Pct,
        }))
      );

      const spxSeries = chart.addLineSeries({
        color: "#A78BFA",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        title: "标普500",
      });
      spxSeries.setData(
        pts.map((p) => ({
          time: p.date as Time,
          value: p.spxPct,
        }))
      );

      const hsiSeries = chart.addLineSeries({
        color: "#FB7185",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        title: "恒生指数",
      });
      hsiSeries.setData(
        pts.map((p) => ({
          time: p.date as Time,
          value: p.hsiPct,
        }))
      );

      chart.subscribeCrosshairMove((param) => {
        if (!param.time) {
          setHoveredReadout(pts[pts.length - 1] ?? null);
          return;
        }
        const match = byDate.get(String(param.time));
        if (match) setHoveredReadout(match);
      });
    }

    chart.timeScale().fitContent();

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
      heroSeriesRef.current = null;
    };
  }, [
    seriesDigest,
    baseCurrency,
    colorMode,
    privacyMode,
    range,
    mode,
    isPositive,
    anchorDayKey,
  ]);

  // Smoothly update ONLY the last point in-place on live price ticks (zero chart flicker)
  useEffect(() => {
    if (
      mode !== "HERO_LINE" ||
      !heroSeriesRef.current ||
      !lastHeroTimeRef.current
    ) {
      return;
    }
    heroSeriesRef.current.update({
      time: lastHeroTimeRef.current,
      value: latestDisplayValue,
    });
  }, [latestDisplayValue, mode]);

  const fmtPct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;

  return (
    <div className="space-y-2">
      {mode === "BENCHMARK" && hoveredReadout && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums bg-black/60 border border-white/[0.06] rounded-xl px-3 py-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-mono text-zinc-500">
              {hoveredReadout.date}
            </span>
            <span className="text-sky-400 font-semibold">
              组合 {fmtPct(hoveredReadout.portfolioPct)}
            </span>
            <span className="text-amber-400">
              沪深300 {fmtPct(hoveredReadout.csi300Pct)}
            </span>
            <span className="text-violet-400">
              标普500 {fmtPct(hoveredReadout.spxPct)}
            </span>
            <span className="text-rose-400">
              恒指 {fmtPct(hoveredReadout.hsiPct)}
            </span>
          </div>
          <span className="text-zinc-400">
            超额(vs沪深300){" "}
            <span
              className={
                hoveredReadout.portfolioPct - hoveredReadout.csi300Pct >= 0
                  ? "text-emerald-400 font-semibold"
                  : "text-rose-400 font-semibold"
              }
            >
              {fmtPct(hoveredReadout.portfolioPct - hoveredReadout.csi300Pct)}
            </span>
          </span>
        </div>
      )}
      <div
        ref={containerRef}
        style={{ height }}
        className="w-full select-none"
      />
    </div>
  );
}
