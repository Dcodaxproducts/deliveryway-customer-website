// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const testState = vi.hoisted(() => ({
  addressResolution: {
    status: "exact",
    coordinates: { lat: 51.496563, lng: 7.0480415 },
    label: "Katernberger Str. 7-9, 45327 Essen, Deutschland",
    address: {
      street: "Katernberger Straße", houseNumber: "7-9", postalCode: "45327", city: "Essen",
    },
  } as Record<string, unknown>,
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));
vi.mock("@/lib/delivery-address-confirmation", () => ({
  resolveExactDeliveryAddress: vi.fn(async () => testState.addressResolution),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/components/common/ResilientImage", () => ({
  ResilientImage: () => <div />,
}));
vi.mock("@/components/common/BrandLogo", () => ({
  BrandLogo: () => <div />,
}));
vi.mock("@/components/pages/Home/components/PromotionalItemsSection", () => ({
  PromotionalItemsSection: () => null,
}));
vi.mock("@/components/pages/Home/components/CustomerDealsSection", () => ({
  CustomerDealsSection: () => null,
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
          },
        )
      }
    >
      select-map-location
    </button>
  ),
}));

import { DEFAULT_BRANDING } from "@/config/default-branding";
import { resolveExactDeliveryAddress } from "@/lib/delivery-address-confirmation";
import { toast } from "sonner";
import type { CheckoutTypePreference } from "@/lib/checkout-type-preference";
import type { StoredDeliveryLocation } from "@/lib/delivery-location";
import { MobileHomeExperience } from "./MobileHomeExperience";

type CheckoutTypeChange = (
  mode: CheckoutTypePreference,
  deliveryLocation?: StoredDeliveryLocation,
) => boolean | void;

const renderMobileHome = (onCheckoutTypeChange: CheckoutTypeChange) =>
  render(
    <MobileHomeExperience
      restaurantName="American Corner"
      tagline=""
      branding={DEFAULT_BRANDING}
      branch={{ name: "American Corner" }}
      categories={[]}
      categoriesLoading={false}
      promotionalItems={[]}
      promotionalItemsLoading={false}
      deals={[]}
      checkoutType="pickup"
      availableCheckoutTypes={["delivery", "pickup"]}
      onCheckoutTypeChange={onCheckoutTypeChange}
    />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  testState.addressResolution = {
    status: "exact",
    coordinates: { lat: 51.496563, lng: 7.0480415 },
    label: "Katernberger Str. 7-9, 45327 Essen, Deutschland",
    address: {
      street: "Katernberger Straße", houseNumber: "7-9", postalCode: "45327", city: "Essen",
    },
  };
  vi.mocked(resolveExactDeliveryAddress).mockImplementation(
    async () => testState.addressResolution as never,
  );
});

afterEach(() => cleanup());

describe("MobileHomeExperience fulfillment selection", () => {
  it("captures a guest address before selecting and persisting delivery", async () => {
    const onCheckoutTypeChange = vi.fn(
      (
        _mode: CheckoutTypePreference,
        deliveryLocation?: StoredDeliveryLocation,
      ) => Boolean(deliveryLocation),
    );
    renderMobileHome(onCheckoutTypeChange);

    fireEvent.click(screen.getByRole("button", { name: "deliveryPanelTitle" }));

    expect(
      screen
        .getByRole("button", { name: "pickupPanelTitle" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("selectDeliveryLocationFirst")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "select-map-location" }));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "confirmDeliveryAddress" }),
    );

    await vi.waitFor(() =>
      expect(onCheckoutTypeChange).toHaveBeenLastCalledWith(
      "delivery",
      expect.objectContaining({
        lat: 51.496563,
        lng: 7.0480415,
        address: expect.objectContaining({
          street: "Katernberger Straße",
          houseNumber: "7-9",
          city: "Essen",
        }),
      }),
    ));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen
        .getByRole("button", { name: "deliveryPanelTitle" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it.each(["not-found", "ambiguous"] as const)(
    "uses the delivery-area rejection when geocoding returns %s",
    async (resolutionStatus) => {
      testState.addressResolution = { status: resolutionStatus };
      const onCheckoutTypeChange = vi.fn(() => false);
      renderMobileHome(onCheckoutTypeChange);

      fireEvent.click(screen.getByRole("button", { name: "deliveryPanelTitle" }));
      const dialog = await screen.findByRole("dialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "select-map-location" }));
      fireEvent.click(
        within(dialog).getByRole("button", { name: "confirmDeliveryAddress" }),
      );

      await vi.waitFor(() =>
        expect(toast.error).toHaveBeenLastCalledWith("outsideDeliveryArea"),
      );
      expect(onCheckoutTypeChange).toHaveBeenCalledTimes(1);
      expect(onCheckoutTypeChange).toHaveBeenCalledWith("delivery");
      expect(screen.getByRole("dialog")).toBeTruthy();
    },
  );

  it("keeps infrastructure geocoding failures distinct", async () => {
    testState.addressResolution = { status: "unavailable" };
    const onCheckoutTypeChange = vi.fn(() => false);
    renderMobileHome(onCheckoutTypeChange);

    fireEvent.click(screen.getByRole("button", { name: "deliveryPanelTitle" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "select-map-location" }));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "confirmDeliveryAddress" }),
    );

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenLastCalledWith("addressCheckFailed"),
    );
    expect(toast.error).not.toHaveBeenCalledWith("outsideDeliveryArea");
    expect(onCheckoutTypeChange).toHaveBeenCalledTimes(1);
    expect(onCheckoutTypeChange).toHaveBeenCalledWith("delivery");
  });

  it("uses the delivery-area rejection when canonical coverage rejects coordinates", async () => {
    const onCheckoutTypeChange = vi.fn(() => false);
    renderMobileHome(onCheckoutTypeChange);

    fireEvent.click(screen.getByRole("button", { name: "deliveryPanelTitle" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "select-map-location" }));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "confirmDeliveryAddress" }),
    );

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenLastCalledWith("outsideDeliveryArea"),
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
