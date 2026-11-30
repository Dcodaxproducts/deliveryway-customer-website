// @vitest-environment jsdom

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ token: null, user: { id: "guest-1" } }),
}));

vi.mock("@/hooks/useCheckout", () => ({
  useCheckout: () => ({ get: vi.fn() }),
}));

vi.mock("@/components/common/branch-selector/AddressLocationPicker", () => ({
  AddressLocationPicker: ({ locationLabel }: { locationLabel?: string }) => (
    <output data-testid="selected-delivery-location">{locationLabel}</output>
  ),
}));

vi.mock("@/components/forms/AddressModal", () => ({
  AddressModal: () => null,
}));

vi.mock("@/components/pages/Checkout/hooks/use-horizontal-drag-scroll", () => ({
  useHorizontalDragScroll: () => ({
    railRef: { current: null },
    canScrollLeft: false,
    canScrollRight: false,
    updateScrollState: vi.fn(),
    dragScrollHandlers: {},
  }),
}));

import {
  DeliveryAddressSection,
  shouldApplyDeliveryFieldChange,
} from "./DeliveryAddressSection";
import { CustomerDetailsForm } from "./CustomerDetailsForm";
import type { CheckoutAddressValues } from "@/validations/checkout";

const address: CheckoutAddressValues = {
  street: "Petra Hryhorenka Avenue",
  houseNumber: "33/44",
  postalCode: "46000",
  city: "Berlin",
  state: "Berlin",
  country: "Germany",
  area: "",
  lat: "52.52",
  lng: "13.405",
  isDefault: false,
};

describe("checkout autofill isolation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders the homepage address as the selected checkout location", () => {
    render(
      <DeliveryAddressSection
        selectedAddress={null}
        setSelectedAddress={vi.fn()}
        isGuest
        guestDeliveryAddress={address}
        setGuestDeliveryAddress={vi.fn()}
      />,
    );

    expect(screen.getByTestId("selected-delivery-location").textContent).toBe(
      "Petra Hryhorenka Avenue 33/44, 46000 Berlin",
    );
  });

  it("ignores browser-driven delivery changes while customer details are active", () => {
    const setGuestDeliveryAddress = vi.fn();
    render(
      <div>
        <CustomerDetailsForm
          customer={{ name: "", phone: "", email: "" }}
          setCustomer={vi.fn()}
          editable
        />
        <DeliveryAddressSection
          selectedAddress={null}
          setSelectedAddress={vi.fn()}
          isGuest
          guestDeliveryAddress={address}
          setGuestDeliveryAddress={setGuestDeliveryAddress}
        />
      </div>,
    );

    const customerName = document.querySelector<HTMLInputElement>(
      '[name="customer-name"]',
    );
    expect(customerName).not.toBeNull();
    customerName!.focus();
    const deliveryCity = document.querySelector<HTMLInputElement>(
      '[name="delivery-city"]',
    );
    expect(deliveryCity).not.toBeNull();

    fireEvent.change(deliveryCity!, { target: { value: "Islamabad" } });

    expect(setGuestDeliveryAddress).not.toHaveBeenCalled();
    expect(customerName!.getAttribute("autocomplete")).toBe("section-customer name");
    expect(deliveryCity!.getAttribute("autocomplete")).toBe(
      "section-delivery shipping address-level2",
    );
  });

  it("accepts deliberate focused edits but rejects autofill replacement events", () => {
    expect(
      shouldApplyDeliveryFieldChange({ isFocused: true, inputType: "insertText" }),
    ).toBe(true);
    expect(
      shouldApplyDeliveryFieldChange({
        isFocused: true,
        inputType: "insertReplacementText",
      }),
    ).toBe(false);
    expect(
      shouldApplyDeliveryFieldChange({
        isFocused: false,
        inputType: "insertText",
      }),
    ).toBe(false);
  });
});
