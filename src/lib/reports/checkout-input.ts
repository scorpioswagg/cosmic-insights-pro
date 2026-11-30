import { z } from "zod";

/** Validate saved calculated evidence, without replacing the Swiss Ephemeris engine. */
export const checkoutChartSchema = z.object({
  input: z.object({
    name: z.string().trim().min(1).max(120), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    time: z.string().regex(/^\d{2}:\d{2}$/), place: z.string().min(1).max(240),
    latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
    timezone: z.string().min(1).max(80), timeUnknown: z.boolean().optional(),
  }).passthrough(),
  julianDayUT: z.number(), utcIso: z.string().min(1).max(64),
  ascendant: z.number(), midheaven: z.number(),
  houses: z.array(z.number()).length(12),
  bodies: z.array(z.object({
    name: z.string().min(1).max(40), longitude: z.number().min(0).lt(360),
    sign: z.string().min(1).max(20), signDegree: z.number().min(0).lt(30),
    house: z.number().int().min(1).max(12).optional(), retrograde: z.boolean(),
  }).passthrough()).min(1).max(40),
  aspects: z.array(z.object({
    a: z.string().min(1).max(40), b: z.string().min(1).max(40),
    type: z.string().min(1).max(40), orb: z.number().min(0).max(180), applying: z.boolean(),
  }).passthrough()).max(200),
}).passthrough();

export function requireCheckoutCharts(chart: unknown, partner: unknown, requiresPartner: boolean) {
  const primary = checkoutChartSchema.safeParse(chart);
  if (!primary.success) throw new Error("Calculate and save your birth chart before opening checkout.");
  const secondary = partner == null ? null : checkoutChartSchema.safeParse(partner);
  if ((requiresPartner && !secondary) || (secondary && !secondary.success)) {
    throw new Error("Calculate your partner chart before purchasing this relationship report or gift set.");
  }
  return { chart: primary.data, partnerChart: secondary?.success ? secondary.data : null };
}