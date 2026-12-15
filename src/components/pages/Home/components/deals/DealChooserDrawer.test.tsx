// @vitest-environment jsdom

import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CustomerDeal } from "@/types/customer-deals";

const mutate = vi.fn();
const item = {
  id: "pizza",
  name: "Pizza Margherita",
  category: {
    id: "pizza-category",
    name: "Pizza",
    categoryModifierGroups: [
      {
        id: "required-toppings",
        name: "Required toppings",
        isRequired: true,
        maxSelect: 1,
        modifiers: [{ id: "cheese", name: "Cheese", priceDelta: 1.5 }],
      },
      {
        id: "optional-toppings",
        name: "Optional toppings",
        selectionType: "MULTIPLE",
        minSelect: 0,
        maxSelect: 2,
        modifiers: [{ id: "onion", name: "Onion", priceDelta: 0.5 }],
      },
    ],
  },
};

const deal: CustomerDeal = {
  id: "deal-1",
  title: "Pizza deal",
  dealSelectionMode: "FLEXIBLE_ITEMS",
  dealRequiredQuantity: 1,
  discountValue: 10,
  scopeMenuItems: [item],
  scopeCategories: [],
};

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));
vi.mock("next/image", () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement>) =>
    React.createElement("img", props),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/hooks/useDealEligibleItems", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useDealEligibleItems")>();
  return {
    ...actual,
    useDealEligibleItems: () => ({ items: [item], isLoading: false, error: null }),
  };
});
vi.mock("@/hooks/useCart", () => ({
  useAddDealToCart: () => ({ mutate, isPending: false }),
}));

import { DealChooserDrawer } from "./DealChooserDrawer";

describe("DealChooserDrawer modifier interactions", () => {
  beforeEach(() => mutate.mockReset());

  it("retains required and optional selections, updates total, and submits them", () => {
    render(
      <DealChooserDrawer
        deal={deal}
        open
        onOpenChange={vi.fn()}
        branchId="branch-1"
        currency="EUR"
      />,
    );

    const itemName = screen.getByText("Pizza Margherita");
    const itemCard = itemName.closest("div.overflow-hidden");
    expect(itemCard).not.toBeNull();
    fireEvent.click(within(itemCard as HTMLElement).getByRole("checkbox"));

    const requiredGroup = screen
      .getByText("Required toppings")
      .closest("div.rounded-2xl");
    const optionalGroup = screen
      .getByText("Optional toppings")
      .closest("div.rounded-2xl");
    expect(requiredGroup).not.toBeNull();
    expect(optionalGroup).not.toBeNull();
    fireEvent.click(within(requiredGroup as HTMLElement).getByRole("checkbox"));
    fireEvent.click(within(optionalGroup as HTMLElement).getByRole("checkbox"));

    expect(screen.getByText("€12.00")).toBeTruthy();
    const submit = screen.getByRole("button", { name: "addSelectedItems" });
    expect((submit as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(submit);

    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        cartItemPayloads: [
          expect.objectContaining({
            branchId: "branch-1",
            menuItemId: "pizza",
            dealId: "deal-1",
            modifierSelections: [
              {
                modifierGroupId: "required-toppings",
                modifiers: [{ modifierId: "cheese", quantity: 1 }],
              },
              {
                modifierGroupId: "optional-toppings",
                modifiers: [{ modifierId: "onion", quantity: 1 }],
              },
            ],
          }),
        ],
      }),
      expect.any(Object),
    );
  });
});
