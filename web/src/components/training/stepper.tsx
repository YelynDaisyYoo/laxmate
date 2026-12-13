"use client";

import { Minus, Plus } from "lucide-react";

type Props = {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  disabled?: boolean;
};

/** − value + in one row. Holding the value inside [min, max]; buttons say what they do. */
export function Stepper({ label, value, unit, min, max, step = 1, onChange, disabled }: Props) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, v)));
  const btn =
    "flex size-11 items-center justify-center rounded-md border border-input bg-card text-foreground disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-ring";
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-label text-foreground">{label}</span>
      <div className="flex items-center gap-2">
        <button type="button" aria-label={`${label} 줄이기`} className={btn} disabled={disabled || value <= min} onClick={() => set(value - step)}>
          <Minus aria-hidden className="size-4" />
        </button>
        <output aria-live="polite" aria-label={label} className="min-w-14 text-center font-display text-[17px] leading-6 font-bold tabular">
          {value}
          {unit}
        </output>
        <button type="button" aria-label={`${label} 늘리기`} className={btn} disabled={disabled || value >= max} onClick={() => set(value + step)}>
          <Plus aria-hidden className="size-4" />
        </button>
      </div>
    </div>
  );
}
