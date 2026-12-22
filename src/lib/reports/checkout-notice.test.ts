import { describe, expect, it } from "vitest";
import { assertNewCheckoutAllowed, checkoutNoticeForDisplay, DEFAULT_CHECKOUT_NOTICE, CHECKOUT_SETTINGS_UNAVAILABLE_MESSAGE } from "./checkout-notice";

describe("checkout availability display and gate", () => {
  it("keeps checkout closed while checking without claiming maintenance", () => {
    const settings = checkoutNoticeForDisplay();
    expect(settings.message).toBe("Checking secure checkout availability…");
    expect(() => assertNewCheckoutAllowed(settings)).toThrow(settings.message);
  });
  it("allows checkout and removes the pause when verified settings are disabled", () => {
    const settings = checkoutNoticeForDisplay({ ...DEFAULT_CHECKOUT_NOTICE, enabled: false });
    expect(settings.enabled).toBe(false);
    expect(() => assertNewCheckoutAllowed(settings)).not.toThrow();
  });
  it("preserves an administrator's enabled notice exactly", () => {
    const configured = { ...DEFAULT_CHECKOUT_NOTICE, message: "Maintenance until tomorrow." };
    expect(checkoutNoticeForDisplay(configured)).toEqual(configured);
    expect(() => assertNewCheckoutAllowed(configured)).toThrow(configured.message);
  });
  it("keeps checkout closed with an accurate message when verification fails", () => {
    const settings = checkoutNoticeForDisplay({ ...DEFAULT_CHECKOUT_NOTICE, enabled: false }, true);
    expect(settings.message).toBe(CHECKOUT_SETTINGS_UNAVAILABLE_MESSAGE);
    expect(() => assertNewCheckoutAllowed(settings)).toThrow(CHECKOUT_SETTINGS_UNAVAILABLE_MESSAGE);
  });
});