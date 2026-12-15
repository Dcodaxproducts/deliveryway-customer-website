import {
  buildCustomizableDealCartItemPayload,
  buildReadyMadeDealCartItemPayload,
  canSendDealIdForReadyMadeItem,
  canSendDealIdWithModifierSelections,
} from "@/components/pages/Home/utils/customer-deal-cart";
import {
  buildModifierSelections,
  validateModifierSelections,
} from "@/components/pages/Items/utils/modifier-selections";
import {
  getModifierPriceForVariation,
  type ModifierPricingMenuItem,
} from "@/components/pages/Items/utils/modifier-pricing";
import type { AddCartItemPayload, CartModifierSelectionInput } from "@/types/cart";
import type { CustomerDeal, CustomerDealMenuItem } from "@/types/customer-deals";

export type DealChooserModifier = {
  id?: string | number | null;
  name?: string | null;
  modifierGroupId?: string | number | null;
  priceDelta?: string | number | null;
  [key: string]: unknown;
};

export type DealChooserModifierGroup = {
  id?: string | number | null;
  name?: string | null;
  selectionType?: "SINGLE" | "MULTIPLE" | string | null;
  minSelect?: string | number | null;
  maxSelect?: string | number | null;
  modifiers?: DealChooserModifier[];
};

export type DealChooserSelectedModifier = {
  id: string;
  name: string;
  selectedQuantity: number;
};

export type DealChooserItemConfiguration = {
  menuItemId: string;
  modifierSelections: CartModifierSelectionInput[];
  note?: string;
};

