import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { GeneratedReportPayload, ReportChartInput } from "@/lib/astrology/generate-report-core.server";
import type { ChartCalculation } from "@/lib/astrology/types";
import { PURCHASE_DOWNLOAD_TTL_SECONDS } from "./payment-policy";

/** Manual generation emails point to a completed private PDF, never a homepage anchor. */
export async function storeGeneratedReportPdf(args: {
  userId: string; report: GeneratedReportPayload; chart: ReportChartInput; partnerChart?: ReportChartInput;
}) {
  const { buildLuxuryReportPdfBytes } = await import("@/lib/astrology/luxury-pdf");
  const bytes = buildLuxuryReportPdfBytes(args.report, args.chart as ChartCalculation, (args.partnerChart ?? null) as ChartCalculation | null);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(
    `${args.userId}:${args.report.reportId}:${args.report.generatedAt}`,
  ));
  const identity = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const path = `${args.userId}/generated-${identity}.pdf`;
  const { error: uploadError } = await supabaseAdmin.storage.from("report-pdfs")
    .upload(path, bytes, { contentType: "application/pdf", upsert: true });
  if (uploadError) throw new Error("Private report PDF could not be stored; no delivery email sent.");
  const { data, error: signError } = await supabaseAdmin.storage.from("report-pdfs")
    .createSignedUrl(path, PURCHASE_DOWNLOAD_TTL_SECONDS);
  if (signError || !data?.signedUrl) throw new Error("Private report download link could not be created; no delivery email sent.");
  return data.signedUrl;
}