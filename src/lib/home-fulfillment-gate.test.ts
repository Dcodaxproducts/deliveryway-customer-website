import { describe, expect, it } from "vitest";

import {
  resolveHomeDialogState,
  resolveHomeFulfillmentGateState,
} from "./home-fulfillment-gate";

describe("resolveHomeFulfillmentGateState", () => {
  it("keeps a true first visit unselected and prompts when both modes exist", () => {
    expect(resolveHomeFulfillmentGateState({ storedMode: null, availableModes: ["delivery", "pickup"] })).toEqual({
      selectedMode: null,
      shouldPrompt: true,
      autoResolveMode: null,
    });
  });

  it.each(["delivery", "pickup"] as const)("auto-resolves a %s-only branch", (mode) => {
    expect(resolveHomeFulfillmentGateState({ storedMode: null, availableModes: [mode] })).toEqual({
      selectedMode: null,
      shouldPrompt: false,
      autoResolveMode: mode,
    });
  });

  it("does not invent Pickup when no mode is supported", () => {
    expect(resolveHomeFulfillmentGateState({ storedMode: null, availableModes: [] })).toEqual({
      selectedMode: null,
      shouldPrompt: false,
      autoResolveMode: null,
    });
  });

  it("does not reopen for a valid returning preference", () => {
    expect(resolveHomeFulfillmentGateState({ storedMode: "delivery", availableModes: ["delivery", "pickup"] })).toEqual({
      selectedMode: "delivery",
      shouldPrompt: false,
      autoResolveMode: null,
    });
  });
});

describe("resolveHomeDialogState", () => {
  it("gives the mandatory first-visit choice priority over availability", () => {
    expect(
      resolveHomeDialogState({
        fulfillmentChoiceRequired: true,
        autoResolvePending: false,
        deliveryCapturePending: false,
        addressEditorOpen: false,
      }),
    ).toBe("fulfillment-choice");
  });

  it("keeps availability queued throughout delivery capture", () => {
    expect(
      resolveHomeDialogState({
        fulfillmentChoiceRequired: true,
        autoResolvePending: false,
        deliveryCapturePending: true,
        addressEditorOpen: false,
      }),
    ).toBe("delivery-capture");
    expect(
      resolveHomeDialogState({
        fulfillmentChoiceRequired: true,
        autoResolvePending: false,
        deliveryCapturePending: true,
        addressEditorOpen: true,
      }),
    ).toBe("delivery-address");
  });

  it("allows availability only after fulfillment is valid", () => {
    expect(
      resolveHomeDialogState({
        fulfillmentChoiceRequired: false,
        autoResolvePending: false,
        deliveryCapturePending: false,
        addressEditorOpen: false,
      }),
    ).toBe("availability");
  });
});
