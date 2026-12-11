import type { CheckoutTypePreference } from "@/lib/checkout-type-preference";

export type HomeFulfillmentGateState = {
  selectedMode: CheckoutTypePreference | null;
  shouldPrompt: boolean;
  autoResolveMode: CheckoutTypePreference | null;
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
