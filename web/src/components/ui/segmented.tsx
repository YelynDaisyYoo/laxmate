type Option<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  label: string;
  options: Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
  /** "pill" = separate chips that wrap (many options); "track" = one joined control. */
  look?: "track" | "pill";
  /** keep the label for screen readers only */
  hideLabel?: boolean;
};

export function Segmented<T extends string>({ label, options, value, onChange, look = "track", hideLabel = false }: Props<T>) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className={hideLabel ? "sr-only" : "text-label text-foreground"}>{label}</span>
      <div
        role="group"
        aria-label={label}
        className={look === "track" ? "flex rounded-md bg-muted p-0.5" : "flex flex-wrap gap-2"}
      >
        {options.map((o) => {
          const on = o.value === value;
          const cls =
            look === "track"
              ? "h-11 flex-1 rounded-sm text-[14px] leading-5 " +
                (on ? "bg-card font-bold text-foreground shadow-card" : "font-semibold text-muted-foreground")
              : "h-11 rounded-full border px-4 text-[14px] leading-5 " +
                (on
                  ? "border-primary bg-primary font-bold text-primary-foreground"
                  : "border-input bg-card font-semibold text-foreground");
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(o.value)}
              className={cls + " focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A small joined toggle with no visible label (header period switch: 주 · 월 · 전체). */
export function MiniToggle<T extends string>({ label, options, value, onChange }: { label: string; options: Option<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-md bg-muted p-0.5">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={
              "h-10 rounded-sm px-3 text-[13px] leading-4 focus-visible:outline-2 focus-visible:outline-ring " +
              (on ? "bg-card font-bold text-foreground shadow-card" : "font-semibold text-muted-foreground")
            }
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
