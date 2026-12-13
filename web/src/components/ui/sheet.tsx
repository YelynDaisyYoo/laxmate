"use client";

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

/** Bottom sheet on phones, centred dialog on desktop. Native <dialog>: focus trap and Esc for free. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-label={title}
      className="m-0 mt-auto w-full max-w-none rounded-t-xl bg-popover p-0 text-popover-foreground shadow-overlay backdrop:bg-black/40 sm:m-auto sm:max-w-md sm:rounded-xl"
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-m-title-3">{title}</h2>
        <button type="button" onClick={onClose} aria-label="닫기" className="flex size-11 items-center justify-center rounded-md">
          <X aria-hidden className="size-5" />
        </button>
      </div>
      <div className="flex flex-col gap-3 px-4 pt-4 pb-[calc(20px+env(safe-area-inset-bottom))]">{children}</div>
    </dialog>
  );
}
