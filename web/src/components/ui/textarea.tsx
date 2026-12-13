import { useId, type ComponentProps } from "react";

type Props = ComponentProps<"textarea"> & { label: string; maxLength: number; value: string };

/** Textarea with a live "21 / 80" counter announced to screen readers only when it changes. */
export function TextArea({ label, maxLength, value, className = "", ...rest }: Props) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-label">
        {label}
      </label>
      <textarea
        id={id}
        rows={2}
        maxLength={maxLength}
        value={value}
        aria-describedby={`${id}-count`}
        {...rest}
        className={
          "w-full resize-none rounded-md border border-input bg-card px-3.5 py-3 text-body placeholder:text-muted-foreground " +
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
          className
        }
      />
      <span id={`${id}-count`} className="self-end text-caption text-muted-foreground tabular">
        {value.length} / {maxLength}
      </span>
    </div>
  );
}
