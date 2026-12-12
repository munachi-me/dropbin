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
    >
      <rect width="32" height="32" rx="8.5" fill="var(--primary)" />
      <path
        d="M10.4 8.2h7.3l3.9 3.9v11.7H10.4V8.2Z"
        fill="var(--primary-foreground)"
      />
      <path
        d="M17.7 8.2v3.9h3.9"
        fill="none"
        stroke="var(--primary)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M16 13.1c-1.55 1.9-2.35 3.1-2.35 4.15a2.35 2.35 0 0 0 4.7 0c0-1.05-.8-2.25-2.35-4.15Z"
        fill="var(--primary)"
      />
      <path
        d="M13.2 22.1h5.6"
        fill="none"
        stroke="var(--primary)"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity=".45"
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
        <>
          <span className="text-[16px] font-semibold tracking-[-0.045em]">dropbin</span>
          <span className="mt-2 size-1.5 rounded-full bg-primary" aria-hidden="true" />
        </>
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
