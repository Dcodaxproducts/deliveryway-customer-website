"use client";

import { Check, ShoppingBag, Truck } from "lucide-react";

import type { CheckoutTypePreference } from "@/lib/checkout-type-preference";

type FulfillmentModeSelectorProps = {
  availableModes: CheckoutTypePreference[];
  selectedMode: CheckoutTypePreference | null;
  label: string;
  deliveryLabel: string;
  pickupLabel: string;
  selectedAnnouncement: string;
  onSelect: (mode: CheckoutTypePreference) => unknown | Promise<unknown>;
  disabledMode?: CheckoutTypePreference | null;
  showLabel?: boolean;
  responsiveLabel?: boolean;
};

export function FulfillmentModeSelector({
  availableModes,
  selectedMode,
  label,
  deliveryLabel,
  pickupLabel,
  selectedAnnouncement,
  onSelect,
  disabledMode = null,
  showLabel = false,
  responsiveLabel = false,
}: FulfillmentModeSelectorProps) {
  if (availableModes.length === 0) return null;

  return (
    <fieldset
      className="min-w-0"
      data-testid="fulfillment-mode-selector"
      aria-busy={disabledMode ? true : undefined}
    >
      <legend
        className={
          showLabel || responsiveLabel
            ? `mb-2 block text-xs font-extrabold uppercase tracking-[0.12em] text-gray-700 ${
                responsiveLabel ? "md:sr-only" : ""
              }`
            : "sr-only"
        }
      >
        {label}
      </legend>
      <div
        className="grid gap-1.5 rounded-2xl bg-black/[0.055] p-1.5"
        style={{
          gridTemplateColumns: `repeat(${availableModes.length}, minmax(0, 1fr))`,
        }}
      >
        {availableModes.map((mode) => {
          const isSelected = selectedMode === mode;
          const isDisabled = disabledMode === mode;
          const Icon = mode === "delivery" ? Truck : ShoppingBag;
          const modeLabel = mode === "delivery" ? deliveryLabel : pickupLabel;

          return (
            <button
              key={mode}
              type="button"
              aria-pressed={isSelected}
              disabled={isDisabled}
              onClick={() => {
                if (!isSelected) void onSelect(mode);
              }}
              className={`relative flex min-h-[48px] min-w-0 items-center justify-center gap-2 rounded-xl px-2.5 py-2 text-sm font-extrabold leading-tight transition-[background-color,color,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-65 motion-reduce:transition-none ${
                isSelected
                  ? "bg-primary text-white shadow-[0_5px_16px_rgba(177,26,29,0.28)]"
                  : "bg-white text-gray-800 shadow-sm hover:bg-gray-50"
              }`}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words text-center">
                {modeLabel}
              </span>
              {isSelected ? (
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : null}
            </button>
          );
        })}
      </div>
      {selectedAnnouncement ? (
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {selectedAnnouncement}
        </p>
      ) : null}
    </fieldset>
  );
}
