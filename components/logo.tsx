import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({
  className,
  title = "DropBin",
}: {
  className?: string;
  title?: string;
}) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn("size-8 shrink-0", className)}
      role="img"
      aria-label={title}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="32" height="32" rx="8.5" fill="var(--primary)" />
      <path
        d="M7.6 12.2V9.8c0-1.2 1-2.2 2.2-2.2h2.4"
        stroke="var(--primary-foreground)"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M24.4 19.8v2.4c0 1.2-1 2.2-2.2 2.2h-2.4"
        stroke="var(--primary-foreground)"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M16 8.6c-3.35 4.05-5.05 6.45-5.05 8.45a5.05 5.05 0 0 0 10.1 0c0-2-1.7-4.4-5.05-8.45Z"
        fill="var(--primary-foreground)"
      />
      <path
        d="m13.55 17.1 1.7 1.7 3.45-3.45"
        stroke="var(--primary)"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({
  href = "/",
  className,
  inverted = false,
  markOnly = false,
}: {
  href?: string | null;
  className?: string;
  inverted?: boolean;
  markOnly?: boolean;
}) {
  const content = (
    <>
      <LogoMark />
      {markOnly ? null : (
        <span className="flex items-baseline gap-1">
          <span className="text-[16px] font-semibold tracking-[-0.05em]">dropbin</span>
          <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
        </span>
      )}
    </>
  );
  const classes = cn(
    "group inline-flex items-center gap-2.5",
    inverted && "text-sidebar-foreground",
    className,
  );

  if (!href) {
    return (
      <span className={classes} aria-label="DropBin">
        {content}
      </span>
    );
  }

  return (
    <Link href={href} className={classes} aria-label="DropBin home">
      {content}
    </Link>
  );
}
