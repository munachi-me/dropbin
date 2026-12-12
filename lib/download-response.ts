import archiver from "archiver";
import { PassThrough, Readable } from "node:stream";
import { NextResponse } from "next/server";
import { ApiError } from "@/lib/errors";
import { errorResponse, isJsonRequest } from "@/lib/http";
import { appUrl } from "@/lib/env";
import { archiveFilename, contentDisposition } from "@/lib/storage";
import type { AuthorizedDownload } from "@/lib/services/shares";

function uniqueName(name: string, used: Map<string, number>): string {
  const count = used.get(name) ?? 0;
  used.set(name, count + 1);
  if (count === 0) return name;
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return `${name} (${count + 1})`;
  return `${name.slice(0, dot)} (${count + 1})${name.slice(dot)}`;
}

export function downloadErrorResponse(request: Request, error: unknown, path: string): Response {
  const contentType = request.headers.get("content-type") ?? "";
  if (isJsonRequest(request) || contentType.includes("application/json")) {
    return errorResponse(error);
  }
  const code = error instanceof ApiError ? error.code : "DOWNLOAD_FAILED";
  const url = new URL(path, appUrl());
  url.searchParams.set("error", code);
  return NextResponse.redirect(url, 303);
}

export function buildDownloadResponse(request: Request, download: AuthorizedDownload): Response {
  const commonHeaders: Record<string, string> = {
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
    "X-Download-Options": "noopen",
    "Content-Security-Policy": "sandbox",
    "Referrer-Policy": "no-referrer",
  };

  if (download.isArchive) {
    const archive = archiver("zip", { zlib: { level: 6 } });
    const output = new PassThrough();
    archive.on("error", (error) => {
      console.error("[download] archive error", error.message);
      output.destroy(error);
    });
    archive.pipe(output);
    const used = new Map<string, number>();
    for (const file of download.files) {
      file.stream.on("error", (error) => output.destroy(error));
      archive.append(file.stream, { name: uniqueName(file.name, used) });
    }
    const abort = () => {
      for (const file of download.files) file.stream.destroy();
      archive.destroy();
      output.destroy();
    };
    request.signal.addEventListener("abort", abort, { once: true });
    output.on("close", () => request.signal.removeEventListener("abort", abort));
    archive.finalize().catch((error) => output.destroy(error));
    return new Response(Readable.toWeb(output) as unknown as ReadableStream, {
      headers: {
        ...commonHeaders,
        "Content-Type": "application/zip",
        "Content-Disposition": contentDisposition(archiveFilename(download.collectionName ?? "dropbin-collection")),
      },
    });
  }

  const file = download.files[0];
  if (!file) return new Response("No file available", { status: 410 });
  const abort = () => file.stream.destroy();
  request.signal.addEventListener("abort", abort, { once: true });
  file.stream.on("close", () => request.signal.removeEventListener("abort", abort));
  return new Response(Readable.toWeb(file.stream) as unknown as ReadableStream, {
    headers: {
      ...commonHeaders,
      "Content-Type": file.mimeType || "application/octet-stream",
      "Content-Length": String(file.size),
      "Content-Disposition": contentDisposition(file.name),
    },
  });
}
