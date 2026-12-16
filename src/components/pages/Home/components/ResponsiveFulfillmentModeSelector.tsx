"use client";

import { useCallback, useRef, useState } from "react";

import { FulfillmentModeSelector } from "./FulfillmentModeSelector";
import type { CheckoutTypePreference } from "@/lib/checkout-type-preference";

type ResponsiveFulfillmentModeSelectorProps = {
  availableModes: CheckoutTypePreference[];
  selectedMode: CheckoutTypePreference | null;
  label: string;
  deliveryLabel: string;
  pickupLabel: string;
  selectedAnnouncement: string;
  onSelect: (mode: CheckoutTypePreference) => unknown | Promise<unknown>;
};

export function ResponsiveFulfillmentModeSelector({
  availableModes,
  selectedMode,
  label,
  deliveryLabel,
  pickupLabel,
  selectedAnnouncement,
  onSelect,
}: ResponsiveFulfillmentModeSelectorProps) {
  const pendingModeRef = useRef<CheckoutTypePreference | null>(null);
  const [pendingMode, setPendingMode] =
    useState<CheckoutTypePreference | null>(null);
  const handleSelect = useCallback(
    async (mode: CheckoutTypePreference) => {
      if (pendingModeRef.current) return;

      pendingModeRef.current = mode;
      setPendingMode(mode);
      try {
        await onSelect(mode);
      } catch {
        // Keep the current selection and release the lock so the user can retry.
      } finally {
        pendingModeRef.current = null;
        setPendingMode(null);
      }
    },
    [onSelect],
  );

  return (
    <FulfillmentModeSelector
      availableModes={availableModes}
      selectedMode={selectedMode}
      label={label}
      deliveryLabel={deliveryLabel}
      pickupLabel={pickupLabel}
      selectedAnnouncement={selectedAnnouncement}
      onSelect={handleSelect}
      disabledMode={pendingMode}
      responsiveLabel
    />
  );
}
