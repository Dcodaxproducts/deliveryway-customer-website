import type { CheckoutTypePreference } from "@/lib/checkout-type-preference";

export type HomeFulfillmentGateState = {
  selectedMode: CheckoutTypePreference | null;
  shouldPrompt: boolean;
  autoResolveMode: CheckoutTypePreference | null;
};

export type HomeDialogState =
  | "fulfillment-choice"
  | "delivery-capture"
  | "delivery-address"
  | "auto-resolving"
  | "availability";

export const resolveHomeDialogState = ({
  fulfillmentChoiceRequired,
  autoResolvePending,
  deliveryCapturePending,
  addressEditorOpen,
}: {
  fulfillmentChoiceRequired: boolean;
  autoResolvePending: boolean;
  deliveryCapturePending: boolean;
  addressEditorOpen: boolean;
}): HomeDialogState => {
  if (addressEditorOpen) return "delivery-address";
  if (deliveryCapturePending) return "delivery-capture";
  if (fulfillmentChoiceRequired) return "fulfillment-choice";
  if (autoResolvePending) return "auto-resolving";

  return "availability";
};

export const resolveHomeFulfillmentGateState = ({
  storedMode,
  availableModes,
}: {
  storedMode: CheckoutTypePreference | null;
  availableModes: CheckoutTypePreference[];
}): HomeFulfillmentGateState => {
  const selectedMode =
    storedMode && availableModes.includes(storedMode) ? storedMode : null;

  return {
    selectedMode,
    shouldPrompt: selectedMode === null && availableModes.length > 1,
    autoResolveMode:
      selectedMode === null && availableModes.length === 1
        ? availableModes[0]
        : null,
  };
};
