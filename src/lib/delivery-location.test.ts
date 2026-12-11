import { beforeEach, describe, expect, it, vi } from "vitest";

import { getGuestDeliveryAddressFromStoredLocation } from "@/components/pages/Checkout/utils/guest-delivery-address";
import {
  acceptManualSearchLocation,
  clearStoredDeliveryLocation,
  getStoredDeliveryLocation,
  getStoredSelectedDeliveryAddressId,
  formatStoredDeliveryAddress,
  hasRequiredDeliveryAddress,
  requiresDeliveryAddressCapture,
  resolveConfirmedSavedDeliveryAddressId,
  resolvePreferredSavedDeliveryAddressId,
  setStoredSelectedDeliveryAddressId,
  setStoredDeliveryLocation,
} from "@/lib/delivery-location";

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

describe("delivery location storage", () => {
  beforeEach(() => {
    storage.clear();
  });

  it("hydrates checkout after manual homepage address selection", () => {
    const coordinates = { lat: 51.432, lng: 6.88 };

    acceptManualSearchLocation({
      acceptCoordinates: (nextCoordinates, label, address) =>
        setStoredDeliveryLocation({
          ...nextCoordinates,
          label,
          address,
        }),
      coordinates,
      label: "  Heidestraße 8, 45476 Mülheim an der Ruhr  ",
      address: {
        street: "  Heidestraße ",
        houseNumber: " 8 ",
        postalCode: " 45476 ",
        city: " Mülheim an der Ruhr ",
        state: " Nordrhein-Westfalen ",
        country: " Deutschland ",
      },
      fallbackLabel: "Selected address",
    });

    const storedLocation = getStoredDeliveryLocation();

    expect(storedLocation).toEqual({
      ...coordinates,
      label: "Heidestraße 8, 45476 Mülheim an der Ruhr",
      address: {
        street: "Heidestraße",
        houseNumber: "8",
        postalCode: "45476",
        city: "Mülheim an der Ruhr",
        state: "Nordrhein-Westfalen",
        country: "Deutschland",
      },
    });
    expect(getGuestDeliveryAddressFromStoredLocation(storedLocation)).toEqual({
      street: "Heidestraße",
      houseNumber: "8",
      area: "",
      postalCode: "45476",
      city: "Mülheim an der Ruhr",
      state: "Nordrhein-Westfalen",
      country: "Deutschland",
      lat: "51.432",
      lng: "6.88",
      isDefault: false,
    });
    expect(
      resolvePreferredSavedDeliveryAddressId({
        addresses: [
          {
            id: "authenticated-address",
            lat: "51.432",
            lng: "6.88",
          },
        ],
        location: storedLocation,
        storedAddressId: null,
      }),
    ).toBe("authenticated-address");
  });

  it("persists structured address details for guest checkout", () => {
    setStoredDeliveryLocation({
      lat: 51.432,
      lng: 6.88,
      label: "Heidestraße 8, 45476 Mülheim an der Ruhr",
      address: {
        street: "Heidestraße",
        houseNumber: "8",
        postalCode: "45476",
        city: "Mülheim an der Ruhr",
        state: "Nordrhein-Westfalen",
        country: "Deutschland",
      },
    });

    expect(getStoredDeliveryLocation()).toEqual({
      lat: 51.432,
      lng: 6.88,
      label: "Heidestraße 8, 45476 Mülheim an der Ruhr",
      address: {
        street: "Heidestraße",
        houseNumber: "8",
        postalCode: "45476",
        city: "Mülheim an der Ruhr",
        state: "Nordrhein-Westfalen",
        country: "Deutschland",
      },
    });

    clearStoredDeliveryLocation();
    expect(getStoredDeliveryLocation()).toBeNull();
  });

  it("requires street, city, and house number before delivery selection", () => {
    const complete = {
      lat: 51.432,
      lng: 6.88,
      label: "Heidestraße 8, 45476 Mülheim an der Ruhr",
      address: {
        street: "Heidestraße",
        houseNumber: "8",
        postalCode: "45476",
        city: "Mülheim an der Ruhr",
      },
    };

    expect(hasRequiredDeliveryAddress(complete)).toBe(true);
    expect(
      hasRequiredDeliveryAddress({
        ...complete,
        address: { ...complete.address, street: "8" },
      }),
    ).toBe(false);
    expect(
      hasRequiredDeliveryAddress({
        ...complete,
        address: { ...complete.address, houseNumber: "" },
      }),
    ).toBe(false);
    expect(formatStoredDeliveryAddress(complete)).toBe(
      "Heidestraße 8, 45476 Mülheim an der Ruhr",
    );
  });

  it("keeps a selected saved address scoped to the authenticated customer", () => {
    setStoredSelectedDeliveryAddressId("customer-1", "address-2");

    expect(getStoredSelectedDeliveryAddressId("customer-1")).toBe("address-2");
    expect(getStoredSelectedDeliveryAddressId("customer-2")).toBeNull();
  });

  it("resolves the saved address selected by location before checkout", () => {
    expect(
      resolvePreferredSavedDeliveryAddressId({
        addresses: [
          {
            id: "default-address",
            lat: "52.5000",
            lng: "13.3000",
            isDefault: true,
          },
          {
            id: "home-selected-address",
            lat: "52.532",
            lng: "13.384",
          },
        ],
        location: {
          lat: 52.532,
          lng: 13.384,
          label: "Hauptstraße 12, 10115 Berlin",
        },
        storedAddressId: null,
      }),
    ).toBe("home-selected-address");
  });

  it("requires address capture before activating delivery without an address", () => {
    expect(
      requiresDeliveryAddressCapture({
        usesSavedAddresses: true,
        savedAddressCount: 0,
      }),
    ).toBe(true);
    expect(
      requiresDeliveryAddressCapture({
        usesSavedAddresses: false,
        hasGuestLocation: false,
      }),
    ).toBe(true);
  });

  it("allows delivery when a saved address or guest location already exists", () => {
    expect(
      requiresDeliveryAddressCapture({
        usesSavedAddresses: true,
        savedAddressCount: 1,
      }),
    ).toBe(false);
    expect(
      requiresDeliveryAddressCapture({
        usesSavedAddresses: false,
        hasGuestLocation: true,
      }),
    ).toBe(false);
  });

  it("confirms only the selected complete saved address in the active delivery area", () => {
    const addresses = [{ id: "address-1", street: "Katernberger Straße", houseNumber: "7-9", postalCode: "45327", city: "Essen", lat: "51.496563", lng: "7.0480415" }];
    const branch = { address: { lat: 51.496504, lng: 7.048057 }, settings: { deliveryConfig: { mode: "RADIUS", radiusKm: 5 } } };

    expect(resolveConfirmedSavedDeliveryAddressId({ addresses, storedAddressId: "address-1", branch })).toBe("address-1");
    expect(resolveConfirmedSavedDeliveryAddressId({ addresses, storedAddressId: "deleted-address", branch })).toBeNull();
    expect(resolveConfirmedSavedDeliveryAddressId({ addresses: [{ ...addresses[0], houseNumber: "" }], storedAddressId: "address-1", branch })).toBeNull();
    expect(resolveConfirmedSavedDeliveryAddressId({ addresses: [{ ...addresses[0], lat: "52.5200", lng: "13.4050" }], storedAddressId: "address-1", branch })).toBeNull();
    expect(resolveConfirmedSavedDeliveryAddressId({ addresses, storedAddressId: null, branch })).toBeNull();
    expect(resolveConfirmedSavedDeliveryAddressId({ addresses, storedAddressId: null, branch, allowConfirmedPreferenceFallback: true })).toBe("address-1");
    expect(resolveConfirmedSavedDeliveryAddressId({ addresses: [{ ...addresses[0], isDefault: true }, { ...addresses[0], id: "address-2" }], storedAddressId: null, branch, allowConfirmedPreferenceFallback: true })).toBe("address-1");
    expect(resolveConfirmedSavedDeliveryAddressId({ addresses: [{ ...addresses[0], id: "address-1" }, { ...addresses[0], id: "address-2" }], storedAddressId: null, branch, allowConfirmedPreferenceFallback: true })).toBeNull();
  });

  it("never accepts a customer-only legacy address for a scoped storefront", () => {
    storage.set(
      "deliveryway:selected-delivery-address:customer-1",
      "legacy-address",
    );

    expect(
      getStoredSelectedDeliveryAddressId("customer-1", {
        hostname: "restaurant.example",
        restaurantId: "restaurant-1",
        branchId: "branch-2",
      }),
    ).toBeNull();
  });

  it("stores the selected address under hostname, restaurant, and branch scope", () => {
    const scope = { hostname: "american-corner.de", restaurantId: "restaurant-1", branchId: "branch-1" };
    setStoredSelectedDeliveryAddressId("customer-1", "address-1", scope);

    expect(getStoredSelectedDeliveryAddressId("customer-1", scope)).toBe("address-1");
  });
});
