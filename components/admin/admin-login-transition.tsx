import { Loader2, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/logo";

export function AdminLoginTransition() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Preparing the admin workspace"
      className="fixed inset-0 z-[120] flex min-h-dvh flex-col items-center justify-center gap-7 bg-background px-6 text-center animate-fade-in"
    >
      <Logo href={null} />
      <div className="w-full max-w-xs border-t pt-6">
        <div className="flex items-center justify-center gap-2 text-sm font-medium">
          <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
          Preparing your workspace…
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          Session verified. Loading platform records.
        </p>
        <div className="mx-auto mt-5 flex items-center justify-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          <ShieldCheck className="size-3 text-success" aria-hidden="true" />
          Secure admin session
        </div>
      </div>
    </div>
  );
}
