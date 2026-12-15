import type { CustomerDeal, CustomerDealMenuItem } from "@/types/customer-deals";
import type { AddCartItemPayload, CartModifierSelectionInput } from "@/types/cart";

export type DealCartItemInput = AddCartItemPayload;

export type DealActionKind = "AUTO_ADD" | "OPEN_CHOOSER";
export type DealScopedItemCustomizationState =
  | "SIMPLE"
  | "REQUIRES_MODIFIERS"
  | "UNKNOWN";

const CUSTOMIZATION_FIELDS = [
  "variations",
  "modifierGroups",
  "categoryModifierGroups",
  "modifiers",
  "modifierLinks",
] as const;

const hasOptions = (value: unknown) => Array.isArray(value) && value.length > 0;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const toNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const isRequiredOptionRecord = (value: unknown) => {
  if (!isRecord(value)) {
    return false;
  }

  return (
    value.isRequired === true ||
    value.required === true ||
    toNumber(value.minSelect, 0) > 0 ||
    toNumber(value.minQuantity, 0) > 0
  );
};

const hasRequiredOptionRecords = (value: unknown) =>
  Array.isArray(value) && value.some(isRequiredOptionRecord);

const getRequiredQuantity = (deal: CustomerDeal) => {
  const categoryRuleQuantity = getDealCategoryRulesRequiredQuantity(deal);

  if (categoryRuleQuantity > 0) {
    return categoryRuleQuantity;
  }

  const parsed = Number(deal.dealRequiredQuantity);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : null;
};

const getItemsLabel = (count: number) => `Any ${count} Item${count === 1 ? "" : "s"}`;

export const isFixedItemDeal = (deal: CustomerDeal) =>
  deal.dealSelectionMode === "FIXED_ITEMS";

export const isFlexibleItemDeal = (deal: CustomerDeal) =>
  deal.dealSelectionMode === "FLEXIBLE_ITEMS" &&
  deal.scopeMenuItems.length > 0 &&
  deal.scopeCategories.length === 0;

export const isFlexibleCategoryDeal = (deal: CustomerDeal) =>
  deal.dealSelectionMode === "FLEXIBLE_ITEMS" &&
  deal.scopeCategories.length > 0;

export const getDealCategoryRulesRequiredQuantity = (deal: CustomerDeal | null) =>
  (deal?.scopeCategoryRules ?? []).reduce((total, rule) => total + rule.itemLimit, 0);

export const getDealCategoryRuleForItem = (
  deal: CustomerDeal | null,
  item: CustomerDealMenuItem | null
) => {
  const categoryId = item?.category?.id?.trim();

  if (!deal || !categoryId) {
    return null;
  }

  return deal.scopeCategoryRules?.find((rule) => rule.menuCategoryId === categoryId) ?? null;
};

export const isFlexibleAllItemsDeal = (deal: CustomerDeal) =>
  deal.dealSelectionMode === "FLEXIBLE_ITEMS" &&
  deal.scopeMenuItems.length === 0 &&
  deal.scopeCategories.length === 0 &&
  deal.applyMode === "ALL_ITEMS";

export const requiresCustomizationForDealItem = (item: CustomerDealMenuItem): boolean => {
  const state = getDealScopedItemCustomizationState(item);

  return state === "REQUIRES_MODIFIERS";
};

const supportsDealIdCartPayload = (item: CustomerDealMenuItem) =>
  item.supportsDealIdCartPayload === true ||
  item.supportsDealCartPayload === true ||
  item.isDealMenuItem === true;

export const hasDealMenuItemModifierOptions = (item: CustomerDealMenuItem) =>
  hasOptions(item.modifierGroups) ||
  hasOptions(item.categoryModifierGroups) ||
  hasOptions(item.modifiers) ||
  hasOptions(item.modifierLinks) ||
  hasOptions(item.category?.modifierGroups) ||
  hasOptions(item.category?.categoryModifierGroups) ||
  hasOptions(item.category?.modifierLinks);

export const canSelectFlexibleDealItem = (item: CustomerDealMenuItem) =>
  canAutoAddDealItem(item) || isDealMenuItemCustomizable(item);

