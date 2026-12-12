import Stripe from "stripe";

/** Customer-facing message whenever checkout cannot start for a configuration reason. */
export const CHECKOUT_UNAVAILABLE_MESSAGE =
  "Secure checkout is temporarily unavailable for this report. No payment was taken. Please try again later or email support@mycosmicblueprint.online.";

export function stripeSecret(): string {
  // The project secret was originally saved under a misspelled name; support both.
  const key =
    process.env.STRIPE_SECRET_KEY ??
    process.env.SRIPE_API_SECTRET_KEY ??
    process.env.STRIPE_API_SECRET_KEY ??
    process.env.STRIPE_SECRET_API_KEY;
  if (!key) {
    console.error("[checkout] STRIPE_SECRET_KEY is not set.");
    throw new Error(CHECKOUT_UNAVAILABLE_MESSAGE);
  }
  if (!/^(sk|rk)_(test|live)_/.test(key)) {
    console.error("[checkout] STRIPE_SECRET_KEY is not a Stripe API key.");
    throw new Error(CHECKOUT_UNAVAILABLE_MESSAGE);
  }
  return key;
}

export function stripeIsTestMode(): boolean {
  return /^(sk|rk)_test_/.test(stripeSecret());
}

export function stripeWebhookSecret(): string {
  const key = process.env.STRIPE_WEBHOOK_SECRET ?? process.env.STRIPE_WEBHOOK;
  if (!key) throw new Error("Stripe webhook secret is not configured.");
  return key;
}

export function getStripe(): Stripe {
  return new Stripe(stripeSecret(), {
    apiVersion: "2025-08-27.basil" as Stripe.LatestApiVersion,
    httpClient: Stripe.createFetchHttpClient(),
    timeout: 20_000,
    maxNetworkRetries: 1,
  });
}

export interface CatalogRow {
  id: string;
  title: string;
  tagline: string;
  price_cents: number;
  currency: string;
  is_free: boolean;
  is_published: boolean;
  stripe_price_id: string | null;
  stripe_product_id: string | null;
  stripe_test_price_id: string | null;
  stripe_test_product_id: string | null;
}

/**
 * Read-only validation: checkout must use a configured Stripe Price.
 * Test and live catalog IDs are deliberately stored separately.
 */
export async function ensureStripePrice(
  stripe: Stripe,
  row: CatalogRow,
): Promise<string> {
  const testMode = stripeIsTestMode();
  const priceId = testMode ? row.stripe_test_price_id : row.stripe_price_id;
  const expectedProductId = testMode ? row.stripe_test_product_id : row.stripe_product_id;

  if (!priceId) {
    console.error(
      `[checkout] Missing ${testMode ? "test-mode" : "live"} Stripe price for report "${row.id}".`,
    );
    throw new Error(CHECKOUT_UNAVAILABLE_MESSAGE);
  }

  let existing: Stripe.Price;
  try {
    existing = await stripe.prices.retrieve(priceId);
  } catch (err) {
    const e = err as { type?: string; code?: string; message?: string };
    // Details stay in server logs; customers get a calm, actionable message.
    console.error(
      `[checkout] Stripe price lookup failed for report "${row.id}": ${e.type ?? "unknown"} ${e.code ?? ""}`,
    );
    throw new Error(CHECKOUT_UNAVAILABLE_MESSAGE);
  }

  const productId =
    typeof existing.product === "string" ? existing.product : existing.product.id;
  if (
    !existing.active ||
    existing.type !== "one_time" ||
    existing.unit_amount !== row.price_cents ||
    existing.currency.toLowerCase() !== row.currency.toLowerCase() ||
    (expectedProductId && expectedProductId !== productId)
  ) {
    console.error(`[checkout] Stripe price for report "${row.id}" does not match the catalog.`);
    throw new Error(CHECKOUT_UNAVAILABLE_MESSAGE);
  }

  return existing.id;
}
