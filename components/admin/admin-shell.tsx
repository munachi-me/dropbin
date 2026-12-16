"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  CreditCard,
  Download,
  Files,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  ScrollText,
  Settings,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Users,
  X,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { cn } from "@/lib/utils";
import type { AdminUser } from "@/lib/types";

const groups = [
  {
    label: "Monitor",
    items: [
      { href: "/admin", label: "Dashboard", icon: LayoutDashboard, permission: "dashboard.view" },
      { href: "/admin/files", label: "Files", icon: Files, permission: "files.view" },
      { href: "/admin/collections", label: "Collections", icon: FolderOpen, permission: "collections.view" },
      { href: "/admin/uploads", label: "Uploads", icon: UploadCloud, permission: "uploads.view" },
      { href: "/admin/downloads", label: "Downloads", icon: Download, permission: "analytics.view" },
      { href: "/admin/cleanup", label: "Cleanup", icon: Trash2, permission: "cleanup.view" },
    ],
  },
  {
    label: "Platform",
    items: [
      { href: "/admin/plans", label: "Plans", icon: CreditCard, permission: "plans.view" },
      { href: "/admin/admins", label: "Administrators", icon: Users, permission: "admins.view" },
      { href: "/admin/settings", label: "Settings", icon: Settings, permission: "settings.view" },
    ],
  },
  {
    label: "Records",
    items: [
      { href: "/admin/audit", label: "Audit log", icon: ScrollText, permission: "audit.view" },
      { href: "/admin/contact", label: "Messages", icon: Mail, permission: "contact.view" },
    ],
  },
];

const allItems = groups.flatMap((group) => group.items);

export function AdminShell({ admin, children }: { admin: AdminUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const current = allItems.find((item) => (item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href)));

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  async function logout() {
    await fetch("/api/admin/auth/logout", { method: "POST" }).catch(() => undefined);
    window.location.href = "/admin/login";
  }

  return (
    <div className="h-dvh overflow-hidden bg-muted/20 lg:grid lg:grid-cols-[232px_1fr]">
      <aside
        id="admin-navigation"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex h-dvh w-60 flex-col bg-sidebar text-sidebar-foreground transition-transform lg:static lg:h-dvh lg:w-auto lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full max-lg:invisible",
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-sidebar-border px-4">
          <Logo href="/admin" inverted className="min-w-0" />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="grid size-8 place-items-center rounded-[3px] text-sidebar-muted hover:bg-white/10 hover:text-sidebar-foreground lg:hidden"
            aria-label="Close navigation"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="shrink-0 border-b border-sidebar-border px-4 py-3">
          <p className="text-[9px] uppercase tracking-[0.18em] text-sidebar-muted">Operations</p>
          <p className="mt-1 truncate text-sm font-medium">{admin.displayName ?? admin.username}</p>
          <p className="truncate text-[11px] text-sidebar-muted">{admin.role.name}</p>
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-4" aria-label="Admin navigation">
          {groups.map((group) => {
            const visible = group.items.filter((item) => admin.permissions.includes(item.permission));
            if (visible.length === 0) return null;
            return (
              <div key={group.label} className="mb-5">
                <p className="px-2.5 pb-1.5 text-[9px] uppercase tracking-[0.18em] text-sidebar-muted">{group.label}</p>
                <div className="space-y-0.5">
                  {visible.map((item) => {
                    const Icon = item.icon;
                    const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setOpen(false)}
                        className={cn("admin-link", active ? "admin-link-active" : "admin-link-idle")}
                      >
                        <Icon className="size-4" />
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-sidebar-border p-2">
          <Link href="/" onClick={() => setOpen(false)} className="admin-link admin-link-idle">
            <ArrowUpRight className="size-4" />
            View public site
          </Link>
          <button
            type="button"
            onClick={() => void logout()}
            className="admin-link admin-link-idle w-full hover:!bg-destructive/15 hover:!text-destructive"
          >
            <LogOut className="size-4" />
            Sign out
          </button>
        </div>
      </aside>

      {open ? (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <div className="flex h-dvh min-w-0 flex-col overflow-hidden">
        <header className="z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b bg-background px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="grid size-8 place-items-center rounded-[3px] text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
              aria-label="Open navigation"
              aria-expanded={open}
              aria-controls="admin-navigation"
            >
              <Menu className="size-5" />
            </button>
            <span className="mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Admin</span>
            <span className="text-muted-foreground">/</span>
            <span className="truncate text-xs font-medium">{current?.label ?? "Overview"}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="hidden items-center gap-1.5 text-[11px] text-muted-foreground sm:flex">
              <ShieldCheck className="size-3.5 text-success" />
              {admin.username}
            </span>
            <ThemeToggle />
          </div>
        </header>
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
