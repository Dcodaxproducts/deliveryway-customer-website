import { describe, expect, it } from "vitest";

import { AddressAutocompleteRequestGuard } from "./address-autocomplete-request-guard";

describe("AddressAutocompleteRequestGuard", () => {
  it("rejects stale predictions after a newer query or close", () => {
    const guard = new AddressAutocompleteRequestGuard();
    const oldQuery = guard.beginPredictions();
    const newQuery = guard.beginPredictions();

    expect(guard.isLatestPredictions(oldQuery)).toBe(false);
    expect(guard.isLatestPredictions(newQuery)).toBe(true);

    guard.invalidatePredictions();
    expect(guard.isLatestPredictions(newQuery)).toBe(false);
  });

  it("rejects delayed details after a newer selection or manual edit", () => {
    const guard = new AddressAutocompleteRequestGuard();
    const firstSelection = guard.beginDetails();
    const newerSelection = guard.beginDetails();

    expect(guard.isLatestDetails(firstSelection)).toBe(false);
    expect(guard.isLatestDetails(newerSelection)).toBe(true);

    guard.recordManualEdit();
    expect(guard.isLatestDetails(newerSelection)).toBe(false);
  });

  it("invalidates prediction and detail callbacks on teardown", () => {
    const guard = new AddressAutocompleteRequestGuard();
    const predictions = guard.beginPredictions();
    const details = guard.beginDetails();

    guard.invalidateAll();

    expect(guard.isLatestPredictions(predictions)).toBe(false);
    expect(guard.isLatestDetails(details)).toBe(false);
  });
  it("rejects detail callbacks after the request scope changes", () => {
    const guard = new AddressAutocompleteRequestGuard();
    guard.setScope("branch-a");
    const branchA = guard.beginDetails();

    guard.setScope("branch-b");

    expect(guard.isLatestDetails(branchA)).toBe(false);
  });

});
