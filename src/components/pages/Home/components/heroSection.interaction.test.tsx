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

const testState = vi.hoisted(() => ({
  auth: {
    user: { id: "guest-1", isGuest: true, role: "GUEST" },
    token: null as string | null,
    loading: false,
    setUser: vi.fn(),
  },
  addresses: [] as Array<Record<string, unknown>>,
  addressDelayMs: 0,
  addressResolution: {
    status: "exact",
    coordinates: { lat: 51.496563, lng: 7.0480415 },
    label: "Katernberger Str. 7-9, 45327 Essen, Deutschland",
    address: {
      street: "Katernberger Straße", houseNumber: "7-9", postalCode: "45327",
      city: "Essen", state: "Nordrhein-Westfalen", country: "Deutschland",
    },
  } as Record<string, unknown>,
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

vi.mock("@/lib/delivery-address-confirmation", () => ({
  resolveExactDeliveryAddress: vi.fn(async () => testState.addressResolution),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuthContext: () => testState.auth,
}));

vi.mock("@/hooks/useBranches", () => ({
  useNearbyBranches: () => ({ branches: [], isFetching: false }),
}));

vi.mock("@/hooks/useCheckout", () => ({
  useCheckout: () => ({ get: vi.fn() }),
}));

vi.mock("@/services/profile", () => ({
  fetchAddresses: async () => {
    if (testState.addressDelayMs > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, testState.addressDelayMs));
    }
    return testState.addresses;
  },
}));

vi.mock("@/components/common/ResilientImage", () => ({
  ResilientImage: () => <div data-testid="hero-image" />,
}));

vi.mock("@/components/forms/AddressModal", () => ({
  AddressModal: ({ open }: { open: boolean }) =>
    open ? <div data-testid="authenticated-address-modal" /> : null,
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
    coordinates,
    onSelectLocation,
  }: {
    coordinates?: { lat: number; lng: number } | null;
    onSelectLocation: (
      coordinates: { lat: number; lng: number },
      label: string,
      details: Record<string, string>,
    ) => void;
  }) => (
    <div>
      <span data-testid="picker-coordinate-identity">
        {coordinates ? `${coordinates.lat},${coordinates.lng}` : "none"}
      </span>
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
    </div>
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

import { resolveExactDeliveryAddress } from "@/lib/delivery-address-confirmation";
import { toast } from "sonner";
import {
  setStoredHomeCheckoutTypePreference,
  setStoredHomeFulfillmentPreference,
} from "@/lib/checkout-type-preference";
import { setStoredSelectedDeliveryAddressId } from "@/lib/delivery-location";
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

const renderHero = (
  selectedBranch: React.ComponentProps<typeof HeroSection>["branch"] = branch,
) =>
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
    testState.auth = {
      user: { id: "guest-1", isGuest: true, role: "GUEST" },
      token: null,
      loading: false,
      setUser: vi.fn(),
    };
    testState.addresses = [];
    testState.addressDelayMs = 0;
    testState.addressResolution = {
      status: "exact",
      coordinates: { lat: 51.496563, lng: 7.0480415 },
      label: "Katernberger Str. 7-9, 45327 Essen, Deutschland",
      address: { ...storedLocation.address },
    };
    vi.clearAllMocks();
    vi.mocked(resolveExactDeliveryAddress).mockReset().mockImplementation(
      async () => testState.addressResolution as never,
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it("stays closed while persistence visibility catches up, then survives remount", async () => {
    setStoredHomeFulfillmentPreference(
      { mode: "pickup" },
      {
        host: window.location.hostname,
        restaurantId,
        branchId: branch.id,
        customerId: "guest",
      },
    );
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

  it.each(["not-found", "ambiguous"] as const)(
    "uses the delivery-area rejection after a manual city edit resolves as %s",
    async (resolutionStatus) => {
    setStoredHomeFulfillmentPreference(
      { mode: "pickup" },
      {
        host: window.location.hostname,
        restaurantId,
        branchId: branch.id,
        customerId: "guest",
      },
    );
    renderHero();

    fireEvent.click(screen.getByRole("button", { name: "deliveryPanelTitle" }));
    const dialog = await screen.findByRole("dialog");
    localStorage.clear();
    fireEvent.click(within(dialog).getByRole("button", { name: "select-map-location" }));
    expect(within(dialog).getByTestId("picker-coordinate-identity").textContent).toContain("51.496563");
    fireEvent.change(within(dialog).getByLabelText("city"), {
      target: { value: "Gelsenkirchen" },
    });
    expect(within(dialog).getByTestId("picker-coordinate-identity").textContent).toBe("none");
    vi.mocked(resolveExactDeliveryAddress).mockResolvedValueOnce({
      status: resolutionStatus,
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "confirmDeliveryAddress" }),
    );

    await waitFor(() =>
      expect(localStorage.getItem("deliveryway:last-user-location")).toBeNull(),
    );
    expect(toast.error).toHaveBeenLastCalledWith("outsideDeliveryArea");
    expect(screen.getByRole("dialog")).toBeTruthy();
    await expectActiveMode("pickupPanelTitle");
  });

  it("keeps infrastructure geocoding failures distinct from delivery rejection", async () => {
    renderHero();

    fireEvent.click(screen.getByRole("button", { name: "deliveryPanelTitle" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "select-map-location" }));
    vi.mocked(resolveExactDeliveryAddress).mockResolvedValueOnce({
      status: "unavailable",
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "confirmDeliveryAddress" }),
    );

    await waitFor(() =>
      expect(toast.error).toHaveBeenLastCalledWith("addressCheckFailed"),
    );
    expect(toast.error).not.toHaveBeenCalledWith("outsideDeliveryArea");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it.each([
    ["radius", { mode: "RADIUS", radiusKm: 1 }],
    [
      "polygon",
      {
        mode: "ZONE",
        zones: [
          {
            polygon: [
              { lat: 52.51, lng: 13.39 },
              { lat: 52.51, lng: 13.42 },
              { lat: 52.54, lng: 13.42 },
              { lat: 52.54, lng: 13.39 },
            ],
          },
        ],
      },
    ],
  ] as const)(
    "rejects an exact address outside the canonical %s delivery area",
    async (_coverageType, deliveryConfig) => {
    setStoredHomeFulfillmentPreference(
      { mode: "pickup" },
      {
        host: window.location.hostname,
        restaurantId,
        branchId: branch.id,
        customerId: "guest",
      },
    );
    renderHero({
      ...branch,
      address: { lat: 52.52, lng: 13.405 },
      settings: {
        allowedOrderTypes: ["DELIVERY", "TAKEAWAY"],
        deliveryConfig,
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "deliveryPanelTitle" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "select-map-location" }));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "confirmDeliveryAddress" }),
    );

    await waitFor(() =>
      expect(localStorage.getItem("deliveryway:last-user-location")).toBeNull(),
    );
    expect(toast.error).toHaveBeenLastCalledWith("outsideDeliveryArea");
    expect(screen.getByRole("dialog")).toBeTruthy();
    await expectActiveMode("pickupPanelTitle");
  });

  it("keeps pickup selected across a remount", async () => {
    localStorage.setItem(
      "deliveryway:last-user-location",
      JSON.stringify(storedLocation),
    );
    setStoredHomeFulfillmentPreference(
      { mode: "pickup" },
      {
        host: window.location.hostname,
        restaurantId,
        branchId: branch.id,
        customerId: "guest",
      },
    );

    const firstMount = renderHero();
    await expectActiveMode("pickupPanelTitle");
    firstMount.unmount();

    renderHero();
    await expectActiveMode("pickupPanelTitle");
  });

  it("downgrades stale delivery silently and prompts only after explicit Delivery", async () => {
    const incompleteLocation = {
      ...storedLocation,
      address: { street: "Katernberger Straße", city: "Essen" },
    };
    setStoredHomeFulfillmentPreference(
      { mode: "delivery", deliveryLocation: incompleteLocation },
      {
        host: window.location.hostname,
        restaurantId,
        branchId: branch.id,
        customerId: "guest",
      },
    );
    localStorage.setItem(
      "deliveryway:last-user-location",
      JSON.stringify(incompleteLocation),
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

  it("waits for authenticated saved-address hydration without reopening the modal", async () => {
    testState.auth = {
      user: { id: "customer-1", isGuest: false, role: "CUSTOMER" },
      token: "token",
      loading: false,
      setUser: vi.fn(),
    };
    testState.addressDelayMs = 40;
    testState.addresses = [{
      id: "address-1",
      street: "Katernberger Straße",
      houseNumber: "7-9",
      postalCode: "45327",
      city: "Essen",
      lat: "51.496563",
      lng: "7.0480415",
    }];
    const scope = { host: window.location.hostname, restaurantId, branchId: branch.id, customerId: "customer-1" };
    setStoredHomeFulfillmentPreference({ mode: "delivery", addressId: "address-1" }, scope);
    setStoredSelectedDeliveryAddressId("customer-1", "address-1", {
      hostname: window.location.hostname,
      restaurantId,
      branchId: branch.id,
    });

    renderHero();
    expect(screen.queryByTestId("authenticated-address-modal")).toBeNull();
    await expectActiveMode("deliveryPanelTitle");
    expect(screen.queryByTestId("authenticated-address-modal")).toBeNull();
  });

  it("recovers a confirmed authenticated preference when the save response omitted its id", async () => {
    testState.auth = {
      user: { id: "customer-1", isGuest: false, role: "CUSTOMER" },
      token: "token",
      loading: false,
      setUser: vi.fn(),
    };
    testState.addresses = [{
      id: "address-1", street: "Katernberger Straße", houseNumber: "7-9",
      city: "Essen", lat: "51.496563", lng: "7.0480415", isDefault: true,
    }];
    setStoredHomeFulfillmentPreference(
      { mode: "delivery" },
      { host: window.location.hostname, restaurantId, branchId: branch.id, customerId: "customer-1" },
    );

    renderHero();
    await expectActiveMode("deliveryPanelTitle");
    expect(screen.queryByTestId("authenticated-address-modal")).toBeNull();
  });

  it("keeps a confirmed guest address across renewable guest session ids", async () => {
    setStoredHomeFulfillmentPreference(
      { mode: "delivery", deliveryLocation: storedLocation },
      { host: window.location.hostname, restaurantId, branchId: branch.id, customerId: "guest" },
    );
    const firstMount = renderHero();
    await expectActiveMode("deliveryPanelTitle");
    firstMount.unmount();

    testState.auth.user = { id: "guest-2", isGuest: true, role: "GUEST" };
    renderHero();
    await expectActiveMode("deliveryPanelTitle");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not reuse a delivery address from another restaurant scope", async () => {
    setStoredHomeFulfillmentPreference(
      { mode: "delivery", deliveryLocation: storedLocation },
      { host: window.location.hostname, restaurantId: "other-restaurant", branchId: branch.id, customerId: "guest" },
    );

    renderHero();
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "pickupPanelTitle" }).className,
      ).not.toContain("bg-primary");
      expect(
        screen.getByRole("button", { name: "deliveryPanelTitle" }).className,
      ).not.toContain("bg-primary");
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not leak an authenticated address into the guest scope after logout", async () => {
    testState.auth = {
      user: { id: "customer-1", isGuest: false, role: "CUSTOMER" },
      token: "token", loading: false, setUser: vi.fn(),
    };
    testState.addresses = [{
      id: "address-1", street: "Katernberger Straße", houseNumber: "7-9",
      city: "Essen", lat: "51.496563", lng: "7.0480415", isDefault: true,
    }];
    setStoredHomeFulfillmentPreference(
      { mode: "delivery", addressId: "address-1" },
      { host: window.location.hostname, restaurantId, branchId: branch.id, customerId: "customer-1" },
    );
    const view = renderHero();
    await expectActiveMode("deliveryPanelTitle");

    testState.auth = {
      user: { id: "guest-2", isGuest: true, role: "GUEST" },
      token: null, loading: false, setUser: vi.fn(),
    };
    view.rerender(<HeroSection restaurantId={restaurantId} branch={branch} />);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "pickupPanelTitle" }).className,
      ).not.toContain("bg-primary"),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
