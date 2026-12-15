type CheckoutErrorTranslator = (key: string) => string;

type CheckoutErrorInput = { code?: string | null; message?: string | null };

export const CHECKOUT_ERROR_CODE_KEYS = {
  DELIVERY_ADDRESS_OUTSIDE_AREA: "errors.outsideDeliveryArea",
  DELIVERY_ADDRESS_OUTSIDE_ZONE: "errors.outsideDeliveryArea",
  ADDRESS_OUTSIDE_DELIVERY_AREA: "errors.outsideDeliveryArea",
  DELIVERY_ADDRESS_REQUIRED: "errors.missingDeliveryAddress",
  ADDRESS_REQUIRED: "errors.missingDeliveryAddress",
  DELIVERY_ADDRESS_INCOMPLETE: "errors.incompleteDeliveryAddress",
  INVALID_DELIVERY_ADDRESS: "errors.incompleteDeliveryAddress",
  BRANCH_TEMPORARILY_CLOSED: "errors.branchTemporarilyClosed",
  BRANCH_HOLIDAY_CLOSED: "errors.branchHolidayClosed",
  BRANCH_CLOSED: "errors.branchClosed",
  BRANCH_UNAVAILABLE: "errors.branchUnavailable",
  BRANCH_INACTIVE: "errors.branchUnavailable",
  MINIMUM_ORDER_AMOUNT_NOT_MET: "errors.minimumOrderAmountNotMet",
  MINIMUM_ORDER_NOT_MET: "errors.minimumOrderAmountNotMet",
  DELIVERY_PROVIDER_UNAVAILABLE: "errors.deliveryProviderUnavailable",
  DELIVERY_QUOTE_FAILED: "errors.deliveryProviderUnavailable",
  NETWORK_ERROR: "errors.networkFailure",
  REQUEST_TIMEOUT: "errors.networkFailure",
  PAYMENT_PROVIDER_ERROR: "errors.paymentProviderFailure",
  PAYMENT_FAILED: "errors.paymentProviderFailure",
  ITEM_NOT_FOUND: "errors.invalidItem",
  ITEM_UNAVAILABLE: "errors.invalidItem",
  INVALID_CART_ITEM: "errors.invalidItem",
  DEAL_NOT_FOUND: "errors.invalidDeal",
  DEAL_UNAVAILABLE: "errors.invalidDeal",
  INVALID_DEAL: "errors.invalidDeal",
  CART_EMPTY: "errors.cartEmpty",
  DELIVERY_NOT_AVAILABLE: "errors.deliveryTimeUnavailable",
  PICKUP_NOT_AVAILABLE: "errors.pickupTimeUnavailable",
} as const;

const MESSAGE_KEYS: Array<{ pattern: RegExp; key: string }> = [
  {
    pattern:
      /outside (?:branch delivery (?:radius|zone(?:s| bands)?)|the restaurant[’']s delivery area)|postal code is not serviceable|we cannot deliver to this address/i,
    key: "errors.outsideDeliveryArea",
  },
  {
    pattern:
      /(?:delivery )?address (?:is )?(?:required|missing)|no delivery address/i,
    key: "errors.missingDeliveryAddress",
  },
  {
    pattern:
      /delivery address must include (?:lat[/]lng|postal ?code)|invalid delivery address|incomplete address/i,
    key: "errors.incompleteDeliveryAddress",
  },
  {
    pattern:
      /branch delivery zone(?:s| bands)? are not configured|branch location is missing lat[/]lng/i,
    key: "errors.deliveryConfigurationUnavailable",
  },
  {
    pattern: /delivery is not available at requested order time/i,
    key: "errors.deliveryTimeUnavailable",
  },
  {
    pattern: /pickup is not available at requested order time/i,
    key: "errors.pickupTimeUnavailable",
  },
  {
    pattern: /branch is temporarily closed/i,
    key: "errors.branchTemporarilyClosed",
  },
  {
    pattern: /branch is closed for holiday/i,
    key: "errors.branchHolidayClosed",
  },
  { pattern: /branch (?:is )?closed/i, key: "errors.branchClosed" },
  {
    pattern:
      /subtotal is below .* minimum order amount|minimum order (?:amount|value).*(?:not met|required)/i,
    key: "errors.minimumOrderAmountNotMet",
  },
  {
    pattern: /branch not found or inactive|branch .* unavailable/i,
    key: "errors.branchUnavailable",
  },
  {
    pattern:
      /delivery (?:provider|partner|quote).*(?:unavailable|failed)|unable to (?:get|fetch) delivery quote/i,
    key: "errors.deliveryProviderUnavailable",
  },
  {
    pattern:
      /network error|failed to fetch|request (?:timed out|timeout)|connection (?:failed|lost)/i,
    key: "errors.networkFailure",
  },
  {
    pattern:
      /(?:item|menu item).*(?:not found|invalid|unavailable|inactive|sold out)/i,
    key: "errors.invalidItem",
  },
  {
    pattern: /deal.*(?:not found|invalid|unavailable|inactive|expired)/i,
    key: "errors.invalidDeal",
  },
  { pattern: /cart is empty/i, key: "errors.cartEmpty" },
];

export const resolveCheckoutErrorMessage = (
  { code, message }: CheckoutErrorInput,
  t: CheckoutErrorTranslator,
  fallback?: string,
) => {
  const normalizedCode = String(code || "")
    .trim()
    .toUpperCase();
  const codeKey =
    CHECKOUT_ERROR_CODE_KEYS[
      normalizedCode as keyof typeof CHECKOUT_ERROR_CODE_KEYS
    ];
  if (codeKey) return t(codeKey);

  const normalizedMessage = String(message || "").trim();
  const messageKey = MESSAGE_KEYS.find(({ pattern }) =>
    pattern.test(normalizedMessage),
  )?.key;
  if (messageKey) return t(messageKey);

  // Backend prose is intentionally never rendered: it can be English, unstable, or sensitive.
  return fallback || t("errors.safeFallback");
};
