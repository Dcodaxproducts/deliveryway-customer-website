// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ResponsiveFulfillmentModeSelector } from "./ResponsiveFulfillmentModeSelector";

afterEach(() => cleanup());

const renderResponsiveSelector = (
  onSelect: (mode: "delivery" | "pickup") => unknown | Promise<unknown>,
) =>
  render(
    <ResponsiveFulfillmentModeSelector
      availableModes={["delivery", "pickup"]}
      selectedMode="pickup"
      label="Choose delivery or pickup"
      deliveryLabel="Delivery"
      pickupLabel="Pickup"
      selectedAnnouncement="Pickup selected"
      onSelect={onSelect}
    />,
  );

describe("ResponsiveFulfillmentModeSelector", () => {
  it("locks an in-flight mode without replacing the canonical selector DOM", async () => {
    let finishSelection: (() => void) | undefined;
    const pendingSelection = new Promise<void>((resolve) => {
      finishSelection = resolve;
    });
    const onSelect = vi.fn(() => pendingSelection);
    renderResponsiveSelector(onSelect);

    const selector = screen.getByTestId("fulfillment-mode-selector");
    const delivery = screen.getByRole("button", {
      name: "Delivery",
    }) as HTMLButtonElement;
    const selectorElement = selector;

    fireEvent.click(delivery);
    fireEvent.click(delivery);

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(delivery.disabled).toBe(true);
    expect(selector.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByTestId("fulfillment-mode-selector")).toBe(
      selectorElement,
    );

    finishSelection?.();
    await waitFor(() => expect(delivery.disabled).toBe(false));
    expect(selector.hasAttribute("aria-busy")).toBe(false);
  });

  it("releases the lock after a failed address check so Delivery can retry", async () => {
    const onSelect = vi
      .fn()
      .mockRejectedValueOnce(new Error("address lookup unavailable"))
      .mockResolvedValueOnce(undefined);
    renderResponsiveSelector(onSelect);

    const delivery = screen.getByRole("button", {
      name: "Delivery",
    }) as HTMLButtonElement;
    fireEvent.click(delivery);
    await waitFor(() => expect(delivery.disabled).toBe(false));

    fireEvent.click(delivery);
    await waitFor(() => expect(onSelect).toHaveBeenCalledTimes(2));
  });
});
