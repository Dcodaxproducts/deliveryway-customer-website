"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Tabs from "@/components/pages/Checkout/components/Tabs";
import { DeliverySection } from "@/components/pages/Checkout/components/DeliverySection";
import { PickupSection } from "@/components/pages/Checkout/components/PickupSection";
import {
  CartSummarySection,
  isDealCartItem,
} from "@/components/pages/Checkout/components/CartSummarySection";
import { useRouter, useSearchParams } from "next/navigation";
import { useCheckout } from "@/hooks/useCheckout";
import { useCart } from "@/hooks/useCart";
import { useHome } from "@/hooks/useHome";
import { LoyaltyRegistrationPrompt } from "@/components/pages/Home/components/LoyaltyProgramSection";
import { useCustomerLoyaltyQuery } from "@/hooks/useLoyalty";
import { usePayments } from "@/hooks/usePayments";
import { toast } from "sonner";
import { useAuthContext } from "@/hooks/useAuth";
import { useDomainContext } from "@/hooks/useDomainContext";
import { resolveCheckoutContext } from "@/components/pages/Checkout/utils/checkout-context";
import { resolveCheckoutErrorMessage } from "@/components/pages/Checkout/utils/checkout-errors";
import { X } from "lucide-react";
import {
  Elements,
  PaymentElement,
  useStripe,
  useElements,
} from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { STRIPE_PAYMENT_ELEMENT_OPTIONS } from "@/config/stripe-payment-element";
import type {
  ApiRecord,
  BackendErrorState,
  CartItem,
} from "@/components/pages/Checkout/utils/checkout-normalizers";
import {
  asRecord,
  getBackendErrorCode,
  getBackendErrorMessage,
  getBackendErrorMeta,
  hasBackendError,
  normalizeCartItem,
  normalizeCartQuote,
  normalizeCartResponse,
  recalculateCartItemQuantity,
  toNumber,
} from "@/components/pages/Checkout/utils/checkout-normalizers";
import type { BranchRecord } from "@/types/branch-selector";
import { useTranslations } from "next-intl";
import {
  normalizeCheckoutTipAmount,
  type CheckoutAddressValues,
} from "@/validations/checkout";
import {
  branchSupportsDelivery,
  branchSupportsPickup,
  getSelectedOrderType,
  normalizeBranch,
} from "@/lib/branch-selector";
import {
  getStoredCheckoutTypePreference,
  setStoredCheckoutTypePreference,
  type CheckoutTypePreference,
} from "@/lib/checkout-type-preference";
import { dispatchCartChanged } from "@/lib/cart-events";
import { resolveCustomerCurrency } from "@/lib/money";
import {
  getBranchScheduleTimeZone,
  getScheduledDateTime,
  getDateValue,
  getScheduleOrderTimeIso,
  isImmediateScheduleAvailable,
  isPastDateValue,
  isScheduleTimeAvailable,
} from "@/components/pages/Checkout/utils/pickup-schedule";
import {
  getCheckoutOrderTime,
  getCheckoutTipAmount,
} from "@/components/pages/Checkout/utils/checkout-ordering-controls";
import {
  getGuestDeliveryAddressFromStoredLocation,
  getGuestDeliveryAddressError,
  getGuestDeliveryAddressPayload,
  hasGuestDeliveryAddress,
  trimGuestDeliveryAddress,
} from "@/components/pages/Checkout/utils/guest-delivery-address";
import { getStoredDeliveryLocation } from "@/lib/delivery-location";
import {
  getGuestContactErrors,
  getGuestContactPayload,
  getSavedGuestContact,
  hasGuestContact,
  mergeSavedGuestContact,
  saveGuestContactOnUser,
  type GuestContactErrors,
} from "@/components/pages/Checkout/utils/guest-contact";
import {
  getAvailableCheckoutPaymentMethods,
  type CheckoutPaymentMethod,
} from "@/components/pages/Checkout/utils/payment-methods";
import {
  getCheckoutQuoteDelayMs,
  getCheckoutQuotePayload,
} from "@/components/pages/Checkout/utils/checkout-quote";
import { Button } from "@/components/ui/button";

const emptyGuestDeliveryAddress: CheckoutAddressValues = {
  street: "",
  houseNumber: "",
  postalCode: "",
  city: "",
  state: "",
  country: "",
  area: "",
  lat: "",
  lng: "",
  isDefault: false,
};

type GuestPrivacyPolicy = {
  title: string;
  content: string;
  policyLink: string;
};

const getRecordString = (record: ApiRecord | null | undefined, key: string) => {
  const value = record?.[key];

  return typeof value === "string" && value.trim() ? value.trim() : null;
};

const getCartItemCount = (items: CartItem[]) =>
  items.reduce(
    (total, item) => total + Math.max(1, toNumber(item.quantity, 1)),
    0,
  );

const getCheckoutOrderType = (checkoutType: string) =>
  checkoutType === "pickup" ? "TAKEAWAY" : "DELIVERY";

const normalizePickupTimeValue = (value: string) => {
  const [time, modifier] = value.includes(" ") ? value.split(" ") : [value, ""];
  let [hours, minutes] = time.split(":").map(Number);

  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;

  if (modifier === "PM" && hours !== 12) {
    hours += 12;
  }

  if (modifier === "AM" && hours === 12) {
    hours = 0;
  }

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

  return {
    hours,
    minutes,
    value: `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`,
  };
};

const isMeaningfulCartText = (value: unknown) =>
  typeof value === "string" &&
  value.trim() !== "" &&
  value.trim() !== "Untitled Item";

const hasVariationDetails = (value: unknown) => {
  const variation = asRecord(value);

  return Boolean(
    isMeaningfulCartText(variation.displayText) ||
    isMeaningfulCartText(variation.name) ||
    variation.id,
  );
};

const hasModifierDetails = (value: unknown) => {
  const modifier = asRecord(value);

  return Boolean(
    isMeaningfulCartText(modifier.name) &&
    String(modifier.name).trim() !== "Add-on",
  );
};

const hasDisplayableModifierDetails = (items: CartItem["selectedModifiers"]) =>
  items.some(hasModifierDetails);

const getMergedCartMenuItem = (
  currentItem: CartItem,
  incomingItem: CartItem,
) => {
  const incomingMenuItem = asRecord(incomingItem.menuItem);
  const currentMenuItem = asRecord(currentItem.menuItem);
  const mergedMenuItem = {
    ...currentMenuItem,
    ...incomingMenuItem,
  };

  return {
    ...mergedMenuItem,
    name: isMeaningfulCartText(incomingMenuItem.name)
      ? incomingMenuItem.name
      : currentMenuItem.name,
    slug: isMeaningfulCartText(incomingMenuItem.slug)
      ? incomingMenuItem.slug
      : currentMenuItem.slug,
    description: isMeaningfulCartText(incomingMenuItem.description)
      ? incomingMenuItem.description
      : currentMenuItem.description,
    imageUrl: isMeaningfulCartText(incomingMenuItem.imageUrl)
      ? incomingMenuItem.imageUrl
      : currentMenuItem.imageUrl,
    selectedVariation: hasVariationDetails(incomingMenuItem.selectedVariation)
      ? incomingMenuItem.selectedVariation
      : currentMenuItem.selectedVariation,
  };
};

