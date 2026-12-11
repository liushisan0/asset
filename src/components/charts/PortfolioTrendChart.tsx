"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ColorType,
  CrosshairMode,
  IChartApi,
  ISeriesApi,
  LineStyle,
  Logical,
  Time,
  TrackingModeExitMode,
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
  formatMoney,
  getTrendHex,
} from "@/lib/finance";

export interface HeroHoverPoint {
  dateLabel: string;
  value: number;
  changeValue: number;
  changePct: number;
  x: number;
  y: number;
}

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
  onHeroHover?: (point: HeroHoverPoint | null) => void;
}

interface BenchmarkReadout {
  date: string;
  portfolioPct: number;
  csi300Pct: number;
  spxPct: number;
  hsiPct: number;
}

interface HeroSeriesPoint {
  time: Time;
  value: number;
  label: string;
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
  onHeroHover,
}: PortfolioTrendChartProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const heroSeriesRef = useRef<ISeriesApi<"Area"> | null>(null);
  const heroPointsRef = useRef<HeroSeriesPoint[]>([]);
  const lastHeroTimeRef = useRef<Time | null>(null);
  const touchLockRef = useRef<{
    startX: number;
    startY: number;
    mode: "none" | "scrub" | "scroll";
  }>({ startX: 0, startY: 0, mode: "none" });

  const onHeroHoverRef = useRef(onHeroHover);
  onHeroHoverRef.current = onHeroHover;

  const filtered = useMemo(
    () =>
      filterHistoryByRange(
        history,
        mode === "BENCHMARK" && range === "1D" ? "1W" : range
      ),
    [history, range, mode]
  );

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
  const [visibleBenchmarks, setVisibleBenchmarks] = useState<{
    csi300: boolean;
    spx: boolean;
    hsi: boolean;
  }>({ csi300: true, spx: true, hsi: true });
  const [heroHovered, setHeroHovered] = useState<HeroHoverPoint | null>(null);
  const [chartWidth, setChartWidth] = useState<number>(360);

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

  const lineColor =
    mode === "BENCHMARK"
      ? "#38BDF8"
      : getTrendHex(isPositive ? 1 : -1, colorMode);

  useEffect(() => {
    const el = containerRef.current;
    const snaps = initialFilteredRef.current;
    if (!el || snaps.length === 0) return;

    setChartWidth(el.clientWidth || 360);
    setHeroHovered(null);
    onHeroHoverRef.current?.(null);

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#71717A",
        fontFamily: "Inter, system-ui, sans-serif",
        attributionLogo: false,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: {
          visible: mode === "BENCHMARK",
          color: "rgba(255,255,255,0.05)",
        },
      },
      crosshair: {
        mode: CrosshairMode.Magnet,
        vertLine: {
          color:
            mode === "HERO_LINE"
              ? "rgba(255, 255, 255, 0.25)"
              : "rgba(161, 161, 170, 0.35)",
          width: 1,
          style: mode === "HERO_LINE" ? LineStyle.Solid : LineStyle.Dashed,
          labelVisible: false,
        },
        horzLine: {
          visible: mode === "BENCHMARK",
          color: "rgba(161, 161, 170, 0.2)",
          style: LineStyle.Dashed,
          labelVisible: mode === "BENCHMARK",
        },
      },
      rightPriceScale: {
        visible: mode === "BENCHMARK",
        borderVisible: false,
        scaleMargins: {
          top: 0.1,
          bottom: 0.1,
        },
      },
      leftPriceScale: {
        visible: false,
      },
      timeScale: {
        visible: mode === "BENCHMARK",
        borderVisible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
        rightOffset: 0,
      },
      trackingMode: {
        exitMode: TrackingModeExitMode.OnTouchEnd,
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
      handleScroll:
        mode === "HERO_LINE"
          ? false
          : {
              mouseWheel: false,
              pressedMouseMove: true,
              horzTouchDrag: true,
              vertTouchDrag: false,
            },
      handleScale:
        mode === "HERO_LINE" ? false : { mouseWheel: false, pinch: true },
    });

    chartRef.current = chart;

    if (mode === "HERO_LINE") {
      const series = chart.addAreaSeries({
        lineColor,
        topColor:
          lineColor === "#EF4444"
            ? "rgba(239, 68, 68, 0.18)"
            : "rgba(34, 197, 94, 0.18)",
        bottomColor: "rgba(0, 0, 0, 0.0)",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      heroSeriesRef.current = series;

      let points: HeroSeriesPoint[] = snaps.map((s) => ({
        time: s.date as Time,
        value: Number(
          convertCurrency(
            s.netWorthCNY,
            "CNY",
            baseCurrency,
            fxRatesRef.current
          ).toFixed(2)
        ),
        label: s.date,
      }));

      if (range === "1D" && points.length >= 2) {
        const yest = points[points.length - 2].value;
        const curr = points[points.length - 1].value;
        const diff = curr - yest;
        const baseSec = Math.floor(
          new Date(`${anchorDayKey}T09:30:00+08:00`).getTime() / 1000
        );
        // 25 clean 15-min intraday checkpoints from 09:30 to 15:30 for smooth scrubbing
        points = Array.from({ length: 25 }, (_, i) => {
          const t = i / 24;
          const sec = baseSec + i * 900;
          const d = new Date(sec * 1000);
          const hh = String(d.getHours()).padStart(2, "0");
          const mi = String(d.getMinutes()).padStart(2, "0");
          const label =
            i === 0 ? "昨日收盘" : i === 24 ? "最新实盘" : `今日 ${hh}:${mi}`;
          return {
            time: sec as Time,
            value: Number((yest + diff * t).toFixed(2)),
            label,
          };
        });
      }

      heroPointsRef.current = points;
      series.setData(points.map((p) => ({ time: p.time, value: p.value })));
      lastHeroTimeRef.current =
        points.length > 0 ? points[points.length - 1].time : null;

      if (points.length > 0) {
        series.createPriceLine({
          price: points[0].value,
          color: "rgba(161, 161, 170, 0.35)",
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: false,
        });
      }
    } else {
      heroSeriesRef.current = null;
      heroPointsRef.current = [];
      lastHeroTimeRef.current = null;

      const pts = benchmarkPointsRef.current;
      const byDate = new Map<string, BenchmarkReadout>();
      pts.forEach((p) => byDate.set(p.date, p));

      const portfolioLine = chart.addAreaSeries({
        lineColor: "#38BDF8",
        topColor: "rgba(56, 189, 248, 0.18)",
        bottomColor: "rgba(0, 0, 0, 0)",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      portfolioLine.setData(
        pts.map((p) => ({
          time: p.date as Time,
          value: p.portfolioPct,
        }))
      );

      portfolioLine.createPriceLine({
        price: 0,
        color: "rgba(161, 161, 170, 0.22)",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: false,
      });

      if (visibleBenchmarks.csi300) {
        const csiSeries = chart.addLineSeries({
          color: "rgba(245, 158, 11, 0.85)",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        csiSeries.setData(
          pts.map((p) => ({
            time: p.date as Time,
            value: p.csi300Pct,
          }))
        );
      }

      if (visibleBenchmarks.spx) {
        const spxSeries = chart.addLineSeries({
          color: "rgba(167, 139, 250, 0.85)",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        spxSeries.setData(
          pts.map((p) => ({
            time: p.date as Time,
            value: p.spxPct,
          }))
        );
      }

      if (visibleBenchmarks.hsi) {
        const hsiSeries = chart.addLineSeries({
          color: "rgba(251, 113, 133, 0.85)",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        hsiSeries.setData(
          pts.map((p) => ({
            time: p.date as Time,
            value: p.hsiPct,
          }))
        );
      }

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
        setChartWidth(containerRef.current.clientWidth || 360);
        chart.applyOptions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
        chart.timeScale().fitContent();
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
    lineColor,
    visibleBenchmarks,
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
    const pts = heroPointsRef.current;
    if (pts.length > 0) {
      pts[pts.length - 1] = {
        ...pts[pts.length - 1],
        value: latestDisplayValue,
      };
    }
    heroSeriesRef.current.update({
      time: lastHeroTimeRef.current,
      value: latestDisplayValue,
    });
  }, [latestDisplayValue, mode]);

  const scrubAtClientX = useCallback((clientX: number) => {
    if (mode !== "HERO_LINE") return;
    const chart = chartRef.current;
    const series = heroSeriesRef.current;
    const el = containerRef.current;
    const pts = heroPointsRef.current;
    if (!chart || !series || !el || pts.length === 0) return;

    const rect = el.getBoundingClientRect();
    const relX = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const logical = chart.timeScale().coordinateToLogical(relX);

    let idx: number;
    if (logical === null) {
      const ratio = rect.width > 0 ? relX / rect.width : 1;
      idx = Math.round(ratio * (pts.length - 1));
    } else {
      idx = Math.round(logical);
    }
    idx = Math.max(0, Math.min(pts.length - 1, idx));

    const pt = pts[idx];
    const baseline = pts[0].value;
    const changeValue = pt.value - baseline;
    const changePct = baseline > 0 ? (changeValue / baseline) * 100 : 0;

    chart.setCrosshairPosition(pt.value, pt.time, series);

    const coordX =
      chart.timeScale().logicalToCoordinate(idx as Logical) ?? relX;
    const coordY = series.priceToCoordinate(pt.value) ?? height * 0.5;

    const next: HeroHoverPoint = {
      dateLabel: pt.label,
      value: pt.value,
      changeValue,
      changePct,
      x: Number(coordX),
      y: Number(coordY),
    };
    setHeroHovered(next);
    onHeroHoverRef.current?.(next);
  }, [mode, height]);

  const clearScrub = useCallback(() => {
    if (mode !== "HERO_LINE") return;
    chartRef.current?.clearCrosshairPosition();
    setHeroHovered(null);
    onHeroHoverRef.current?.(null);
  }, [mode]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || mode !== "HERO_LINE") return;

    const onTouchMoveNative = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const lock = touchLockRef.current;
      if (lock.mode === "none") {
        const dx = Math.abs(t.clientX - lock.startX);
        const dy = Math.abs(t.clientY - lock.startY);
        if (dx > 5 || dy > 5) {
          lock.mode = dx >= dy ? "scrub" : "scroll";
        }
      }
      if (lock.mode === "scrub") {
        if (e.cancelable) e.preventDefault();
        scrubAtClientX(t.clientX);
      } else if (lock.mode === "scroll") {
        clearScrub();
      }
    };

    el.addEventListener("touchmove", onTouchMoveNative, { passive: false });
    return () => {
      el.removeEventListener("touchmove", onTouchMoveNative);
    };
  }, [mode, scrubAtClientX, clearScrub]);

  const fmtPct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;

  // Clamp glassmorphic floating pill cleanly inside container bounds
  const pillHalfW = 74;
  const clampedPillLeft = heroHovered
    ? Math.max(pillHalfW, Math.min(chartWidth - pillHalfW, heroHovered.x))
    : 0;
  const pillTop = heroHovered
    ? heroHovered.y > 54
      ? heroHovered.y - 44
      : heroHovered.y + 14
    : 0;

  return (
    <div className="space-y-2">
      {mode === "BENCHMARK" && hoveredReadout && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] tabular-nums">
            <span className="font-mono text-zinc-500">
              {hoveredReadout.date}
            </span>
            <span className="text-zinc-400">
              超额收益(vs沪深300){" "}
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

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px] tabular-nums">
            <div className="flex items-center justify-between rounded-xl bg-black/70 border border-sky-400/25 px-2.5 py-1.5">
              <span className="flex items-center gap-1.5 text-zinc-300">
                <span className="w-2 h-2 rounded-full bg-sky-400" />
                我的组合
              </span>
              <span className="text-sky-300 font-semibold">
                {fmtPct(hoveredReadout.portfolioPct)}
              </span>
            </div>

            <button
              type="button"
              onClick={() =>
                setVisibleBenchmarks((v) => ({ ...v, csi300: !v.csi300 }))
              }
              className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 transition ${
                visibleBenchmarks.csi300
                  ? "bg-black/70 border-amber-400/25 text-zinc-200"
                  : "bg-black/30 border-white/5 text-zinc-600"
              }`}
            >
              <span className="flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    visibleBenchmarks.csi300 ? "bg-amber-400" : "bg-zinc-600"
                  }`}
                />
                沪深300
              </span>
              <span
                className={
                  visibleBenchmarks.csi300
                    ? "text-amber-300 font-semibold"
                    : "text-zinc-600"
                }
              >
                {fmtPct(hoveredReadout.csi300Pct)}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setVisibleBenchmarks((v) => ({ ...v, spx: !v.spx }))
              }
              className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 transition ${
                visibleBenchmarks.spx
                  ? "bg-black/70 border-violet-400/25 text-zinc-200"
                  : "bg-black/30 border-white/5 text-zinc-600"
              }`}
            >
              <span className="flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    visibleBenchmarks.spx ? "bg-violet-400" : "bg-zinc-600"
                  }`}
                />
                标普500
              </span>
              <span
                className={
                  visibleBenchmarks.spx
                    ? "text-violet-300 font-semibold"
                    : "text-zinc-600"
                }
              >
                {fmtPct(hoveredReadout.spxPct)}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setVisibleBenchmarks((v) => ({ ...v, hsi: !v.hsi }))
              }
              className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 transition ${
                visibleBenchmarks.hsi
                  ? "bg-black/70 border-rose-400/25 text-zinc-200"
                  : "bg-black/30 border-white/5 text-zinc-600"
              }`}
            >
              <span className="flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    visibleBenchmarks.hsi ? "bg-rose-400" : "bg-zinc-600"
                  }`}
                />
                恒生指数
              </span>
              <span
                className={
                  visibleBenchmarks.hsi
                    ? "text-rose-300 font-semibold"
                    : "text-zinc-600"
                }
              >
                {fmtPct(hoveredReadout.hsiPct)}
              </span>
            </button>
          </div>
        </div>
      )}

      <div
        ref={wrapperRef}
        style={{
          height,
          touchAction: mode === "HERO_LINE" ? "pan-y" : "auto",
        }}
        className="relative w-full select-none"
        onPointerMove={(e) => {
          if (e.pointerType === "mouse" && mode === "HERO_LINE") {
            scrubAtClientX(e.clientX);
          }
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse" && mode === "HERO_LINE") {
            clearScrub();
          }
        }}
        onTouchStart={(e) => {
          if (mode !== "HERO_LINE" || e.touches.length !== 1) return;
          const t = e.touches[0];
          touchLockRef.current = {
            startX: t.clientX,
            startY: t.clientY,
            mode: "none",
          };
          scrubAtClientX(t.clientX);
        }}
        onTouchEnd={() => {
          touchLockRef.current.mode = "none";
          clearScrub();
        }}
        onTouchCancel={() => {
          touchLockRef.current.mode = "none";
          clearScrub();
        }}
      >
        <div ref={containerRef} className="w-full h-full" />

        {/* Glowing node ring + Glassmorphic floating date/value pill near the curve */}
        {mode === "HERO_LINE" && heroHovered && (
          <>
            <div
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-10 transition-all duration-75 ease-out"
              style={{
                left: heroHovered.x,
                top: heroHovered.y,
              }}
            >
              <span
                className="block w-2.5 h-2.5 rounded-full bg-white shadow-lg"
                style={{
                  boxShadow: `0 0 0 4px ${
                    lineColor === "#EF4444"
                      ? "rgba(239, 68, 68, 0.35)"
                      : "rgba(34, 197, 94, 0.35)"
                  }, 0 0 12px ${lineColor}`,
                }}
              />
            </div>

            <div
              className="pointer-events-none absolute -translate-x-1/2 z-20 transition-all duration-75 ease-out"
              style={{
                left: clampedPillLeft,
                top: pillTop,
              }}
            >
              <div className="inline-flex items-center gap-2 whitespace-nowrap px-3 py-1 rounded-full bg-zinc-900/65 backdrop-blur-xl border border-white/20 shadow-[0_8px_28px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.2)] text-[11px] tabular-nums">
                <span className="text-zinc-300 font-medium">
                  {heroHovered.dateLabel}
                </span>
                <span className="w-px h-3 bg-white/20" />
                <span className="text-white font-semibold">
                  {formatMoney(
                    heroHovered.value,
                    baseCurrency,
                    privacyMode,
                    { compact: true }
                  )}
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