export const getDealScopedItemCustomizationState = (
  item: CustomerDealMenuItem
): DealScopedItemCustomizationState => {
  if (
    item.requiresCustomization === true ||
    item.hasConfigurableOptions === true ||
    item.isRequired === true ||
    toNumber(item.minSelect, 0) > 0 ||
    toNumber(item.minQuantity, 0) > 0 ||
    hasRequiredOptionRecords(item.modifierGroups) ||
    hasRequiredOptionRecords(item.categoryModifierGroups) ||
    hasRequiredOptionRecords(item.modifiers) ||
    hasRequiredOptionRecords(item.modifierLinks) ||
    hasRequiredOptionRecords(item.category?.modifierGroups) ||
    hasRequiredOptionRecords(item.category?.categoryModifierGroups) ||
    hasRequiredOptionRecords(item.category?.modifierLinks)
  ) {
    return "REQUIRES_MODIFIERS";
  }

  const hasKnownCustomizationMetadata =
    item.requiresCustomization === false ||
    item.hasConfigurableOptions === false ||
    item.supportsSplitPizza !== undefined ||
    CUSTOMIZATION_FIELDS.some((field) => Array.isArray(item[field]));

  if (!hasKnownCustomizationMetadata) {
    return "UNKNOWN";
  }

  return "SIMPLE";
};

export const getUnknownDealScopedItemIds = (deal: CustomerDeal) =>
  deal.scopeMenuItems
    .filter((item) => getDealScopedItemCustomizationState(item) === "UNKNOWN")
    .map(({ id }) => id.trim())
    .filter(Boolean);

export const getSelectedDealItemIdsForDetails = (
  items: CustomerDealMenuItem[],
  selectedMenuItemIds: string[],
) => {
  const availableIds = new Set(
    items.map(({ id }) => id.trim()).filter(Boolean),
  );

  return Array.from(
    new Set(
      selectedMenuItemIds
        .map((id) => id.trim())
        .filter((id) => id && availableIds.has(id)),
    ),
  );
};

export const getDealScopedItemIdsForDetails = (deal: CustomerDeal) => {
  if (isFixedItemDeal(deal)) {
    return [];
  }

  const scopedItemIds = deal.scopeMenuItems
    .map(({ id }) => id.trim())
    .filter(Boolean);

  return getUnknownDealScopedItemIds(deal);
};

export const mergeDealScopedItemDetails = (
  deal: CustomerDeal,
  detailsById: Record<string, CustomerDealMenuItem>
): CustomerDeal => ({
  ...deal,
  scopeMenuItems: deal.scopeMenuItems.map((item) => {
    const detail = detailsById[item.id.trim()];

    return detail ? { ...item, ...detail, id: item.id, name: detail.name || item.name } : item;
  }),
});

export const isDealMenuItemReadyMade = (item: CustomerDealMenuItem): boolean =>
  supportsDealIdCartPayload(item) &&
  !hasDealMenuItemModifierOptions(item);

export const isDealMenuItemCustomizable = (item: CustomerDealMenuItem): boolean =>
  supportsDealIdCartPayload(item) &&
  hasDealMenuItemModifierOptions(item);

export const canSendDealIdForReadyMadeItem = (
  deal: CustomerDeal,
  item: CustomerDealMenuItem
): boolean =>
  Boolean(
    deal.id &&
      item.id &&
      (isFixedItemDeal(deal) || supportsDealIdCartPayload(item)) &&
      !hasDealMenuItemModifierOptions(item)
  );

export const canSendDealIdWithModifierSelections = (
  deal: CustomerDeal,
  item: CustomerDealMenuItem
): boolean =>
  Boolean(
    deal.id &&
      item.id &&
      (isFixedItemDeal(deal) || supportsDealIdCartPayload(item)) &&
      hasDealMenuItemModifierOptions(item)
  );

export const shouldSendDealIdForCartItem = (
  deal: CustomerDeal,
  item: CustomerDealMenuItem
): boolean =>
  isFixedItemDeal(deal) &&
  deal.scopeMenuItems.length === 1 &&
  canSendDealIdForReadyMadeItem(deal, item);

