import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CustomerDeal } from "@/types/customer-deals";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("next/image", () => ({
  default: ({ fill: _fill, unoptimized: _unoptimized, ...props }: React.ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean; unoptimized?: boolean }) =>
    React.createElement("img", props),
}));

vi.mock("sonner", () => ({
  toast: { warning: vi.fn() },
}));

vi.mock("@/components/pages/Home/components/deals/DealChooserDrawer", () => ({
  DealChooserDrawer: () => null,
}));

vi.mock("@/hooks/useDealScopedItemsDetails", () => ({
  useDealScopedItemsDetails: () => ({
    detailsById: {},
    isError: false,
    isLoading: false,
  }),
}));

import { CustomerDealsSection } from "./CustomerDealsSection";

const makeDeal = (index: number): CustomerDeal => ({
  id: `deal-${index}`,
  title: `Distinct deal ${index}`,
  discountValue: 10 + index,
  dealSelectionMode: "FIXED_ITEMS",
  dealRequiredQuantity: null,
  startsAt: null,
  expiresAt: null,
  scopeMenuItems: [
    {
      id: `item-${index}`,
      name: `Item ${index}`,
      basePrice: 20 + index,
    },
  ],
  scopeCategories: [],
});

describe("CustomerDealsSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders every active deal when more than six distinct deals are available", () => {
    const deals = Array.from({ length: 8 }, (_, index) => makeDeal(index + 1));
    const html = renderToStaticMarkup(
      <CustomerDealsSection deals={deals} currency="EUR" />,
    );

    expect((html.match(/<article/g) ?? [])).toHaveLength(8);
    for (const deal of deals) {
      expect(html).toContain(deal.title);
    }
    expect(new Set(deals.map((deal) => deal.id))).toHaveLength(8);
    expect(html).toContain('data-deals-layout="desktop-carousel"');
    expect(html).not.toContain('data-storefront-rail="cards"');
  });

  it("renders a single desktop deal card instead of a heading-only section", () => {
    const deal = makeDeal(1);
    const html = renderToStaticMarkup(
      <CustomerDealsSection deals={[deal]} currency="EUR" />,
    );

    expect(html).toContain(">available</h3>");
    expect(html).toContain(deal.title);
    expect((html.match(/<article/g) ?? [])).toHaveLength(1);
    expect(html).toContain('data-slot="carousel-item"');
    expect(html).toContain("min-w-0");
    expect(html).toContain("sm:basis-[390px]");
    expect(html).not.toContain("md:basis-[48%]");
  });

  it("excludes inactive status records while retaining current active deals", () => {
    const active = { ...makeDeal(1), status: "ACTIVE", isActive: true };
    const disabled = { ...makeDeal(2), status: "DISABLED" };
    const inactive = { ...makeDeal(3), isActive: false };
    const notCurrent = { ...makeDeal(4), isCurrentlyActive: false };
    const html = renderToStaticMarkup(
      <CustomerDealsSection
        deals={[active, disabled, inactive, notCurrent]}
        currency="EUR"
      />,
    );

    expect(html).toContain(active.title);
    expect(html).not.toContain(disabled.title);
    expect(html).not.toContain(inactive.title);
    expect(html).not.toContain(notCurrent.title);
  });

  it("renders the same complete distinct set in the compact mobile layout", () => {
    const deals = Array.from({ length: 7 }, (_, index) => makeDeal(index + 1));
    const html = renderToStaticMarkup(
      <CustomerDealsSection deals={deals} currency="EUR" compact />,
    );

    expect((html.match(/<article/g) ?? [])).toHaveLength(7);
    expect(html.match(/data-testid="available-deals-grid"/g)).toHaveLength(1);
    expect(html).toContain('data-storefront-rail="cards"');
    expect(html).not.toContain('data-deals-layout="desktop-carousel"');
    for (const deal of deals) {
      expect(html).toContain(deal.title);
    }
  });

  it("does not leave an orphan heading when no active deal exists", () => {
    const html = renderToStaticMarkup(
      <CustomerDealsSection
        deals={[{ ...makeDeal(1), isActive: false }]}
        currency="EUR"
      />,
    );

    expect(html).toBe("");
  });

  it("renders the bounded error state without an available-deals heading", () => {
    const html = renderToStaticMarkup(
      <CustomerDealsSection deals={[]} isError currency="EUR" />,
    );

    expect(html).toContain(">loadError</div>");
    expect(html).not.toContain(">available</h3>");
    expect(html).not.toContain("<article");
  });
});
