"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface DarkSelectOption<T extends string | number> {
  value: T;
  label: string;
}

interface DarkSelectProps<T extends string | number> {
  value: T;
  options: DarkSelectOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  menuClassName?: string;
  align?: "left" | "right";
  fullWidth?: boolean;
}

export default function DarkSelect<T extends string | number>({
  value,
  options,
  onChange,
  className = "",
  menuClassName = "",
  align = "right",
  fullWidth = false,
}: DarkSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("touchstart", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("touchstart", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const activeOpt = options.find((o) => o.value === value) ?? options[0];

  return (
    <div
      ref={rootRef}
      className={`relative ${fullWidth ? "w-full" : "inline-block"}`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center justify-between gap-1.5 bg-[#141418] hover:bg-[#1C1C22] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 transition ${
          fullWidth ? "w-full" : ""
        } ${className}`}
      >
        <span className="truncate">{activeOpt?.label ?? String(value)}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          className={`absolute ${
            align === "left" ? "left-0" : "right-0"
          } mt-1.5 min-w-[120px] rounded-xl bg-[#16161D] border border-white/15 shadow-2xl py-1 z-50 ${menuClassName}`}
        >
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition ${
                  active
                    ? "bg-white/10 text-white font-semibold"
                    : "text-zinc-200 hover:bg-white/10"
                }`}
              >
                <span className="whitespace-nowrap">{opt.label}</span>
                {active && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