export type DealChooserItemValidationResult = {
  itemError?: string;
  groupErrors: Record<string, string>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const getDealChooserId = (value: unknown) => String(value ?? "").trim();

export const getDealChooserNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const getDealChooserModifierPrice = ({
  item,
  modifierId,
  fallbackPriceDelta,
  forcedVariationId,
}: {
  item: CustomerDealMenuItem;
  modifierId: string;
  fallbackPriceDelta: unknown;
  forcedVariationId?: string | null;
}) => {
  const resolvedPrice = getModifierPriceForVariation({
    item: item as ModifierPricingMenuItem,
    selectedVariationId: forcedVariationId,
    modifierId,
  });

  if (forcedVariationId || resolvedPrice !== 0) {
    return resolvedPrice;
  }

  return getDealChooserNumber(fallbackPriceDelta, 0);
};

export const getDealChooserModifierName = (modifier: DealChooserModifier) =>
  String(modifier.name || "Option").trim();

export const getDealChooserModifierGroups = (
  item: CustomerDealMenuItem | null
): DealChooserModifierGroup[] => {
  if (!item) return [];

  const groups = new Map<string, DealChooserModifierGroup>();
  const addGroup = (candidate: Record<string, unknown>) => {
    const nestedGroup = isRecord(candidate.modifierGroup)
      ? candidate.modifierGroup
      : candidate;
    if (nestedGroup.isActive === false) return;

    const groupId = getDealChooserId(nestedGroup.id || candidate.modifierGroupId);
    if (!groupId) return;

    const directModifiers = Array.isArray(nestedGroup.modifiers)
      ? nestedGroup.modifiers.filter(isRecord)
      : [];
    const linkedModifiers = Array.isArray(nestedGroup.modifierLinks)
      ? nestedGroup.modifierLinks
          .filter(isRecord)
          .map((link) => (isRecord(link.modifier) ? link.modifier : link))
      : [];
    const modifiersById = new Map<string, DealChooserModifier>();

    for (const modifier of [...directModifiers, ...linkedModifiers]) {
      if (modifier.isActive === false) continue;
      const modifierId = getDealChooserId(
        modifier.id || modifier.modifierId,
      );
      if (!modifierId) continue;

      modifiersById.set(modifierId, {
        ...modifier,
        id: modifierId,
        modifierGroupId: groupId,
        name:
          typeof modifier.name === "string"
            ? modifier.name
            : typeof modifier.displayText === "string"
              ? modifier.displayText
              : "Option",
        priceDelta:
          typeof modifier.priceDelta === "string" ||
          typeof modifier.priceDelta === "number"
            ? modifier.priceDelta
            : null,
      });
    }

    const existing = groups.get(groupId);
    const existingModifiers = new Map(
      (existing?.modifiers ?? []).map((modifier) => [
        getDealChooserId(modifier.id),
        modifier,
      ]),
    );
    modifiersById.forEach((modifier, modifierId) =>
      existingModifiers.set(modifierId, modifier),
    );
    const rawMinSelect =
      nestedGroup.minSelect ?? (nestedGroup.isRequired === true ? 1 : 0);
    const rawMaxSelect = nestedGroup.maxSelect;
    const inferredSingle =
      getDealChooserNumber(rawMinSelect, 0) === 1 &&
      getDealChooserNumber(rawMaxSelect, 0) === 1;

    groups.set(groupId, {
      id: groupId,
      name:
        typeof nestedGroup.name === "string"
          ? nestedGroup.name
          : existing?.name || "Options",
      selectionType:
        nestedGroup.selectionType === "SINGLE" || inferredSingle
          ? "SINGLE"
          : existing?.selectionType || "MULTIPLE",
      minSelect:
        typeof rawMinSelect === "string" || typeof rawMinSelect === "number"
          ? rawMinSelect
          : existing?.minSelect ?? 0,
      maxSelect:
        typeof rawMaxSelect === "string" || typeof rawMaxSelect === "number"
          ? rawMaxSelect
          : existing?.maxSelect ?? null,
      modifiers: Array.from(existingModifiers.values()),
    });
  };

  const groupSources = [
    item.modifierGroups,
    item.categoryModifierGroups,
    item.category?.modifierGroups,
    item.category?.categoryModifierGroups,
  ];
  groupSources.forEach((source) =>
    (source ?? []).filter(isRecord).forEach(addGroup),
  );

  const itemAndCategoryLinks = [
    ...(item.modifierLinks ?? []),
    ...(item.category?.modifierLinks ?? []),
  ].filter(isRecord);
  itemAndCategoryLinks.forEach((link) => {
    if (isRecord(link.modifierGroup)) addGroup(link);
  });

  const standaloneModifiers = [
    ...(item.modifiers ?? []),
    ...itemAndCategoryLinks.filter((link) => !isRecord(link.modifierGroup)),
  ].filter(isRecord);
  standaloneModifiers.forEach((entry) => {
    const modifier = isRecord(entry.modifier) ? entry.modifier : entry;
    const groupId = getDealChooserId(
      entry.modifierGroupId || modifier.modifierGroupId,
    );
    const modifierId = getDealChooserId(entry.modifierId || modifier.id);
    if (!groupId || !modifierId || modifier.isActive === false) return;

    const existing = groups.get(groupId) || {
      id: groupId,
      name: "Options",
      selectionType: "MULTIPLE",
      minSelect: 0,
      maxSelect: null,
      modifiers: [],
    };
    if (!(existing.modifiers ?? []).some(({ id }) => getDealChooserId(id) === modifierId)) {
      existing.modifiers = [
        ...(existing.modifiers ?? []),
        {
          ...modifier,
          id: modifierId,
          modifierGroupId: groupId,
          name:
            typeof modifier.name === "string" ? modifier.name : "Option",
          priceDelta:
            typeof modifier.priceDelta === "string" ||
            typeof modifier.priceDelta === "number"
              ? modifier.priceDelta
              : null,
        },
      ];
    }
    groups.set(groupId, existing);
  });

  return Array.from(groups.values()).filter(
    (group) => (group.modifiers?.length ?? 0) > 0,
  );
};

export const getSelectedModifiersByGroup = (
  groups: DealChooserModifierGroup[],
  configuration: DealChooserItemConfiguration | undefined
): Record<string, DealChooserSelectedModifier[]> => {
  const selectionsByGroup: Record<string, DealChooserSelectedModifier[]> = {};

  for (const selection of configuration?.modifierSelections ?? []) {
    const groupId = getDealChooserId(selection.modifierGroupId);
    const group = groups.find((entry) => getDealChooserId(entry.id) === groupId);
    const groupModifiers = Array.isArray(group?.modifiers) ? group.modifiers : [];

    selectionsByGroup[groupId] = selection.modifiers.map((modifier) => {
      const modifierId = getDealChooserId(modifier.modifierId);
      const matchedModifier = groupModifiers.find(
        (entry) => getDealChooserId(entry.id) === modifierId
      );

      return {
        id: modifierId,
        name: matchedModifier ? getDealChooserModifierName(matchedModifier) : "Option",
        selectedQuantity: Math.max(1, Math.floor(getDealChooserNumber(modifier.quantity, 1))),
      };
    });
  }

  return selectionsByGroup;
};

export const getDealChooserGroupHelperText = (group: DealChooserModifierGroup) => {
  const minSelect = Math.max(0, getDealChooserNumber(group.minSelect, 0));
  const modifiersCount = Array.isArray(group.modifiers) ? group.modifiers.length : 0;
  const rawMaxSelect = getDealChooserNumber(group.maxSelect, modifiersCount);
  const selectionType = group.selectionType === "SINGLE" ? "SINGLE" : "MULTIPLE";
  const maxSelect = selectionType === "SINGLE"
    ? 1
    : Math.max(minSelect, rawMaxSelect > 0 ? rawMaxSelect : modifiersCount);

  if (minSelect > 0 && maxSelect > minSelect) {
    return `Choose ${minSelect} to ${maxSelect}`;
  }

  if (minSelect > 0) {
    return `Choose ${minSelect}`;
  }

  if (maxSelect > 0 && maxSelect < modifiersCount) {
    return `Choose up to ${maxSelect}`;
  }

  return "Optional";
};

export type DealChooserModifierPriceResolver = ({
  item,
  group,
  modifier,
  modifierId,
}: {
  item: CustomerDealMenuItem;
  group: DealChooserModifierGroup;
  modifier: DealChooserModifier | undefined;
  modifierId: string;
}) => number;

export const getDealChooserSelectedModifiersTotal = ({
  item,
  configuration,
  modifierPriceResolver,
}: {
  item: CustomerDealMenuItem;
  configuration?: DealChooserItemConfiguration;
  modifierPriceResolver?: DealChooserModifierPriceResolver;
}) => {
  if (!configuration?.modifierSelections?.length) {
    return 0;
  }

  const groups = getDealChooserModifierGroups(item);

  return configuration.modifierSelections.reduce((total, selection) => {
    const groupId = getDealChooserId(selection.modifierGroupId);
    const group = groups.find((entry) => getDealChooserId(entry.id) === groupId);
    const modifiers = Array.isArray(group?.modifiers) ? group.modifiers : [];

    return total + selection.modifiers.reduce((selectionTotal, selectedModifier) => {
      const modifierId = getDealChooserId(selectedModifier.modifierId);
      const modifier = modifiers.find((entry) => getDealChooserId(entry.id) === modifierId);
      const unitPrice = modifierPriceResolver
        ? modifierPriceResolver({ item, group: group || { modifiers: [] }, modifier, modifierId })
        : getDealChooserNumber(modifier?.priceDelta, 0);
      const quantity = Math.max(
        1,
        Math.floor(getDealChooserNumber(selectedModifier.quantity, 1))
      );

      return selectionTotal + unitPrice * quantity;
    }, 0);
  }, 0);
};

export const isDealChooserItemConfigurable = (item: CustomerDealMenuItem) =>
  getDealChooserModifierGroups(item).length > 0;

export const canUseBackendDealItemFlow = (
  deal: CustomerDeal,
  item: CustomerDealMenuItem
) => {
  if (deal.dealSelectionMode === "FLEXIBLE_ITEMS") {
    return true;
  }

  return (
    item.supportsDealIdCartPayload === true ||
    item.supportsDealCartPayload === true ||
    item.isDealMenuItem === true ||
    canSendDealIdForReadyMadeItem(deal, item) ||
    canSendDealIdWithModifierSelections(deal, item)
  );
};

export const validateDealChooserSelectedCount = ({
  selectedCount,
  requiredQuantity,
}: {
  selectedCount: number;
  requiredQuantity: number;
}) => {
  if (selectedCount < requiredQuantity) {
    return `Select ${requiredQuantity} item${requiredQuantity === 1 ? "" : "s"} for this deal.`;
  }

  if (selectedCount > requiredQuantity) {
    return `You can select only ${requiredQuantity} item${requiredQuantity === 1 ? "" : "s"} for this deal.`;
  }

  return null;
};

export const validateDealChooserItemConfiguration = ({
  deal,
  item,
  configuration,
}: {
  deal: CustomerDeal;
  item: CustomerDealMenuItem;
  configuration?: DealChooserItemConfiguration;
}): DealChooserItemValidationResult => {
  const groups = getDealChooserModifierGroups(item);
  const selectedModifiersByGroup = getSelectedModifiersByGroup(groups, configuration);
  const validation = validateModifierSelections(groups, selectedModifiersByGroup);

  return {
    itemError: validation.isValid ? undefined : undefined,
    groupErrors: validation.errors,
  };
};

export const buildDealCartItemPayload = ({
  deal,
  item,
  branchId,
  configuration,
}: {
  deal: CustomerDeal;
  item: CustomerDealMenuItem;
  branchId: string;
  configuration?: DealChooserItemConfiguration;
}): AddCartItemPayload => {
  const modifierSelections = configuration?.modifierSelections ?? [];

  if (
    modifierSelections.length > 0 &&
    (canSendDealIdWithModifierSelections(deal, item) ||
      deal.dealSelectionMode === "FLEXIBLE_ITEMS")
  ) {
    return buildCustomizableDealCartItemPayload({
      deal,
      item,
      branchId,
      modifierSelections,
    });
  }

  if (
    canSendDealIdForReadyMadeItem(deal, item) ||
    deal.dealSelectionMode === "FLEXIBLE_ITEMS"
  ) {
    return buildReadyMadeDealCartItemPayload({
      deal,
      item,
      branchId,
    });
  }

  return {
    branchId: branchId.trim(),
    menuItemId: item.id.trim(),
    dealId: deal.id.trim(),
    quantity: 1,
    ...(modifierSelections.length > 0 ? { modifierSelections } : {}),
    ...(configuration?.note ? { note: configuration.note } : {}),
  };
};
