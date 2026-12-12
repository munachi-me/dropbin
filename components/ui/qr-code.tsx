"use client";

import { useEffect, useRef } from "react";
import QRCode from "qrcode";
import { cn } from "@/lib/utils";

export function QrCode({ value, size = 176, className }: { value: string; size?: number; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    QRCode.toCanvas(canvas, value, {
      width: size,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#111827", light: "#ffffff" },
    }).catch(() => undefined);
  }, [value, size]);

  return (
    <div className={cn("inline-flex rounded-xl border bg-white p-2", className)}>
      <canvas ref={canvasRef} width={size} height={size} aria-label="QR code for the share link" role="img" />
    </div>
  );
}
