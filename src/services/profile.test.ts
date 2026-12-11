import { describe, expect, it } from "vitest";

import { fetchAddresses, getProfileDefaults, getProfileUpdatePayload } from "./profile";

describe("profile service", () => {
  it("prefills one Name field from an existing saved first/last profile", () => {
    expect(getProfileDefaults({
      id: "customer-1", email: "ada@example.com", role: "CUSTOMER", tenantId: "tenant-1",
      profile: { firstName: "Ada", lastName: "King Lovelace", avatarUrl: "" },
    }).name).toBe("Ada King Lovelace");
  });

  it("serializes the edited Name back to the existing API fields", () => {
    expect(getProfileUpdatePayload({
      name: "  Ada   King Lovelace ", email: "ada@example.com", phone: "", bio: "",
      avatarUrl: "", gender: "", country: "", language: "",
    })).toEqual({
      firstName: "Ada", lastName: "King Lovelace", phone: "", bio: "", avatarUrl: "",
    });
  });

  it("keeps saved address coordinates and house number for edit forms", async () => {
    const addresses = await fetchAddresses({
      get: async () => ({
        data: [
          {
            id: "address-1",
            street: "Main Street",
            houseNumber: "12A",
            area: null,
            postalCode: "54000",
            city: "Lahore",
            state: "Punjab",
            country: "Pakistan",
            lat: 31.5204,
            lng: "74.3587",
            isDefault: true,
          },
        ],
      }),
    });

    expect(addresses).toEqual([
      {
        id: "address-1",
        street: "Main Street",
        houseNumber: "12A",
        area: "12A",
        postalCode: "54000",
        city: "Lahore",
        state: "Punjab",
        country: "Pakistan",
        lat: "31.5204",
        lng: "74.3587",
        isDefault: true,
      },
    ]);
  });
});
