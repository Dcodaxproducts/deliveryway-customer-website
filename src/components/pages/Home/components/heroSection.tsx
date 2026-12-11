"use client";

import { ResilientImage } from "@/components/common/ResilientImage";
import {
  BadgePercent,
  Clock3,
  MapPinned,
  ShoppingBag,
  Store,
  Truck,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

import { useAuthContext } from "@/hooks/useAuth";
import { useNearbyBranches } from "@/hooks/useBranches";
import { useCheckout } from "@/hooks/useCheckout";
import { useUserLocation } from "@/hooks/useUserLocation";
import { AddressLocationPicker } from "@/components/common/branch-selector/AddressLocationPicker";
import { AddressAutocompleteInput } from "@/components/common/branch-selector/AddressAutocompleteInput";
import { FulfillmentChoiceDialog } from "@/components/pages/Home/components/FulfillmentChoiceDialog";
import { AddressModal } from "@/components/forms/AddressModal";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  branchSupportsDelivery,
  branchSupportsPickup,
  formatBranchAddress,
  getSelectedOrderType,
  isBranchCurrentlyAvailable,
  nearbyBranchToBranchRecord,
  normalizeBranch,
  persistSelectedBranch,
  shouldShowBranchLocationControls,
} from "@/lib/branch-selector";
import {
  checkoutTypeToOrderType,
  clearLegacyHomeCheckoutTypePreference,
  getStoredHomeCheckoutTypePreference,
  getStoredHomeFulfillmentPreference,
  setStoredCheckoutTypePreference,
  setStoredHomeFulfillmentPreference,
  type HomeFulfillmentPreference,
} from "@/lib/checkout-type-preference";
import {
  clearStoredSelectedDeliveryAddressId,
  formatStoredDeliveryAddress,
  getStoredDeliveryLocation,
  getStoredSelectedDeliveryAddressId,
  hasRequiredDeliveryAddress,
  isConfirmedGuestDeliveryLocation,
  requiresDeliveryAddressCapture,
  resolveConfirmedSavedDeliveryAddressId,
  savedDeliveryAddressToStoredLocation,
  setStoredSelectedDeliveryAddressId,
  type SelectedDeliveryAddressScope,
} from "@/lib/delivery-location";
import { resolveExactDeliveryAddress } from "@/lib/delivery-address-confirmation";
import {
  resolveHttpsImageUrl,
} from "@/lib/image-fallback";
import { fetchAddresses } from "@/services/profile";
import type { AuthBranch } from "@/types/auth";
import type { BranchOrderType, NearbyBranch } from "@/types/branches";
import type { GoogleAddressDetails } from "@/types/google-maps";
import type { GoogleLatLngLiteral } from "@/types/google-maps";
import type { HomeBranch } from "@/types/home";

type HeroSectionProps = {
  restaurantId?: string | null;
  restaurantName?: string;
  tagline?: string;
  title?: string;
  description?: string;
  heroImage?: string | null;
  branch?: AuthBranch | HomeBranch | null;
};

type BranchSearchMode = "delivery" | "pickup";

type DeliveryLocationDraft = {
  coordinates: GoogleLatLngLiteral | null;
  label: string;
  address: GoogleAddressDetails;
};

const getOrderType = (mode: BranchSearchMode): BranchOrderType =>
  mode === "pickup" ? "TAKEAWAY" : "DELIVERY";

const isGuestUser = (user: ReturnType<typeof useAuthContext>["user"]) =>
  user?.isGuest === true || String(user?.role || "").toUpperCase() === "GUEST";

