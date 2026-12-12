import Link from "next/link";
import { cn } from "@/lib/utils";

export function Logo({ href = "/", className, inverted = false }: { href?: string; className?: string; inverted?: boolean }) {
  return (
    <Link href={href} className={cn("group inline-flex items-center gap-2.5", inverted && "text-sidebar-foreground", className)} aria-label="DropBin home">
      <span className={cn("grid size-8 place-items-center rounded-[3px]", inverted ? "bg-sidebar-foreground text-sidebar" : "bg-foreground text-background")}>
        <svg viewBox="0 0 24 24" fill="none" className="size-[18px]" aria-hidden="true">
          <path d="M5 7.5h14M5 12h14M5 16.5h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
          <path d="M16.5 15.5 19 18l-2.5 2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" strokeLinejoin="miter" />
        </svg>
      </span>
      <span className="text-[16px] font-semibold tracking-[-0.045em]">dropbin</span>
      <span className="mt-2 size-1.5 rounded-full bg-primary" aria-hidden="true" />
    </Link>
  );
}
