"use client";

import React, { useMemo, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";

interface DarkDatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (dateStr: string) => void;
  className?: string;
  align?: "left" | "right";
}

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseYmd(str: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

export default function DarkDatePicker({
  value,
  onChange,
  className = "",
  align = "left",
}: DarkDatePickerProps) {
  const [open, setOpen] = useState(false);
  const todayStr = useMemo(() => toYmd(new Date()), []);

  const initialDate = useMemo(
    () => (value ? parseYmd(value) : new Date()),
    [value]
  );
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth()); // 0-11

  const openModal = () => {
    const d = value ? parseYmd(value) : new Date();
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setOpen(true);
  };

  const daysGrid = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    return cells;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const selectDaysAgo = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    onChange(toYmd(d));
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        className={`inline-flex items-center ${
          align === "right" ? "justify-end" : "justify-between"
        } gap-2 bg-black border border-white/10 hover:border-white/25 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 tabular-nums transition ${className}`}
      >
        <span>{value || todayStr}</span>
        <Calendar className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center px-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-[320px] rounded-2xl bg-[#141419] border border-white/15 p-4 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setViewYear((y) => y - 1)}
                  className="px-1.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-[11px] text-zinc-400"
                  title="上一年"
                >
                  «
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200"
                  title="上个月"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>

              <span className="text-sm font-bold text-white tabular-nums">
                {viewYear}年 {String(viewMonth + 1).padStart(2, "0")}月
              </span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200"
                  title="下个月"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewYear((y) => y + 1)}
                  className="px-1.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-[11px] text-zinc-400"
                  title="下一年"
                >
                  »
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1 rounded-lg text-zinc-400 hover:text-white ml-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 text-center text-[11px] text-zinc-500 font-medium">
              {WEEKDAYS.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>

            {/* Days Grid */}
            <div className="grid grid-cols-7 gap-1 text-center text-xs tabular-nums">
              {daysGrid.map((day, idx) => {
                if (day === null) {
                  return <div key={`empty-${idx}`} className="h-9" />;
                }
                const cellStr = `${viewYear}-${String(viewMonth + 1).padStart(
                  2,
                  "0"
                )}-${String(day).padStart(2, "0")}`;
                const isSelected = cellStr === value;
                const isToday = cellStr === todayStr;

                return (
                  <button
                    key={cellStr}
                    type="button"
                    onClick={() => {
                      onChange(cellStr);
                      setOpen(false);
                    }}
                    className={`h-9 rounded-full flex items-center justify-center transition ${
                      isSelected
                        ? "bg-emerald-500 text-black font-bold shadow-md"
                        : isToday
                        ? "bg-white/10 text-white font-semibold ring-1 ring-white/30"
                        : "text-zinc-200 hover:bg-white/10"
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            {/* Quick Presets */}
            <div className="pt-2 border-t border-white/10 grid grid-cols-4 gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => selectDaysAgo(0)}
                className="py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200"
              >
                今天
              </button>
              <button
                type="button"
                onClick={() => selectDaysAgo(1)}
                className="py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200"
              >
                昨天
              </button>
              <button
                type="button"
                onClick={() => selectDaysAgo(7)}
                className="py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200"
              >
                1周前
              </button>
              <button
                type="button"
                onClick={() => selectDaysAgo(30)}
                className="py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200"
              >
                1月前
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
