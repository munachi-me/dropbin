export function verifyShareEndpoint(kind: "file" | "collection", token: string): string {
  return kind === "file" ? `/api/s/${token}/verify` : `/api/c/${token}/verify`;
}
