import { useId } from "react";

type Props = { label: string; description?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean };

export function Switch({ label, description, checked, onChange, disabled }: Props) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <span className="flex flex-col">
        <span id={id} className="text-[15px] leading-5 font-semibold">
          {label}
        </span>
        {description ? <span className="text-caption text-muted-foreground">{description}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="-mr-1 flex h-11 w-14 shrink-0 items-center justify-center rounded-full disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {/* the 48×28 track sits inside a 56×44 tap target */}
        <span aria-hidden className={"flex h-7 w-12 items-center rounded-full p-0.5 transition-colors " + (checked ? "bg-primary" : "bg-input")}>
          <span className={"size-6 rounded-full bg-card shadow-card transition-transform " + (checked ? "translate-x-5" : "")} />
        </span>
      </button>
    </div>
  );
}
