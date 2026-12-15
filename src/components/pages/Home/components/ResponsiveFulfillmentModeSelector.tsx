"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { FulfillmentModeSelector } from "./FulfillmentModeSelector";
import type { CheckoutTypePreference } from "@/lib/checkout-type-preference";

export const MOBILE_FULFILLMENT_SELECTOR_TARGET = "home-fulfillment-selector-mobile";
export const DESKTOP_FULFILLMENT_SELECTOR_TARGET = "home-fulfillment-selector-desktop";

type ResponsiveFulfillmentModeSelectorProps = {
  availableModes: CheckoutTypePreference[];
  selectedMode: CheckoutTypePreference | null;
  label: string;
  deliveryLabel: string;
  pickupLabel: string;
  selectedAnnouncement: string;
  onSelect: (mode: CheckoutTypePreference) => unknown | Promise<unknown>;
};

type PortalTarget = { element: HTMLElement; isMobile: boolean };

const resolveTarget = (): PortalTarget | null => {
  const isMobile = window.matchMedia("(max-width: 767px)").matches;
  const targetId = isMobile
    ? MOBILE_FULFILLMENT_SELECTOR_TARGET
    : DESKTOP_FULFILLMENT_SELECTOR_TARGET;
  const element = document.getElementById(targetId);
  return element ? { element, isMobile } : null;
};

export function ResponsiveFulfillmentModeSelector({
  availableModes, selectedMode, label, deliveryLabel, pickupLabel,
  selectedAnnouncement, onSelect,
}: ResponsiveFulfillmentModeSelectorProps) {
  const [target, setTarget] = useState<PortalTarget | null>(null);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 767px)");
    const syncTarget = () => setTarget(resolveTarget());
    syncTarget();
    mediaQuery.addEventListener("change", syncTarget);
    return () => mediaQuery.removeEventListener("change", syncTarget);
  }, []);

  useEffect(() => {
    const nextTarget = resolveTarget();
    setTarget((currentTarget) =>
      currentTarget?.element === nextTarget?.element &&
      currentTarget?.isMobile === nextTarget?.isMobile
        ? currentTarget
        : nextTarget,
    );
  });

  if (!target) return null;

  return createPortal(
    <FulfillmentModeSelector
      availableModes={availableModes}
      selectedMode={selectedMode}
      label={label}
      deliveryLabel={deliveryLabel}
      pickupLabel={pickupLabel}
      selectedAnnouncement={selectedAnnouncement}
      onSelect={onSelect}
      showLabel={target.isMobile}
    />,
    target.element,
  );
}
