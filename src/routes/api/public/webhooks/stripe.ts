import { createFileRoute } from "@tanstack/react-router";
import { isCompletedPayment } from "@/lib/reports/payment-policy";

export const Route = createFileRoute("/api/public/webhooks/stripe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const signature = request.headers.get("stripe-signature");
        if (!signature) return new Response("Missing signature", { status: 400 });

        const raw = await request.text();

        const { getStripe, stripeWebhookSecret } = await import(
          "@/lib/reports/stripe.server"
        );
        const stripe = getStripe();

        let event;
        try {
          event = await stripe.webhooks.constructEventAsync(
            raw,
            signature,
            stripeWebhookSecret(),
            undefined,
            (
              await import("stripe")
            ).default.createSubtleCryptoProvider(),
          );
        } catch (e) {
          console.error("[stripe-webhook] signature verification failed", e);
          return new Response("Invalid signature", { status: 400 });
        }

        const {
          wasWebhookProcessed,
          completeWebhookEvent,
          fulfillCheckoutSession,
          markPurchaseFailed,
          refundPurchaseByPaymentIntent,
        } = await import("@/lib/reports/purchase.server");

        try {
          const processed = await wasWebhookProcessed(event.id);
          if (processed) return Response.json({ received: true, duplicate: true });

          switch (event.type) {
            case "checkout.session.completed":
            case "checkout.session.async_payment_succeeded": {
              const session = event.data.object;
              if (isCompletedPayment(session)) {
                const result = await fulfillCheckoutSession(session);
                if (!result.ok) throw new Error("Checkout session metadata is incomplete.");
              }
              break;
            }
            case "checkout.session.async_payment_failed":
            case "checkout.session.expired": {
              await markPurchaseFailed(event.data.object.id, event.type);
              break;
            }
            case "payment_intent.payment_failed": {
              const intent = event.data.object;
              // A PaymentIntent is not a session. Resolve its real session server-side;
              // never guess an order from a customer-supplied report identifier.
              const sessions = await stripe.checkout.sessions.list({ payment_intent: intent.id, limit: 1 });
              const session = sessions.data[0];
              if (session && session.mode === "payment" && !isCompletedPayment(session)) {
                await markPurchaseFailed(session.id, event.type);
              }
              break;
            }
            case "charge.refunded": {
              const charge = event.data.object;
              const pi =
                typeof charge.payment_intent === "string"
                  ? charge.payment_intent
                  : charge.payment_intent?.id;
              if (pi) await refundPurchaseByPaymentIntent(pi);
              break;
            }
            default:
              break;
          }
          await completeWebhookEvent(event);
        } catch (e) {
          console.error("[stripe-webhook] processing failed", e);
          return new Response("Processing error", { status: 500 });
        }

        return Response.json({ received: true });
      },
    },
  },
});