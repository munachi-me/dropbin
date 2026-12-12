import { getStorage } from "@/lib/storage";

export interface ObjectStorageUsage {
  available: boolean;
  objects: number;
  bytes: number;
  checkedAt: string;
}

type Cache = { value: ObjectStorageUsage; expiresAt: number };
const globalForUsage = globalThis as typeof globalThis & { __dropbinStorageUsage?: Cache };

export async function getObjectStorageUsage(force = false): Promise<ObjectStorageUsage> {
  const cached = globalForUsage.__dropbinStorageUsage;
  if (!force && cached && cached.expiresAt > Date.now()) return cached.value;

  let value: ObjectStorageUsage;
  try {
    const timeout = new Promise<never>((_, reject) => {
      const timer = setTimeout(() => reject(new Error("storage usage timeout")), 4000);
      timer.unref?.();
    });
    const usage = await Promise.race([getStorage().usage(), timeout]);
    value = {
      available: true,
      objects: usage.objects,
      bytes: usage.bytes,
      checkedAt: new Date().toISOString(),
    };
  } catch {
    value = {
      available: false,
      objects: 0,
      bytes: 0,
      checkedAt: new Date().toISOString(),
    };
  }
  globalForUsage.__dropbinStorageUsage = { value, expiresAt: Date.now() + 5 * 60 * 1000 };
  return value;
}
