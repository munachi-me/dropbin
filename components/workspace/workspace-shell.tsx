"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, CircleHelp, Gauge, Menu, ShieldCheck, UploadCloud, Workflow, X } from "lucide-react";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { cn } from "@/lib/utils";

const navigation = [
  { href: "/drop", label: "Upload", icon: UploadCloud },
  { href: "/how-it-works", label: "How sharing works", icon: Workflow },
  { href: "/pricing", label: "Limits", icon: Gauge },
  { href: "/faq", label: "Help", icon: CircleHelp },
];

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
          <Logo href="/drop" />
          <span className="hidden items-center gap-1.5 rounded-[3px] border border-primary/20 bg-primary/5 px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-primary sm:inline-flex">
            <ShieldCheck className="size-3" />
            Workspace
          </span>

          <nav className="ml-4 hidden items-center gap-1 md:flex" aria-label="Workspace navigation">
            {navigation.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1.5 text-[12px] transition-colors",
                    active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                >
                  <Icon className="size-3.5" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-1.5">
            <Link
              href="/"
              className="hidden items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
            >
              Public site
              <ArrowUpRight className="size-3" />
            </Link>
            <ThemeToggle />
            <Link href="/drop" className="btn btn-primary btn-sm hidden sm:inline-flex">
              <UploadCloud className="size-3.5" />
              New upload
            </Link>
            <button
              type="button"
              className="grid size-9 place-items-center rounded-[3px] text-muted-foreground hover:bg-muted hover:text-foreground md:hidden"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-controls="workspace-mobile-navigation"
              aria-label={open ? "Close workspace menu" : "Open workspace menu"}
            >
              {open ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>

        {open ? (
          <div id="workspace-mobile-navigation" className="border-t bg-background md:hidden">
            <nav className="mx-auto flex w-full max-w-7xl flex-col px-4 py-2" aria-label="Mobile workspace navigation">
              {navigation.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex items-center gap-2 border-b py-3 text-sm",
                      pathname === item.href ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    <Icon className="size-4" />
                    {item.label}
                  </Link>
                );
              })}
              <Link href="/" onClick={() => setOpen(false)} className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
                Public site
                <ArrowUpRight className="size-3.5" />
              </Link>
            </nav>
          </div>
        ) : null}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 px-4 py-3 text-[10px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p className="flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
            Guest workspace · no account required
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
            <Link href="/terms" className="hover:text-foreground">Terms</Link>
            <Link href="/contact" className="hover:text-foreground">Contact</Link>
            <span className="mono">dropbin</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
