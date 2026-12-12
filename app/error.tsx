"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { LogoMark } from "@/components/logo";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="max-w-md text-center">
        <LogoMark className="mx-auto mb-6 size-10" />
        <div className="mx-auto grid size-12 place-items-center rounded-full bg-destructive/10 text-destructive">
          <AlertTriangle className="size-6" />
        </div>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">Something went wrong</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          The request could not be completed. Try again, or return to the homepage.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Link href="/" className="btn btn-secondary">
            Go home
          </Link>
          <button type="button" onClick={reset} className="btn btn-primary">
            Try again
          </button>
        </div>
      </div>
    </main>
  );
}
