"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { useToast } from "@/components/ui/toast";

export function ContactForm() {
  const { toast } = useToast();
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        const message = body?.error?.message ?? "The message could not be sent.";
        const details = body?.error?.details;
        setError(Array.isArray(details) && details[0]?.message ? details[0].message : message);
        return;
      }
      setSent(true);
      toast({ title: "Message sent", description: "An administrator will review it.", variant: "success" });
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <div className="border bg-card p-7 sm:p-8">
        <div className="mx-auto grid size-12 place-items-center rounded-full bg-success/10 text-success">
          <CheckCircle2 className="size-6" />
        </div>
        <h2 className="mt-4 text-lg font-semibold">Message received</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Thanks for getting in touch. The message is stored for an administrator to review.
        </p>
        <button type="button" className="btn btn-secondary mt-5" onClick={() => setSent(false)}>
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="border bg-card p-5 sm:p-7 space-y-5">
      {error ? (
        <div role="alert" className="border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="name" className="label">
            Name
          </label>
          <input id="name" name="name" required maxLength={120} className="input" autoComplete="name" />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="email" className="label">
            Email
          </label>
          <input id="email" name="email" type="email" required maxLength={200} className="input" autoComplete="email" />
        </div>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="subject" className="label">
          Subject
        </label>
        <input id="subject" name="subject" required minLength={3} maxLength={160} className="input" />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="message" className="label">
          Message
        </label>
        <textarea id="message" name="message" required minLength={10} maxLength={5000} className="textarea" rows={6} />
        <p className="hint">Do not include passwords, management links, or other secrets in this form.</p>
      </div>
      <button type="submit" className="btn btn-primary" disabled={pending} aria-busy={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
        {pending ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}
