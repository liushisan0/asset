"use client";

import React, { useId } from "react";
import { ColorSchemeMode, PricePoint } from "@/types/asset";

interface MiniSparklineProps {
  points: PricePoint[];
  colorMode: ColorSchemeMode;
  dayChangePct: number;
  prevClosePrice?: number;
}

export default function MiniSparkline({
  points,
  colorMode,
  dayChangePct,
  prevClosePrice,
}: MiniSparklineProps) {
  const rawId = useId();
  const gradId = `spark-${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const slice = points.slice(-28);

  if (slice.length < 2) {
    return <div className="w-[68px] sm:w-24 h-[30px] sm:h-8 bg-white/5 rounded" />;
  }

  const values = slice.map((p) => p.value);
  const baselineVal = prevClosePrice ?? values[0];
  const min = Math.min(...values, baselineVal);
  const max = Math.max(...values, baselineVal);
  const range = max - min || 1;

  const w = 96;
  const h = 34;
  const padY = 4;
  const padX = 2;

  const pts = values.map((v, i) => {
    const x = padX + (i / (values.length - 1)) * (w - padX * 2);
    const y = h - padY - ((v - min) / range) * (h - padY * 2);
    return { x, y };
  });

  const linePoints = pts
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
  const areaPoints = `${pts[0].x.toFixed(1)},${h} ${linePoints} ${pts[
    pts.length - 1
  ].x.toFixed(1)},${h}`;

  const baseY = h - padY - ((baselineVal - min) / range) * (h - padY * 2);

  const isUp = dayChangePct >= 0;
  const stroke =
    colorMode === "CN"
      ? isUp
        ? "#EF4444"
        : "#22C55E"
      : isUp
      ? "#22C55E"
      : "#EF4444";

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-[68px] sm:w-[96px] h-[30px] sm:h-[34px] overflow-visible shrink-0"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <line
        x1={padX}
        y1={baseY}
        x2={w - padX}
        y2={baseY}
        stroke="rgba(161, 161, 170, 0.35)"
        strokeWidth="1"
        strokeDasharray="2 2.5"
      />
      <polygon fill={`url(#${gradId})`} points={areaPoints} />
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={linePoints}
      />
    </svg>
  );
}
