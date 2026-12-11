// @vitest-environment jsdom

import React from "react";
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const fetchMenuItemDetailsByIds = vi.fn();
vi.mock("@/services/items", () => ({ fetchMenuItemDetailsByIds }));

import { useDealScopedItemsDetails } from "./useDealScopedItemsDetails";

describe("useDealScopedItemsDetails", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("reuses the bounded canonical deals payload without item-detail requests", () => {
    const items = [
      { id: "pizza-id", name: "Pizza", variations: [{ id: "large" }] },
      { id: "drink-id", name: "Drink" },
    ];
    const { result } = renderHook(() =>
      useDealScopedItemsDetails({
        itemIds: ["pizza-id", "pizza-id", "drink-id"],
        items,
        restaurantId: "restaurant-1",
        branchId: "branch-1",
        enabled: true,
      }),
    );

    expect(fetchMenuItemDetailsByIds).not.toHaveBeenCalled();
    expect(Object.keys(result.current.detailsById)).toEqual([
      "pizza-id",
      "drink-id",
    ]);
    expect(result.current.detailsById["pizza-id"].variations).toEqual([
      { id: "large" },
    ]);
  });
});
