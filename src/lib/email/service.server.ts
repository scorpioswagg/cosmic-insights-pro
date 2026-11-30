import { Resend } from "resend";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { emailKey, SUPPORT_EMAIL, safeFailure } from "./delivery-policy";
import { sendStableEmail } from "./outbox.server";

// Cosmic Blueprint brand palette.
const BRAND = {
  bg: "#070B1A",
  gold: "#FFD56A",
  purple: "#6A4CFF",
  ink: "#F5EFE0",
  muted: "#B9B1A0",
};
const SIGNATURE_QUOTE =
  '"The universe has always been speaking. Now it&#39;s your turn to listen."';
const SIGNATURE_HTML = `
  <p style="margin:24px 0 4px;color:${BRAND.muted};font-style:italic;">${SIGNATURE_QUOTE}</p>
  <p style="margin:12px 0 0;color:${BRAND.ink};">Kyle Merritt</p>
  <p style="margin:0;color:${BRAND.muted};font-size:12px;letter-spacing:2px;text-transform:uppercase;">Founder &middot; Cosmic Blueprint</p>
`;

export const ORACLE_EMAIL = "oracle@mycosmicblueprint.online";
const REPLY_TO_EMAIL = "reply@mycosmicblueprint.online";
const REPORTS_EMAIL = "reports@mycosmicblueprint.online";
const BILLING_EMAIL = "billing@mycosmicblueprint.online";
const SUPPORT_SENDER_EMAIL = "support@mycosmicblueprint.online";

function fromAddress(templateName?: string): string {
  const billing = templateName === "payment_failed";
  const support = templateName === "support_confirmation" ||
    templateName === "bug_report_confirmation" ||
    templateName === "delivery_failure_alert" ||
    templateName === "reading_booking_notify" ||
    templateName === "reading_booking_confirmation";
  const from = billing ? BILLING_EMAIL : support ? SUPPORT_SENDER_EMAIL : REPORTS_EMAIL;
  return `Cosmic Blueprint <${from}>`;
}

