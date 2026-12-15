import { describe, expect, it } from "vitest";
import { CHECKOUT_ERROR_CODE_KEYS, resolveCheckoutErrorMessage } from "@/components/pages/Checkout/utils/checkout-errors";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

const translator = (messages: { checkout: unknown }) => (key: string) => {
  const value = key.split(".").reduce<unknown>((current, segment) => {
    if (!current || typeof current !== "object" || Array.isArray(current)) return undefined;
    return (current as Record<string, unknown>)[segment];
  }, messages.checkout);
  return typeof value === "string" ? value : key;
};

describe("resolveCheckoutErrorMessage", () => {
  it("uses the approved German delivery-area wording", () => {
    expect(de.checkout.errors.outsideDeliveryArea).toBe(
      "Adresse außerhalb des Liefergebiets. Bitte andere Adresse wählen oder auf Abholung wechseln",
    );
    expect(en.checkout.errors.outsideDeliveryArea).toBe(
      "We cannot deliver to this address. Choose another address or switch to pickup.",
    );
  });

  it.each(Object.entries(CHECKOUT_ERROR_CODE_KEYS))(
    "maps backend code %s in both locales",
    (code, key) => {
      const english = resolveCheckoutErrorMessage({ code, message: "raw server English" }, translator(en));
      const german = resolveCheckoutErrorMessage({ code, message: "raw server English" }, translator(de));
      expect(english).toBe(translator(en)(key));
      expect(german).toBe(translator(de)(key));
      expect(german).not.toBe(english);
      expect(german).not.toContain("raw server");
    },
  );

  it.each([
    ["Delivery address is outside branch delivery zones", "errors.outsideDeliveryArea"],
    ["Delivery address is outside branch delivery radius", "errors.outsideDeliveryArea"],
    ["Delivery address is outside branch delivery zone bands", "errors.outsideDeliveryArea"],
    ["Delivery address postal code is not serviceable for this branch", "errors.outsideDeliveryArea"],
    ["We cannot deliver to this address. Choose another address or switch to pickup.", "errors.outsideDeliveryArea"],
    ["Delivery address is required", "errors.missingDeliveryAddress"],
    ["Delivery address must include lat/lng", "errors.incompleteDeliveryAddress"],
    ["Branch delivery zones are not configured", "errors.deliveryConfigurationUnavailable"],
    ["Delivery is not available at requested order time", "errors.deliveryTimeUnavailable"],
    ["Pickup is not available at requested order time", "errors.pickupTimeUnavailable"],
    ["Branch is temporarily closed", "errors.branchTemporarilyClosed"],
    ["Branch is closed for holiday", "errors.branchHolidayClosed"],
    ["Subtotal is below the minimum order amount", "errors.minimumOrderAmountNotMet"],
    ["Branch not found or inactive", "errors.branchUnavailable"],
    ["Delivery provider unavailable", "errors.deliveryProviderUnavailable"],
    ["Network error", "errors.networkFailure"],
    ["Menu item is unavailable", "errors.invalidItem"],
    ["Deal has expired and is unavailable", "errors.invalidDeal"],
  ])("maps legacy message %s without exposing it", (message, key) => {
    expect(resolveCheckoutErrorMessage({ code: "UNKNOWN", message }, translator(en))).toBe(translator(en)(key));
    expect(resolveCheckoutErrorMessage({ code: "UNKNOWN", message }, translator(de))).toBe(translator(de)(key));
  });

  it("does not turn genuine delivery infrastructure failures into an address rejection", () => {
    expect(
      resolveCheckoutErrorMessage(
        { code: "DELIVERY_PROVIDER_UNAVAILABLE", message: "Delivery provider unavailable" },
        translator(de),
      ),
    ).toBe(de.checkout.errors.deliveryProviderUnavailable);
    expect(de.checkout.errors.deliveryProviderUnavailable).not.toBe(
      de.checkout.errors.outsideDeliveryArea,
    );
  });

  it("uses a localized safe fallback and never returns unknown server prose", () => {
    const raw = "Specific backend explanation with internal details";
    expect(resolveCheckoutErrorMessage({ code: "NEW_ERROR", message: raw }, translator(en))).toBe(en.checkout.errors.safeFallback);
    expect(resolveCheckoutErrorMessage({ code: "NEW_ERROR", message: raw }, translator(de))).toBe(de.checkout.errors.safeFallback);
  });
});
