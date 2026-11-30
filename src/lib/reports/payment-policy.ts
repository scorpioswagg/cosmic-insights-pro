/** Shared by signed Stripe event handling and fulfillment; redirects never authorize access. */
export function isCompletedPayment(session: { mode: string | null; payment_status: string }) {
  return session.mode === "payment" &&
    (session.payment_status === "paid" || session.payment_status === "no_payment_required");
}

/** Expiration/cancellation are not payment failures and should not send failure emails. */
export function isPaymentFailureEvent(eventType: string) {
  return eventType === "checkout.session.async_payment_failed" || eventType === "payment_intent.payment_failed";
}

export function canRecordPaymentFailure(status: string) {
  return status === "pending" || status === "failed";
}

export const PURCHASE_DOWNLOAD_TTL_SECONDS = 7 * 24 * 60 * 60;

/** Even service-side signing must never sign another customer's or an arbitrary path. */
export function isOwnedPurchasePdf(path: string, userId: string) {
  return path.startsWith(`${userId}/purchase-`) && path.endsWith(".pdf") &&
    !path.includes("..") && !path.includes("\\") && !path.slice(userId.length + 1).includes("/");
}