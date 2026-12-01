import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  checkoutTypeToOrderType,
  getHomeCheckoutTypePreferenceStorageKey,
  getStoredCheckoutTypePreference,
  getStoredHomeCheckoutTypePreference,
  orderTypeToCheckoutType,
  resolveHomeCheckoutType,
  resolveSelectedCheckoutType,
  setStoredCheckoutTypePreference,
  setStoredHomeCheckoutTypePreference,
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

  it("restores delivery only when it is available and the address is valid", () => {
    expect(
      resolveHomeCheckoutType({
        availableTypes: ["delivery", "pickup"],
        storedPreference: "delivery",
        hasValidDeliveryAddress: true,
      }),
    ).toBe("delivery");
    expect(
      resolveHomeCheckoutType({
        availableTypes: ["delivery", "pickup"],
        storedPreference: "delivery",
        hasValidDeliveryAddress: false,
      }),
    ).toBe("pickup");
  });

  it("preserves pickup and falls back to pickup when delivery is unavailable", () => {
    expect(
      resolveHomeCheckoutType({
        availableTypes: ["delivery", "pickup"],
        storedPreference: "pickup",
        hasValidDeliveryAddress: true,
      }),
    ).toBe("pickup");
    expect(
      resolveHomeCheckoutType({
        availableTypes: ["pickup"],
        storedPreference: "delivery",
        hasValidDeliveryAddress: true,
      }),
    ).toBe("pickup");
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