const mergeCartItemsWithExistingDetails = (
  currentItems: CartItem[],
  incomingItems: CartItem[],
) => {
  if (!currentItems.length || !incomingItems.length) return incomingItems;

  const currentById = new Map(
    currentItems
      .filter((item) => item.id !== undefined && item.id !== null)
      .map((item) => [String(item.id), item]),
  );

  return incomingItems.map((incomingItem) => {
    const currentItem =
      incomingItem.id !== undefined && incomingItem.id !== null
        ? currentById.get(String(incomingItem.id))
        : undefined;

    if (!currentItem) return incomingItem;

    const hasIncomingModifiers =
      incomingItem.selectedModifiers.length > 0 &&
      (!currentItem.selectedModifiers.length ||
        hasDisplayableModifierDetails(incomingItem.selectedModifiers));
    const hasIncomingSections = incomingItem.selectedSections.length > 0;
    const hasIncomingIncludedItems = Boolean(
      incomingItem.includedItems?.length,
    );
    const mergedMenuItem = getMergedCartMenuItem(currentItem, incomingItem);

    return {
      ...currentItem,
      ...incomingItem,
      name: isMeaningfulCartText(incomingItem.name)
        ? incomingItem.name
        : currentItem.name,
      desc: isMeaningfulCartText(incomingItem.desc)
        ? incomingItem.desc
        : currentItem.desc,
      img: isMeaningfulCartText(incomingItem.img)
        ? incomingItem.img
        : currentItem.img,
      slug: isMeaningfulCartText(incomingItem.slug)
        ? incomingItem.slug
        : currentItem.slug,
      selectedVariationName: isMeaningfulCartText(
        incomingItem.selectedVariationName,
      )
        ? incomingItem.selectedVariationName
        : currentItem.selectedVariationName,
      selectedVariation: hasVariationDetails(incomingItem.selectedVariation)
        ? incomingItem.selectedVariation
        : currentItem.selectedVariation,
      variationId: incomingItem.variationId ?? currentItem.variationId,
      selectedModifiers: hasIncomingModifiers
        ? incomingItem.selectedModifiers
        : currentItem.selectedModifiers,
      selectedSections: hasIncomingSections
        ? incomingItem.selectedSections
        : currentItem.selectedSections,
      sections: hasIncomingSections
        ? incomingItem.sections
        : currentItem.sections,
      includedItems: hasIncomingIncludedItems
        ? incomingItem.includedItems
        : currentItem.includedItems,
      menuItem: Object.keys(mergedMenuItem).length
        ? mergedMenuItem
        : incomingItem.menuItem,
    };
  });
};

const isGuestUser = (user: ReturnType<typeof useAuthContext>["user"]) =>
  user?.isGuest === true || String(user?.role || "").toUpperCase() === "GUEST";

const normalizeGuestPrivacyPolicy = (
  value: unknown,
  restaurantId: string,
): GuestPrivacyPolicy => {
  const record = asRecord(value);
  const title =
    typeof record.title === "string" && record.title.trim()
      ? record.title.trim()
      : "Privacy Policy";
  const content =
    typeof record.content === "string" ? record.content.trim() : "";
  const policyLink =
    typeof record.policyLink === "string" && record.policyLink.trim()
      ? record.policyLink.trim()
      : `/api/v1/public-content/privacy-policy?restaurantId=${encodeURIComponent(restaurantId)}`;

  return {
    title,
    content,
    policyLink,
  };
};

const getCheckoutQuoteSignature = ({
  activeTab,
  customerId,
  guestDeliveryAddress,
  isGuest,
  paymentMethod,
  selectedAddress,
}: {
  activeTab: string;
  customerId: string;
  guestDeliveryAddress: CheckoutAddressValues;
  isGuest: boolean;
  paymentMethod: string;
  selectedAddress: string | null;
}) => {
  const address = isGuest
    ? trimGuestDeliveryAddress(guestDeliveryAddress)
    : { selectedAddress: selectedAddress ?? "" };

  return JSON.stringify({
    activeTab,
    customerId,
    isGuest,
    paymentMethod,
    address,
  });
};

