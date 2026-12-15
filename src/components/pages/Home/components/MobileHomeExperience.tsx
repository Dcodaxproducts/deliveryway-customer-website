"use client";

import { ResilientImage } from "@/components/common/ResilientImage";
import Link from "next/link";
import { Bell, MapPin, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { BrandLogo } from "@/components/common/BrandLogo";
import { getDealImage } from "@/components/pages/Home/utils/customer-deal-cart";
import { isDealActive } from "@/components/pages/Home/utils/customer-deals-formatters";
import { PromotionalItemsSection } from "@/components/pages/Home/components/PromotionalItemsSection";
import { CustomerDealsSection } from "@/components/pages/Home/components/CustomerDealsSection";
import { MobileStorefrontRail } from "@/components/pages/Home/components/MobileStorefrontRail";
import { AddressLocationPicker } from "@/components/common/branch-selector/AddressLocationPicker";
import { AddressAutocompleteInput } from "@/components/common/branch-selector/AddressAutocompleteInput";
import { FulfillmentChoiceDialog } from "@/components/pages/Home/components/FulfillmentChoiceDialog";
import { FulfillmentModeSelector } from "@/components/pages/Home/components/FulfillmentModeSelector";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LoadingSkeleton } from "@/components/ui/loading-skeleton";
import { resolveHttpsImageUrl } from "@/lib/image-fallback";
import type { Branding } from "@/types/branding";
import type { HomeCategory } from "@/types/home";
import type { CustomerDeal } from "@/types/customer-deals";
import type { CheckoutType, MenuItem } from "@/components/pages/Items/types";
import type { CheckoutTypePreference } from "@/lib/checkout-type-preference";
import type { StoredDeliveryLocation } from "@/lib/delivery-location";
import { resolveExactDeliveryAddress } from "@/lib/delivery-address-confirmation";
import type {
  GoogleAddressDetails,
  GoogleLatLngLiteral,
} from "@/types/google-maps";

type MobileDeliveryLocationDraft = {
  coordinates: GoogleLatLngLiteral | null;
  label: string;
  address: GoogleAddressDetails;
};

type MobileHomeExperienceProps = {
  restaurantName: string;
  tagline: string;
  heroImage?: string | null;
  branding: Branding;
  branch: { name?: string | null } | null;
  categories: HomeCategory[];
  categoriesLoading: boolean;
  categoriesError?: boolean;
  onRetryCategories?: () => void;
  promotionalItems: MenuItem[];
  promotionalItemsLoading: boolean;
  deals: CustomerDeal[];
  dealsLoading?: boolean;
  dealsError?: boolean;
  addingDealId?: string | null;
  branchId?: string | null;
  onAddDeal?: (deal: CustomerDeal, selectedMenuItemIds?: string[]) => void;
  currency?: string | null;
  checkoutType?: CheckoutType;
  availableCheckoutTypes?: CheckoutTypePreference[];
  onCheckoutTypeChange?: (
    checkoutType: CheckoutTypePreference,
    deliveryLocation?: StoredDeliveryLocation,
  ) => boolean | "external" | void | Promise<boolean | "external" | void>;
  requiresFulfillmentChoice?: boolean;
  onDeliveryCaptureCancel?: () => void;
  renderFulfillmentSelector?: boolean;
  fulfillmentSelector?: ReactNode;
  desktopHeroPlacement?: boolean;
};

const getCategoryImage = (category: HomeCategory) =>
  category.imageUrl && category.imageUrl.startsWith("http")
    ? category.imageUrl
    : "/burger.png";

const getFeaturedDeal = (deals: CustomerDeal[]) =>
  deals.find(isDealActive) ?? deals[0] ?? null;