function siteUrl(): string {
  return process.env.SITE_URL ?? "https://mycosmicblueprint.online";
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "\u0026amp;")
    .replace(/</g, "\u0026lt;")
    .replace(/>/g, "\u0026gt;")
    .replace(/"/g, "\u0026quot;")
    .replace(/'/g, "\u0026#39;");
}

function adminClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type LogInsert = {
  template_name: string;
  recipient_email: string;
  recipient_name?: string | null;
  status: "pending" | "sent" | "failed";
  attempts: number;
  error_message?: string | null;
  resend_id?: string | null;
  metadata?: Record<string, unknown>;
};

async function insertLog(row: LogInsert): Promise<string | null> {
  const db = adminClient();
  if (!db) return null;
  const { data, error } = await db
    .from("email_send_log")
    .insert({ ...row, metadata: (row.metadata ?? {}) as Json })
    .select("id")
    .single();
  if (error) {
    console.error("[emailService] log insert failed", error);
    return null;
  }
  return data?.id ?? null;
}

async function updateLog(id: string | null, patch: Partial<LogInsert>) {
  if (!id) return;
  const db = adminClient();
  if (!db) return;
  await db
    .from("email_send_log")
    .update({
      ...patch,
      metadata: (patch.metadata ?? undefined) as Json | undefined,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
}

function wrapBrandedHtml(opts: { heading: string; body: string; ctaLabel?: string; ctaHref?: string }): string {
  const button =
    opts.ctaLabel && opts.ctaHref
      ? `<div style="margin:28px 0;text-align:center;">
         <a href="${escapeHtml(opts.ctaHref)}"
            style="display:inline-block;padding:14px 28px;border-radius:10px;background:${BRAND.gold};color:${BRAND.bg};font-weight:600;text-decoration:none;letter-spacing:1.5px;text-transform:uppercase;font-size:12px;">
           ${escapeHtml(opts.ctaLabel)}
         </a>
       </div>`
      : "";
  return `<div style="background:${BRAND.bg};padding:32px 0;font-family:Georgia,serif;">
    <div style="max-width:600px;margin:0 auto;background:rgba(255,255,255,0.03);border:1px solid rgba(255,213,106,0.2);border-radius:16px;padding:36px;color:${BRAND.ink};">
      <p style="text-align:center;color:${BRAND.gold};letter-spacing:6px;font-size:11px;text-transform:uppercase;margin:0 0 12px;">Cosmic Blueprint</p>
      <h1 style="color:${BRAND.gold};font-size:22px;text-align:center;margin:0 0 24px;">${escapeHtml(opts.heading)}</h1>
      <div style="color:${BRAND.ink};font-size:15px;line-height:1.7;">${opts.body}</div>
      ${button}
      <div style="border-top:1px solid rgba(255,213,106,0.15);margin-top:28px;padding-top:16px;">${SIGNATURE_HTML}</div>
    </div>
  </div>`;
}

export type EmailResult =
  | { ok: true; id: string | undefined; logId: string | null }
  | { ok: false; error: string; logId: string | null };

interface SendArgs {
  templateName: string;
  to: string;
  toName?: string;
  subject: string;
  html: string;
  metadata?: Record<string, unknown>;
  idempotencyKey?: string;
}

async function sendResendEmail(args: SendArgs): Promise<EmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (args.idempotencyKey) {
    return sendStableEmail({
      key: args.idempotencyKey, template: args.templateName, name: args.toName,
      payload: {
        from: fromAddress(args.templateName),
        to: [args.to],
        ...(args.to.toLowerCase() === ORACLE_EMAIL ? {} : { cc: [ORACLE_EMAIL] }),
        replyTo: [REPLY_TO_EMAIL],
        subject: args.subject,
        html: args.html,
      },
      send: async (payload, key) => {
        if (!apiKey) throw new Error("Email service is not configured.");
        return new Resend(apiKey).emails.send(payload, { idempotencyKey: key });
      },
    });
  }
  const logId = await insertLog({
    template_name: args.templateName,
    recipient_email: args.to,
    recipient_name: args.toName ?? null,
    status: "pending",
    attempts: 0,
    metadata: args.metadata ?? {},
  });
  if (!apiKey) {
    await updateLog(logId, { status: "failed", error_message: "RESEND_API_KEY missing" });
    return { ok: false, error: "RESEND_API_KEY missing", logId };
  }
  const resend = new Resend(apiKey);
  try {
    const { data, error } = await resend.emails.send({
      from: fromAddress(args.templateName),
      to: [args.to],
      ...(args.to.toLowerCase() === ORACLE_EMAIL ? {} : { cc: [ORACLE_EMAIL] }),
      replyTo: [REPLY_TO_EMAIL],
      subject: args.subject,
      html: args.html,
    });
    if (error) throw new Error(error.message ?? "Resend error");
    await updateLog(logId, { status: "sent", attempts: 1, resend_id: data?.id ?? null });
    return { ok: true, id: data?.id, logId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await updateLog(logId, { status: "failed", attempts: 1, error_message: msg });
    console.error(`[emailService] ${args.templateName} send failed`, err);
    return { ok: false, error: msg, logId };
  }
}

export type ResendLifecycleEvent =
  | "report.ready"
  | "contact.birthday"
  | "user.inactive";

export async function sendResendLifecycleEvent(args: {
  event: ResendLifecycleEvent;
  email: string;
  payload: Record<string, string | number | boolean>;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("RESEND_API_KEY missing");
  }
  const resend = new Resend(apiKey);
  const { data, error } = await resend.events.send({
    event: args.event,
    email: args.email,
    payload: args.payload,
  });
  if (error) {
    throw new Error(error.message ?? `Resend event failed: ${args.event}`);
  }
  return data;
}

export function sendWelcomeEmail(to: string, firstName?: string) {
  const name = firstName?.trim() || "friend";
  const html = wrapBrandedHtml({
    heading: `Welcome, ${escapeHtml(name)}`,
    body: `<p>Thank you for joining the Cosmic Blueprint community. Your account is ready and your dashboard awaits.</p>
           <p>Every chart tells a story. We&#39;re honored to help you discover yours.</p>`,
    ctaLabel: "Open my dashboard",
    ctaHref: `${siteUrl()}/`,
  });
  return sendResendEmail({
    templateName: "welcome",
    to,
    toName: firstName,
    subject: "Welcome to Cosmic Blueprint",
    html,
  });
}

export function sendVerificationEmail(to: string, verifyUrl: string, firstName?: string) {
  const html = wrapBrandedHtml({
    heading: "Confirm your email",
    body: `<p>Please confirm your email address to activate your Cosmic Blueprint account.</p>
           <p style="color:${BRAND.muted};font-size:13px;">This link expires in 24 hours.</p>`,
    ctaLabel: "Verify email",
    ctaHref: verifyUrl,
  });
  return sendResendEmail({
    templateName: "verification",
    to,
    toName: firstName,
    subject: "Verify your Cosmic Blueprint email",
    html,
  });
}

export function sendPasswordResetEmail(to: string, resetUrl: string) {
  const html = wrapBrandedHtml({
    heading: "Reset your password",
    body: `<p>We received a request to reset your Cosmic Blueprint password.</p>
           <p style="color:${BRAND.muted};font-size:13px;">If you didn&#39;t request this, you can safely ignore this email. This link expires in 1 hour.</p>`,
    ctaLabel: "Reset password",
    ctaHref: resetUrl,
  });
  return sendResendEmail({
    templateName: "password_reset",
    to,
    subject: "Reset your Cosmic Blueprint password",
    html,
  });
}

export function sendMagicLoginEmail(to: string, magicUrl: string) {
  const html = wrapBrandedHtml({
    heading: "Your sign-in link",
    body: `<p>Click the button below to sign in to Cosmic Blueprint. No password needed.</p>
           <p style="color:${BRAND.muted};font-size:13px;">This link is single-use and expires in 15 minutes.</p>`,
    ctaLabel: "Sign in",
    ctaHref: magicUrl,
  });
  return sendResendEmail({
    templateName: "magic_login",
    to,
    subject: "Your Cosmic Blueprint sign-in link",
    html,
  });
}

export function sendPurchaseReceiptEmail(args: {
  to: string;
  name?: string;
  reportTitle: string;
  amountFormatted: string;
  orderId: string;
  reportId: string;
}) {
  const html = wrapBrandedHtml({
    heading: "Thank you for your purchase",
    body: `<p>Dear ${escapeHtml(args.name?.trim() || "friend")},</p>
           <p>We&#39;ve received your order for <strong style="color:${BRAND.gold};">${escapeHtml(args.reportTitle)}</strong>.</p>
           <p><span style="color:${BRAND.muted};">Order:</span> ${escapeHtml(args.orderId)}<br/>
              <span style="color:${BRAND.muted};">Amount:</span> ${escapeHtml(args.amountFormatted)}</p>
           <p>Your personalized report is being prepared and will arrive in a follow-up email shortly.</p>${supportHtml()}`,
    ctaLabel: "View my dashboard",
    ctaHref: `${siteUrl()}/`,
  });
  return sendResendEmail({
    templateName: "purchase_receipt",
    idempotencyKey: emailKey("purchase_receipt", args.orderId, args.reportId),
    to: args.to,
    toName: args.name,
    subject: `Receipt: ${args.reportTitle}`,
    html,
    metadata: { orderId: args.orderId, reportTitle: args.reportTitle },
  });
}

export function sendReportReadyEmail(args: {
  to: string;
  name?: string;
  reportTitle: string;
  downloadUrl: string;
  order?: { orderId: string; amount: string; date: string };
  reportId?: string;
  generationId?: string;
}) {
  const identity = args.order?.orderId || args.generationId;
  if (!identity || !args.reportId) throw new Error("Report delivery requires a stable report and order or generation identity.");
  let download: URL;
  try { download = new URL(args.downloadUrl); } catch { throw new Error("A completed report download URL is required."); }
  if (download.protocol !== "https:" || download.pathname === "/" || download.hash) {
    throw new Error("A completed report download URL is required; homepage links are not report delivery.");
  }
  const first = escapeHtml(args.name?.trim() || "friend");
  const title = escapeHtml(args.reportTitle);
  const orderHtml = args.order
    ? `<p><span style="color:${BRAND.muted};">Order:</span> ${escapeHtml(args.order.orderId)}<br/>
         <span style="color:${BRAND.muted};">Date:</span> ${escapeHtml(args.order.date)}<br/>
         <span style="color:${BRAND.muted};">Amount:</span> ${escapeHtml(args.order.amount)}</p>`
    : "";
  const html = wrapBrandedHtml({
    heading: `Your ${title} is ready`,
    body: `<p>Dear ${first},</p>
           <p>Your personalized <strong style="color:${BRAND.gold};">${title}</strong> has been generated and is ready to download.</p>${orderHtml}
           <p style="color:${BRAND.muted};font-size:13px;">The download link stays active for 7 days.</p>
           <p style="color:${BRAND.muted};font-size:13px;">Your download link is private — save the PDF to your device once opened.</p>${supportHtml()}
           ${args.order ? `<p>If this link has expired, sign in to <a href="${escapeHtml(`${siteUrl()}/my-reports`)}">My Reports</a> for a fresh download link.</p>` : ""}
           <hr style="border:none;border-top:1px solid #3a3550;margin:28px 0;" />
           <p style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:${BRAND.gold};">A note from the founder</p>
           <p>First, thank you for becoming part of <em>The Cosmic Blueprint</em> community. Whether you&#39;ve just created a free account or invested in a premium report, I truly appreciate the trust you&#39;ve placed in this project.</p>
           <p>These reports go far beyond generic horoscope descriptions. They are personalized from your exact Swiss Ephemeris chart — insights into personality, relationships, purpose, life cycles, and the lessons that help you grow.</p>
           <p>Return to your reports often. As life changes, different sections will speak to you in new ways.</p>
           <p>Remember: astrology doesn&#39;t replace your free will — it empowers it. The stars reveal possibilities; your choices create your future.</p>
           <p>May your path be filled with purpose, confidence, growth, and endless possibilities.</p>
           <p>With gratitude,<br/><strong>Kyle Merritt</strong><br/>Founder, The Cosmic Blueprint</p>
           <p style="font-style:italic;color:${BRAND.gold};">&#8220;Every chart tells a story. Thank you for allowing The Cosmic Blueprint to help you discover yours.&#8221;</p>`,
    ctaLabel: "Download my report",
    ctaHref: args.downloadUrl,
  });
  return sendResendEmail({
    templateName: "report_ready",
    idempotencyKey: emailKey("report_ready", identity, args.reportId),
    to: args.to,
    toName: args.name,
    subject: `Your ${args.reportTitle} is ready`,
    html,
    metadata: { reportTitle: args.reportTitle, orderId: args.order?.orderId ?? null },
  });
}

/** Only called after a verified failed-payment event, never for ordinary cancellation. */
export function sendFailedPaymentEmail(args: {
  to: string; name?: string; orderId: string; reportId: string; reportTitle: string;
}) {
  return sendResendEmail({
    templateName: "payment_failed",
    idempotencyKey: emailKey("payment_failed", args.orderId, args.reportId),
    to: args.to, toName: args.name,
    subject: `Payment unsuccessful: ${args.reportTitle}`,
    html: wrapBrandedHtml({
      heading: "Your payment was unsuccessful",
      body: `<p>Dear ${escapeHtml(args.name?.trim() || "friend")},</p><p>The payment attempt for <strong>${escapeHtml(args.reportTitle)}</strong> was unsuccessful. This attempt has not unlocked your report.</p><p>Order: ${escapeHtml(args.orderId)}</p><p>You can return to your chart and try checkout again when it is available. If you have since completed payment successfully, check My Reports before trying again.</p><p>Need help? <a href="mailto:support@mycosmicblueprint.online">support@mycosmicblueprint.online</a></p>`,
      ctaLabel: "Return to my chart", ctaHref: `${siteUrl()}/`,
    }),
  });
}

export function sendSupportConfirmationEmail(args: {
  to: string;
  name?: string;
  ticketId: string;
  subject: string;
}) {
  const html = wrapBrandedHtml({
    heading: "We received your message",
    body: `<p>Dear ${escapeHtml(args.name?.trim() || "friend")},</p>
           <p>Thank you for reaching out. Your support request has been received and we&#39;ll be in touch soon.</p>
           <p><span style="color:${BRAND.muted};">Ticket:</span> ${escapeHtml(args.ticketId)}<br/>
              <span style="color:${BRAND.muted};">Subject:</span> ${escapeHtml(args.subject)}</p>`,
  });
  return sendResendEmail({
    templateName: "support_confirmation",
    to: args.to,
    toName: args.name,
    subject: `Support ticket received: ${args.subject}`,
    html,
    metadata: { ticketId: args.ticketId },
  });
}

export function sendBugReportConfirmationEmail(args: {
  to: string;
  name?: string;
  ticketId: string;
}) {
  const html = wrapBrandedHtml({
    heading: "Bug report received",
    body: `<p>Thanks for helping us improve Cosmic Blueprint. We&#39;ve logged your report and our team is on it.</p>
           <p><span style="color:${BRAND.muted};">Ticket:</span> ${escapeHtml(args.ticketId)}</p>`,
  });
  return sendResendEmail({
    templateName: "bug_report_confirmation",
    to: args.to,
    toName: args.name,
    subject: "We received your bug report",
    html,
    metadata: { ticketId: args.ticketId },
  });
}

export function sendNewsletterEmail(args: {
  to: string;
  name?: string;
  subject: string;
  bodyHtml: string;
  unsubscribeUrl?: string;
}) {
  const unsub = args.unsubscribeUrl
    ? `<p style="text-align:center;color:${BRAND.muted};font-size:11px;margin-top:20px;">
         <a href="${escapeHtml(args.unsubscribeUrl)}" style="color:${BRAND.muted};">Unsubscribe</a>
       </p>`
    : "";
  const html = wrapBrandedHtml({ heading: args.subject, body: args.bodyHtml }) + unsub;
  return sendResendEmail({
    templateName: "newsletter",
    to: args.to,
    toName: args.name,
    subject: args.subject,
    html,
  });
}

function supportHtml() {
  return `<p>Need help? <a href="mailto:${SUPPORT_EMAIL}" style="color:${BRAND.gold};">${SUPPORT_EMAIL}</a></p>`;
}

/** Alert failures are audited but never recursively generate another alert. */
export async function sendDeliveryFailureAlert(args: { orderId: string; reportId: string; deliveryId?: string; failureClass: string; error: unknown }) {
  try {
    const result = await sendResendEmail({
      templateName: "delivery_failure_alert",
      idempotencyKey: emailKey(`delivery_failure_alert:${args.failureClass}`, args.deliveryId ?? args.orderId, args.reportId),
      to: process.env.RESEND_ADMIN_EMAIL || SUPPORT_EMAIL,
      subject: `Delivery requires attention: ${args.reportId}`,
      html: wrapBrandedHtml({
        heading: "Delivery requires attention",
        body: `<p>Order: ${escapeHtml(args.orderId)}<br/>Report: ${escapeHtml(args.reportId)}<br/>Delivery: ${escapeHtml(args.deliveryId ?? "not queued")}<br/>Failure class: ${escapeHtml(args.failureClass)}</p><p>${escapeHtml(safeFailure(args.error))}</p>`,
        ctaLabel: "Review deliveries", ctaHref: `${siteUrl()}/admin/purchases`,
      }),
    });
    if (!result.ok) console.error("[delivery-alert] Alert not confirmed; check email audit records.");
  } catch {
    console.error("[delivery-alert] Alert persistence failed; no recursive alert attempted.");
  }
}

export function sendReadingBookingNotification(args: {
  name: string;
  email: string;
  readingType: string;
  preferredTimes: string;
  timezone?: string;
  birthDate?: string;
  partnerInfo?: string;
  focus?: string;
  notes?: string;
  hasReports?: boolean;
}) {
  const rows = [
    ["Name", args.name],
    ["Email", args.email],
    ["Reading type", args.readingType],
    ["Preferred times", args.preferredTimes],
    ["Timezone", args.timezone || "—"],
    ["Birth date (if provided)", args.birthDate || "—"],
    ["Partner info", args.partnerInfo || "—"],
    ["Focus areas", args.focus || "—"],
    ["Has generated reports", args.hasReports ? "Yes" : "No / unknown"],
    ["Notes", args.notes || "—"],
  ]
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:${BRAND.muted};vertical-align:top;white-space:nowrap;">${escapeHtml(k)}</td><td style="padding:6px 0;color:${BRAND.ink};">${escapeHtml(String(v))}</td></tr>`,
    )
    .join("");

  const html = wrapBrandedHtml({
    heading: "New live reading request",
    body: `<p>A client submitted a booking request from the Academy.</p>
           <table style="width:100%;border-collapse:collapse;margin-top:12px;">${rows}</table>
           <p style="margin-top:16px;color:${BRAND.muted};font-size:13px;">Reply directly to ${escapeHtml(args.email)} to confirm a time.</p>`,
  });
  return sendResendEmail({
    templateName: "reading_booking_notify",
    to: ORACLE_EMAIL,
    subject: `Reading request: ${args.readingType} — ${args.name}`,
    html,
    metadata: { clientEmail: args.email, readingType: args.readingType },
  });
}

export function sendReadingBookingConfirmation(args: {
  to: string;
  name: string;
  readingType: string;
  preferredTimes: string;
}) {
  const html = wrapBrandedHtml({
    heading: "We received your reading request",
    body: `<p>Dear ${escapeHtml(args.name.trim() || "friend")},</p>
           <p>Thank you for requesting a live Cosmic Blueprint reading. Your request is in our hands.</p>
           <p><span style="color:${BRAND.muted};">Reading:</span> <strong style="color:${BRAND.gold};">${escapeHtml(args.readingType)}</strong><br/>
              <span style="color:${BRAND.muted};">Preferred times:</span> ${escapeHtml(args.preferredTimes)}</p>
           <p>We will reply within 1–2 business days to confirm a session time and next steps.</p>
           <p style="color:${BRAND.muted};font-size:13px;">Tip: If you have not already, generate your natal chart (and partner chart for relationship work) on the home page so we can prepare from the same evidence.</p>`,
    ctaLabel: "Open Cosmic Blueprint",
    ctaHref: `${siteUrl()}/`,
  });
  return sendResendEmail({
    templateName: "reading_booking_confirmation",
    to: args.to,
    toName: args.name,
    subject: "Your Cosmic Blueprint reading request is received",
    html,
    metadata: { readingType: args.readingType },
  });
}
