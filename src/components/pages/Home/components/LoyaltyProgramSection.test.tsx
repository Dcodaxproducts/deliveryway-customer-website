// @vitest-environment jsdom

import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getHome } from "@/services/home";

import {
  estimateLoyaltyPoints,
  LoyaltyProgramSection,
  LoyaltyRegistrationPrompt,
} from "./LoyaltyProgramSection";

const loyaltyQueryMock = vi.hoisted(() => vi.fn());
const isCustomerAccountUserMock = vi.hoisted(() => vi.fn(() => true));
const getRequestMock = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "customer-1" }, token: "token" }),
}));
vi.mock("@/hooks/useLoyalty", () => ({
  useCustomerLoyaltyQuery: loyaltyQueryMock,
}));
vi.mock("@/services/http", () => ({
  getRequest: getRequestMock,
}));
vi.mock("@/lib/auth", () => ({
  isCustomerAccountUser: isCustomerAccountUserMock,
}));
vi.mock("next-intl", () => ({
  useTranslations:
    () => (key: string, values?: Record<string, number>) =>
      key === "guestEstimate"
        ? key + ":" + String(values?.points ?? 0)
        : key,
}));
vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    className,
  }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={String(href)} className={className}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  cleanup();
  loyaltyQueryMock.mockReset();
  isCustomerAccountUserMock.mockReset();
  isCustomerAccountUserMock.mockReturnValue(true);
  getRequestMock.mockReset();
});

describe("LoyaltyProgramSection", () => {
  it("offers registration only when a configured earn rate is active", () => {
    render(
      <LoyaltyRegistrationPrompt
        program={{
          isActive: true,
          pointsPerCurrencyUnit: 0.25,
          currencyAmountPerPoint: 1,
          minimumRedeemPoints: 20,
        }}
        currency="EUR"
        eligibleAmount={99.99}
      />,
    );

    expect(screen.getByRole("heading", { name: "guestTitle" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "register" }).getAttribute("href"),
    ).toBe("/auth/signup");
    expect(
      screen.getByRole("link", { name: "signIn" }).getAttribute("href"),
    ).toBe("/auth/login");
    expect(screen.getByText("guestEstimate:24")).toBeTruthy();
  });

  it("passes the current cart amount to the guest loyalty prompt", () => {
    isCustomerAccountUserMock.mockReturnValue(false);

    render(
      <LoyaltyProgramSection
        program={{
          isActive: true,
          pointsPerCurrencyUnit: 0.1,
          currencyAmountPerPoint: 0.5,
          minimumRedeemPoints: 50,
        }}
        currency="EUR"
        eligibleAmount={100}
      />,
    );

    expect(screen.getByText("guestEstimate:10")).toBeTruthy();
  });

  it("renders the loyalty program returned by the homepage API", async () => {
    isCustomerAccountUserMock.mockReturnValue(false);
    getRequestMock.mockResolvedValue({
      data: {
        config: { currency: "EUR" },
        loyaltyProgram: {
          isActive: true,
          pointsPerCurrencyUnit: 0.1,
          currencyAmountPerPoint: 0.5,
          minimumRedeemPoints: 50,
          pointsExpiryDays: 90,
        },
      },
    });

    const home = await getHome("restaurant-1", "branch-1");
    render(
      <LoyaltyProgramSection
        program={home.data.loyaltyProgram}
        currency={home.data.config?.currency}
        eligibleAmount={100}
      />,
    );

    expect(screen.getByRole("heading", { name: "guestTitle" })).toBeTruthy();
    expect(screen.getByText("guestEstimate:10")).toBeTruthy();
  });

  it("keeps the compact checkout loyalty prompt behavior", async () => {
    getRequestMock.mockResolvedValue({
      data: {
        loyaltyProgram: {
          isActive: true,
          pointsPerCurrencyUnit: 0.1,
          currencyAmountPerPoint: 0.5,
          minimumRedeemPoints: 50,
        },
      },
    });

    const home = await getHome("restaurant-1", "branch-1");
    render(
      <LoyaltyRegistrationPrompt
        compact
        program={home.data.loyaltyProgram}
        currency="EUR"
        eligibleAmount={53.8}
      />,
    );

    expect(
      document.getElementById("checkout-loyalty-title")?.textContent,
    ).toBe("guestTitle");
    expect(screen.getByText("guestEstimate:5")).toBeTruthy();
  });

  it("uses the backend floor rounding rule and never returns negative points", () => {
    expect(estimateLoyaltyPoints(99.99, 0.25)).toBe(24);
    expect(estimateLoyaltyPoints(-10, 2)).toBe(0);
  });

  it("does not promote points when loyalty is disabled", () => {
    const { container } = render(
      <LoyaltyRegistrationPrompt
        program={{
          isActive: false,
          pointsPerCurrencyUnit: 1,
          currencyAmountPerPoint: 1,
          minimumRedeemPoints: 20,
        }}
        eligibleAmount={50}
      />,
    );

    expect(container.innerHTML).toBe("");
  });

  it("announces a bounded loading state", () => {
    loyaltyQueryMock.mockReturnValue({ isLoading: true });
    render(<LoyaltyProgramSection />);

    expect(screen.getByLabelText("title").getAttribute("aria-busy")).toBe(
      "true",
    );
  });

  it("renders an accessible responsive loyalty summary from the existing contract", () => {
    loyaltyQueryMock.mockReturnValue({
      isLoading: false,
      data: {
        loyalty: { availablePoints: 120, earnedPoints: 250 },
      },
    });
    render(<LoyaltyProgramSection />);

    expect(screen.getByRole("heading", { name: "title" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "viewProgram" }).getAttribute("href"),
    ).toBe("/profile");
    expect(
      screen.getByRole("link", { name: "useAtCheckout" }).getAttribute("href"),
    ).toBe("/checkout");
    expect(
      screen.getByText("120").parentElement?.parentElement?.className,
    ).toContain("grid-cols-2");
    expect(
      screen.getByRole("link", { name: "viewProgram" }).className,
    ).toContain("min-h-11");
  });
});
