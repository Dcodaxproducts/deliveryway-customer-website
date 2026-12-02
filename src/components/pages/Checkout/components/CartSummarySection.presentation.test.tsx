// @vitest-environment jsdom

import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => {
    const messages: Record<string, string> = {
      cartSummary: "Cart Summary",
      dealIncludes: "Deal includes",
      chargedTotalIncludingExtras: "Charged total (including paid extras)",
      addons: "Add-ons",
      billDetails: "Bill details",
      itemTotal: "Item Total",
      deliveryPricingApplied: "Delivery pricing is applied",
      deliveryFee: "Delivery Fee",
      total: "Total",
      placeOrder: "Place Order",
      clearCart: "Clear Cart",
      addMoreItems: "Add More Items",
    };
    return messages[key] ?? key;
  },
}));

import { CartSummarySection, type CartItem } from "./CartSummarySection";

afterEach(cleanup);

describe("deal cart presentation", () => {
  it("shows one package row, nested components without pseudo-prices, and one charged line total", () => {
    const deal: CartItem = {
      id: "deal-row-1",
      type: "DEAL",
      name: "Komplett Angebot Pizza",
      price: 24.9,
      unitPrice: 24.9,
      unitPriceWithModifiers: 35.4,
      modifiersTotal: 10.5,
      lineTotal: 35.4,
      quantity: 1,
      dealId: "deal-1",
      deal: { id: "deal-1", code: "DEAL-81DEA723", fixedPrice: 24.9 },
      includedItems: [
        {
          id: "bun",
          name: "20. Pizza Bun",
          quantity: 1,
          selectedModifiers: [
            { id: "cheese", name: "Käserand", quantity: 2, total: 6 },
            { id: "cream", name: "Sweet-Chili", quantity: 1, total: 1.5 },
          ],
        },
      ],
    };

    render(
      <CartSummarySection
        cartItems={[deal]}
        quote={{ subtotal: 35.4, totalAmount: 35.4, payableAmount: 35.4 }}
        updateQuantity={vi.fn()}
        deleteItem={vi.fn()}
        clearCart={vi.fn()}
        checkoutType="delivery"
        onPlaceOrder={vi.fn()}
        currency="EUR"
      />,
    );

    const packageTitle = screen.getByRole("heading", {
      name: "Komplett Angebot Pizza",
    });
    const packageRow = packageTitle.closest(".group");
    expect(packageRow).not.toBeNull();
    const row = within(packageRow as HTMLElement);

    expect(row.getAllByText("Komplett Angebot Pizza")).toHaveLength(1);
    expect(row.getByText("Deal includes")).toBeTruthy();
    expect(row.getByText("20. Pizza Bun")).toBeTruthy();
    expect(row.getByText("Käserand × 2")).toBeTruthy();
    expect(row.getByText("Sweet-Chili")).toBeTruthy();
    expect(row.getByText("Charged total (including paid extras)")).toBeTruthy();
    expect(row.queryByText(/6[,.]00/)).toBeNull();
    expect(row.queryByText(/1[,.]50/)).toBeNull();
    expect(row.getAllByText(/35[,.]40/)).toHaveLength(1);
  });
});
