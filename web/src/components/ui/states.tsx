import type { ReactNode } from "react";
import { ApiError } from "@/lib/api/client";
import { Button, Spinner } from "./button";

export function Loading({ label = "불러오는 중" }: { label?: string }) {
  return (
    <div className="flex min-h-40 items-center justify-center gap-2 text-muted-foreground">
      <Spinner label={label} />
      <span className="text-body-sm">{label}</span>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof ApiError ? error.message : "문제가 생겼어요. 잠시 후 다시 시도해 주세요";
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-lg bg-danger-subtle p-4">
      <p className="text-body-sm text-foreground">{message}</p>
      {onRetry ? (
        <Button variant="outline" onClick={onRetry}>
          다시 시도
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-card px-6 py-10 text-center">
      <h2 className="text-m-title-3">{title}</h2>
      {body ? <p className="max-w-xs text-body-sm text-muted-foreground">{body}</p> : null}
      {action}
    </div>
  );
}
