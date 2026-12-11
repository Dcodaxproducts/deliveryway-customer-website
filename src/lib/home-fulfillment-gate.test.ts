import { describe, expect, it } from "vitest";

import { resolveHomeFulfillmentGateState } from "./home-fulfillment-gate";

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