function CheckoutPageContent() {
  const t = useTranslations("checkout");
  const searchParams = useSearchParams();
  const type = searchParams.get("type");
  const { user, token, updateUser } = useAuthContext();
  const { context: domainContext } = useDomainContext();
  const [storedCheckoutType, setStoredCheckoutType] =
    useState<CheckoutTypePreference | null>(null);
  const [hasLoadedCheckoutTypePreference, setHasLoadedCheckoutTypePreference] =
    useState(false);
  const userCheckoutType =
    getSelectedOrderType(user) === "TAKEAWAY" ? "pickup" : "delivery";
  const preferredCheckoutType = storedCheckoutType ?? userCheckoutType;
  const activeTab =
    type === "pickup" || type === "delivery" ? type : preferredCheckoutType;
  const isGuest = isGuestUser(user);
  const { restaurantId, branchId: checkoutContextBranchId } =
    resolveCheckoutContext({ user, domainContext });

  const [couponCode, setCouponCode] = useState("");
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const [removingCoupon, setRemovingCoupon] = useState(false);
  const [applyingTip, setApplyingTip] = useState(false);

  const {
    get,
    patch,
    del,
    post,
    applyCoupon: applyCheckoutCoupon,
    checkoutCustomerCart,
    removeCoupon: removeCheckoutCoupon,
  } = useCheckout(token);
  const { updateCustomerCart, updateCustomerCartOrderType, quoteCustomerCart } =
    useCart(token);
  const { createOrderPaymentAttempt, reconcileStripeOrder } =
    usePayments(token);
  const checkoutBranchId = checkoutContextBranchId;
  const homeQuery = useHome(
    restaurantId,
    checkoutBranchId,
    Boolean(restaurantId && checkoutBranchId),
  );
  const preorderEnabled =
    homeQuery.data?.data.config?.ordering.preorderEnabled ?? true;
  const tipsEnabled =
    homeQuery.data?.data.config?.ordering.tipsEnabled ?? true;
  const homeBranch = useMemo(
    () => normalizeBranch(homeQuery.data?.data.branch),
    [homeQuery.data?.data.branch],
  );
  const homeBranchWithLandingPopup = useMemo(() => {
    const landingPopup = homeQuery.data?.data.landingPopup;

    if (
      !homeBranch ||
      landingPopup?.type !== "TEMPORARY_CLOSURE" ||
      !landingPopup.temporaryClosure
    ) {
      return homeBranch;
    }

    return {
      ...homeBranch,
      landingPopup,
      availability: {
        ...homeBranch.availability,
        isTemporarilyClosed: landingPopup.temporaryClosure.isClosed,
        temporaryClosure: landingPopup.temporaryClosure,
      },
      settings: {
        ...homeBranch.settings,
        temporaryClosure: landingPopup.temporaryClosure,
      },
    };
  }, [homeBranch, homeQuery.data?.data.landingPopup]);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [cartQuote, setCartQuote] = useState<ApiRecord | null>(null);
  const cartQuotePricing = asRecord(cartQuote?.pricing);
  const currency = resolveCustomerCurrency({
    configCurrency:
      getRecordString(cartQuote, "currency") ||
      getRecordString(cartQuotePricing, "currency") ||
      homeQuery.data?.data.config?.currency,
    restaurant: homeQuery.data?.data.restaurant,
  });
  const [appliedTipAmount, setAppliedTipAmount] = useState(0);
  const [loadingCart, setLoadingCart] = useState(true);
  const [backendError, setBackendError] = useState<BackendErrorState | null>(
    null,
  );
  const [loyaltyPoints, setLoyaltyPoints] = useState("");
  const loadedCartCustomerIdRef = useRef<string | null>(null);
  const lastQuoteSignatureRef = useRef("");
  const lastQuotedPaymentMethodRef = useRef("");
  const syncedOrderTypeRef = useRef<string | null>(null);
  const clearedPreorderCustomerRef = useRef<string | null>(null);
  const clearedTipsCustomerRef = useRef<string | null>(null);
  const router = useRouter();
  const customerId = user?.id;
  const loyaltyQuery = useCustomerLoyaltyQuery({
    token,
    customerId,
    enabled: Boolean(customerId && !isGuest),
  });
  const loyalty = loyaltyQuery.data?.loyalty ?? null;
  const loadingLoyalty = loyaltyQuery.isLoading;

  const reportBackendError = (
    context: string,
    res: unknown,
    fallback: string,
  ) => {
    const meta = getBackendErrorMeta(res);
    const code = getBackendErrorCode(res);
    const message = resolveCheckoutErrorMessage(
      { code, message: getBackendErrorMessage(res, fallback) },
      t,
      fallback,
    );

    setBackendError({
      context,
      message,
      code,
      timestamp:
        typeof meta?.timestamp === "string" ? meta.timestamp : undefined,
    });

    toast.error(message);
  };

  useEffect(() => {
    setStoredCheckoutType(getStoredCheckoutTypePreference());
    setHasLoadedCheckoutTypePreference(true);
  }, []);

  useEffect(() => {
    if (!hasLoadedCheckoutTypePreference) return;

    setStoredCheckoutTypePreference(activeTab);
    setStoredCheckoutType(activeTab);
  }, [activeTab, hasLoadedCheckoutTypePreference]);

  const clearBackendError = () => {
    setBackendError(null);
  };

  const syncCartFromResponse = (
    res: unknown,
    options: { preserveQuote?: boolean } = {},
  ) => {
    const { items, quote } = normalizeCartResponse(res);

    if (items.length) {
      const nextItems = items.map((item) => normalizeCartItem(item));
      setCartItems((currentItems) =>
        mergeCartItemsWithExistingDetails(currentItems, nextItems),
      );
    }

    if (!quote) {
      return false;
    }

    if (options.preserveQuote) {
      return true;
    }

    setCartQuote(quote);
    setAppliedTipAmount((previousTipAmount) =>
      Math.max(0, toNumber(quote.tipAmount, previousTipAmount)),
    );
    setCouponCode(
      typeof quote.couponCode === "string" && quote.couponCode.trim()
        ? quote.couponCode.trim()
        : "",
    );
    setCouponDiscount(Math.max(0, toNumber(quote.discountAmount, 0)));

    return true;
  };

  const applyTipToCurrentQuote = (tipAmount: number) => {
    setCartQuote((currentQuote) => {
      if (!currentQuote) return currentQuote;

      return {
        ...currentQuote,
        tipAmount,
      };
    });
  };

  const [stripePayment, setStripePayment] = useState<{
    open: boolean;
    clientSecret: string;
    publishableKey: string;
    paymentId: string;
    orderId: string | number;
  }>({
    open: false,
    clientSecret: "",
    publishableKey: "",
    paymentId: "",
    orderId: "",
  });

  const stripePromise = useMemo(() => {
    if (!stripePayment.publishableKey) return null;
    return loadStripe(stripePayment.publishableKey);
  }, [stripePayment.publishableKey]);

  const resetStripePayment = () => {
    setStripePayment({
      open: false,
      clientSecret: "",
      publishableKey: "",
      paymentId: "",
      orderId: "",
    });
  };

  const handleCloseStripePayment = async () => {
    const pendingOrderId = stripePayment.orderId;

    resetStripePayment();

    if (pendingOrderId) {
      toast.info(t("toast.paymentPending"));
      router.push(`/order?orderId=${pendingOrderId}`);
    }
  };

  const fetchCart = async ({ silent = false }: { silent?: boolean } = {}) => {
    if (!customerId) return;

    try {
      if (!silent) {
        setLoadingCart(true);
      }

      const res = await get(`/v1/cart?customerId=${customerId}`);

      if (hasBackendError(res)) {
        setCartItems([]);
        setCartQuote(null);
        reportBackendError(
          t("toast.failedFetchCart"),
          res,
          t("toast.failedFetchCart"),
        );
        return;
      }

      const { items, quote } = normalizeCartResponse(res);
      const formatted = items.map((item) => normalizeCartItem(item));

      setCartItems(formatted);
      setCartQuote(quote);
      setCouponCode(
        typeof quote?.couponCode === "string" && quote.couponCode.trim()
          ? quote.couponCode.trim()
          : "",
      );
      setCouponDiscount(Math.max(0, toNumber(quote?.discountAmount, 0)));
      setAppliedTipAmount((previousTipAmount) =>
        quote ? Math.max(0, toNumber(quote.tipAmount, 0)) : previousTipAmount,
      );
      clearBackendError();
    } catch (err) {
      reportBackendError(
        t("toast.failedFetchCart"),
        err,
        err instanceof Error ? err.message : t("toast.failedFetchCart"),
      );
    } finally {
      if (!silent) {
        setLoadingCart(false);
      }
    }
  };

  useEffect(() => {
    if (customerId) {
      if (loadedCartCustomerIdRef.current === customerId) return;
      loadedCartCustomerIdRef.current = customerId;
      lastQuoteSignatureRef.current = "";
      lastQuotedPaymentMethodRef.current = "";
      syncedOrderTypeRef.current = null;
      fetchCart();
    } else {
      loadedCartCustomerIdRef.current = null;
      lastQuoteSignatureRef.current = "";
      lastQuotedPaymentMethodRef.current = "";
      syncedOrderTypeRef.current = null;
      setCartItems([]);
      setCartQuote(null);
      setAppliedTipAmount(0);
      setCouponCode("");
      setCouponDiscount(0);
      setLoadingCart(false);
    }
  }, [customerId]);

  useEffect(() => {
    if (!customerId || isGuest || !token) {
      setLoyaltyPoints("");
    }
  }, [customerId, isGuest, token]);

  const [selectedAddress, setSelectedAddress] = useState<string | null>("");
  const [guestDeliveryAddress, setGuestDeliveryAddress] =
    useState<CheckoutAddressValues>(emptyGuestDeliveryAddress);
  const [note, setNote] = useState("");
  const [customer, setCustomer] = useState({
    name: "",
    phone: "",
    email: "",
  });
  const [contactErrors, setContactErrors] = useState<GuestContactErrors>({});
  const [privacyPolicyAccepted, setPrivacyPolicyAccepted] = useState(false);
  const [guestPrivacyPolicy, setGuestPrivacyPolicy] =
    useState<GuestPrivacyPolicy | null>(null);
  const [privacyPolicyLoading, setPrivacyPolicyLoading] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState("STRIPE");
  const [placingOrder, setPlacingOrder] = useState(false);
  const [pickupDate, setPickupDate] = useState<Date | null>(null);
  const [pickupTime, setPickupTime] = useState<string | null>(null);
  const [checkoutBranch, setCheckoutBranch] = useState<BranchRecord | null>(
    null,
  );
  const [scheduledDeliveryValue, setScheduledDeliveryValue] = useState("");
  const [deliveryScheduleMode, setDeliveryScheduleMode] = useState<
    "now" | "schedule"
  >("now");
  const [pickupScheduleMode, setPickupScheduleMode] = useState<
    "now" | "schedule"
  >("now");
  const checkoutPaymentMethod = paymentMethod;
  const allowedPaymentMethods = useMemo(
    () => checkoutBranch?.settings?.allowedPaymentMethods ?? [],
    [checkoutBranch?.settings?.allowedPaymentMethods],
  );
  const availablePaymentMethods = useMemo(
    () =>
      getAvailableCheckoutPaymentMethods({
        allowedPaymentMethods,
        allowCardOnDelivery: activeTab === "delivery",
        allowCashOnDelivery: true,
        isGuest,
      }),
    [activeTab, allowedPaymentMethods, isGuest],
  );
  const deliveryAllowed =
    !checkoutBranch?.settings?.allowedOrderTypes?.length ||
    branchSupportsDelivery(checkoutBranch);
  const pickupAllowed =
    !checkoutBranch?.settings?.allowedOrderTypes?.length ||
    branchSupportsPickup(checkoutBranch);

  useEffect(() => {
    if (!isGuest) return;

    const storedAddress = getGuestDeliveryAddressFromStoredLocation(
      getStoredDeliveryLocation(),
    );

    if (!storedAddress) return;

    setGuestDeliveryAddress((currentAddress) =>
      hasGuestDeliveryAddress(currentAddress) ? currentAddress : storedAddress,
    );
  }, [isGuest]);

  useEffect(() => {
    if (
      !availablePaymentMethods.includes(paymentMethod as CheckoutPaymentMethod)
    ) {
      setPaymentMethod(availablePaymentMethods[0] ?? "");
    }
  }, [availablePaymentMethods, paymentMethod]);

  useEffect(() => {
    if (!user) return;

    if (isGuest) {
      const savedGuestContact = getSavedGuestContact(user);

      setCustomer((current) =>
        mergeSavedGuestContact(current, savedGuestContact),
      );
      return;
    }

    setCustomer((prev) => ({
      ...prev,
      name: `${user.profile?.firstName || ""} ${
        user.profile?.lastName || ""
      }`.trim(),
      phone: user.profile?.phone || "",
      email: user.email || "",
    }));
  }, [isGuest, user]);

  useEffect(() => {
    if (!isGuest) {
      setGuestPrivacyPolicy(null);
      setPrivacyPolicyAccepted(false);
      return;
    }

    if (!restaurantId) return;

    let isMounted = true;

    const loadGuestPrivacyPolicy = async () => {
      try {
        setPrivacyPolicyLoading(true);

        const res = await get(
          `/v1/public-content/privacy-policy?restaurantId=${encodeURIComponent(restaurantId)}`,
        );

        if (!isMounted) return;

        if (hasBackendError(res)) {
          setGuestPrivacyPolicy(
            normalizeGuestPrivacyPolicy(undefined, restaurantId),
          );
          return;
        }

        setGuestPrivacyPolicy(
          normalizeGuestPrivacyPolicy(res?.data, restaurantId),
        );
      } catch (error) {
        if (!isMounted) return;
        setGuestPrivacyPolicy(
          normalizeGuestPrivacyPolicy(undefined, restaurantId),
        );
      } finally {
        if (isMounted) {
          setPrivacyPolicyLoading(false);
        }
      }
    };

    void loadGuestPrivacyPolicy();

    return () => {
      isMounted = false;
    };
  }, [get, isGuest, restaurantId]);

  useEffect(() => {
    if (!customerId || loadingCart) return;
    let cancelled = false;

    const quoteSignature = getCheckoutQuoteSignature({
      activeTab,
      customerId,
      guestDeliveryAddress,
      isGuest,
      paymentMethod: checkoutPaymentMethod,
      selectedAddress,
    });

    if (lastQuoteSignatureRef.current === quoteSignature) return;

    const quoteDelayMs = getCheckoutQuoteDelayMs({
      lastPaymentMethod: lastQuotedPaymentMethodRef.current,
      nextPaymentMethod: checkoutPaymentMethod,
    });
    const quoteTimer = window.setTimeout(async () => {
      lastQuoteSignatureRef.current = quoteSignature;
      lastQuotedPaymentMethodRef.current = checkoutPaymentMethod;

      const orderType = getCheckoutOrderType(activeTab);
      if (syncedOrderTypeRef.current !== orderType) {
        const orderTypeRes = await updateCustomerCartOrderType({
          customerId,
          orderType,
        });

        if (cancelled) return;

        if (hasBackendError(orderTypeRes)) {
          lastQuoteSignatureRef.current = "";
          reportBackendError(
            t("toast.quoteFailed"),
            orderTypeRes,
            t("toast.quoteFailed"),
          );
          return;
        }

        syncedOrderTypeRef.current = orderType;
        syncCartFromResponse(orderTypeRes);
      }

      const res = await quoteCustomerCart({
        customerId,
        payload: getCheckoutQuotePayload({
          activeTab,
          checkoutPaymentMethod,
          guestDeliveryAddress,
          isGuest,
          selectedAddress,
        }),
      });

      if (cancelled) return;

      if (!hasBackendError(res)) {
        if (!syncCartFromResponse(res)) {
          const quoteData = normalizeCartQuote(asRecord(res?.data));

          if (quoteData) {
            setCartQuote(quoteData);
          }
        }
      } else {
        lastQuoteSignatureRef.current = "";
      }
    }, quoteDelayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(quoteTimer);
    };
  }, [
    activeTab,
    customerId,
    guestDeliveryAddress,
    isGuest,
    loadingCart,
    checkoutPaymentMethod,
    quoteCustomerCart,
    selectedAddress,
    updateCustomerCartOrderType,
  ]);

  useEffect(() => {
    if (!checkoutBranchId) {
      setCheckoutBranch(null);
      return;
    }

    const fallbackBranch = normalizeBranch(user?.branch);

    setCheckoutBranch(homeBranchWithLandingPopup ?? fallbackBranch);
  }, [checkoutBranchId, homeBranchWithLandingPopup, user?.branch]);

  useEffect(() => {
    if (!checkoutBranch?.settings?.allowedOrderTypes?.length) return;

    if (activeTab === "delivery" && !deliveryAllowed && pickupAllowed) {
      router.replace("/checkout?type=pickup", { scroll: false });
    }

    if (activeTab === "pickup" && !pickupAllowed && deliveryAllowed) {
      router.replace("/checkout?type=delivery", { scroll: false });
    }
  }, [activeTab, checkoutBranch, deliveryAllowed, pickupAllowed, router]);

  const updateQuantity = async (id: string, type: "inc" | "dec") => {
    if (!customerId) return;

    const currentItem = cartItems.find((item) => String(item.id) === id);
    if (!currentItem) return;

    const currentQty = Math.max(1, toNumber(currentItem.quantity, 1));

    if (type === "dec" && currentQty <= 1) {
      await deleteItem(id);
      return;
    }

    const newQty =
      type === "inc" ? currentQty + 1 : Math.max(1, currentQty - 1);

    if (newQty === currentQty) return;

    const previousCartItems = cartItems;

    setCartItems((prev) =>
      prev.map((item) => {
        if (String(item.id) !== id) return item;

        return recalculateCartItemQuantity(item, newQty);
      }),
    );

    try {
      const endpoint = isDealCartItem(currentItem)
        ? `/v1/cart/deals/${encodeURIComponent(id)}?customerId=${customerId}`
        : `/v1/cart/items/${id}?customerId=${customerId}`;
      const res = await patch(endpoint, {
        quantity: newQty,
      });

      if (hasBackendError(res)) {
        setCartItems(previousCartItems);
        reportBackendError(
          t("toast.failedUpdateQuantity"),
          res,
          t("toast.failedUpdateQuantity"),
        );
        return;
      }

      dispatchCartChanged({
        itemCount: Math.max(
          0,
          getCartItemCount(previousCartItems) - currentQty + newQty,
        ),
      });

      syncCartFromResponse(res, { preserveQuote: true });

      const quoteRes = await quoteCustomerCart({
        customerId,
        payload: getCheckoutQuotePayload({
          activeTab,
          checkoutPaymentMethod,
          guestDeliveryAddress,
          isGuest,
          selectedAddress,
        }),
      });

      if (hasBackendError(quoteRes)) {
        lastQuoteSignatureRef.current = "";
        reportBackendError(
          t("toast.quoteFailed"),
          quoteRes,
          t("toast.quoteFailed"),
        );
        return;
      }

      if (!syncCartFromResponse(quoteRes)) {
        void fetchCart({ silent: true });
      }
    } catch (err) {
      setCartItems(previousCartItems);
      reportBackendError(
        t("toast.failedUpdateQuantity"),
        err,
        err instanceof Error ? err.message : t("toast.failedUpdateQuantity"),
      );
    }
  };

  const deleteItem = async (id: string) => {
    const previousCartItems = cartItems;
    const currentItem = cartItems.find((item) => String(item.id) === id);
    try {
      setCartItems((prev) => prev.filter((item) => String(item.id) !== id));

      const endpoint =
        currentItem && isDealCartItem(currentItem)
          ? `/v1/cart/deals/${encodeURIComponent(id)}?customerId=${customerId}`
          : `/v1/cart/items/${id}?customerId=${customerId}`;
      const res = await del(endpoint);

      if (hasBackendError(res)) {
        setCartItems(previousCartItems);
        reportBackendError(
          t("toast.failedRemoveItem"),
          res,
          t("toast.failedRemoveItem"),
        );
        return;
      }

      dispatchCartChanged({
        itemCount: Math.max(
          0,
          getCartItemCount(previousCartItems) -
            Math.max(1, toNumber(currentItem?.quantity, 1)),
        ),
      });
      if (!syncCartFromResponse(res)) {
        await fetchCart();
      }
      toast.success(t("toast.itemRemoved"));
    } catch (err) {
      setCartItems(previousCartItems);
      reportBackendError(
        t("toast.failedRemoveItem"),
        err,
        err instanceof Error ? err.message : t("toast.failedRemoveItem"),
      );
    }
  };

  const clearCart = async () => {
    const previousCartItems = cartItems;
    const previousCartQuote = cartQuote;
    const previousAppliedTipAmount = appliedTipAmount;
    const previousCouponCode = couponCode;
    const previousCouponDiscount = couponDiscount;

    try {
      setCartItems([]);
      setCartQuote(null);
      setAppliedTipAmount(0);
      setCouponCode("");
      setCouponDiscount(0);

      const res = await del(`/v1/cart?customerId=${customerId}`);

      if (hasBackendError(res)) {
        setCartItems(previousCartItems);
        setCartQuote(previousCartQuote);
        setAppliedTipAmount(previousAppliedTipAmount);
        setCouponCode(previousCouponCode);
        setCouponDiscount(previousCouponDiscount);
        reportBackendError(
          t("toast.failedClearCart"),
          res,
          t("toast.failedClearCart"),
        );
        return false;
      }

      clearBackendError();
      dispatchCartChanged({ itemCount: 0 });
      return true;
    } catch (err) {
      setCartItems(previousCartItems);
      setCartQuote(previousCartQuote);
      setAppliedTipAmount(previousAppliedTipAmount);
      setCouponCode(previousCouponCode);
      setCouponDiscount(previousCouponDiscount);
      reportBackendError(
        t("toast.failedClearCart"),
        err,
        err instanceof Error ? err.message : t("toast.failedClearCart"),
      );
      return false;
    }
  };

  const setCartAddress = async () => {
    if (activeTab !== "delivery") return true;
    if (isGuest) return true;

    try {
      const res = await patch(`/v1/cart/address?customerId=${customerId}`, {
        deliveryAddressId: selectedAddress,
      });

      if (hasBackendError(res)) {
        reportBackendError(
          t("toast.failedSetAddress"),
          res,
          t("toast.failedSetAddress"),
        );
        return false;
      }

      clearBackendError();
      return true;
    } catch (err) {
      reportBackendError(
        t("toast.failedSetAddress"),
        err,
        err instanceof Error ? err.message : t("toast.failedSetAddress"),
      );
      return false;
    }
  };

  const getOrderTime = () => {
    if (pickupScheduleMode === "now") {
      return isImmediateScheduleAvailable({
        branch: checkoutBranch,
        scheduleType: "pickup",
      })
        ? undefined
        : null;
    }

    if (!pickupDate || !pickupTime) {
      return null;
    }

    try {
      const date = new Date(pickupDate);
      const dateValue = getDateValue(date);

      if (isPastDateValue(dateValue)) {
        return null;
      }

      if (pickupTime === "ASAP") {
        return isImmediateScheduleAvailable({
          branch: checkoutBranch,
          scheduleType: "pickup",
        })
          ? new Date().toISOString()
          : null;
      }

      const pickupTimeValue = normalizePickupTimeValue(pickupTime);

      if (!pickupTimeValue) return null;

      if (
        !isScheduleTimeAvailable({
          branch: checkoutBranch,
          dateValue,
          timeValue: pickupTimeValue.value,
          scheduleType: "pickup",
        })
      ) {
        return null;
      }

      return getScheduleOrderTimeIso({
        dateValue,
        timeValue: pickupTimeValue.value,
        timeZone: getBranchScheduleTimeZone(checkoutBranch),
      });
    } catch (err) {
      return null;
    }
  };

  const getScheduledDeliveryAt = () => {
    if (!preorderEnabled) {
      return isImmediateScheduleAvailable({
        branch: checkoutBranch,
        scheduleType: activeTab,
      })
        ? undefined
        : null;
    }

    if (activeTab === "pickup") {
      return getOrderTime();
    }

    const trimmedValue = scheduledDeliveryValue.trim();

    if (deliveryScheduleMode === "now") {
      return isImmediateScheduleAvailable({
        branch: checkoutBranch,
        scheduleType: "delivery",
      })
        ? undefined
        : null;
    }

    if (!trimmedValue) {
      return null;
    }

    const scheduledDate = getScheduledDateTime(trimmedValue);

    if (!scheduledDate) return null;

    const dateValue = getDateValue(scheduledDate);

    if (isPastDateValue(dateValue)) {
      return null;
    }

    const timeValue = trimmedValue.split("T")[1]?.slice(0, 5) || "";

    if (checkoutBranch) {
      if (
        !isScheduleTimeAvailable({
          branch: checkoutBranch,
          dateValue,
          timeValue,
          scheduleType: "delivery",
        })
      ) {
        return null;
      }
    }

    return getScheduleOrderTimeIso({
      dateValue,
      timeValue,
      timeZone: getBranchScheduleTimeZone(checkoutBranch),
    });
  };

  const setCartSchedule = async (scheduledDeliveryAt?: string | null) => {
    if (!customerId || scheduledDeliveryAt === undefined) return true;

    try {
      const res = await updateCustomerCart({
        customerId,
        payload: {
          orderTime: scheduledDeliveryAt,
        },
      });

      if (hasBackendError(res)) {
        reportBackendError(
          t("toast.failedSetSchedule"),
          res,
          t("toast.failedSetSchedule"),
        );
        return false;
      }

      clearBackendError();
      return true;
    } catch (err) {
      reportBackendError(
        t("toast.failedSetSchedule"),
        err,
        err instanceof Error ? err.message : t("toast.failedSetSchedule"),
      );
      return false;
    }
  };

  const applyTip = async (tipAmount: number) => {
    if (!customerId || !tipsEnabled) return;

    const normalizedTip = normalizeCheckoutTipAmount(tipAmount);

    if (normalizedTip === null) return;

    try {
      setApplyingTip(true);

      const res = await updateCustomerCart({
        customerId,
        payload: {
          tipAmount: normalizedTip,
        },
      });

      if (hasBackendError(res)) {
        reportBackendError(
          t("toast.failedSetTip"),
          res,
          t("toast.failedSetTip"),
        );
        return;
      }

      if (!syncCartFromResponse(res)) {
        await fetchCart();
      }
      setAppliedTipAmount(normalizedTip);
      applyTipToCurrentQuote(normalizedTip);
      clearBackendError();
      toast.success(
        normalizedTip > 0 ? t("toast.tipApplied") : t("toast.tipRemoved"),
      );
    } catch (err) {
      reportBackendError(
        t("toast.failedSetTip"),
        err,
        err instanceof Error ? err.message : t("toast.failedSetTip"),
      );
    } finally {
      setApplyingTip(false);
    }
  };

  useEffect(() => {
    if (preorderEnabled) {
      clearedPreorderCustomerRef.current = null;
      return;
    }

    setDeliveryScheduleMode("now");
    setPickupScheduleMode("now");
    setScheduledDeliveryValue("");
    setPickupDate(null);
    setPickupTime(null);

    if (!customerId || clearedPreorderCustomerRef.current === customerId) {
      return;
    }

    clearedPreorderCustomerRef.current = customerId;
    void updateCustomerCart({
      customerId,
      payload: { orderTime: null },
    })
      .then((response) => {
        if (hasBackendError(response)) {
          clearedPreorderCustomerRef.current = null;
        }
      })
      .catch(() => {
        clearedPreorderCustomerRef.current = null;
      });
  }, [customerId, preorderEnabled, updateCustomerCart]);

  useEffect(() => {
    if (tipsEnabled) {
      clearedTipsCustomerRef.current = null;
      return;
    }

    setAppliedTipAmount(0);
    applyTipToCurrentQuote(0);

    if (!customerId || clearedTipsCustomerRef.current === customerId) {
      return;
    }

    clearedTipsCustomerRef.current = customerId;
    void updateCustomerCart({
      customerId,
      payload: { tipAmount: 0 },
    })
      .then((response) => {
        if (hasBackendError(response)) {
          clearedTipsCustomerRef.current = null;
          return;
        }

        const { quote } = normalizeCartResponse(response);
        if (quote) {
          setCartQuote(quote);
        }
      })
      .catch(() => {
        clearedTipsCustomerRef.current = null;
      });
  }, [customerId, tipsEnabled, updateCustomerCart]);

  const handlePlaceOrder = async () => {
    try {
      setPlacingOrder(true);

      if (!cartItems.length) {
        toast.error(t("toast.cartEmpty"));
        return;
      }

      if (!customerId) {
        toast.error(t("toast.checkoutFailed"));
        return;
      }

      if (!checkoutPaymentMethod) {
        toast.error(t("paymentMethodsUnavailable"));
        return;
      }

      if (isGuest && !hasGuestContact(customer)) {
        const errors = getGuestContactErrors(customer);
        setContactErrors(errors);
        const firstInvalidField = (["name", "phone", "email"] as const).find(
          (field) => errors[field],
        );
        document
          .querySelector<HTMLInputElement>(
            `[name="guest-${firstInvalidField}"]`,
          )
          ?.focus();
        return;
      }

      if (isGuest && !privacyPolicyAccepted) {
        toast.error(t("toast.acceptGuestPrivacyPolicy"));
        return;
      }

      if (activeTab === "delivery" && !deliveryAllowed) {
        toast.error(t("toast.deliveryUnavailable"));
        return;
      }

      if (activeTab === "pickup" && !pickupAllowed) {
        toast.error(t("toast.pickupUnavailable"));
        return;
      }

      const checkoutOrderType = getCheckoutOrderType(activeTab);

      if (syncedOrderTypeRef.current !== checkoutOrderType) {
        const orderTypeRes = await updateCustomerCartOrderType({
          customerId,
          orderType: checkoutOrderType,
        });

        if (hasBackendError(orderTypeRes)) {
          reportBackendError(
            t("toast.quoteFailed"),
            orderTypeRes,
            t("toast.quoteFailed"),
          );
          return;
        }

        syncedOrderTypeRef.current = checkoutOrderType;
        syncCartFromResponse(orderTypeRes);
      }

      const guestDeliveryAddressError =
        activeTab === "delivery" && isGuest
          ? getGuestDeliveryAddressError(guestDeliveryAddress)
          : null;

      if (guestDeliveryAddressError) {
        const errorMessage =
          guestDeliveryAddressError === "incomplete"
            ? t("toast.enterGuestDeliveryAddress")
            : t(`validation.${guestDeliveryAddressError}`);

        toast.error(errorMessage);

        if (
          guestDeliveryAddressError === "streetRequired" ||
          guestDeliveryAddressError === "streetInvalid"
        ) {
          document
            .querySelector<HTMLInputElement>(
              '[name="checkout-delivery-street"]',
            )
            ?.focus();
        } else if (guestDeliveryAddressError === "houseNumberRequired") {
          document
            .querySelector<HTMLInputElement>(
              '[name="checkout-delivery-house-number"]',
            )
            ?.focus();
        }

        return;
      }

      if (activeTab === "delivery" && !isGuest && !selectedAddress) {
        toast.error(t("toast.selectAddress"));
        return;
      }

      const scheduledDeliveryAt = getScheduledDeliveryAt();

      if (scheduledDeliveryAt === null) {
        toast.error(
          activeTab === "delivery"
            ? t("toast.invalidScheduledDelivery")
            : t("toast.invalidOrderTime"),
        );
        return;
      }

      const cartOrderTime = getCheckoutOrderTime({
        preorderEnabled,
        orderTime:
          scheduledDeliveryAt === undefined ? null : scheduledDeliveryAt,
      });
      const checkoutTipAmount = getCheckoutTipAmount({
        tipsEnabled,
        tipAmount: toNumber(cartQuote?.tipAmount, appliedTipAmount),
      });
      const checkoutLoyaltyPoints = Math.max(
        0,
        Math.floor(toNumber(loyaltyPoints, 0)),
      );

      if (checkoutLoyaltyPoints > 0) {
        if (!loyalty) {
          toast.error(t("toast.loyaltyUnavailable"));
          return;
        }

        if (checkoutLoyaltyPoints < loyalty.minimumRedeemPoints) {
          toast.error(
            t("toast.minimumLoyaltyPoints", {
              points: loyalty.minimumRedeemPoints,
            }),
          );
          return;
        }

        if (checkoutLoyaltyPoints > loyalty.availablePoints) {
          toast.error(t("toast.insufficientLoyaltyPoints"));
          return;
        }
      }

      const res = await checkoutCustomerCart({
        customerId,
        payload: {
          ...(cartOrderTime !== undefined ? { orderTime: cartOrderTime } : {}),
          ...(activeTab === "delivery" && !isGuest
            ? { deliveryAddressId: selectedAddress }
            : {}),
          ...(!tipsEnabled || checkoutTipAmount > 0
            ? { tipAmount: checkoutTipAmount }
            : {}),
          ...(checkoutLoyaltyPoints > 0
            ? { loyaltyPoints: checkoutLoyaltyPoints }
            : {}),
          ...(isGuest
            ? {
                guestContact: getGuestContactPayload(
                  customer,
                  privacyPolicyAccepted,
                ),
              }
            : {}),
          ...(isGuest && activeTab === "delivery"
            ? {
                guestDeliveryAddress:
                  getGuestDeliveryAddressPayload(guestDeliveryAddress),
              }
            : {}),
          paymentMethod: checkoutPaymentMethod,
          customerNote: note,
        },
      });

      if (hasBackendError(res)) {
        reportBackendError(
          t("toast.checkoutFailed"),
          res,
          t("toast.checkoutFailed"),
        );
        return;
      }

      const orderData = asRecord(res?.data);
      const orderId =
        typeof orderData.id === "string" || typeof orderData.id === "number"
          ? orderData.id
          : "";

      if (!orderId) {
        reportBackendError(
          t("toast.invalidOrderResponse"),
          res,
          t("toast.invalidOrderResponse"),
        );
        return;
      }

      clearBackendError();

      if (isGuest) {
        updateUser((currentUser) =>
          currentUser ? saveGuestContactOnUser(currentUser, customer) : null,
        );
      }

      if (
        checkoutPaymentMethod === "STRIPE" ||
        checkoutPaymentMethod === "PAYPAL"
      ) {
        const attempt = await createOrderPaymentAttempt({
          orderId,
          payload: {
            paymentMethod: checkoutPaymentMethod,
            currency,
            note: "Order payment",
          },
        });

        if (hasBackendError(attempt.response) || !attempt.response?.success) {
          reportBackendError(
            t("toast.failedInitiatePayment"),
            attempt.response,
            t("toast.failedInitiatePayment"),
          );
          return;
        }

        if (checkoutPaymentMethod === "PAYPAL") {
          if (!attempt.approvalUrl) {
            reportBackendError(
              t("toast.failedInitiatePayment"),
              attempt.response,
              t("toast.failedInitiatePayment"),
            );
            return;
          }

          window.location.assign(attempt.approvalUrl);
          return;
        }

        setStripePayment({
          open: true,
          clientSecret: attempt.clientSecret,
          publishableKey: attempt.publishableKey,
          paymentId:
            typeof attempt.payment?.id === "string"
              ? attempt.payment.id
              : String(attempt.payment?.id ?? ""),
          orderId,
        });

        return;
      }

      toast.success(t("toast.orderPlaced"));

      window.dispatchEvent(new Event("loyalty-updated"));
      await clearCart();
      router.push(`/order?success=true&orderId=${orderId}`);
    } catch (err) {
      reportBackendError(
        t("toast.orderFailed"),
        err,
        err instanceof Error ? err.message : t("toast.orderFailed"),
      );
    } finally {
      setPlacingOrder(false);
    }
  };

  const applyCoupon = async () => {
    if (!couponCode.trim()) {
      toast.error(t("toast.enterCouponCode"));
      return;
    }

    try {
      setValidatingCoupon(true);

      if (!customerId) {
        toast.error(t("toast.failedFetchCart"));
        return;
      }

      const res = await applyCheckoutCoupon({
        customerId,
        couponCode: couponCode.trim(),
      });

      if (hasBackendError(res)) {
        reportBackendError(
          t("toast.invalidCoupon"),
          res,
          t("toast.invalidCoupon"),
        );
        return;
      }

      const synced = syncCartFromResponse(res);
      if (!synced) {
        await fetchCart();
      }

      clearBackendError();
      toast.success(t("toast.couponApplied"));
    } catch (err) {
      reportBackendError(
        t("toast.couponValidationFailed"),
        err,
        err instanceof Error ? err.message : t("toast.couponValidationFailed"),
      );
    } finally {
      setValidatingCoupon(false);
    }
  };

  const removeCoupon = async () => {
    try {
      setRemovingCoupon(true);

      if (!customerId) {
        toast.error(t("toast.failedFetchCart"));
        return;
      }

      const res = await removeCheckoutCoupon({ customerId });

      if (hasBackendError(res)) {
        reportBackendError(
          t("toast.couponRemoveFailed"),
          res,
          t("toast.couponRemoveFailed"),
        );
        return;
      }

      setCouponCode("");
      setCouponDiscount(0);

      const synced = syncCartFromResponse(res);
      if (!synced) {
        await fetchCart();
      }

      clearBackendError();
      toast.success(t("toast.couponRemoved"));
    } catch (err) {
      reportBackendError(
        t("toast.couponRemoveFailed"),
        err,
        err instanceof Error ? err.message : t("toast.couponRemoveFailed"),
      );
    } finally {
      setRemovingCoupon(false);
    }
  };

  return (
    <div className="mx-auto mb-[113px] mt-[63px] max-w-[1400px] px-4 pb-[calc(86px+env(safe-area-inset-bottom))] md:px-30 lg:pb-0">
      {isGuest ? (
        <div className="mb-6">
          <LoyaltyRegistrationPrompt
            compact
            program={homeQuery.data?.data.loyaltyProgram}
            currency={homeQuery.data?.data.config?.currency}
          />
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-y-[38px] lg:grid-cols-12 lg:gap-x-16">
        <div className="contents lg:col-span-7 lg:block">
          <div className="order-1">
            <Tabs
              activeTab={activeTab}
              canShowDelivery={deliveryAllowed}
              canShowPickup={pickupAllowed}
            />
          </div>

          <div className="order-3 lg:mt-[38px]">
            {activeTab === "delivery" ? (
              <DeliverySection
                contactErrors={contactErrors}
                onContactFieldChange={(field) =>
                  setContactErrors((current) => {
                    if (!current[field]) return current;
                    const next = { ...current };
                    delete next[field];
                    return next;
                  })
                }
                selectedAddress={selectedAddress}
                setSelectedAddress={setSelectedAddress}
                note={note}
                setNote={setNote}
                customer={customer}
                setCustomer={setCustomer}
                isGuest={isGuest}
                privacyPolicyAccepted={privacyPolicyAccepted}
                setPrivacyPolicyAccepted={setPrivacyPolicyAccepted}
                privacyPolicy={guestPrivacyPolicy}
                privacyPolicyLoading={privacyPolicyLoading}
                guestDeliveryAddress={guestDeliveryAddress}
                setGuestDeliveryAddress={setGuestDeliveryAddress}
                paymentMethod={checkoutPaymentMethod}
                setPaymentMethod={setPaymentMethod}
                allowedPaymentMethods={allowedPaymentMethods}
                scheduledDeliveryValue={scheduledDeliveryValue}
                setScheduledDeliveryValue={setScheduledDeliveryValue}
                deliveryScheduleMode={deliveryScheduleMode}
                setDeliveryScheduleMode={setDeliveryScheduleMode}
                selectedBranch={checkoutBranch}
                preorderEnabled={preorderEnabled}
              />
            ) : (
              <PickupSection
                contactErrors={contactErrors}
                onContactFieldChange={(field) =>
                  setContactErrors((current) => {
                    if (!current[field]) return current;
                    const next = { ...current };
                    delete next[field];
                    return next;
                  })
                }
                selectedAddress={selectedAddress}
                setSelectedAddress={setSelectedAddress}
                note={note}
                setNote={setNote}
                customer={customer}
                setCustomer={setCustomer}
                isGuest={isGuest}
                privacyPolicyAccepted={privacyPolicyAccepted}
                setPrivacyPolicyAccepted={setPrivacyPolicyAccepted}
                privacyPolicy={guestPrivacyPolicy}
                privacyPolicyLoading={privacyPolicyLoading}
                paymentMethod={checkoutPaymentMethod}
                setPaymentMethod={setPaymentMethod}
                allowedPaymentMethods={allowedPaymentMethods}
                pickupDate={pickupDate}
                setPickupDate={setPickupDate}
                pickupTime={pickupTime}
                setPickupTime={setPickupTime}
                pickupScheduleMode={pickupScheduleMode}
                setPickupScheduleMode={setPickupScheduleMode}
                selectedBranch={checkoutBranch}
                preorderEnabled={preorderEnabled}
              />
            )}
          </div>
        </div>

        <div className="order-2 lg:order-none lg:col-span-5">
          <CartSummarySection
            cartItems={cartItems}
            quote={cartQuote}
            appliedTipAmount={appliedTipAmount}
            updateQuantity={updateQuantity}
            deleteItem={deleteItem}
            clearCart={clearCart}
            backendError={backendError}
            checkoutType={activeTab}
            onPlaceOrder={handlePlaceOrder}
            placingOrder={placingOrder || loadingCart}
            couponCode={couponCode}
            setCouponCode={setCouponCode}
            onApplyCoupon={applyCoupon}
            onRemoveCoupon={removeCoupon}
            couponDiscount={couponDiscount}
            validatingCoupon={validatingCoupon}
            removingCoupon={removingCoupon}
            loadingCart={loadingCart}
            onApplyTip={applyTip}
            applyingTip={applyingTip}
            tipsEnabled={tipsEnabled}
            loyalty={loyalty}
            loyaltyPoints={loyaltyPoints}
            setLoyaltyPoints={setLoyaltyPoints}
            loadingLoyalty={loadingLoyalty}
            isGuest={isGuest}
            currency={currency}
            hidePlaceOrderOnMobile
          />
        </div>
      </div>

      <div
        className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 px-4 pt-3 shadow-[0_-10px_30px_rgba(15,23,42,0.10)] backdrop-blur lg:hidden"
        style={{
          paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
        }}
      >
        <div className="mx-auto max-w-[640px]">
          <Button
            onClick={handlePlaceOrder}
            disabled={placingOrder || loadingCart || cartItems.length === 0}
            variant="primary"
            className="h-[54px] w-full cursor-pointer rounded-[10px] text-base font-semibold shadow-lg shadow-primary/20 disabled:opacity-50"
          >
            {placingOrder ? t("placingOrder") : t("placeOrder")}
          </Button>
        </div>
      </div>

      {stripePayment.open && stripePromise && stripePayment.clientSecret ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="relative max-h-[90vh] w-[min(420px,calc(100vw-32px))] overflow-auto rounded-2xl bg-white p-6 shadow-[0_24px_70px_rgba(15,23,42,0.22)]">
            <button
              type="button"
              onClick={handleCloseStripePayment}
              className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
              aria-label={t("closePaymentPopup")}
            >
              <X className="h-4 w-4" />
            </button>

            <h2 className="mb-2 pr-10 text-lg font-semibold">
              {t("completePayment")}
            </h2>
            <p className="mb-5 text-sm leading-6 text-gray-500">
              {t("paymentPendingDescription")}
            </p>

            <Elements
              stripe={stripePromise}
              options={{ clientSecret: stripePayment.clientSecret }}
            >
              <OrderStripeCheckout
                orderId={String(stripePayment.orderId)}
                onSuccess={async (paymentIntentId) => {
                  const paidOrderId = stripePayment.orderId;

                  const result = await reconcileStripeOrder({
                    orderId: String(paidOrderId),
                    paymentIntentId,
                  });
                  if (!result || result.success === false) {
                    throw new Error(
                      result?.message || "Stripe payment reconciliation failed",
                    );
                  }

                  resetStripePayment();

                  window.dispatchEvent(new Event("loyalty-updated"));
                  await clearCart();
                  router.push(`/order?orderId=${paidOrderId}`);
                }}
              />
            </Elements>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const OrderStripeCheckout = ({
  onSuccess,
  orderId,
}: {
  onSuccess: (paymentIntentId: string) => Promise<void>;
  orderId: string;
}) => {
  const t = useTranslations("checkout");
  const stripe = useStripe();
  const elements = useElements();
  const [loading, setLoading] = useState(false);

  const handlePay = async () => {
    if (!stripe || !elements) return;

    try {
      setLoading(true);
      const returnUrl = new URL("/order", window.location.origin);
      returnUrl.searchParams.set("success", "true");
      returnUrl.searchParams.set("orderId", orderId);

      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: returnUrl.toString() },
        redirect: "if_required",
      });

      if (error) {
        toast.error(error.message || t("toast.paymentFailed"));
        return;
      }

      if (paymentIntent?.status === "succeeded") {
        await onSuccess(paymentIntent.id);
        toast.success(t("toast.paymentSuccessful"));
        return;
      }

      toast.error(t("toast.paymentNotCompleted"));
    } catch (err) {
      toast.error(t("toast.paymentFailed"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <PaymentElement options={STRIPE_PAYMENT_ELEMENT_OPTIONS} />

      <button
        type="button"
        onClick={handlePay}
        disabled={loading || !stripe || !elements}
        className="h-11 w-full rounded-xl text-white disabled:opacity-60"
        style={{ background: "var(--primary)" }}
      >
        {loading ? t("processing") : t("payNow")}
      </button>
    </div>
  );
};

export function CheckoutPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F8F8F8]" />}>
      <CheckoutPageContent />
    </Suspense>
  );
}
