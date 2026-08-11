// Shared email configuration checks used by the meal plan functions.
// Kept outside netlify/functions so it is a plain module, not its own endpoint.

export type ProviderStatus = {
  provider: "resend" | "sendgrid" | null;
  fromEmail: string | null;
  ready: boolean;
  reason: string | null;
  missing: string[];
};

export const DELIVERY_STORE = "meal-plan-deliveries";

// Emails only go out when both an API key and a verified sender address exist.
// Missing either one used to fail silently (or throw a generic 500), which is why
// leads were never told their plan had not actually been delivered.
export const getProviderStatus = (): ProviderStatus => {
  const fromEmail =
    process.env.MEAL_PLAN_FROM_EMAIL ||
    process.env.RESEND_FROM_EMAIL ||
    process.env.SENDGRID_FROM_EMAIL ||
    null;

  const provider = process.env.RESEND_API_KEY ? "resend" : process.env.SENDGRID_API_KEY ? "sendgrid" : null;

  if (!provider) {
    return {
      provider: null,
      fromEmail,
      ready: false,
      reason: "email_provider_not_configured",
      missing: ["RESEND_API_KEY (or SENDGRID_API_KEY)", ...(fromEmail ? [] : ["MEAL_PLAN_FROM_EMAIL"])],
    };
  }

  if (!fromEmail) {
    return {
      provider,
      fromEmail: null,
      ready: false,
      reason: "sender_email_not_configured",
      missing: ["MEAL_PLAN_FROM_EMAIL"],
    };
  }

  return { provider, fromEmail, ready: true, reason: null, missing: [] };
};

// The delivery log holds lead email addresses, so it is only served to a caller that
// proves it is Rod with the admin key set in Netlify environment variables.
export const isAdminRequest = (req: Request) => {
  const key = process.env.ADMIN_DASHBOARD_KEY;
  if (!key) return false;
  const provided = req.headers.get("x-admin-key") || new URL(req.url).searchParams.get("key") || "";
  return provided.length > 0 && provided === key;
};
