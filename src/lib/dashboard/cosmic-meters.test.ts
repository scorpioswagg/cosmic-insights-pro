import { describe, expect, it } from "vitest";
import { buildCosmicMeters, moonPhase, currentSkyInput } from "./cosmic-meters";
import type { BodyPosition, ChartCalculation } from "@/lib/astrology/types";
const body = (name: BodyPosition["name"], longitude: number): BodyPosition => ({ name, longitude, latitude: 0, distance: 1, speed: 1, sign: "Aries", signDegree: longitude % 30, retrograde: false });
const chart = (timeUnknown = false) => ({ input: { timeUnknown }, bodies: [body("Moon", 0), body("Mercury", 0), body("Sun", 0), body("Mars", 0)] }) as ChartCalculation;
describe("reflective Cosmic Meters", () => {
  it("uses reproducible evidence-based scores rather than random values", () => {
    const result = buildCosmicMeters(chart(), [body("Venus", 120)]);
    expect(result.find(m => m.id === "emotion")?.score).toBe(58);
    expect(result).toEqual(buildCosmicMeters(chart(), [body("Venus", 120)]));
    expect(result[0].evidence[0].description).toContain("trine natal Moon");
  });
  it("weights weaker aspects by their orb", () => {
    expect(buildCosmicMeters(chart(), [body("Venus", 121.5)])[0].score).toBe(54);
  });
  it("does not pretend to know the natal Moon with unknown birth time", () => {
    const result = buildCosmicMeters(chart(true), [body("Venus", 120)]);
    expect(result[0].score).toBeNull();
    expect(result.find(m => m.id === "relationships")?.evidence.some(e => e.description.includes("natal Moon"))).toBe(false);
  });
  it("has neutral scores without close aspects and unavailable scores without transits", () => {
    expect(buildCosmicMeters(chart(), [body("Venus", 20)])[0].score).toBe(50);
    expect(buildCosmicMeters(chart(), [])[0].score).toBeNull();
  });
  it("keeps all illustrative scores within 0–100", () => {
    const transits = Array.from({ length: 30 }, () => body("Venus", 120));
    expect(buildCosmicMeters(chart(), transits)[0].score).toBe(100);
    expect(buildCosmicMeters(chart(), transits.map(b => ({ ...b, longitude: 90 })))[0].score).toBe(0);
  });
  it("calculates Moon illumination from real angular separation", () => {
    expect(moonPhase([body("Sun", 0), body("Moon", 180)])).toEqual({ name: "Full Moon", illumination: 100 });
    expect(moonPhase([body("Sun", 0), body("Moon", 0)])).toEqual({ name: "New Moon", illumination: 0 });
  });
  it("calculates the current sky at the same UTC instant regardless of birthplace", () => {
    const result = currentSkyInput({ ...chart().input, timezone: "America/Los_Angeles", tzOffsetHours: -8 }, new Date("2026-12-19T03:48:00Z"));
    expect(result.date).toBe("2026-12-19");
    expect(result.time).toBe("03:48");
    expect(result.timezone).toBe("UTC");
    expect(result.tzOffsetHours).toBe(0);
    expect(result.timeUnknown).toBe(false);
  });
});
