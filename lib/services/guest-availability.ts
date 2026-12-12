import { getEnv } from "@/lib/env";
import { getStorage } from "@/lib/storage";
import { getGuestPlanStatus, type GuestPlanStatus } from "@/lib/services/plans";
import { getSettings } from "@/lib/services/settings";
import type { PlanRecord } from "@/lib/types";

export type DropAvailability =
  | {
      status: "ready";
      plans: PlanRecord[];
      guest: GuestPlanStatus;
      blockedExtensions: string[];
    }
  | { status: "no_plan"; guest: GuestPlanStatus }
  | { status: "storage_unavailable"; guest: GuestPlanStatus }
  | { status: "database_unavailable" }
  | { status: "configuration_error" };

export async function getDropAvailability(): Promise<DropAvailability> {
  try {
    getEnv();
  } catch {
    return { status: "configuration_error" };
  }

  let guest: GuestPlanStatus;
  try {
    guest = await getGuestPlanStatus();
  } catch {
    return { status: "database_unavailable" };
  }

  if (!guest.eligible || !guest.plan) return { status: "no_plan", guest };

  let storageReady = false;
  try {
    storageReady = await getStorage().health();
  } catch {
    return { status: "storage_unavailable", guest };
  }
  if (!storageReady) return { status: "storage_unavailable", guest };

  try {
    const settings = await getSettings();
    const plans = guest.plans.filter(
      (plan) => plan.isActive && !plan.isComingSoon && plan.priceCents === 0,
    );
    return { status: "ready", plans, guest, blockedExtensions: settings.blockedExtensions };
  } catch {
    return { status: "database_unavailable" };
  }
}
