"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";

export function CopyButton({
  value,
  label = "Copy",
  className,
  size = "default",
}: {
  value: string;
  label?: string;
  className?: string;
  size?: "default" | "sm" | "icon";
}) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const area = document.createElement("textarea");
        area.value = value;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        area.remove();
      }
      setCopied(true);
      toast({ title: "Copied to clipboard", variant: "success" });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast({ title: "Could not copy", description: "Select the link and copy it manually.", variant: "error" });
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={cn(
        "btn btn-secondary",
        size === "sm" && "btn-sm",
        size === "icon" && "size-9 p-0",
        className,
      )}
      aria-label={label}
    >
      {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
      {size !== "icon" ? <span>{copied ? "Copied" : label}</span> : null}
    </button>
  );
}