export const HeroSection = ({
  restaurantId,
  title,
  description,
  heroImage = "/hero.png",
  branch,
}: HeroSectionProps) => {
  const t = useTranslations("home.hero");
  const router = useRouter();
  const { user, setUser, token, loading: authLoading } = useAuthContext();
  const userId = user?.id ?? null;
  const { get } = useCheckout(token);
  const resolvedHeroImage = resolveHttpsImageUrl(heroImage, "/hero.png");
  const branchSearchRef = useRef<HTMLDivElement | null>(null);
  const addressValidationSequenceRef = useRef(0);
  const hydratedFulfillmentScopeRef = useRef<string | null>(null);
  const [mode, setMode] = useState<BranchSearchMode>("pickup");
  const [showResults, setShowResults] = useState(false);
  const [isCheckingDeliveryAddresses, setIsCheckingDeliveryAddresses] =
    useState(false);
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [deliveryLocationDialogOpen, setDeliveryLocationDialogOpen] =
    useState(false);
  const [fulfillmentChoiceOpen, setFulfillmentChoiceOpen] = useState(false);
  const [deliveryLocationDraft, setDeliveryLocationDraft] =
    useState<DeliveryLocationDraft | null>(null);
  const [isConfirmingDeliveryLocation, setIsConfirmingDeliveryLocation] =
    useState(false);
  const deliveryAddressStatusRef = useRef<
    "idle" | "checking" | "confirmed" | "required"
  >("idle");
  const setDeliveryAddressStatus = useCallback(
    (status: "idle" | "checking" | "confirmed" | "required") => {
      deliveryAddressStatusRef.current = status;
    },
    [],
  );
  const {
    coordinates,
    locationLabel,
    isHydrated: isDeliveryLocationHydrated,
    permissionState,
    errorMessage,
    requestLocation,
    acceptCoordinates,
  } = useUserLocation();
  const nearbyQuery = useNearbyBranches(
    coordinates
      ? {
          lat: coordinates.lat,
          lng: coordinates.lng,
          page: 1,
          limit: 20,
        }
      : null,
    { enabled: showResults },
  );

  const selectedBranch = useMemo(
    () => normalizeBranch(branch ?? user?.branch),
    [branch, user?.branch],
  );
  const fulfillmentPreferenceRestaurantId = String(
    restaurantId ??
      selectedBranch?.restaurantId ??
      user?.restaurantId ??
      user?.tenantId ??
      "",
  ).trim() || null;
  const selectedAddressScope = useMemo<SelectedDeliveryAddressScope>(
    () => ({
      hostname:
        typeof window === "undefined" ? null : window.location.hostname,
      restaurantId: fulfillmentPreferenceRestaurantId,
      branchId: selectedBranch?.id ?? null,
    }),
    [fulfillmentPreferenceRestaurantId, selectedBranch?.id],
  );
  const fulfillmentPreferenceScope = useMemo(
    () => ({
      host: typeof window === "undefined" ? null : window.location.hostname,
      restaurantId: fulfillmentPreferenceRestaurantId,
      branchId: selectedBranch?.id ?? null,
      // Guest IDs are implementation details of renewable sessions. A stable
      // guest scope keeps a confirmed address across session renewal/reload,
      // while host/restaurant/branch still prevent storefront leakage.
      customerId: userId && !isGuestUser(user) ? userId : "guest",
    }),
    [fulfillmentPreferenceRestaurantId, selectedBranch?.id, user, userId],
  );
  const isSingleBranchRestaurant = Boolean(selectedBranch?.isOnlyBranch);
  const showBranchLocationControls = shouldShowBranchLocationControls(
    selectedBranch?.isOnlyBranch,
  );
  const selectedOrderType =
    getSelectedOrderType(user) ?? selectedBranch?.selectedOrderType ?? null;
  const selectedOrderLabel =
    selectedOrderType === "TAKEAWAY"
      ? t("pickupPanelTitle")
      : selectedOrderType === "DELIVERY"
        ? t("deliveryPanelTitle")
        : "";
  const storedDeliveryLocation = coordinates
    ? getStoredDeliveryLocation()
    : null;
  const selectedDeliveryAddress = formatStoredDeliveryAddress(
    storedDeliveryLocation,
  );
  const hasCompleteGuestDeliveryAddress = hasRequiredDeliveryAddress(
    storedDeliveryLocation,
  );
  const hasAddressBookSession = Boolean(token && user && !isGuestUser(user));
  const isSelectedBranchAvailable = selectedBranch
    ? isBranchCurrentlyAvailable(selectedBranch)
    : true;
  const orderPanelTitle =
    mode === "delivery"
      ? isSelectedBranchAvailable
        ? t("deliveryPanelTitle")
        : t("scheduleDeliveryPanelTitle")
      : mode === "pickup"
        ? isSelectedBranchAvailable
          ? t("pickupPanelTitle")
          : t("schedulePickupPanelTitle")
        : t("orderPanelTitle");
  const singleBranchPanelTitle = isSelectedBranchAvailable
    ? t("singleBranchPanelTitle")
    : t("singleBranchSchedulePanelTitle");
  const hasOrderTypeRules = Boolean(
    selectedBranch?.settings?.allowedOrderTypes?.length,
  );
  const showDeliveryOption =
    !hasOrderTypeRules ||
    (selectedBranch ? branchSupportsDelivery(selectedBranch) : false);
  const showPickupOption =
    !hasOrderTypeRules ||
    (selectedBranch ? branchSupportsPickup(selectedBranch) : false);
  const availableModes = useMemo(
    () => [
      ...(showDeliveryOption ? ["delivery" as const] : []),
      ...(showPickupOption ? ["pickup" as const] : []),
    ],
    [showDeliveryOption, showPickupOption],
  );

  const filteredBranches = useMemo(
    () =>
      nearbyQuery.branches.filter((branch) =>
        mode === "pickup"
          ? branchSupportsPickup(branch)
          : branchSupportsDelivery(branch),
      ),
    [mode, nearbyQuery.branches],
  );

  useEffect(() => {
    if (!showResults) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;

      if (!(target instanceof Node)) return;
      if (branchSearchRef.current?.contains(target)) return;

      setShowResults(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowResults(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showResults]);

  useEffect(() => {
    if (availableModes.length > 0 && !availableModes.includes(mode)) {
      setMode(availableModes[0]);
    }
  }, [availableModes, mode]);

  useEffect(() => {
    if (!deliveryLocationDialogOpen || !coordinates || deliveryLocationDraft) {
      return;
    }

    const storedLocation = getStoredDeliveryLocation();
    setDeliveryLocationDraft({
      coordinates,
      label: storedLocation?.label || locationLabel || t("selectedAddress"),
      address: storedLocation?.address ?? {},
    });
  }, [
    coordinates,
    deliveryLocationDialogOpen,
    deliveryLocationDraft,
    locationLabel,
    t,
  ]);

  const applyModeChange = useCallback(
    (
      nextMode: BranchSearchMode,
      confirmation?: { addressId?: string; deliveryLocation?: ReturnType<typeof getStoredDeliveryLocation> },
    ) => {
      setMode(nextMode);
      setStoredCheckoutTypePreference(nextMode);

      const preference: HomeFulfillmentPreference =
        nextMode === "pickup"
          ? { mode: "pickup" }
          : {
              mode: "delivery",
              ...(confirmation?.addressId
                ? { addressId: confirmation.addressId }
                : {}),
              ...(confirmation?.deliveryLocation
                ? { deliveryLocation: confirmation.deliveryLocation }
                : {}),
            };
      setStoredHomeFulfillmentPreference(preference, fulfillmentPreferenceScope);
      clearLegacyHomeCheckoutTypePreference({
        restaurantId: fulfillmentPreferenceRestaurantId,
      });

      if (selectedBranch) {
        persistSelectedBranch(
          {
            ...selectedBranch,
            settings: selectedBranch.settings ?? undefined,
          },
          setUser,
          {
            orderType: checkoutTypeToOrderType(nextMode),
          },
        );
      }
    },
    [
      fulfillmentPreferenceRestaurantId,
      fulfillmentPreferenceScope,
      selectedBranch,
      setUser,
    ],
  );

  const resolveConfirmedDeliveryAddress = useCallback(
    (
      savedAddresses: Awaited<ReturnType<typeof fetchAddresses>>,
      preferredAddressId?: string | null,
      allowConfirmedPreferenceFallback = false,
    ) => {
      if (!userId) return null;

      const addressId = resolveConfirmedSavedDeliveryAddressId({
        addresses: savedAddresses,
        storedAddressId:
          preferredAddressId ??
          getStoredSelectedDeliveryAddressId(userId, selectedAddressScope),
        branch: selectedBranch,
        allowConfirmedPreferenceFallback,
      });

      if (!addressId) return null;

      const savedAddress = savedAddresses.find(({ id }) => id === addressId);
      const deliveryLocation = savedAddress
        ? savedDeliveryAddressToStoredLocation(savedAddress)
        : null;
      if (!deliveryLocation) return null;

      setStoredSelectedDeliveryAddressId(
        userId,
        addressId,
        selectedAddressScope,
      );

      return { addressId, deliveryLocation };
    },
    [selectedAddressScope, selectedBranch, userId],
  );

  useEffect(() => {
    if (!isDeliveryLocationHydrated || authLoading) return;

    const scopeKey = JSON.stringify(fulfillmentPreferenceScope);
    if (hydratedFulfillmentScopeRef.current === scopeKey) return;
    hydratedFulfillmentScopeRef.current = scopeKey;

    const validationSequence = addressValidationSequenceRef.current + 1;
    addressValidationSequenceRef.current = validationSequence;
    const scopedPreference = getStoredHomeFulfillmentPreference(
      fulfillmentPreferenceScope,
    );
    const legacyMode = getStoredHomeCheckoutTypePreference({
      restaurantId: fulfillmentPreferenceRestaurantId,
    });
    const requestedMode =
      scopedPreference?.mode ??
      legacyMode ??
      (availableModes.length === 1 ? availableModes[0] : undefined);

    if (!requestedMode) {
      setFulfillmentChoiceOpen(
        typeof window.matchMedia !== "function" ||
          window.matchMedia("(min-width: 768px)").matches,
      );
      setDeliveryAddressStatus("idle");
      return;
    }

    if (requestedMode !== "delivery" || !availableModes.includes("delivery")) {
      applyModeChange("pickup");
      setFulfillmentChoiceOpen(false);
      setDeliveryAddressStatus("idle");
      return;
    }

    if (!hasAddressBookSession) {
      const deliveryLocation =
        scopedPreference?.mode === "delivery"
          ? scopedPreference.deliveryLocation ?? storedDeliveryLocation
          : storedDeliveryLocation;
      if (
        deliveryLocation &&
        isConfirmedGuestDeliveryLocation(deliveryLocation, selectedBranch)
      ) {
        acceptCoordinates(
          deliveryLocation,
          deliveryLocation.label,
          deliveryLocation.address,
        );
        setDeliveryAddressStatus("confirmed");
        applyModeChange("delivery", { deliveryLocation });
      } else if (availableModes.length === 1) {
        setDeliveryAddressStatus("required");
        setDeliveryLocationDialogOpen(true);
      } else {
        applyModeChange("pickup");
        setDeliveryAddressStatus("idle");
      }
      return;
    }

    void (async () => {
      try {
        setIsCheckingDeliveryAddresses(true);
        const savedAddresses = await fetchAddresses({ get });
        if (addressValidationSequenceRef.current !== validationSequence) return;

        const confirmed = resolveConfirmedDeliveryAddress(
          savedAddresses,
          scopedPreference?.mode === "delivery"
            ? scopedPreference.addressId
            : undefined,
          scopedPreference?.mode === "delivery",
        );
        if (!confirmed) {
          if (userId) {
            clearStoredSelectedDeliveryAddressId(userId, selectedAddressScope);
          }
          if (availableModes.length === 1) {
            setDeliveryAddressStatus("required");
            setAddressModalOpen(true);
          } else {
            applyModeChange("pickup");
            setDeliveryAddressStatus("idle");
          }
          return;
        }

        acceptCoordinates(
          confirmed.deliveryLocation,
          confirmed.deliveryLocation.label,
          confirmed.deliveryLocation.address,
        );
        setDeliveryAddressStatus("confirmed");
        applyModeChange("delivery", confirmed);
      } catch {
        if (addressValidationSequenceRef.current !== validationSequence) return;
        if (availableModes.length === 1) {
          setDeliveryAddressStatus("required");
          setAddressModalOpen(true);
        } else {
          applyModeChange("pickup");
          setDeliveryAddressStatus("idle");
        }
      } finally {
        if (addressValidationSequenceRef.current === validationSequence) {
          setIsCheckingDeliveryAddresses(false);
        }
      }
    })();
  }, [
    acceptCoordinates,
    applyModeChange,
    authLoading,
    availableModes,
    fulfillmentPreferenceRestaurantId,
    fulfillmentPreferenceScope,
    get,
    hasAddressBookSession,
    isDeliveryLocationHydrated,
    resolveConfirmedDeliveryAddress,
    selectedAddressScope,
    selectedBranch,
    setDeliveryAddressStatus,
    storedDeliveryLocation,
    userId,
  ]);

  const handleModeChange = async (nextMode: BranchSearchMode) => {
    if (nextMode !== "delivery") {
      setAddressModalOpen(false);
      setDeliveryLocationDialogOpen(false);
      applyModeChange(nextMode);
      return;
    }

    if (hasAddressBookSession) {
      try {
        setIsCheckingDeliveryAddresses(true);
        const savedAddresses = await fetchAddresses({ get });
        const confirmed = resolveConfirmedDeliveryAddress(savedAddresses);

        if (!confirmed) {
          setDeliveryAddressStatus("required");
          setAddressModalOpen(true);
          toast.info(t("addDeliveryAddressFirst"));
          return;
        }

        acceptCoordinates(
          confirmed.deliveryLocation,
          confirmed.deliveryLocation.label,
          confirmed.deliveryLocation.address,
        );
        setDeliveryAddressStatus("confirmed");
        applyModeChange(nextMode, confirmed);
        return;
      } catch {
        toast.error(t("addressCheckFailed"));
        return;
      } finally {
        setIsCheckingDeliveryAddresses(false);
      }
    }

    const deliveryLocation = getStoredDeliveryLocation();
    if (!isConfirmedGuestDeliveryLocation(deliveryLocation, selectedBranch)) {
      setDeliveryLocationDialogOpen(true);
      return;
    }

    setDeliveryAddressStatus("confirmed");
    applyModeChange(nextMode, { deliveryLocation });
  };

  const handleRequiredFulfillmentChoice = async (
    nextMode: BranchSearchMode,
  ) => {
    await handleModeChange(nextMode);
    const storedPreference = getStoredHomeFulfillmentPreference(
      fulfillmentPreferenceScope,
    );
    if (nextMode === "pickup" || storedPreference?.mode === "delivery") {
      setFulfillmentChoiceOpen(false);
    }
  };

  const handleFindNearbyBranches = () => {
    setShowResults(true);

    if (!coordinates) {
      requestLocation();
    }
  };

  const handleFindFood = async () => {
    if (mode !== "delivery") {
      router.push("/items");
      return;
    }

    if (hasAddressBookSession) {
      try {
        setIsCheckingDeliveryAddresses(true);
        const savedAddresses = await fetchAddresses({ get });
        const confirmedAddressId =
          resolveConfirmedDeliveryAddress(savedAddresses);

        if (!confirmedAddressId) {
          setDeliveryAddressStatus("required");
          setAddressModalOpen(true);
          toast.info(t("addDeliveryAddressFirst"));
          return;
        }
      } catch {
        toast.error(t("addressCheckFailed"));
        return;
      } finally {
        setIsCheckingDeliveryAddresses(false);
      }
    } else if (
      requiresDeliveryAddressCapture({
        usesSavedAddresses: false,
        hasGuestLocation: hasCompleteGuestDeliveryAddress,
      })
    ) {
      setDeliveryLocationDialogOpen(true);
      return;
    }

    router.push("/items");
  };

  const handleUseCurrentLocation = () => {
    setShowResults(true);
    requestLocation();
  };

  const handleSelectSearchLocation = (
    nextCoordinates: { lat: number; lng: number },
    label?: string,
    details?: GoogleAddressDetails,
  ) => {
    if (mode === "delivery" || deliveryLocationDialogOpen) {
      if (
        !details?.street?.trim() ||
        !details.houseNumber?.trim() ||
        !details.postalCode?.trim() ||
        !details.city?.trim()
      ) {
        toast.error(t("completeDeliveryAddress"));
        return;
      }

      setDeliveryLocationDraft({
        coordinates: nextCoordinates,
        label: label || t("selectedAddress"),
        address: details,
      });
      setDeliveryLocationDialogOpen(true);
      return;
    }

    acceptCoordinates(nextCoordinates, label || t("selectedAddress"), details);
    setShowResults(true);
  };

  const handleSelectDeliveryLocation = (
    nextCoordinates: GoogleLatLngLiteral,
    label?: string,
    details?: GoogleAddressDetails,
  ) => {
    setDeliveryLocationDraft({
      coordinates: nextCoordinates,
      label: label || t("selectedAddress"),
      address: {
        street: details?.street || "",
        houseNumber: details?.houseNumber || "",
        postalCode: details?.postalCode || "",
        city: details?.city || "",
        state: details?.state || "",
        country: details?.country || "",
      },
    });
  };

  const updateDeliveryLocationDraft = (
    field: keyof GoogleAddressDetails,
    value: string,
  ) => {
    setDeliveryLocationDraft((current) =>
      current
        ? {
            ...current,
            coordinates: null,
            label: "",
            address: { ...current.address, [field]: value },
          }
        : current,
    );
  };

  const confirmDeliveryLocation = async () => {
    if (
      !deliveryLocationDraft ||
      !deliveryLocationDraft.address.street?.trim() ||
      !deliveryLocationDraft.address.houseNumber?.trim() ||
      !deliveryLocationDraft.address.postalCode?.trim() ||
      !deliveryLocationDraft.address.city?.trim()
    ) {
      toast.error(t("completeDeliveryAddress"));
      return;
    }

    setIsConfirmingDeliveryLocation(true);
    try {
      const resolution = await resolveExactDeliveryAddress(
        deliveryLocationDraft.address,
      );
      if (resolution.status !== "exact") {
        toast.error(
          resolution.status === "unavailable"
            ? t("addressCheckFailed")
            : t("addressNotRecognized"),
        );
        return;
      }

      const confirmedLocation = {
        ...resolution.coordinates,
        label: resolution.label,
        address: resolution.address,
      };
      if (!isConfirmedGuestDeliveryLocation(confirmedLocation, selectedBranch)) {
        toast.error(t("outsideDeliveryArea"));
        return;
      }

      setDeliveryAddressStatus("confirmed");
      acceptCoordinates(
        resolution.coordinates,
        resolution.label,
        resolution.address,
      );
      setDeliveryLocationDialogOpen(false);
      setDeliveryLocationDraft(null);
      setFulfillmentChoiceOpen(false);
      applyModeChange("delivery", { deliveryLocation: confirmedLocation });
      setShowResults(true);
    } finally {
      setIsConfirmingDeliveryLocation(false);
    }
  };

  const handleSelectBranch = (branch: NearbyBranch) => {
    const orderType = getOrderType(mode);

    persistSelectedBranch(nearbyBranchToBranchRecord(branch), setUser, {
      orderType,
    });

    toast.success(
      t("branchSelected", {
        branch: branch.name,
        mode:
          mode === "pickup" ? t("pickupPanelTitle") : t("deliveryPanelTitle"),
      }),
    );
    setShowResults(false);
  };

  return (
    <main className="relative flex min-h-[620px] w-full items-center overflow-hidden pb-10 pt-7 md:pb-14 md:pt-9 lg:min-h-[660px]">
      <div className="absolute inset-0 z-0">
        <ResilientImage
          src={resolvedHeroImage}
          alt={t("heroImageAlt")}
          fill
          className="object-cover"
          sizes="100vw"
          quality={82}
          priority
          fallback="hero"
        />
      </div>
      <div className="absolute inset-0 z-0 bg-gradient-to-r from-black/70 via-black/38 to-black/12" />

      <div className="relative z-10 mx-auto grid w-full max-w-[1440px] items-center gap-8 px-5 sm:px-6 md:-translate-y-4 lg:grid-cols-[minmax(0,1fr)_480px] lg:-translate-y-6 lg:px-8 2xl:px-10">
        <div className="max-w-[720px] text-white">
          {/* Restaurant name intentionally hidden from the banner per design request. */}

          <h1 className="max-w-[680px] text-[42px] font-black leading-[0.96] tracking-[-0.025em] text-white sm:text-[54px] lg:text-[64px]">
            {title || t("deliveryTitle")}
          </h1>

          <p className="mt-5 max-w-[560px] text-base font-medium leading-7 text-white/86 lg:text-lg">
            {description || t("description")}
          </p>

          <div className="mt-5 grid max-w-[660px] gap-2.5 sm:grid-cols-3">
            <div className="rounded-[18px] bg-white/13 p-3 ring-1 ring-white/18 backdrop-blur">
              <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-full bg-white text-primary">
                <Clock3 size={16} />
              </div>
              <p className="text-sm font-bold text-white">{t("freshTitle")}</p>
              <p className="mt-1 line-clamp-2 text-xs leading-5 text-white/72">
                {t("freshDescription")}
              </p>
            </div>

            <div className="rounded-[18px] bg-white/13 p-3 ring-1 ring-white/18 backdrop-blur">
              <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-full bg-white text-primary">
                <MapPinned size={16} />
              </div>
              <p className="text-sm font-bold text-white">
                {t("trackingTitle")}
              </p>
              <p className="mt-1 line-clamp-2 text-xs leading-5 text-white/72">
                {t("trackingDescription")}
              </p>
            </div>

            <div className="rounded-[18px] bg-white/13 p-3 ring-1 ring-white/18 backdrop-blur">
              <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-full bg-white text-primary">
                <BadgePercent size={16} />
              </div>
              <p className="text-sm font-bold text-white">{t("offersTitle")}</p>
              <p className="mt-1 line-clamp-2 text-xs leading-5 text-white/72">
                {t("offersDescription")}
              </p>
            </div>
          </div>
        </div>

        <div className="w-full rounded-[26px] bg-white p-5 shadow-[0_24px_80px_rgba(17,24,39,0.22)] ring-1 ring-black/5 md:p-6">
          <div className="mb-5">
            <h2 className="text-2xl font-black tracking-normal text-[#171717]">
              {isSingleBranchRestaurant
                ? singleBranchPanelTitle
                : orderPanelTitle}
            </h2>
          </div>

          {availableModes.length > 0 ? (
            <div className="mb-6 grid grid-cols-2 rounded-2xl bg-[#F5F5F5] p-1">
              {availableModes.map((nextMode) => (
                <button
                  key={nextMode}
                  type="button"
                  onClick={() => void handleModeChange(nextMode)}
                  disabled={
                    isCheckingDeliveryAddresses && nextMode === "delivery"
                  }
                  className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition-all disabled:cursor-not-allowed disabled:opacity-70 ${
                    mode === nextMode
                      ? "bg-primary text-white shadow-sm"
                      : "text-[#757575] hover:bg-white"
                  }`}
                >
                  {nextMode === "delivery" ? (
                    <Truck size={17} />
                  ) : (
                    <ShoppingBag size={17} />
                  )}
                  {nextMode === "delivery"
                    ? t("deliveryPanelTitle")
                    : t("pickupPanelTitle")}
                </button>
              ))}
            </div>
          ) : null}

          {selectedBranch ? (
            <div className="mb-4 flex flex-col gap-3 rounded-xl border border-primary/15 bg-primary/5 p-4 md:flex-row md:items-center md:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-primary">
                  <Store size={18} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#111827]">
                    {selectedBranch.name}
                  </p>
                  <p className="mt-1 text-xs text-[#6B7280]">
                    {selectedOrderLabel || t("selectedBranch")}
                  </p>
                  {mode === "delivery" && selectedDeliveryAddress ? (
                    <p className="mt-1 text-xs font-medium text-primary">
                      {selectedDeliveryAddress}
                    </p>
                  ) : null}
                </div>
              </div>
              {showBranchLocationControls ? (
                <button
                  type="button"
                  onClick={handleFindNearbyBranches}
                  className="h-10 rounded-xl border border-primary/20 bg-white px-4 text-sm font-semibold text-primary transition hover:bg-primary/5"
                >
                  {t("changeBranch")}
                </button>
              ) : null}
            </div>
          ) : null}

          <FulfillmentChoiceDialog
            open={fulfillmentChoiceOpen}
            availableModes={availableModes}
            busy={isCheckingDeliveryAddresses}
            onSelect={handleRequiredFulfillmentChoice}
          />

          <AddressModal
            open={addressModalOpen}
            onOpenChange={setAddressModalOpen}
            onSuccess={(address) => {
              const addressId = address?.id ? String(address.id) : null;
              if (userId && addressId) {
                setStoredSelectedDeliveryAddressId(
                  userId,
                  addressId,
                  selectedAddressScope,
                );
              }
              setDeliveryAddressStatus("confirmed");
              setAddressModalOpen(false);
              setFulfillmentChoiceOpen(false);
              applyModeChange("delivery", {
                ...(addressId ? { addressId } : {}),
              });
              toast.success(t("deliveryAddressSaved"));
            }}
          />

          <Dialog
            open={deliveryLocationDialogOpen}
            onOpenChange={setDeliveryLocationDialogOpen}
          >
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
              <DialogHeader>
                <DialogTitle>{t("selectDeliveryLocationFirst")}</DialogTitle>
                <DialogDescription>
                  {t("selectDeliveryMapFirst")}
                </DialogDescription>
              </DialogHeader>
              <AddressLocationPicker
                coordinates={
                  deliveryLocationDraft
                    ? deliveryLocationDraft.coordinates
                    : coordinates
                }
                locationLabel={deliveryLocationDraft?.label ?? locationLabel}
                onSelectLocation={handleSelectDeliveryLocation}
                onUseCurrentLocation={requestLocation}
                isLocating={permissionState === "requesting"}
                mapOpen
                showMapToggle={false}
              />
              {deliveryLocationDraft ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-sm font-medium text-gray-700">
                    <span>{t("street")}</span>
                    <AddressAutocompleteInput
                      id="hero-delivery-street"
                      value={deliveryLocationDraft.address.street ?? ""}
                      onChange={(value) =>
                        updateDeliveryLocationDraft("street", value)
                      }
                      onSelect={handleSelectDeliveryLocation}
                      ariaLabel={t("street")}
                      autoComplete="section-fulfillment shipping address-line1"
                      className="h-11 w-full rounded-xl border border-gray-200 pl-11 pr-3 outline-none focus:border-primary"
                    />
                  </label>
                  <label className="space-y-1 text-sm font-medium text-gray-700">
                    <span>{t("houseNumber")}</span>
                    <input
                      value={deliveryLocationDraft.address.houseNumber ?? ""}
                      onChange={(event) =>
                        updateDeliveryLocationDraft(
                          "houseNumber",
                          event.target.value,
                        )
                      }
                      className="h-11 w-full rounded-xl border border-gray-200 px-3 outline-none focus:border-primary"
                    />
                  </label>
                  <label className="space-y-1 text-sm font-medium text-gray-700">
                    <span>{t("postalCode")}</span>
                    <input
                      value={deliveryLocationDraft.address.postalCode ?? ""}
                      onChange={(event) =>
                        updateDeliveryLocationDraft(
                          "postalCode",
                          event.target.value,
                        )
                      }
                      className="h-11 w-full rounded-xl border border-gray-200 px-3 outline-none focus:border-primary"
                    />
                  </label>
                  <label className="space-y-1 text-sm font-medium text-gray-700">
                    <span>{t("city")}</span>
                    <input
                      value={deliveryLocationDraft.address.city ?? ""}
                      onChange={(event) =>
                        updateDeliveryLocationDraft("city", event.target.value)
                      }
                      className="h-11 w-full rounded-xl border border-gray-200 px-3 outline-none focus:border-primary"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={confirmDeliveryLocation}
                    disabled={isConfirmingDeliveryLocation}
                    className="h-11 rounded-xl bg-primary px-5 font-semibold text-white disabled:opacity-60 sm:col-span-2"
                  >
                    {isConfirmingDeliveryLocation
                      ? t("checkingDeliveryAddress")
                      : t("confirmDeliveryAddress")}
                  </button>
                </div>
              ) : null}
              {errorMessage ? (
                <p className="rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
                  {errorMessage}
                </p>
              ) : null}
            </DialogContent>
          </Dialog>

          {showBranchLocationControls ? (
            <div ref={branchSearchRef} className="relative">
              <AddressLocationPicker
                coordinates={coordinates}
                locationLabel={locationLabel}
                onSelectLocation={handleSelectSearchLocation}
                onUseCurrentLocation={handleUseCurrentLocation}
                isLocating={permissionState === "requesting"}
                showSelectedLabel={false}
                actionsBelow
                trailingAction={
                  <button
                    type="button"
                    onClick={() => void handleFindFood()}
                    className="inline-flex h-[49px] min-w-0 items-center justify-center whitespace-nowrap rounded-xl border border-primary/20 bg-white px-2.5 text-xs font-semibold text-primary transition hover:bg-primary/5 sm:px-4 sm:text-sm"
                  >
                    {t("findFood")}
                  </button>
                }
              />

              {showResults ? (
                <div className="mt-4 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-[0_18px_45px_rgba(0,0,0,0.14)]">
                  {errorMessage ? (
                    <div className="px-5 py-6 text-sm text-gray-600">
                      {errorMessage || t("locationUnavailable")}
                    </div>
                  ) : nearbyQuery.isFetching ? (
                    <div className="flex items-center justify-center gap-2 px-5 py-8 text-sm text-gray-500">
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
                      {t("findingNearbyBranches")}
                    </div>
                  ) : filteredBranches.length === 0 && coordinates ? (
                    <div className="px-5 py-8 text-center text-sm text-gray-500">
                      {t("noNearbyBranches", {
                        mode:
                          mode === "pickup"
                            ? t("pickupPanelTitle")
                            : t("deliveryPanelTitle"),
                      })}
                    </div>
                  ) : (
                    <div className="max-h-[min(320px,36vh)] divide-y divide-gray-100 overflow-y-auto">
                      {filteredBranches.map((branch) => {
                        const available = isBranchCurrentlyAvailable(branch);

                        return (
                          <button
                            key={branch.id}
                            type="button"
                            onClick={() => handleSelectBranch(branch)}
                            className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition hover:bg-orange-50/50"
                          >
                            <div className="min-w-0">
                              <h4 className="truncate text-sm font-semibold text-gray-900">
                                {branch.name}
                              </h4>
                              <p className="mt-1 line-clamp-2 text-xs leading-5 text-gray-500">
                                {formatBranchAddress(branch)}
                              </p>
                              <p className="mt-2 text-xs font-semibold text-primary">
                                {available
                                  ? t("available")
                                  : branch.availability?.reason ||
                                    t("availabilityLimited")}
                              </p>
                            </div>
                            <span className="shrink-0 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                              {t("selectBranch")}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
};
