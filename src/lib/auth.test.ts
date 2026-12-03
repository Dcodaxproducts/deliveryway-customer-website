// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";

import { clearAuthSession, isCustomerAccountUser, saveAuthSession } from "./auth";
import {
  getStoredHomeFulfillmentPreference,
  setStoredHomeFulfillmentPreference,
} from "./checkout-type-preference";
import type { AuthUser } from "@/types/auth";

const createUser = (overrides: Partial<AuthUser> = {}): AuthUser => ({
  id: "customer-1",
  email: "customer@example.com",
  role: "CUSTOMER",
  tenantId: "tenant-1",
  ...overrides,
});

describe("isCustomerAccountUser", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  it("returns true for a signed-in customer", () => {
    expect(isCustomerAccountUser(createUser())).toBe(true);
  });

  it("returns false for silent guest sessions", () => {
    expect(isCustomerAccountUser(createUser({ isGuest: true }))).toBe(false);
    expect(isCustomerAccountUser(createUser({ role: "guest" }))).toBe(false);
  });

  it("returns false without a user", () => {
    expect(isCustomerAccountUser(null)).toBe(false);
  });

  it("removes authenticated fulfillment state on logout without clearing guest state", () => {
    const scope = {
      host: "american-corner.de",
      restaurantId: "restaurant-1",
      branchId: "branch-1",
    };
    saveAuthSession({ accessToken: "token", user: createUser() });
    setStoredHomeFulfillmentPreference(
      { mode: "delivery", addressId: "address-1" },
      { ...scope, customerId: "customer-1" },
    );
    setStoredHomeFulfillmentPreference(
      { mode: "pickup" },
      { ...scope, customerId: "guest" },
    );

    clearAuthSession();

    expect(
      getStoredHomeFulfillmentPreference({
        ...scope,
        customerId: "customer-1",
      }),
    ).toBeNull();
    expect(
      getStoredHomeFulfillmentPreference({ ...scope, customerId: "guest" })
        ?.mode,
    ).toBe("pickup");
  });
});
