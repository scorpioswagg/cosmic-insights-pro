import Stripe from "stripe";

export function stripeSecret(): string {
  // The project secret was originally saved under a misspelled name; support both.
  const key =
    process.env.STRIPE_SECRET_KEY ??
    process.env.SRIPE_API_SECTRET_KEY ??
    process.env.STRIPE_API_SECRET_KEY ??
    process.env.STRIPE_SECRET_API_KEY;
  if (!key) throw new Error("Stripe is not configured: missing STRIPE_SECRET_KEY.");
  if (!/^(sk|rk)_(test|live)_/.test(key)) {
    throw new Error("Secure checkout configuration needs administrator review: the saved credential is not a Stripe API key. No payment has been started.");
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
    throw new Error(
      testMode
        ? "This report does not have a sandbox checkout price configured yet. Please contact Cosmic Blueprint support."
        : "This report is not configured for secure checkout yet. Please contact Cosmic Blueprint support.",
    );
  }

  let existing: Stripe.Price;
  try {
    existing = await stripe.prices.retrieve(priceId);
  } catch {
    throw new Error("We couldn't verify this report's price. Please try again shortly.");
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
    throw new Error(
      "This report's checkout price needs review. No payment has been started.",
    );
  }

  return existing.id;
}
