"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
  pending?: boolean;
  danger?: boolean;
  children?: React.ReactNode;
  confirmationPhrase?: string;
  confirmationPlaceholder?: string;
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  if (!props.open) return null;
  return <ConfirmDialogPanel {...props} />;
}

function ConfirmDialogPanel({
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  onConfirm,
  pending = false,
  danger = false,
  children,
  confirmationPhrase,
  confirmationPlaceholder,
}: ConfirmDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [typedConfirmation, setTypedConfirmation] = useState("");
  const canConfirm = !confirmationPhrase || typedConfirmation === confirmationPhrase;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pending) onOpenChange(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      previous?.focus();
    };
  }, [onOpenChange, pending]);

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center p-4">
      <div
        className="absolute inset-0 bg-black/60 animate-fade-in"
        onClick={() => !pending && onOpenChange(false)}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        tabIndex={-1}
        className="relative w-full max-w-md border bg-card p-6 shadow-xl animate-scale-in"
      >
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          disabled={pending}
          className="absolute right-3 top-3 rounded-[3px] p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Close dialog"
        >
          <X className="size-4" />
        </button>
        <div className={cn("mb-3 grid size-9 place-items-center rounded-[3px]", danger ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary")}>
          <AlertTriangle className="size-5" />
        </div>
        <h2 id="confirm-title" className="text-lg font-semibold">
          {title}
        </h2>
        {description ? <div className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</div> : null}
        {children ? <div className="mt-4">{children}</div> : null}
        {confirmationPhrase ? (
          <label className="mt-4 block space-y-1.5">
            <span className="text-xs text-muted-foreground">
              Type <span className="mono font-medium text-foreground">{confirmationPhrase}</span> to confirm.
            </span>
            <input
              type="text"
              value={typedConfirmation}
              onChange={(event) => setTypedConfirmation(event.target.value)}
              placeholder={confirmationPlaceholder ?? confirmationPhrase}
              autoComplete="off"
              className="input"
              disabled={pending}
            />
          </label>
        ) : null}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => onOpenChange(false)} disabled={pending}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={cn("btn", danger ? "btn-danger" : "btn-primary")}
            onClick={() => canConfirm && void onConfirm()}
            disabled={pending || !canConfirm}
          >
            {pending ? <Loader2 className="size-4 animate-spin" /> : null}
            {pending ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
