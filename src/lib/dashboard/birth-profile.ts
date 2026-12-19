import { z } from "zod";

export const BirthProfileInput = z.object({
  name: z.string().trim().min(1).max(120),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((date) => {
    const parsed = new Date(`${date}T12:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  }, "Enter a valid calendar date."),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid birth time."),
  place: z.string().trim().min(1).max(240),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  timezone: z.string().min(1).max(80).refine((timezone) => {
    try { new Intl.DateTimeFormat("en", { timeZone: timezone }); return true; }
    catch { return false; }
  }, "Select a valid time zone."),
  timeUnknown: z.boolean().optional(),
});