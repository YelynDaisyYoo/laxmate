import { useId, type ComponentProps, type ReactNode } from "react";

type FieldProps = ComponentProps<"input"> & {
  label: string;
  helper?: ReactNode;
  error?: string | null;
};

/** A labelled input. Helper and error text are tied to the input for screen readers. */
export function TextField({ label, helper, error, className = "", ...rest }: FieldProps) {
  const id = useId();
  const helpId = `${id}-help`;
  const errId = `${id}-err`;
  const describedBy = [helper ? helpId : null, error ? errId : null].filter(Boolean).join(" ");
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-label text-foreground">
        {label}
      </label>
      <input
        id={id}
        {...rest}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={
          "h-12 w-full rounded-md border bg-card px-3.5 text-body text-foreground placeholder:text-muted-foreground " +
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
          (error ? "border-danger " : "border-input ") +
          className
        }
      />
      {helper ? (
        <p id={helpId} className="text-caption text-muted-foreground">
          {helper}
        </p>
      ) : null}
      {error ? (
        <p id={errId} role="alert" className="text-caption text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
