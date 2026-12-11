"use client";

import React, { useEffect, useRef, useState } from "react";
import { ColorSchemeMode } from "@/types/asset";

interface RollingNumberProps {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  masked?: boolean;
  maskedText?: string;
  colorMode?: ColorSchemeMode;
  /** Comparison delta vs yesterday (positive = above yesterday, negative = below yesterday) */
  trendDelta?: number;
  flashOnTick?: boolean;
  className?: string;
}

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

export default function RollingNumber({
  value,
  prefix = "",
  suffix = "",
  decimals = 2,
  masked = false,
  maskedText = "••••••",
  colorMode = "CN",
  trendDelta,
  flashOnTick = true,
  className = "",
}: RollingNumberProps) {
  const prevValRef = useRef<number>(value);
  const [isTicking, setIsTicking] = useState(false);

  useEffect(() => {
    if (!flashOnTick || masked) {
      prevValRef.current = value;
      return;
    }
    const prev = prevValRef.current;
    if (Math.abs(value - prev) > 1e-8) {
      setIsTicking(true);
      prevValRef.current = value;
      const timer = setTimeout(() => setIsTicking(false), 450);
      return () => clearTimeout(timer);
    }
  }, [value, flashOnTick, masked]);

  if (masked) {
    return (
      <span className={`inline-flex items-center tabular-nums ${className}`}>
        {prefix}
        {maskedText}
        {suffix}
      </span>
    );
  }

  const formatted = value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  // Color strictly follows vs-yesterday status (trendDelta)
  let tickColorClass = "";
  if (isTicking && typeof trendDelta === "number" && Math.abs(trendDelta) > 1e-8) {
    const isUpVsYesterday = trendDelta > 0;
    if (colorMode === "CN") {
      tickColorClass = isUpVsYesterday ? "text-[#F87171]" : "text-[#4ADE80]";
    } else {
      tickColorClass = isUpVsYesterday ? "text-[#4ADE80]" : "text-[#F87171]";
    }
  } else if (isTicking) {
    tickColorClass = "text-sky-300";
  }

  return (
    <span
      className={`inline-flex items-center tabular-nums transition-colors duration-200 ${tickColorClass} ${className}`}
      style={{ lineHeight: "1.2em" }}
    >
      {prefix && <span>{prefix}</span>}
      {formatted.split("").map((ch, idx) => {
        if (ch >= "0" && ch <= "9") {
          const digit = Number(ch);
          return (
            <span
              key={`d-${formatted.length - idx}`}
              className="relative inline-block overflow-hidden"
              style={{
                width: "0.61em",
                height: "1.2em",
                lineHeight: "1.2em",
              }}
            >
              <span
                className="flex flex-col items-center transition-transform duration-150 ease-out will-change-transform"
                style={{
                  transform: `translateY(-${(digit * 1.2).toFixed(2)}em)`,
                }}
              >
                {DIGITS.map((d) => (
                  <span
                    key={d}
                    className="block text-center shrink-0"
                    style={{ height: "1.2em", lineHeight: "1.2em" }}
                  >
                    {d}
                  </span>
                ))}
              </span>
            </span>
          );
        }
        return (
          <span key={`s-${formatted.length - idx}`} className="inline-block">
            {ch}
          </span>
        );
      })}
      {suffix && <span>{suffix}</span>}
    </span>
  );
}