export const shouldIncludeDealIdInCartPayload = ({
  deal,
  item,
  hasCustomization,
  isDealMenuItem,
  hasModifierSelections,
  hasVariation,
  hasSplitSelection,
}: {
  deal?: CustomerDeal | null;
  item?: CustomerDealMenuItem | null;
  hasCustomization?: boolean;
  isDealMenuItem?: boolean;
  hasModifierSelections?: boolean;
  hasVariation?: boolean;
  hasSplitSelection?: boolean;
}) => {
  if (!deal || !item || hasCustomization || hasVariation || hasSplitSelection) {
    return false;
  }

  if (isFlexibleCategoryDeal(deal)) {
    return false;
  }

  if (hasModifierSelections) {
    return Boolean(isDealMenuItem) && canSendDealIdWithModifierSelections(deal, item);
  }

  return Boolean(isDealMenuItem) && canSendDealIdForReadyMadeItem(deal, item);
};

export const canAutoAddDealItem = (item: CustomerDealMenuItem) =>
  getDealScopedItemCustomizationState(item) === "SIMPLE" || isDealMenuItemReadyMade(item);

export const canAutoAddFixedDeal = (deal: CustomerDeal) =>
  isFixedItemDeal(deal) &&
  deal.scopeMenuItems.some(({ id }) => id.trim());

export const canUseInlineFlexibleDealSelection = (deal: CustomerDeal) =>
  isFlexibleItemDeal(deal) &&
  deal.scopeMenuItems.length > 0 &&
  deal.scopeMenuItems.every(canAutoAddDealItem);

export const getDealImage = (deal: CustomerDeal): string | null => {
  const scopedItemImage = deal.scopeMenuItems.find(({ imageUrl }) => imageUrl)?.imageUrl;
  const scopedCategoryImage = deal.scopeCategories.find(({ imageUrl }) => imageUrl)?.imageUrl;

  return deal.thumbnailUrl || deal.imageUrl || scopedItemImage || scopedCategoryImage || null;
};

export const getDealTypeLabel = (deal: CustomerDeal) => {
  const requiredQuantity = getRequiredQuantity(deal);

  if (isFlexibleCategoryDeal(deal)) {
    return requiredQuantity
      ? `Any ${requiredQuantity} from Categories`
      : "Any from Categories";
  }

  if (isFlexibleItemDeal(deal)) {
    return requiredQuantity ? getItemsLabel(requiredQuantity) : "Any Items";
  }

  if (isFlexibleAllItemsDeal(deal)) {
    return requiredQuantity ? getItemsLabel(requiredQuantity) : "Any Items";
  }

  return "Fixed Combo";
};

export const getDealRequirementText = (deal: CustomerDeal) => {
  const requiredQuantity = getRequiredQuantity(deal);

  if (isFlexibleCategoryDeal(deal) && (deal.scopeCategoryRules?.length ?? 0) > 0) {
    const categoryNamesById = new Map(deal.scopeCategories.map((category) => [category.id, category.name]));
    return (deal.scopeCategoryRules ?? [])
      .map((rule) => {
        const categoryName = categoryNamesById.get(rule.menuCategoryId) || "category";
        return `${rule.itemLimit} from ${categoryName}`;
      })
      .join(", ");
  }

  if (isFlexibleItemDeal(deal)) {
    return requiredQuantity
      ? `Choose any ${requiredQuantity} from ${deal.scopeMenuItems.length} items`
      : "Choose from selected items";
  }

  if (isFlexibleCategoryDeal(deal)) {
    return requiredQuantity
      ? `Choose any ${requiredQuantity} from selected categories`
      : "Choose from selected categories";
  }

  if (isFlexibleAllItemsDeal(deal)) {
    return requiredQuantity
      ? `Choose any ${requiredQuantity} item${requiredQuantity === 1 ? "" : "s"}`
      : "Choose from available items";
  }

  const itemCount = deal.scopeMenuItems.length;

  return itemCount > 0 ? `Includes ${itemCount} selected items` : "";
};

