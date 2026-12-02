// @vitest-environment jsdom

import React, { StrictMode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuthContext: () => ({
    user: { id: "guest-1", isGuest: true },
    token: null,
    setUser: vi.fn(),
  }),
}));

vi.mock("@/hooks/useBranches", () => ({
  useNearbyBranches: () => ({ branches: [], isFetching: false }),
}));

vi.mock("@/hooks/useCheckout", () => ({
  useCheckout: () => ({ get: vi.fn() }),
}));

vi.mock("@/components/common/ResilientImage", () => ({
  ResilientImage: () => <div data-testid="hero-image" />,
}));

vi.mock("@/components/forms/AddressModal", () => ({
  AddressModal: () => null,
}));

vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div role="dialog">{children}</div> : null,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
}));

vi.mock("@/components/common/branch-selector/AddressLocationPicker", () => ({
  AddressLocationPicker: ({
    onSelectLocation,
  }: {
    onSelectLocation: (
      coordinates: { lat: number; lng: number },
      label: string,
      details: Record<string, string>,
    ) => void;
  }) => (
    <button
      type="button"
      onClick={() =>
        onSelectLocation(
          { lat: 51.496563, lng: 7.0480415 },
          "Katernberger Str. 7-9, 45327 Essen, Deutschland",
          {
            street: "Katernberger Straße",
            houseNumber: "7-9",
            postalCode: "45327",
            city: "Essen",
            state: "Nordrhein-Westfalen",
            country: "Deutschland",
          },
        )
      }
    >
      select-map-location
    </button>
  ),
}));

vi.mock("@/lib/branch-selector", () => ({
  branchSupportsDelivery: (branch: { settings?: { allowedOrderTypes?: string[] } }) =>
    branch.settings?.allowedOrderTypes?.includes("DELIVERY") ?? false,
  branchSupportsPickup: (branch: { settings?: { allowedOrderTypes?: string[] } }) =>
    branch.settings?.allowedOrderTypes?.includes("TAKEAWAY") ?? false,
  formatBranchAddress: () => "",
  getSelectedOrderType: () => null,
  isBranchCurrentlyAvailable: () => true,
  nearbyBranchToBranchRecord: (branch: unknown) => branch,
  normalizeBranch: (branch: unknown) => branch,
  persistSelectedBranch: vi.fn(),
  shouldShowBranchLocationControls: () => true,
}));

import { setStoredHomeCheckoutTypePreference } from "@/lib/checkout-type-preference";
import { HeroSection } from "./heroSection";

const restaurantId = "restaurant-american-corner";
const branch = {
  id: "branch-1",
  name: "American Corner",
  restaurantId,
  isOnlyBranch: true,
  settings: { allowedOrderTypes: ["DELIVERY", "TAKEAWAY"] },
};
const storedLocation = {
  lat: 51.496563,
  lng: 7.0480415,
  label: "Katernberger Str. 7-9, 45327 Essen, Deutschland",
  address: {
    street: "Katernberger Straße",
    houseNumber: "7-9",
    postalCode: "45327",
    city: "Essen",
    state: "Nordrhein-Westfalen",
    country: "Deutschland",
  },
};

const renderHero = (selectedBranch = branch) =>
  render(
    <StrictMode>
      <HeroSection restaurantId={restaurantId} branch={selectedBranch} />
    </StrictMode>,
  );

const expectActiveMode = async (name: string) => {
  await waitFor(() =>
    expect(screen.getByRole("button", { name }).className).toContain("bg-primary"),
  );
};

describe("homepage first delivery-address confirmation", () => {
  const nativeSetItem = Storage.prototype.setItem;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it("stays closed while persistence visibility catches up, then survives remount", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === "deliveryway:last-user-location") {
        window.setTimeout(() => nativeSetItem.call(this, key, value), 75);
        return;
      }

      nativeSetItem.call(this, key, value);
    });

    const firstMount = renderHero();

    fireEvent.click(screen.getByRole("button", { name: "deliveryPanelTitle" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "select-map-location" }));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "confirmDeliveryAddress" }),
    );

    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 25));
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 100));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(JSON.parse(localStorage.getItem("deliveryway:last-user-location") ?? "null")).toMatchObject({
      lat: 51.496563,
      lng: 7.0480415,
      address: {
        street: "Katernberger Straße",
        houseNumber: "7-9",
        postalCode: "45327",
        city: "Essen",
        state: "Nordrhein-Westfalen",
        country: "Deutschland",
      },
    });

    firstMount.unmount();
    renderHero();
    await act(async () => undefined);
    expect(screen.queryByRole("dialog")).toBeNull();
    await expectActiveMode("deliveryPanelTitle");
  });

  it("keeps pickup selected across a remount", async () => {
    localStorage.setItem(
      "deliveryway:last-user-location",
      JSON.stringify(storedLocation),
    );
    setStoredHomeCheckoutTypePreference("pickup", { restaurantId });

    const firstMount = renderHero();
    await expectActiveMode("pickupPanelTitle");
    firstMount.unmount();

    renderHero();
    await expectActiveMode("pickupPanelTitle");
  });

  it("downgrades stale delivery silently and prompts only after explicit Delivery", async () => {
    setStoredHomeCheckoutTypePreference("delivery", { restaurantId });
    localStorage.setItem(
      "deliveryway:last-user-location",
      JSON.stringify({
        ...storedLocation,
        address: { street: "Katernberger Straße", city: "Essen" },
      }),
    );

    renderHero();

    await expectActiveMode("pickupPanelTitle");
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "deliveryPanelTitle" }));
    expect(await screen.findByRole("dialog")).not.toBeNull();
  });

  it("falls back to pickup when the restaurant no longer offers delivery", async () => {
    localStorage.setItem(
      "deliveryway:last-user-location",
      JSON.stringify(storedLocation),
    );
    setStoredHomeCheckoutTypePreference("delivery", { restaurantId });

    renderHero({
      ...branch,
      settings: { allowedOrderTypes: ["TAKEAWAY"] },
    });

    await expectActiveMode("pickupPanelTitle");
    expect(screen.queryByRole("button", { name: "deliveryPanelTitle" })).toBeNull();
  });
});
