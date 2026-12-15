"use client";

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
  return (
    <FulfillmentModeSelector
      availableModes={availableModes}
      selectedMode={selectedMode}
      label={label}
      deliveryLabel={deliveryLabel}
      pickupLabel={pickupLabel}
      selectedAnnouncement={selectedAnnouncement}
      onSelect={onSelect}
      responsiveLabel
    />
  );
}
