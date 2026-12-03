import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  checkoutTypeToOrderType,
  clearLegacyHomeCheckoutTypePreference,
  clearStoredAuthenticatedHomeFulfillmentPreferences,
  getHomeCheckoutTypePreferenceStorageKey,
  getHomeFulfillmentPreferenceStorageKey,
  getStoredCheckoutTypePreference,
  getStoredHomeCheckoutTypePreference,
  getStoredHomeFulfillmentPreference,
  orderTypeToCheckoutType,
  resolveHomeCheckoutType,
  resolveSelectedCheckoutType,
  setStoredCheckoutTypePreference,
  setStoredHomeCheckoutTypePreference,
  setStoredHomeFulfillmentPreference,
} from "@/lib/checkout-type-preference";

const storage = new Map<string, string>();

class StorageMock {}

const windowMock = {} as Window & typeof globalThis;

vi.stubGlobal("window", windowMock);
vi.stubGlobal("Storage", StorageMock);

const localStorageMock = new StorageMock() as Storage;
Object.assign(localStorageMock, {
  getItem: vi.fn((key: string) => storage.get(key) ?? null),
  setItem: vi.fn((key: string, value: string) => storage.set(key, value)),
  removeItem: vi.fn((key: string) => storage.delete(key)),
  key: vi.fn((index: number) => Array.from(storage.keys())[index] ?? null),
});
Object.defineProperty(localStorageMock, "length", {
  get: () => storage.size,
});

Object.defineProperty(windowMock, "localStorage", {
  value: localStorageMock,
  configurable: true,
});

