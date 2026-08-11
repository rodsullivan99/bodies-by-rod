import { getStore } from "@netlify/blobs";
import type { Config } from "@netlify/functions";
import { DELIVERY_STORE, getProviderStatus, isAdminRequest } from "../shared/meal-plan-config.mjs";

type DeliveryRecord = {
  timestamp?: string;
  email?: string;
  name?: string;
  goal?: string;
  diet?: string;
  source?: string;
  emailSent?: boolean;
  reason?: string | null;
  provider?: string | null;
  detail?: string;
};

const RECENT_LIMIT = 40;

const json = (body: Record<string, unknown>, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const readRecent = async () => {
  const store = getStore(DELIVERY_STORE);
  const { blobs } = await store.list();
  // Keys are ISO-timestamp prefixed, so a descending sort is newest first.
  const keys = blobs
    .map((blob) => blob.key)
    .sort()
    .reverse()
    .slice(0, RECENT_LIMIT);

  const records = await Promise.all(
    keys.map(async (key) => ((await store.get(key, { type: "json" })) || null) as DeliveryRecord | null)
  );

  return records.filter(Boolean).map((record) => {
    const entry = record as DeliveryRecord;
    return {
      timestamp: entry.timestamp || "",
      email: entry.email || "",
      name: entry.name || "",
      goal: entry.goal || "",
      diet: entry.diet || "",
      source: entry.source || "",
      emailSent: Boolean(entry.emailSent),
      reason: entry.reason || null,
      ...(entry.detail ? { detail: entry.detail } : {}),
    };
  });
};

export default async (req: Request) => {
  const status = getProviderStatus();
  const unlocked = isAdminRequest(req);

  // Anyone may ask whether email delivery is switched on — the site uses that to set
  // honest expectations. Lead records stay behind the admin key.
  if (!unlocked) {
    return json({
      emailConfigured: status.ready,
      provider: status.provider,
      reason: status.reason,
      adminUnlocked: false,
      adminKeyConfigured: Boolean(process.env.ADMIN_DASHBOARD_KEY),
    });
  }

  let recent: unknown[] = [];
  let sent = 0;
  let failed = 0;
  let logError: string | null = null;

  try {
    recent = await readRecent();
    for (const entry of recent as { emailSent: boolean }[]) {
      if (entry.emailSent) sent += 1;
      else failed += 1;
    }
  } catch (error) {
    console.error("Could not read meal plan delivery log", error);
    logError = "Delivery log is unavailable right now.";
  }

  return json({
    emailConfigured: status.ready,
    provider: status.provider,
    reason: status.reason,
    adminUnlocked: true,
    adminKeyConfigured: true,
    // Env var names only — values are never returned.
    missing: status.missing,
    // Checkout confirmations and trial notices are sent by Stripe, so Rod needs to see
    // whether Stripe is connected when chasing "no email arrived" reports.
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
    stripePriceCount: Object.keys(process.env).filter((key) => key.startsWith("STRIPE_PRICE_") && process.env[key]).length,
    recentCount: recent.length,
    sentCount: sent,
    notSentCount: failed,
    recent,
    logError,
  });
};

export const config: Config = {
  path: "/api/meal-plan-status",
  method: "GET",
};
