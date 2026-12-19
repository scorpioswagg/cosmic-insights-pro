import { describe, expect, it } from "vitest";
import { BirthProfileInput } from "./birth-profile";

const profile = { name: "Test Profile", date: "2000-02-29", time: "12:00", place: "London", latitude: 51.5, longitude: -0.1, timezone: "Europe/London" };
describe("saved birth details", () => {
  it("accepts a real leap day", () => expect(BirthProfileInput.safeParse(profile).success).toBe(true));
  it("rejects impossible dates", () => expect(BirthProfileInput.safeParse({ ...profile, date: "2001-02-29" }).success).toBe(false));
  it("rejects invalid times", () => expect(BirthProfileInput.safeParse({ ...profile, time: "24:60" }).success).toBe(false));
  it("rejects invalid coordinates", () => expect(BirthProfileInput.safeParse({ ...profile, latitude: 91 }).success).toBe(false));
  it("rejects invalid time zones", () => expect(BirthProfileInput.safeParse({ ...profile, timezone: "Not/AZone" }).success).toBe(false));
});