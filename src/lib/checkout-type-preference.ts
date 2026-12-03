import {
  safeGetLocalStorageItem,
  safeRemoveLocalStorageItem,
  safeSetLocalStorageItem,
} from "@/lib/browser-storage";
import type { StoredDeliveryLocation } from "@/lib/delivery-location";
import type { BranchOrderType } from "@/types/branches";

const CHECKOUT_TYPE_PREFERENCE_KEY = "deliveryway.checkoutType";
const HOME_CHECKOUT_TYPE_PREFERENCE_PREFIX = "deliveryway.home.checkoutType.v1";
const HOME_FULFILLMENT_PREFERENCE_PREFIX = "deliveryway.home.fulfillment.v2";

export type CheckoutTypePreference = "delivery" | "pickup";

export type HomeCheckoutTypePreferenceScope = {
  restaurantId?: string | null;
  host?: string | null;
};

export type HomeFulfillmentPreferenceScope = HomeCheckoutTypePreferenceScope & {
  branchId?: string | null;
  customerId?: string | null;
};

export type HomeFulfillmentPreference =
  | { mode: "pickup" }
  | {
      mode: "delivery";
      addressId?: string;
      deliveryLocation?: StoredDeliveryLocation;
    };

const normalizeScopePart = (value?: string | null) =>
  value?.trim().toLowerCase() || null;

const normalizeHost = (value?: string | null) => {
  const host = normalizeScopePart(value)?.replace(/\.$/, "");
  if (!host) return null;

  return host.startsWith("www.") ? host.slice(4) : host;
};

const getCurrentHost = () =>
  typeof window === "undefined" ? null : window.location.hostname;

export const getHomeCheckoutTypePreferenceStorageKey = ({
  restaurantId,
  host,
}: HomeCheckoutTypePreferenceScope): string | null => {
  const normalizedRestaurantId = normalizeScopePart(restaurantId);
  const normalizedHost = normalizeHost(host ?? getCurrentHost());

  if (!normalizedRestaurantId || !normalizedHost) return null;

  return [
    HOME_CHECKOUT_TYPE_PREFERENCE_PREFIX,
    encodeURIComponent(normalizedHost),
    encodeURIComponent(normalizedRestaurantId),
  ].join(":");
};

export const getHomeFulfillmentPreferenceStorageKey = ({
  restaurantId,
  branchId,
  customerId,
  host,
}: HomeFulfillmentPreferenceScope): string | null => {
  const parts = [
    normalizeHost(host ?? getCurrentHost()),
    normalizeScopePart(restaurantId),
    normalizeScopePart(branchId),
    normalizeScopePart(customerId),
  ];

  if (parts.some((part) => !part)) return null;

  return [
    HOME_FULFILLMENT_PREFERENCE_PREFIX,
    ...parts.map((part) => encodeURIComponent(part as string)),
  ].join(":");
};

export const orderTypeToCheckoutType = (
  orderType?: BranchOrderType | null,
): CheckoutTypePreference | null => {
  if (orderType === "TAKEAWAY") return "pickup";
  if (orderType === "DELIVERY") return "delivery";
  return null;
};

export const checkoutTypeToOrderType = (
  checkoutType: CheckoutTypePreference,
): BranchOrderType => (checkoutType === "pickup" ? "TAKEAWAY" : "DELIVERY");

export const resolveSelectedCheckoutType = (
  selectedOrderType?: BranchOrderType | null,
  storedPreference?: CheckoutTypePreference | null,
): CheckoutTypePreference =>
  storedPreference ?? orderTypeToCheckoutType(selectedOrderType) ?? "delivery";

export const resolveHomeCheckoutType = ({
  availableTypes,
  storedPreference,
}: {
  availableTypes: readonly CheckoutTypePreference[];
  storedPreference: CheckoutTypePreference | null;
}): CheckoutTypePreference | null => {
  if (storedPreference === "pickup" && availableTypes.includes("pickup")) {
    return "pickup";
  }

  if (storedPreference === "delivery" && availableTypes.includes("delivery")) {
    return "delivery";
  }

  if (availableTypes.includes("pickup")) return "pickup";
  if (availableTypes.includes("delivery")) return "delivery";

  return availableTypes[0] ?? null;
};

export const getStoredCheckoutTypePreference = (): CheckoutTypePreference | null => {
  const stored = safeGetLocalStorageItem(CHECKOUT_TYPE_PREFERENCE_KEY);

  return stored === "delivery" || stored === "pickup" ? stored : null;
};

export const setStoredCheckoutTypePreference = (
  checkoutType: CheckoutTypePreference,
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

export const getStoredHomeFulfillmentPreference = (
  scope: HomeFulfillmentPreferenceScope,
): HomeFulfillmentPreference | null => {
  const storageKey = getHomeFulfillmentPreferenceStorageKey(scope);
  if (!storageKey) return null;

  const stored = safeGetLocalStorageItem(storageKey);
  if (!stored) return null;

  try {
    const preference = JSON.parse(stored) as HomeFulfillmentPreference;
    if (preference.mode === "pickup") return { mode: "pickup" };
    if (preference.mode !== "delivery") return null;

    return {
      mode: "delivery",
      ...(typeof preference.addressId === "string"
        ? { addressId: preference.addressId }
        : {}),
      ...(preference.deliveryLocation
        ? { deliveryLocation: preference.deliveryLocation }
        : {}),
    };
  } catch {
    return null;
  }
};

export const setStoredHomeFulfillmentPreference = (
  preference: HomeFulfillmentPreference,
  scope: HomeFulfillmentPreferenceScope,
) => {
  const storageKey = getHomeFulfillmentPreferenceStorageKey(scope);
  if (!storageKey) return;

  safeSetLocalStorageItem(storageKey, JSON.stringify(preference));
};

export const clearStoredAuthenticatedHomeFulfillmentPreferences = (
  customerId?: string | null,
) => {
  const normalizedCustomerId = normalizeScopePart(customerId);
  if (!normalizedCustomerId || typeof window === "undefined") return;

  const suffix = `:${encodeURIComponent(normalizedCustomerId)}`;

  try {
    for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
      const key = window.localStorage.key(index);
      if (
        key?.startsWith(`${HOME_FULFILLMENT_PREFERENCE_PREFIX}:`) &&
        key.endsWith(suffix)
      ) {
        window.localStorage.removeItem(key);
      }
    }
  } catch {
    // Storage can be unavailable in privacy-restricted browser contexts.
  }
};

export const clearLegacyHomeCheckoutTypePreference = (
  scope: HomeCheckoutTypePreferenceScope,
) => {
  const storageKey = getHomeCheckoutTypePreferenceStorageKey(scope);
  if (storageKey) safeRemoveLocalStorageItem(storageKey);
};