describe("checkout type preference", () => {
  beforeEach(() => {
    storage.clear();
  });

  it("stores and reads delivery or pickup preferences", () => {
    expect(getStoredCheckoutTypePreference()).toBeNull();

    setStoredCheckoutTypePreference("pickup");
    expect(getStoredCheckoutTypePreference()).toBe("pickup");

    setStoredCheckoutTypePreference("delivery");
    expect(getStoredCheckoutTypePreference()).toBe("delivery");
  });

  it("maps checkout types to backend order types", () => {
    expect(checkoutTypeToOrderType("pickup")).toBe("TAKEAWAY");
    expect(checkoutTypeToOrderType("delivery")).toBe("DELIVERY");
  });

  it("maps backend order types to checkout types", () => {
    expect(orderTypeToCheckoutType("TAKEAWAY")).toBe("pickup");
    expect(orderTypeToCheckoutType("DELIVERY")).toBe("delivery");
    expect(orderTypeToCheckoutType("DINE_IN")).toBeNull();
  });

  it("uses the latest customer preference before a stale branch selection", () => {
    expect(resolveSelectedCheckoutType("DELIVERY", "pickup")).toBe("pickup");
    expect(resolveSelectedCheckoutType("TAKEAWAY", "delivery")).toBe(
      "delivery",
    );
  });

  it("falls back to the stored preference when no current selection exists", () => {
    expect(resolveSelectedCheckoutType(undefined, "pickup")).toBe("pickup");
    expect(resolveSelectedCheckoutType(undefined, null)).toBe("delivery");
  });

  it("restores the canonical delivery preference before address validation", () => {
    expect(
      resolveHomeCheckoutType({
        availableTypes: ["delivery", "pickup"],
        storedPreference: "delivery",
      }),
    ).toBe("delivery");
  });

  it("preserves pickup and falls back to pickup when delivery is unavailable", () => {
    expect(
      resolveHomeCheckoutType({
        availableTypes: ["delivery", "pickup"],
        storedPreference: "pickup",
      }),
    ).toBe("pickup");
    expect(
      resolveHomeCheckoutType({
        availableTypes: ["pickup"],
        storedPreference: "delivery",
      }),
    ).toBe("pickup");
  });

  it("stores mode and confirmed address atomically under the full storefront scope", () => {
    const scope = {
      host: "american-corner.de",
      restaurantId: "restaurant-a",
      branchId: "branch-a",
      customerId: "customer-a",
    };
    const deliveryLocation = {
      lat: 51.49,
      lng: 7.04,
      address: { street: "Main Street", houseNumber: "7", city: "Essen" },
    };

    setStoredHomeFulfillmentPreference(
      { mode: "delivery", addressId: "address-a", deliveryLocation },
      scope,
    );

    expect(getStoredHomeFulfillmentPreference(scope)).toEqual({
      mode: "delivery",
      addressId: "address-a",
      deliveryLocation,
    });
    expect(
      getStoredHomeFulfillmentPreference({ ...scope, customerId: "customer-b" }),
    ).toBeNull();
    expect(getHomeFulfillmentPreferenceStorageKey(scope)).toContain(
      "american-corner.de:restaurant-a:branch-a:customer-a",
    );
  });

  it("defaults a first visit to pickup until a scoped confirmation exists", () => {
    const scope = {
      host: "american-corner.de",
      restaurantId: "restaurant-a",
      branchId: "branch-a",
      customerId: "guest",
    };

    expect(getStoredHomeFulfillmentPreference(scope)?.mode ?? "pickup").toBe(
      "pickup",
    );
  });

  it("keeps guest delivery across guest-session renewal and canonical host aliases", () => {
    const deliveryLocation = {
      lat: 51.49,
      lng: 7.04,
      address: { street: "Main Street", houseNumber: "7", city: "Essen" },
    };
    const scope = {
      host: "www.AMERICAN-CORNER.DE.",
      restaurantId: "restaurant-a",
      branchId: "branch-a",
      customerId: "guest",
    };
    setStoredHomeFulfillmentPreference(
      { mode: "delivery", deliveryLocation },
      scope,
    );

    expect(
      getStoredHomeFulfillmentPreference({
        ...scope,
        host: "american-corner.de",
      }),
    ).toEqual({ mode: "delivery", deliveryLocation });
  });

  it("clears only the signed-in customer's preferences on logout", () => {
    const baseScope = {
      host: "american-corner.de",
      restaurantId: "restaurant-a",
      branchId: "branch-a",
    };
    setStoredHomeFulfillmentPreference(
      { mode: "delivery", addressId: "address-a" },
      { ...baseScope, customerId: "customer-a" },
    );
    setStoredHomeFulfillmentPreference(
      { mode: "delivery", addressId: "address-b" },
      { ...baseScope, customerId: "customer-b" },
    );
    setStoredHomeFulfillmentPreference(
      { mode: "pickup" },
      { ...baseScope, customerId: "guest" },
    );

    clearStoredAuthenticatedHomeFulfillmentPreferences("customer-a");

    expect(
      getStoredHomeFulfillmentPreference({
        ...baseScope,
        customerId: "customer-a",
      }),
    ).toBeNull();
    expect(
      getStoredHomeFulfillmentPreference({
        ...baseScope,
        customerId: "customer-b",
      })?.mode,
    ).toBe("delivery");
    expect(
      getStoredHomeFulfillmentPreference({
        ...baseScope,
        customerId: "guest",
      })?.mode,
    ).toBe("pickup");
  });

  it("clears the legacy mode key after migration", () => {
    const scope = { host: "american-corner.de", restaurantId: "restaurant-a" };
    setStoredHomeCheckoutTypePreference("delivery", scope);
    clearLegacyHomeCheckoutTypePreference(scope);
    expect(getStoredHomeCheckoutTypePreference(scope)).toBeNull();
  });

  it("isolates Home preferences by domain and restaurant", () => {
    const americanCorner = {
      host: "american-corner.de",
      restaurantId: "restaurant-a",
    };
    setStoredHomeCheckoutTypePreference("delivery", americanCorner);

    expect(getStoredHomeCheckoutTypePreference(americanCorner)).toBe("delivery");
    expect(
      getStoredHomeCheckoutTypePreference({
        host: "other.example",
        restaurantId: "restaurant-a",
      }),
    ).toBeNull();
    expect(
      getStoredHomeCheckoutTypePreference({
        host: "american-corner.de",
        restaurantId: "restaurant-b",
      }),
    ).toBeNull();
    expect(getHomeCheckoutTypePreferenceStorageKey({ host: "", restaurantId: "restaurant-a" })).toBeNull();
  });
});
