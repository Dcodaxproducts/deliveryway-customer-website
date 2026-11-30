import { describe, expect, it } from "vitest";

import { shouldFetchAddressPredictions } from "./AddressLocationPicker";

describe("address prediction visibility", () => {
  it("does not reopen suggestions when checkout hydrates a selected address", () => {
    expect(
      shouldFetchAddressPredictions({
        isPredictionPanelOpen: false,
        isReady: true,
        hasGoogleMaps: true,
        query: "Petra Hryhorenka Avenue 33/44, 46000 Berlin",
      }),
    ).toBe(false);
  });

  it("fetches suggestions after the customer explicitly opens search", () => {
    expect(
      shouldFetchAddressPredictions({
        isPredictionPanelOpen: true,
        isReady: true,
        hasGoogleMaps: true,
        query: "Alexanderplatz Berlin",
      }),
    ).toBe(true);
  });
});
