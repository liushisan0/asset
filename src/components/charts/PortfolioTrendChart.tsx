"use client";

import React, { useEffect, useMemo, useRef } from "react";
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

  // Build initial series data only when structural params (range/currency/mode/colorMode/privacy) change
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

  // Deterministic anchor date for 1D intraday points so timestamps never shift per render
  const anchorDayKey = lastSnap?.date ?? "2026-12-10";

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

  const initialFilteredRef = useRef(filtered);
  initialFilteredRef.current = filtered;
  const fxRatesRef = useRef(fxRates);
  fxRatesRef.current = fxRates;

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
          visible: false,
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
      handleScroll: { mouseWheel: false, pressedMouseMove: true },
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
        const yest = data[0].value;
        const curr = data[data.length - 1].value;
        const diff = curr - yest;
        const baseSec = Math.floor(
          new Date(`${anchorDayKey}T00:00:00Z`).getTime() / 1000
        );
        data = Array.from({ length: 24 }, (_, i) => {
          const t = i / 23;
          const wave =
            i === 0 || i === 23
              ? 0
              : Math.sin(i * 0.65) * Math.abs(diff) * 0.22 +
                Math.cos(i * 1.1) * Math.abs(diff) * 0.12;
          return {
            time: (baseSec + i * 3600) as Time,
            value: Number((yest + diff * t + wave).toFixed(2)),
          };
        });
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

      const baseTwr = snaps[0].twrIndex || 100;
      const baseCsi = snaps[0].csi300Index || 100;
      const baseSpx = snaps[0].sp500Index || 100;
      const baseHsi = snaps[0].hsiIndex || 100;

      const portfolioLine = chart.addAreaSeries({
        lineColor: "#38BDF8",
        topColor: "rgba(56, 189, 248, 0.18)",
        bottomColor: "rgba(0, 0, 0, 0)",
        lineWidth: 2,
        title: "我的组合(TWR)",
      });
      portfolioLine.setData(
        snaps.map((s) => ({
          time: s.date as Time,
          value: Number((((s.twrIndex - baseTwr) / baseTwr) * 100).toFixed(2)),
        }))
      );

      const csiSeries = chart.addLineSeries({
        color: "#F59E0B",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        title: "沪深300",
      });
      csiSeries.setData(
        snaps.map((s) => ({
          time: s.date as Time,
          value: Number(
            (((s.csi300Index - baseCsi) / baseCsi) * 100).toFixed(2)
          ),
        }))
      );

      const spxSeries = chart.addLineSeries({
        color: "#A78BFA",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        title: "标普500",
      });
      spxSeries.setData(
        snaps.map((s) => ({
          time: s.date as Time,
          value: Number(
            (((s.sp500Index - baseSpx) / baseSpx) * 100).toFixed(2)
          ),
        }))
      );

      const hsiSeries = chart.addLineSeries({
        color: "#FB7185",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        title: "恒生指数",
      });
      hsiSeries.setData(
        snaps.map((s) => ({
          time: s.date as Time,
          value: Number(
            (((s.hsiIndex - baseHsi) / baseHsi) * 100).toFixed(2)
          ),
        }))
      );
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
  }, [baseCurrency, colorMode, privacyMode, range, mode, isPositive, anchorDayKey]);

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

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className="w-full select-none"
    />
  );
}
