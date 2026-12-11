"use client";

import { useMemo } from "react";

import type { CustomerDealMenuItem } from "@/types/customer-deals";

export const useDealScopedItemsDetails = ({
  itemIds,
  items = [],
  enabled,
}: {
  itemIds: string[];
  items?: CustomerDealMenuItem[];
  restaurantId?: string | number | null;
  branchId?: string | number | null;
  enabled: boolean;
}) => {
  const uniqueItemIds = useMemo(
    () => Array.from(new Set(itemIds.map((id) => id.trim()).filter(Boolean))),
    [itemIds],
  );
  const itemIdsKey = uniqueItemIds.join(":");
  const detailsById = useMemo(() => {
    if (!enabled) return {};
    const requestedIds = new Set(uniqueItemIds);

    return Object.fromEntries(
      items
        .map((item) => [item.id.trim(), item] as const)
        .filter(([id]) => id && requestedIds.has(id)),
    );
  }, [enabled, items, uniqueItemIds]);

  return {
    data: detailsById,
    detailsById,
    itemIdsKey,
    isLoading: false,
    isError: false,
  };
};
