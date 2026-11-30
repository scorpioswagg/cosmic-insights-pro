import type Stripe from "stripe";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendPurchaseReceiptEmail, sendDeliveryFailureAlert, sendFailedPaymentEmail } from "@/lib/email/service.server";
import { isCompletedPayment, isPaymentFailureEvent, canRecordPaymentFailure } from "./payment-policy";

function formatMoney(cents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

/** Check only completed webhook records. Failed/incomplete events remain retryable. */
export async function wasWebhookProcessed(eventId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("stripe_webhook_events")
    .select("id")
    .eq("id", eventId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return !!data;
}

/** Mark a webhook complete only after fulfillment succeeds. */
export async function completeWebhookEvent(event: Stripe.Event): Promise<void> {
  const { error } = await supabaseAdmin.from("stripe_webhook_events").upsert({
    id: event.id,
    type: event.type,
    payload: { type: event.type, created: event.created } as never,
    processed_at: new Date().toISOString(),
  }, { onConflict: "id" });
  if (error) throw new Error(error.message);
}

export async function grantEntitlement(args: {
  userId: string;
  reportId: string;
  source: "purchase" | "admin_grant" | "free";
  purchaseId?: string | null;
  grantedBy?: string | null;
  note?: string | null;
}) {
  const { error } = await supabaseAdmin.from("report_entitlements").upsert(
    {
      user_id: args.userId,
      report_id: args.reportId,
      source: args.source,
      purchase_id: args.purchaseId ?? null,
      granted_by: args.grantedBy ?? null,
      note: args.note ?? null,
      status: "active",
      granted_at: new Date().toISOString(),
    },
    { onConflict: "user_id,report_id" },
  );
  if (error) throw new Error(error.message);
}

export async function revokeEntitlement(userId: string, reportId: string) {
  const { error } = await supabaseAdmin
    .from("report_entitlements")
    .update({ status: "revoked" })
    .eq("user_id", userId)
    .eq("report_id", reportId);
  if (error) throw new Error(error.message);
}

/**
 * Marks the purchase paid, grants the entitlement for exactly one report, and
 * sends the confirmation email once. Safe to call more than once.
 */
export async function fulfillCheckoutSession(session: Stripe.Checkout.Session) {
  try {
    return await fulfillSession(session);
  } catch (error) {
    await sendDeliveryFailureAlert({ orderId: session.id, reportId: session.metadata?.report_id ?? "unknown", failureClass: "fulfillment", error });
    throw new Error("Purchase fulfillment requires attention; retry required.");
  }
}

async function fulfillSession(session: Stripe.Checkout.Session) {
  const reportId = session.metadata?.report_id;
  const userId = session.metadata?.user_id;
  const bundleId = session.metadata?.bundle_id ?? null;
  const bundleReportIds = (session.metadata?.report_ids ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!reportId || !userId) {
    console.error("[stripe] session missing metadata", session.id);
    return { ok: false as const, reason: "missing_metadata" };
  }

  if (!isCompletedPayment(session)) {
    return { ok: false as const, reason: "payment_not_complete" };
  }

  const paymentIntent =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : (session.payment_intent?.id ?? null);

  const { data: purchase, error: upErr } = await supabaseAdmin
    .from("report_purchases")
    .upsert(
      {
        user_id: userId,
        report_id: reportId,
        stripe_session_id: session.id,
        stripe_payment_intent: paymentIntent,
        stripe_customer_id:
          typeof session.customer === "string" ? session.customer : null,
        amount_cents: session.amount_total ?? 0,
        currency: session.currency ?? "usd",
        status: "paid",
        customer_email:
          session.customer_details?.email ?? session.customer_email ?? null,
        ...(session.customer_details?.name ? { customer_name: session.customer_details.name } : {}),
        metadata: (bundleId
          ? { bundle_id: bundleId, report_ids: bundleReportIds }
          : {}) as never,
      },
      { onConflict: "stripe_session_id" },
    )
    .select("id, email_sent_at, customer_email, customer_name, amount_cents, currency")
    .single();
  if (upErr) throw new Error(upErr.message);

  const idsToGrant = bundleReportIds.length > 0 ? bundleReportIds : [reportId];
  for (const id of idsToGrant) {
    await grantEntitlement({
      userId,
      reportId: id,
      source: "purchase",
      purchaseId: purchase.id,
      note: bundleId ? `bundle:${bundleId}` : null,
    });
  }

  // Queue PDF generation + email delivery (idempotent per session/report).
  try {
    const { enqueueDeliveries, wakeDeliveryProcessor } = await import("./delivery.server");
    await enqueueDeliveries({ sessionId: session.id, purchaseId: purchase.id, userId, reportIds: idsToGrant });
    await wakeDeliveryProcessor();
  } catch (e) {
    await sendDeliveryFailureAlert({ orderId: purchase.id, reportId, failureClass: "enqueue", error: e });
    throw new Error("Report delivery enqueue failed; webhook must retry.");
  }

  if (!purchase.email_sent_at && purchase.customer_email) {
    const { data: product } = await supabaseAdmin
      .from("report_products")
      .select("title")
      .eq("id", reportId)
      .maybeSingle();
    try {
      const receipt = await sendPurchaseReceiptEmail({
        to: purchase.customer_email,
        name: purchase.customer_name ?? undefined,
        reportId,
        reportTitle: bundleId
          ? `${idsToGrant.length} reports (gift set)`
          : (product?.title ?? reportId),
        amountFormatted: formatMoney(purchase.amount_cents, purchase.currency),
        orderId: purchase.id,
      });
      if (receipt && typeof receipt === "object" && "ok" in receipt && !receipt.ok) {
        throw new Error(receipt.error);
      }
      const { error: emailUpdateError } = await supabaseAdmin
        .from("report_purchases")
        .update({ email_sent_at: new Date().toISOString() })
        .eq("id", purchase.id);
      if (emailUpdateError) throw new Error(emailUpdateError.message);
    } catch (e) {
      await sendDeliveryFailureAlert({ orderId: purchase.id, reportId, failureClass: "purchase_receipt", error: e });
      throw new Error("Purchase receipt requires attention; retry required.");
    }
  } else if (!purchase.email_sent_at && !purchase.customer_email) {
    await sendDeliveryFailureAlert({ orderId: purchase.id, reportId, failureClass: "purchase_receipt", error: new Error("Receipt customer email unavailable") });
  }

  return { ok: true as const, purchaseId: purchase.id, reportId, userId };
}

export async function markPurchaseFailed(sessionId: string, reason: string) {
  const { data: purchase, error: readError } = await supabaseAdmin.from("report_purchases")
    .select("id, report_id, status, customer_email, customer_name, metadata")
    .eq("stripe_session_id", sessionId).maybeSingle();
  if (readError) throw new Error("Failed payment lookup unavailable; retry required.");
  // Never downgrade a paid/refunded order when a stale failure event arrives.
  if (!purchase || !canRecordPaymentFailure(purchase.status)) return;
  const previous = purchase.metadata && typeof purchase.metadata === "object" && !Array.isArray(purchase.metadata)
    ? purchase.metadata : {};
  const { error } = await supabaseAdmin
    .from("report_purchases")
    .update({ status: "failed", metadata: { ...previous, reason } })
    .eq("stripe_session_id", sessionId)
    .in("status", ["pending", "failed"])
    .select("id").maybeSingle();
  if (error) throw new Error(error.message);
  // Re-read the payment state to suppress failure notices after a successful retry.
  const { data: current, error: currentError } = await supabaseAdmin.from("report_purchases")
    .select("status").eq("id", purchase.id).maybeSingle();
  if (currentError) throw new Error("Failed payment state unavailable; retry required.");
  if (current?.status !== "failed" || !isPaymentFailureEvent(reason) || !purchase.customer_email) return;
  const { data: product } = await supabaseAdmin.from("report_products")
    .select("title").eq("id", purchase.report_id).maybeSingle();
  const sent = await sendFailedPaymentEmail({
    to: purchase.customer_email, name: purchase.customer_name ?? undefined,
    orderId: purchase.id, reportId: purchase.report_id, reportTitle: product?.title ?? purchase.report_id,
  });
  if (!sent.ok) throw new Error("Failed payment email requires retry with its original key.");
}

export async function refundPurchaseByPaymentIntent(paymentIntentId: string) {
  const { data: rows, error: selectError } = await supabaseAdmin
    .from("report_purchases")
    .select("id, user_id, report_id, metadata")
    .eq("stripe_payment_intent", paymentIntentId);
  if (selectError) throw new Error(selectError.message);
  if (!rows?.length) throw new Error("Refund purchase not recorded yet; retry required.");
  for (const row of rows) {
    const { error: updateError } = await supabaseAdmin
      .from("report_purchases")
      .update({ status: "refunded" })
      .eq("id", row.id);
    if (updateError) throw new Error(updateError.message);
    const meta = (row.metadata ?? {}) as { report_ids?: string[] };
    const ids = Array.isArray(meta.report_ids) && meta.report_ids.length
      ? meta.report_ids
      : [row.report_id];
    for (const id of ids) {
      const { error: revokeError } = await supabaseAdmin.from("report_entitlements")
        .update({ status: "revoked" })
        .eq("user_id", row.user_id)
        .eq("report_id", id)
        .eq("purchase_id", row.id);
      if (revokeError) throw new Error(revokeError.message);
    }
  }
}