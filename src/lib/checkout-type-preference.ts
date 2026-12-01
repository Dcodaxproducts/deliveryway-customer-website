import { safeGetLocalStorageItem, safeSetLocalStorageItem } from "@/lib/browser-storage";
import type { BranchOrderType } from "@/types/branches";

const CHECKOUT_TYPE_PREFERENCE_KEY = "deliveryway.checkoutType";
const HOME_CHECKOUT_TYPE_PREFERENCE_PREFIX = "deliveryway.home.checkoutType.v1";

export type CheckoutTypePreference = "delivery" | "pickup";

export type HomeCheckoutTypePreferenceScope = {
  restaurantId?: string | null;
  host?: string | null;
};

const normalizeScopePart = (value?: string | null) =>
  value?.trim().toLowerCase() || null;

const getCurrentHost = () =>
  typeof window === "undefined" ? null : window.location.hostname;

export const getHomeCheckoutTypePreferenceStorageKey = ({
  restaurantId,
  host,
}: HomeCheckoutTypePreferenceScope): string | null => {
  const normalizedRestaurantId = normalizeScopePart(restaurantId);
  const normalizedHost = normalizeScopePart(host ?? getCurrentHost());

  if (!normalizedRestaurantId || !normalizedHost) return null;

  return [
    HOME_CHECKOUT_TYPE_PREFERENCE_PREFIX,
    encodeURIComponent(normalizedHost),
    encodeURIComponent(normalizedRestaurantId),
  ].join(":");
};

export const orderTypeToCheckoutType = (
  orderType?: BranchOrderType | null
): CheckoutTypePreference | null => {
  if (orderType === "TAKEAWAY") return "pickup";
  if (orderType === "DELIVERY") return "delivery";
  return null;
};

export const checkoutTypeToOrderType = (
  checkoutType: CheckoutTypePreference
): BranchOrderType => (checkoutType === "pickup" ? "TAKEAWAY" : "DELIVERY");

export const resolveSelectedCheckoutType = (
  selectedOrderType?: BranchOrderType | null,
  storedPreference?: CheckoutTypePreference | null,
): CheckoutTypePreference =>
  storedPreference ?? orderTypeToCheckoutType(selectedOrderType) ?? "delivery";

export const resolveHomeCheckoutType = ({
  availableTypes,
  storedPreference,
  hasValidDeliveryAddress,
}: {
  availableTypes: readonly CheckoutTypePreference[];
  storedPreference: CheckoutTypePreference | null;
  hasValidDeliveryAddress: boolean;
}): CheckoutTypePreference | null => {
  if (storedPreference === "pickup" && availableTypes.includes("pickup")) {
    return "pickup";
  }

  if (
    storedPreference === "delivery" &&
    hasValidDeliveryAddress &&
    availableTypes.includes("delivery")
  ) {
    return "delivery";
  }

  if (availableTypes.includes("pickup")) return "pickup";
  if (hasValidDeliveryAddress && availableTypes.includes("delivery")) {
    return "delivery";
  }

  return availableTypes[0] ?? null;
};

export const getStoredCheckoutTypePreference = (): CheckoutTypePreference | null => {
  const stored = safeGetLocalStorageItem(CHECKOUT_TYPE_PREFERENCE_KEY);

  return stored === "delivery" || stored === "pickup" ? stored : null;
};

export const setStoredCheckoutTypePreference = (
  checkoutType: CheckoutTypePreference
) => {
  safeSetLocalStorageItem(CHECKOUT_TYPE_PREFERENCE_KEY, checkoutType);
};

export const getStoredHomeCheckoutTypePreference = (
  scope: HomeCheckoutTypePreferenceScope,
): CheckoutTypePreference | null => {
  const storageKey = getHomeCheckoutTypePreferenceStorageKey(scope);
  if (!storageKey) return null;

  const stored = safeGetLocalStorageItem(storageKey);
  return stored === "delivery" || stored === "pickup" ? stored : null;
};

export const setStoredHomeCheckoutTypePreference = (
  checkoutType: CheckoutTypePreference,
  scope: HomeCheckoutTypePreferenceScope,
) => {
  const storageKey = getHomeCheckoutTypePreferenceStorageKey(scope);
  if (!storageKey) return;

  safeSetLocalStorageItem(storageKey, checkoutType);
};