export function MobileHomeExperience({
  restaurantName,
  tagline,
  heroImage,
  branding,
  branch,
  categories,
  categoriesLoading,
  categoriesError = false,
  onRetryCategories,
  promotionalItems,
  promotionalItemsLoading,
  deals,
  dealsLoading = false,
  dealsError = false,
  addingDealId = null,
  branchId = null,
  onAddDeal,
  currency,
  checkoutType = "delivery",
  availableCheckoutTypes = ["delivery", "pickup"],
  onCheckoutTypeChange,
  requiresFulfillmentChoice = false,
  onDeliveryCaptureCancel,
  renderFulfillmentSelector = true,
  fulfillmentSelector,
  desktopHeroPlacement = false,
}: MobileHomeExperienceProps) {
  const router = useRouter();
  const t = useTranslations("home.mobile");
  const heroT = useTranslations("home.hero");
  const [selectedCheckoutType, setSelectedCheckoutType] =
    useState<CheckoutTypePreference>(checkoutType);
  const [deliveryLocationDialogOpen, setDeliveryLocationDialogOpen] =
    useState(false);
  const [fulfillmentChoiceOpen, setFulfillmentChoiceOpen] = useState(false);
  const [deliveryLocationDraft, setDeliveryLocationDraft] =
    useState<MobileDeliveryLocationDraft | null>(null);
  const [isConfirmingDeliveryLocation, setIsConfirmingDeliveryLocation] =
    useState(false);

  useEffect(() => {
    setSelectedCheckoutType(checkoutType);
  }, [checkoutType]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") {
      setFulfillmentChoiceOpen(false);
      return;
    }

    const mediaQuery = window.matchMedia("(max-width: 767px)");
    const syncChoiceVisibility = () => {
      setFulfillmentChoiceOpen(requiresFulfillmentChoice && mediaQuery.matches);
    };

    syncChoiceVisibility();
    mediaQuery.addEventListener("change", syncChoiceVisibility);
    return () => mediaQuery.removeEventListener("change", syncChoiceVisibility);
  }, [requiresFulfillmentChoice]);
  const hasActiveDeals = deals.some(isDealActive);
  const featuredDeal = getFeaturedDeal(deals);
  const featuredImage = featuredDeal ? getDealImage(featuredDeal) : null;
  const bannerImage = resolveHttpsImageUrl(
    featuredImage || heroImage || branding.assets.bannerImage,
    "/burger.png",
  );
  const branchLabel = branch?.name || restaurantName;
  const visibleCategories = categories.slice(0, 10);
  const handleCheckoutTypeSelect = async (option: CheckoutTypePreference) => {
    const result = await onCheckoutTypeChange?.(option);
    if (result === "external") return false;
    if (result === false) {
      if (option === "delivery") setDeliveryLocationDialogOpen(true);
      return false;
    }

    setSelectedCheckoutType(option);
    setFulfillmentChoiceOpen(false);
    return true;
  };
  useEffect(() => {
    const requestDelivery = () => {
      if (
        typeof window.matchMedia === "function" &&
        window.matchMedia("(max-width: 767px)").matches
      ) {
        void handleCheckoutTypeSelect("delivery");
      }
    };
    window.addEventListener("deliveryway:request-delivery", requestDelivery);
    return () =>
      window.removeEventListener(
        "deliveryway:request-delivery",
        requestDelivery,
      );
  });

  const handleSelectDeliveryLocation = (
    coordinates: GoogleLatLngLiteral,
    label?: string,
    details?: GoogleAddressDetails,
  ) => {
    setDeliveryLocationDraft({
      coordinates,
      label: label || heroT("selectedAddress"),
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
            address:
              field === "street"
                ? {
                    street: value,
                    houseNumber: "",
                    postalCode: "",
                    city: "",
                    state: "",
                    country: "",
                  }
                : { ...current.address, [field]: value },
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
      toast.error(heroT("completeDeliveryAddress"));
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
            ? heroT("addressCheckFailed")
            : heroT("outsideDeliveryArea"),
        );
        return;
      }

      const confirmedLocation: StoredDeliveryLocation = {
        ...resolution.coordinates,
        label: resolution.label,
        address: resolution.address,
      };
      if (onCheckoutTypeChange?.("delivery", confirmedLocation) === false) {
        toast.error(heroT("outsideDeliveryArea"));
        return;
      }

      setSelectedCheckoutType("delivery");
      setFulfillmentChoiceOpen(false);
      setDeliveryLocationDialogOpen(false);
      setDeliveryLocationDraft(null);
    } finally {
      setIsConfirmingDeliveryLocation(false);
    }
  };
  return (
    <div className="min-h-screen bg-[#f7f3ef] pb-8 md:contents">
      <section className="relative overflow-hidden rounded-b-[34px] bg-primary px-5 pb-8 pt-5 text-white shadow-[0_18px_45px_rgba(206,24,27,0.24)] md:hidden">
        <div className="absolute -right-14 top-8 h-40 w-40 rounded-full bg-white/10" />
        <div className="absolute -left-20 bottom-0 h-44 w-44 rounded-full bg-black/10" />

        <div className="relative z-10 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/70">
              {t("deliverTo")}
            </p>
            <div className="mt-1 flex max-w-[250px] items-center gap-2">
              <MapPin className="h-4 w-4 shrink-0" />
              <p className="truncate text-sm font-bold">{branchLabel}</p>
            </div>
          </div>

          <Link
            href="/notifications"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white ring-1 ring-white/20"
            aria-label={t("notifications")}
          >
            <Bell className="h-5 w-5" />
          </Link>
        </div>

        <div className="relative z-10 mt-6 flex items-center gap-3">
          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-white shadow-sm">
            <BrandLogo
              restaurantLogoUrl={branding.logo.light || branding.logo.default}
              alt={t("restaurantLogo", { restaurant: restaurantName })}
              fill
              className="object-contain"
            />
          </div>
          <div className="min-w-0">
            <p className="text-[15px] font-medium text-white/80">
              {t("whatWouldYouLike")}
            </p>
            <h1 className="mt-1 line-clamp-2 max-w-[300px] text-[30px] font-black leading-[1.08]">
              {restaurantName}
            </h1>
          </div>
        </div>
      </section>

      <section
        className={`sticky top-[var(--storefront-sticky-offset,64px)] z-40 border-b border-black/5 bg-[#f7f3ef]/95 px-4 pb-3 pt-3 shadow-[0_8px_22px_rgba(31,23,18,0.08)] backdrop-blur-xl supports-[backdrop-filter]:bg-[#f7f3ef]/88 md:z-20 md:w-full md:max-w-[480px] md:border-0 md:bg-transparent md:p-0 md:shadow-none md:backdrop-blur-none ${
          desktopHeroPlacement
            ? "md:absolute md:right-6 md:top-[390px] lg:right-[max(2rem,calc((100vw-1440px)/2+2rem))] lg:top-[250px]"
            : "md:relative md:top-auto md:mx-auto md:my-6 md:px-0"
        }`}
        aria-label={heroT("orderPanelTitle")}
      >
        {fulfillmentSelector ??
          (renderFulfillmentSelector ? (
          <FulfillmentModeSelector
            availableModes={availableCheckoutTypes}
            selectedMode={selectedCheckoutType}
            label={heroT("fulfillmentSelectionLabel")}
            deliveryLabel={heroT("deliveryPanelTitle")}
            pickupLabel={heroT("pickupPanelTitle")}
            selectedAnnouncement={heroT("selectedFulfillment", {
              mode:
                selectedCheckoutType === "delivery"
                  ? heroT("deliveryPanelTitle")
                  : heroT("pickupPanelTitle"),
            })}
            onSelect={handleCheckoutTypeSelect}
            showLabel
          />
          ) : null)}

        <button
          type="button"
          onClick={() => router.push("/items")}
          className="mt-2 flex h-12 w-full items-center gap-3 rounded-2xl border border-black/[0.04] bg-white px-4 text-left text-sm font-semibold text-gray-500 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:hidden"
        >
          <Search
            className="h-5 w-5 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span className="truncate">{t("searchPlaceholder")}</span>
        </button>
      </section>

      <div className="md:hidden">
      <FulfillmentChoiceDialog
        open={fulfillmentChoiceOpen}
        availableModes={availableCheckoutTypes}
        busy={isConfirmingDeliveryLocation}
        onSelect={async (mode) => {
          await handleCheckoutTypeSelect(mode);
        }}
      />

      <Dialog
        open={deliveryLocationDialogOpen}
        onOpenChange={(open) => {
          setDeliveryLocationDialogOpen(open);
          if (!open) onDeliveryCaptureCancel?.();
        }}
      >
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{heroT("selectDeliveryLocationFirst")}</DialogTitle>
            <DialogDescription>
              {heroT("selectDeliveryMapFirst")}
            </DialogDescription>
          </DialogHeader>
          <AddressLocationPicker
            coordinates={deliveryLocationDraft?.coordinates ?? null}
            locationLabel={deliveryLocationDraft?.label}
            onSelectLocation={handleSelectDeliveryLocation}
            mapOpen
            showCurrentLocationAction={false}
            showMapToggle={false}
            requireStructuredAddress
            requestScope={branchId ?? "mobile-home-delivery"}
          />
          {deliveryLocationDraft ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(
                [
                  ["street", "street"],
                  ["houseNumber", "houseNumber"],
                  ["postalCode", "postalCode"],
                  ["city", "city"],
                ] as const
              ).map(([field, label]) => (
                <label
                  key={field}
                  className="space-y-1 text-sm font-medium text-gray-700"
                >
                  <span>{heroT(label)}</span>
                  {field === "street" ? (
                    <AddressAutocompleteInput
                      id="mobile-delivery-street"
                      value={deliveryLocationDraft.address.street ?? ""}
                      onChange={(value) =>
                        updateDeliveryLocationDraft("street", value)
                      }
                      onSelect={handleSelectDeliveryLocation}
                      ariaLabel={heroT("street")}
                      autoComplete="section-fulfillment shipping address-line1"
                      requestScope={branchId ?? "mobile-home-delivery"}
                      className="h-11 w-full rounded-xl border border-gray-200 pl-11 pr-3 outline-none focus:border-primary"
                    />
                  ) : (
                    <input
                      value={deliveryLocationDraft.address[field] ?? ""}
                      onChange={(event) =>
                        updateDeliveryLocationDraft(field, event.target.value)
                      }
                      className="h-11 w-full rounded-xl border border-gray-200 px-3 outline-none focus:border-primary"
                    />
                  )}
                </label>
              ))}
              <button
                type="button"
                onClick={confirmDeliveryLocation}
                disabled={isConfirmingDeliveryLocation}
                className="h-11 rounded-xl bg-primary px-5 font-semibold text-white disabled:opacity-60 sm:col-span-2"
              >
                {isConfirmingDeliveryLocation
                  ? heroT("checkingDeliveryAddress")
                  : heroT("confirmDeliveryAddress")}
              </button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {categoriesLoading ? (
        <section className="px-4 pt-4" aria-hidden="true">
          <MobileStorefrontRail variant="categories">
            {[1, 2, 3, 4].map((item) => (
                <span
                  key={item}
                  className="flex w-20 flex-col items-center gap-2"
                >
                <LoadingSkeleton className="h-16 w-16 rounded-full bg-white" />
                <LoadingSkeleton className="h-3 w-14 rounded bg-white" />
              </span>
            ))}
          </MobileStorefrontRail>
        </section>
      ) : categoriesError ? (
        <section className="px-4 pt-4">
          <div
            role="status"
            className="flex min-h-24 items-center justify-between gap-4 rounded-2xl bg-white px-4 py-4 shadow-sm"
          >
            <p className="text-sm font-medium text-gray-600">
              {t("categoriesError")}
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-9 shrink-0 rounded-full px-4 text-sm"
              onClick={onRetryCategories}
            >
              {t("retry")}
            </Button>
          </div>
        </section>
      ) : visibleCategories.length > 0 ? (
        <section className="px-4 pt-4">
          <MobileStorefrontRail
            variant="categories"
            aria-label={t("categories")}
          >
            {visibleCategories.map((category) => (
              <button
                key={category.id}
                type="button"
                  onClick={() =>
                    router.push(`/items?categoryId=${category.id}`)
                  }
                className="storefront-category-tile"
              >
                <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full bg-primary/10">
                  <ResilientImage
                    src={getCategoryImage(category)}
                    alt=""
                    fill
                    sizes="64px"
                    className="object-cover"
                    fallback="brand"
                  />
                </span>
                  <span className="line-clamp-2 text-center">
                    {category.name}
                  </span>
              </button>
            ))}
          </MobileStorefrontRail>
        </section>
      ) : (
        <section className="px-4 pt-4">
          <p className="rounded-2xl bg-white px-4 py-5 text-sm text-gray-500 shadow-sm">
            {t("categoriesEmpty")}
          </p>
        </section>
      )}

        <div className="pt-4">
        <section className="relative z-10 mx-4 overflow-hidden rounded-[28px] bg-[#2b1714] p-5 text-white shadow-[0_18px_45px_rgba(31,23,18,0.18)]">
          <div className="relative z-10 max-w-[60%]">
            <span className="inline-flex rounded-full bg-white/12 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-white/80">
              {t("todayOnly")}
            </span>
            <h2 className="mt-4 text-[23px] font-black leading-[1.08]">
              {featuredDeal?.title || t("featuredTitleFallback")}
            </h2>
            <p className="mt-2 line-clamp-2 text-xs leading-5 text-white/70">
              {featuredDeal?.description ||
                tagline ||
                t("featuredSubtitleFallback")}
            </p>
            <Button
              type="button"
              variant="primary"
              className="mt-5 h-10 rounded-full bg-white px-5 text-primary hover:bg-white/90"
              onClick={() => router.push("/items")}
            >
              {t("orderNow")}
            </Button>
          </div>

          <div className="absolute -right-6 bottom-2 h-[150px] w-[150px] overflow-hidden rounded-full border-[10px] border-white/10 bg-white/10">
            <ResilientImage
              src={bannerImage}
              alt={featuredDeal?.title || t("featuredTitleFallback")}
              fill
              className="object-cover"
              sizes="150px"
              fallback="deal"
            />
          </div>
        </section>

        <PromotionalItemsSection
          items={promotionalItems}
          isLoading={promotionalItemsLoading}
          currency={currency}
          compact
          checkoutType={selectedCheckoutType}
        />

        <CustomerDealsSection
          deals={deals}
          isLoading={dealsLoading}
          isError={dealsError}
          addingDealId={addingDealId}
          branchId={branchId}
          onAddDeal={onAddDeal}
          compact
          currency={currency}
        />

        {!hasActiveDeals &&
        promotionalItems.length === 0 &&
        !promotionalItemsLoading ? (
          <section>
            <div className="rounded-[28px] bg-white p-6 text-center shadow-[0_16px_34px_rgba(31,41,55,0.07)]">
              <h3 className="text-base font-black text-gray-950">
                {t("browseMenu")}
              </h3>
              <p className="mt-2 text-sm leading-6 text-gray-500">
                {t("recommendationsEmpty")}
              </p>
              <Button
                type="button"
                variant="primary"
                className="mt-5 h-11 rounded-full px-6"
                onClick={() => router.push("/items")}
              >
                {t("exploreFood")}
              </Button>
            </div>
          </section>
        ) : null}
        </div>
      </div>
    </div>
  );
}
