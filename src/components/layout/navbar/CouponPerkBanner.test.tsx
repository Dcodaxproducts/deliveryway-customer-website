// @vitest-environment jsdom

import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CouponPerkBanner } from "./CouponPerkBanner";

vi.mock("next-intl", () => ({
  useLocale: () => "de",
  useTranslations: () => (key: string) => key,
}));
vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

describe("CouponPerkBanner", () => {
  it("stays hidden without a currently eligible public coupon", () => {
    const { container } = render(
      <CouponPerkBanner coupons={[]} currency="EUR" />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("renders a compact accessible offer with an applicable menu CTA", () => {
    render(
      <CouponPerkBanner
        currency="EUR"
        coupons={[
          {
            id: "coupon-1",
            code: "PUBLIC10",
            title: "10 % Rabatt",
            discountType: "PERCENTAGE",
            discountValue: 10,
            expiresAt: "2026-12-31T23:59:59.000Z",
          },
        ]}
      />,
    );

    expect(screen.getByRole("heading", { name: "10 % Rabatt" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "browse" }).getAttribute("href"),
    ).toBe("/items");
    expect(screen.getAllByRole("button", { name: "copyCode" })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "dismiss" })).toBeTruthy();
  });
});