export const getDealActionLabel = (deal: CustomerDeal) => {
  if (isFlexibleCategoryDeal(deal)) {
    return "Browse Items";
  }

  if (isFlexibleItemDeal(deal)) {
    return "Choose Items";
  }

  if (isFlexibleAllItemsDeal(deal)) {
    return "Choose Items";
  }

  return "Add Deal";
};

export const getDealActionKind = (deal: CustomerDeal): DealActionKind =>
  canAutoAddFixedDeal(deal) ? "AUTO_ADD" : "OPEN_CHOOSER";

const buildPayload = (branchId: string, menuItemIds: string[]): DealCartItemInput[] => {
  const resolvedBranchId = branchId.trim();

  if (!resolvedBranchId) {
    return [];
  }

  return menuItemIds
    .map((id) => id.trim())
    .filter(Boolean)
    .map((menuItemId) => ({
      branchId: resolvedBranchId,
      menuItemId,
      quantity: 1,
    }));
};

const trimId = (value: string) => value.trim();

export const buildReadyMadeDealCartItemPayload = ({
  deal,
  item,
  branchId,
}: {
  deal: CustomerDeal;
  item: CustomerDealMenuItem;
  branchId: string;
}): AddCartItemPayload => ({
  branchId: trimId(branchId),
  menuItemId: trimId(item.id),
  dealId: trimId(deal.id),
  quantity: 1,
});

export const buildCustomizableDealCartItemPayload = ({
  deal,
  item,
  branchId,
  modifierSelections,
}: {
  deal: CustomerDeal;
  item: CustomerDealMenuItem;
  branchId: string;
  modifierSelections: CartModifierSelectionInput[];
}): AddCartItemPayload => ({
  branchId: trimId(branchId),
  menuItemId: trimId(item.id),
  dealId: trimId(deal.id),
  quantity: 1,
  modifierSelections,
});

export const buildFixedDealCartItemsInput = (
  deal: CustomerDeal,
  branchId: string
): DealCartItemInput[] => {
  if (!isFixedItemDeal(deal)) {
    return [];
  }

  const resolvedBranchId = branchId.trim();

  if (!resolvedBranchId) {
    return [];
  }

  return deal.scopeMenuItems
    .filter((item) => item.id.trim())
    .map((item) =>
      buildReadyMadeDealCartItemPayload({ deal, item, branchId: resolvedBranchId })
    )
    .filter((payload) => payload.menuItemId);
};

export const buildSelectedFlexibleDealCartItemsInput = (
  deal: CustomerDeal,
  branchId: string,
  selectedMenuItemIds: string[],
  eligibleMenuItems: CustomerDealMenuItem[] = deal.scopeMenuItems
): DealCartItemInput[] => {
  if (deal.dealSelectionMode !== "FLEXIBLE_ITEMS") {
    return [];
  }

  const eligibleIds = new Set(
    eligibleMenuItems
      .filter(canSelectFlexibleDealItem)
      .map(({ id }) => id.trim())
      .filter(Boolean)
  );
  const eligibleItemsById = new Map(
    eligibleMenuItems
      .filter(canSelectFlexibleDealItem)
      .map((item) => [item.id.trim(), item])
  );
  const resolvedBranchId = branchId.trim();

  if (!resolvedBranchId) {
    return [];
  }

  return selectedMenuItemIds
    .map((menuItemId) => menuItemId.trim())
    .filter((menuItemId) => eligibleIds.has(menuItemId))
    .map((menuItemId) => {
      const item = eligibleItemsById.get(menuItemId);

      if (item && canSendDealIdForReadyMadeItem(deal, item)) {
        return buildReadyMadeDealCartItemPayload({
          deal,
          item,
          branchId: resolvedBranchId,
        });
      }

      return {
        branchId: resolvedBranchId,
        menuItemId,
        dealId: trimId(deal.id),
        quantity: 1,
      };
    });
};

export const buildDealCartItemsInput = buildFixedDealCartItemsInput;
