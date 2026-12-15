// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FulfillmentModeSelector } from "./FulfillmentModeSelector";

afterEach(() => cleanup());

const renderSelector = (
  selectedMode: "delivery" | "pickup" = "pickup",
  onSelect = vi.fn(),
) =>
  render(
    <FulfillmentModeSelector
      availableModes={["delivery", "pickup"]}
      selectedMode={selectedMode}
      label="Choose delivery or pickup"
      deliveryLabel="Delivery"
      pickupLabel="Pickup"
      selectedAnnouncement={
        selectedMode === "delivery" ? "Delivery selected" : "Pickup selected"
      }
      onSelect={onSelect}
      showLabel
    />,
  );

describe("FulfillmentModeSelector", () => {
  it("exposes a labelled, strongly selected fulfillment control", () => {
    renderSelector();

    expect(screen.getByText("Choose delivery or pickup")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Pickup" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen.getByRole("button", { name: "Delivery" }).getAttribute("aria-pressed"),
    ).toBe("false");
    expect(screen.getByText("Pickup selected").getAttribute("aria-live")).toBe(
      "polite",
    );
  });

  it("changes mode once and ignores re-selecting the active mode", () => {
    const onSelect = vi.fn();
    renderSelector("pickup", onSelect);

    fireEvent.click(screen.getByRole("button", { name: "Pickup" }));
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Delivery" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("delivery");
  });

  it("supports long labels without adding a second control tree", () => {
    const { container } = render(
      <FulfillmentModeSelector
        availableModes={["delivery", "pickup"]}
        selectedMode="delivery"
        label="Lieferung oder Abholung wählen"
        deliveryLabel="Lieferung an meine vollständige Adresse"
        pickupLabel="Abholung in der ausgewählten Filiale"
        selectedAnnouncement="Lieferung ausgewählt"
        onSelect={vi.fn()}
      />,
    );

    expect(container.querySelectorAll("button")).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: /Lieferung an/ }).className,
    ).toContain("min-w-0");
  });
});
