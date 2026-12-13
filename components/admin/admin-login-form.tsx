"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, Eye, EyeOff, Loader2, Lock, LogIn } from "lucide-react";
import { AdminLoginTransition } from "@/components/admin/admin-login-transition";

export function AdminLoginForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [transitioning, setTransitioning] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || transitioning) return;
    setPending(true);
    setError(null);
    let authenticated = false;
    try {
      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        setError(body?.error?.message ?? "Sign-in failed.");
        return;
      }
      authenticated = true;
      setTransitioning(true);
      requestAnimationFrame(() => window.location.replace("/admin"));
    } catch {
      setError("Network error. Please try again.");
    } finally {
      if (!authenticated) setPending(false);
    }
  }

  return (
    <>
      <form onSubmit={submit} className="space-y-4">
        {error ? (
          <div role="alert" className="flex items-start gap-2 border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {error}
          </div>
        ) : null}
        <div className="space-y-1.5">
          <label htmlFor="username" className="label">
            Username
          </label>
          <input
            id="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            className="input"
            autoComplete="username"
            autoFocus
            required
            maxLength={80}
            disabled={pending || transitioning}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="password" className="label">
            Password
          </label>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="input pr-10"
              autoComplete="current-password"
              required
              maxLength={200}
              disabled={pending || transitioning}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground"
              aria-label={showPassword ? "Hide password" : "Show password"}
              disabled={pending || transitioning}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>
        <button type="submit" disabled={pending || transitioning} aria-busy={pending} className="btn btn-primary w-full">
          {pending ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
          {pending ? "Signing in…" : "Sign in"}
        </button>
        <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
          <Lock className="size-3" />
          Administrator sessions expire after 8 hours.
        </p>
        <p className="text-center text-xs text-muted-foreground">
          Guest uploads do not use this sign-in.{" "}
          <Link href="/drop" className="link">
            Upload a file
          </Link>
        </p>
      </form>
      {transitioning ? <AdminLoginTransition /> : null}
    </>
  );
}
