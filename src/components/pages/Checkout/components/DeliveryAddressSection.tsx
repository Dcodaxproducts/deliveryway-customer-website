"use client";

import {
  type ChangeEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Check, ChevronLeft, ChevronRight, MapPin, Plus } from "lucide-react";
import { AddressLocationPicker } from "@/components/common/branch-selector/AddressLocationPicker";
import { AddressAutocompleteInput } from "@/components/common/branch-selector/AddressAutocompleteInput";
import { AddressModal } from "@/components/forms/AddressModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useHorizontalDragScroll } from "@/components/pages/Checkout/hooks/use-horizontal-drag-scroll";
import { useCheckout } from "@/hooks/useCheckout";
import { useAuth } from "@/hooks/useAuth";
import { formatDisplayAddress } from "@/lib/address-display";
import {
  getStoredDeliveryLocation,
  getStoredSelectedDeliveryAddressId,
  resolvePreferredSavedDeliveryAddressId,
  setStoredSelectedDeliveryAddressId,
} from "@/lib/delivery-location";
import { isReliableGeolocationAccuracy } from "@/lib/geolocation";
import {
  parseReverseGeocodeAddress,
  reverseGeocode,
} from "@/services/geocoding";
import { toast } from "sonner";
import {
  fetchAddresses as fetchProfileAddresses,
  type AddressRecord,
} from "@/services/profile";
import type { CheckoutAddressValues } from "@/validations/checkout";
import type {
  GoogleAddressDetails,
  GoogleLatLngLiteral,
} from "@/types/google-maps";
import { useTranslations } from "next-intl";

interface Props {
  selectedAddress: string | null;
  setSelectedAddress: (value: string) => void;
  isGuest?: boolean;
  guestDeliveryAddress: CheckoutAddressValues;
  setGuestDeliveryAddress: (value: CheckoutAddressValues) => void;
}

export const DELIVERY_ADDRESS_INPUT_IDS = {
  street: "delivery-street",
  houseNumber: "delivery-house-number",
  postalCode: "delivery-postal-code",
  city: "delivery-city",
} as const;

export const shouldApplyDeliveryFieldChange = ({
  isFocused,
  inputType,
}: {
  isFocused: boolean;
  inputType?: string;
}) =>
  isFocused &&
  inputType !== "insertReplacementText" &&
  inputType !== "insertFromAutoFill";

export function DeliveryAddressSection({
  selectedAddress,
  setSelectedAddress,
  isGuest = false,
  guestDeliveryAddress,
  setGuestDeliveryAddress,
}: Props) {
  const t = useTranslations("checkout");
  const addressT = useTranslations("addresses");
  const { token, user } = useAuth();
  const userId = user?.id ?? null;
  const { get } = useCheckout(token);

  const [addresses, setAddresses] = useState<AddressRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const guestCoordinates = useMemo<GoogleLatLngLiteral | null>(() => {
    const lat = Number(guestDeliveryAddress.lat);
    const lng = Number(guestDeliveryAddress.lng);

    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }, [guestDeliveryAddress.lat, guestDeliveryAddress.lng]);
  const guestLocationLabel = [
    [guestDeliveryAddress.street, guestDeliveryAddress.houseNumber]
      .filter(Boolean)
      .join(" "),
    [guestDeliveryAddress.postalCode, guestDeliveryAddress.city]
      .filter(Boolean)
      .join(" "),
  ]
    .filter(Boolean)
    .join(", ");
  const {
    railRef: addressRailRef,
    canScrollLeft,
    canScrollRight,
    updateScrollState,
    dragScrollHandlers,
  } = useHorizontalDragScroll<HTMLDivElement>();

  const updateGuestAddressField = (
    field: keyof CheckoutAddressValues,
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const nativeEvent = event.nativeEvent as InputEvent;
    if (
      !shouldApplyDeliveryFieldChange({
        isFocused: document.activeElement === event.currentTarget,
        inputType: nativeEvent.inputType,
      })
    ) {
      return;
    }

    setGuestDeliveryAddress({
      ...guestDeliveryAddress,
      [field]: event.currentTarget.value,
      lat: "",
      lng: "",
    });
  };

  const fetchAddresses = useCallback(async () => {
    try {
      setLoading(true);
      const addressList = await fetchProfileAddresses({ get });

      setAddresses(addressList);
      if (!selectedAddress) {
        const preferredAddressId = userId
          ? resolvePreferredSavedDeliveryAddressId({
              addresses: addressList,
              location: getStoredDeliveryLocation(),
              storedAddressId: getStoredSelectedDeliveryAddressId(userId),
            })
          : null;

        if (preferredAddressId && userId) {
          setSelectedAddress(preferredAddressId);
          setStoredSelectedDeliveryAddressId(userId, preferredAddressId);
        }
      }

      return addressList;
    } catch (err) {
      return [];
    } finally {
      setLoading(false);
    }
  }, [get, selectedAddress, setSelectedAddress, userId]);

  useEffect(() => {
    if (isGuest) return;

    void fetchAddresses();
  }, [fetchAddresses, isGuest]);

  useEffect(() => {
    requestAnimationFrame(updateScrollState);
  }, [addresses.length, updateScrollState]);

  const handleGetCurrentLocation = async () => {
    if (!navigator.geolocation) {
      return;
    }

    try {
      setLocating(true);

      const position = await new Promise<GeolocationPosition>(
        (resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 0,
          });
        },
      );

      if (!isReliableGeolocationAccuracy(position.coords.accuracy)) {
        toast.error(addressT("unableDetectLocation"));
        return;
      }

      const lat = position.coords.latitude.toString();
      const lng = position.coords.longitude.toString();
      const geocode = await reverseGeocode(
        position.coords.latitude,
        position.coords.longitude,
      );

      const parsedAddress = geocode.ok
        ? parseReverseGeocodeAddress(geocode.address || {}, geocode.displayName)
        : null;

      setGuestDeliveryAddress({
        ...guestDeliveryAddress,
        street: parsedAddress?.street || guestDeliveryAddress.street,
        houseNumber: parsedAddress?.houseNumber || "",
        area: parsedAddress?.houseNumber || parsedAddress?.area || "",
        city: parsedAddress?.city || guestDeliveryAddress.city,
        state: parsedAddress?.state || guestDeliveryAddress.state,
        postalCode:
          parsedAddress?.postalCode || guestDeliveryAddress.postalCode,
        country: parsedAddress?.country || guestDeliveryAddress.country,
        lat,
        lng,
      });
    } catch (err) {
    } finally {
      setLocating(false);
    }
  };

  const handleGuestLocationSelect = useCallback(
    (
      coordinates: GoogleLatLngLiteral,
      label?: string,
      details?: GoogleAddressDetails,
    ) => {
      const street = details?.street?.trim();
      const houseNumber = details?.houseNumber?.trim();
      const postalCode = details?.postalCode?.trim();
      const city = details?.city?.trim();
      const state = details?.state?.trim();
      const country = details?.country?.trim();

      setGuestDeliveryAddress({
        ...guestDeliveryAddress,
        street: street || (details ? "" : label?.trim() || ""),
        houseNumber: houseNumber || "",
        area: houseNumber || "",
        postalCode: postalCode || "",
        city: city || "",
        state: state || "",
        country: country || "",
        lat: String(coordinates.lat),
        lng: String(coordinates.lng),
      });
    },
    [guestDeliveryAddress, setGuestDeliveryAddress],
  );

  const handleAddressCreated = async (address?: { id?: string | number }) => {
    const previousAddressIds = new Set(addresses.map((item) => item.id));
    const addressList = await fetchAddresses();
    const savedAddressId = address?.id ? String(address.id) : "";
    const newAddress =
      addressList.find((item) => item.id === savedAddressId) ||
      addressList.find((item) => !previousAddressIds.has(item.id));

    if (newAddress) {
      setSelectedAddress(newAddress.id);
      if (userId) {
        setStoredSelectedDeliveryAddressId(userId, newAddress.id);
      }
    }
  };

  const scrollAddressPage = (direction: "left" | "right") => {
    const rail = addressRailRef.current;

    if (!rail) return;

    rail.scrollBy({
      left: direction === "left" ? -rail.clientWidth : rail.clientWidth,
      behavior: "smooth",
    });
    window.setTimeout(updateScrollState, 220);
  };

  if (isGuest) {
    return (
      <section className="space-y-6">
        <div className="flex items-center gap-3">
          <MapPin className="text-primary" size={28} />
          <div>
            <h2 className="text-[24px] font-semibold text-gray-900">
              {t("guestDeliveryAddress")}
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              {t("guestDeliveryAddressDescription")}
            </p>
          </div>
        </div>

        <div className="rounded-[22px] border border-gray-100 bg-white p-5 shadow-[0_16px_40px_rgba(15,23,42,0.06)]">
          <AddressLocationPicker
            coordinates={guestCoordinates}
            locationLabel={guestLocationLabel}
            onSelectLocation={handleGuestLocationSelect}
            onUseCurrentLocation={handleGetCurrentLocation}
            isLocating={locating}
            compact
            actionsBelow
            requireStructuredAddress
            requestScope={userId ?? "guest-checkout"}
          />

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor={DELIVERY_ADDRESS_INPUT_IDS.street}
                className="text-sm font-medium text-gray-700"
              >
                {t("street")}
              </label>
              <AddressAutocompleteInput
                id={DELIVERY_ADDRESS_INPUT_IDS.street}
                name={DELIVERY_ADDRESS_INPUT_IDS.street}
                autoComplete="section-delivery shipping address-line1"
                value={guestDeliveryAddress.street}
                onChange={(value) =>
                  setGuestDeliveryAddress({
                    ...guestDeliveryAddress,
                    street: value,
                    houseNumber: "",
                    area: "",
                    postalCode: "",
                    city: "",
                    state: "",
                    country: "",
                    lat: "",
                    lng: "",
                  })
                }
                onSelect={handleGuestLocationSelect}
                requestScope={userId ?? "guest-checkout"}
                ariaLabel={t("street")}
                placeholder={t("streetPlaceholder")}
                className="h-12 w-full rounded-xl border border-gray-200 bg-white pl-11 pr-4 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor={DELIVERY_ADDRESS_INPUT_IDS.houseNumber}
                className="text-sm font-medium text-gray-700"
              >
                {addressT("houseNumber")}
              </label>
              <Input
                id={DELIVERY_ADDRESS_INPUT_IDS.houseNumber}
                name={DELIVERY_ADDRESS_INPUT_IDS.houseNumber}
                autoComplete="section-delivery shipping address-line2"
                value={guestDeliveryAddress.houseNumber}
                onChange={(event) =>
                  updateGuestAddressField("houseNumber", event)
                }
                placeholder={t("houseNumberPlaceholder")}
                className="h-12 rounded-xl border-gray-200"
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor={DELIVERY_ADDRESS_INPUT_IDS.postalCode}
                className="text-sm font-medium text-gray-700"
              >
                {t("postalCode")}
              </label>
              <Input
                id={DELIVERY_ADDRESS_INPUT_IDS.postalCode}
                name={DELIVERY_ADDRESS_INPUT_IDS.postalCode}
                autoComplete="section-delivery shipping postal-code"
                value={guestDeliveryAddress.postalCode}
                onChange={(event) =>
                  updateGuestAddressField("postalCode", event)
                }
                placeholder={t("postalCodePlaceholder")}
                className="h-12 rounded-xl border-gray-200"
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor={DELIVERY_ADDRESS_INPUT_IDS.city}
                className="text-sm font-medium text-gray-700"
              >
                {t("city")}
              </label>
              <Input
                id={DELIVERY_ADDRESS_INPUT_IDS.city}
                name={DELIVERY_ADDRESS_INPUT_IDS.city}
                autoComplete="section-delivery shipping address-level2"
                value={guestDeliveryAddress.city}
                onChange={(event) =>
                  updateGuestAddressField("city", event)
                }
                placeholder={t("cityPlaceholder")}
                className="h-12 rounded-xl border-gray-200"
              />
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      <AddressModal
        open={addressModalOpen}
        onOpenChange={setAddressModalOpen}
        onSuccess={handleAddressCreated}
      />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-[24px] font-semibold text-gray-900">
          {t("deliveryPrompt")}
        </h2>

        <Button
          type="button"
          onClick={() => setAddressModalOpen(true)}
          className="h-9 rounded-[12px] border border-primary/10 bg-primary/5 px-4 text-[13px] font-bold text-primary shadow-none hover:border-primary/30 hover:bg-primary/10"
        >
          <Plus className="mr-1.5 h-3.5 w-3.5 stroke-[3]" />
          {addressT("addNewAddress")}
        </Button>
      </div>

      {/* STATES */}
      {loading ? (
        <p className="text-gray-500">{t("loadingAddresses")}</p>
      ) : addresses.length === 0 ? (
        <p className="text-gray-400">{t("noAddressesFound")}</p>
      ) : addresses.length === 1 ? (
        <div className="pt-3">
          {addresses.map((addr) => {
            const isSelected = selectedAddress === addr.id;
            const addressLabel = formatDisplayAddress(addr);
            const addressTitle =
              addr.houseNumber ||
              addr.area ||
              addr.city ||
              addressT("deliveryAddress");

            return (
              <button
                key={addr.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setSelectedAddress(addr.id);
                  if (userId) {
                    setStoredSelectedDeliveryAddressId(userId, addr.id);
                  }
                }}
                className={`group flex w-full items-center gap-4 rounded-[20px] border p-5 text-left transition-all duration-200 sm:p-6 ${
                  isSelected
                    ? "border-primary/35 bg-primary/[0.035] shadow-[0_16px_40px_rgba(211,18,26,0.10)]"
                    : "border-gray-200 bg-white shadow-[0_12px_32px_rgba(15,23,42,0.07)] hover:border-primary/25"
                }`}
              >
                <span
                  className={`flex size-12 shrink-0 items-center justify-center rounded-2xl transition-colors ${
                    isSelected
                      ? "bg-primary text-white"
                      : "bg-gray-100 text-gray-500 group-hover:bg-primary/10 group-hover:text-primary"
                  }`}
                >
                  <MapPin size={22} strokeWidth={2.4} />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-gray-950">
                      {addressTitle}
                    </span>
                    {addr.isDefault ? (
                      <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
                        {addressT("defaultAddress")}
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-1.5 block text-sm font-medium leading-6 text-gray-600">
                    {addressLabel}
                  </span>
                </span>

                <span
                  className={`flex size-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                    isSelected
                      ? "border-primary bg-primary text-white"
                      : "border-gray-300 bg-white text-transparent"
                  }`}
                >
                  <Check size={15} strokeWidth={3} />
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-[56px_minmax(0,1fr)_56px] items-center gap-4 overflow-visible pt-1">
          <div className="flex justify-start">
            {canScrollLeft ? (
              <button
                type="button"
                aria-label={t("previousDeliveryAddresses")}
                onClick={() => scrollAddressPage("left")}
                className="flex size-11 items-center justify-center rounded-[12px] bg-white text-gray-900 shadow-[0_12px_30px_rgba(15,23,42,0.14)] transition hover:-translate-y-0.5 hover:text-primary"
              >
                <ChevronLeft size={22} strokeWidth={2.5} />
              </button>
            ) : null}
          </div>
          <div className="min-w-0 overflow-visible py-1">
            <div className="-mx-8 overflow-visible px-8 py-7 sm:-mx-10 sm:px-10">
              <div
                ref={addressRailRef}
                role="listbox"
                aria-label={t("savedDeliveryAddresses")}
                tabIndex={0}
                {...dragScrollHandlers}
                className="grid auto-cols-[calc((100%_-_1.25rem)/2)] grid-flow-col grid-rows-1 gap-5 overflow-x-auto scroll-smooth px-4 pb-10 pt-5 [scrollbar-width:none] active:cursor-grabbing [&::-webkit-scrollbar]:hidden"
              >
                {addresses.map((addr) => {
                  const isSelected = selectedAddress === addr.id;
                  const addressLabel = formatDisplayAddress(addr);
                  const addressTitle =
                    addr.houseNumber ||
                    addr.area ||
                    addr.city ||
                    addressT("deliveryAddress");

                  return (
                    <button
                      key={addr.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        setSelectedAddress(addr.id);
                        if (userId) {
                          setStoredSelectedDeliveryAddressId(userId, addr.id);
                        }
                      }}
                      className={`min-h-[124px] w-full snap-start rounded-[18px] border p-6 text-left shadow-[0_20px_48px_rgba(15,23,42,0.13)] transition-all duration-200
                  ${
                    isSelected
                      ? "border-primary bg-primary text-white shadow-[0_22px_52px_rgba(211,18,26,0.30)] hover:-translate-y-0.5"
                      : "border-gray-100 bg-white text-gray-900 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-[0_24px_56px_rgba(15,23,42,0.16)]"
                  }
                `}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          {isSelected ? (
                            <span className="flex items-center gap-2 text-sm font-bold text-white">
                              <span className="flex size-6 items-center justify-center rounded-full border-2 border-white/80">
                                <MapPin size={13} strokeWidth={3} />
                              </span>
                              {addressTitle}
                            </span>
                          ) : null}
                          {addr.isDefault ? (
                            <span
                              className={`ml-auto rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                                isSelected
                                  ? "bg-white/15 text-white"
                                  : "bg-primary/10 text-primary"
                              }`}
                            >
                              {addressT("defaultAddress")}
                            </span>
                          ) : null}
                        </div>

                        <p
                          className={`line-clamp-3 text-sm font-semibold leading-relaxed ${
                            isSelected ? "text-white" : "text-gray-800"
                          }`}
                        >
                          {addressLabel}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="flex justify-end">
            {canScrollRight ? (
              <button
                type="button"
                aria-label={t("nextDeliveryAddresses")}
                onClick={() => scrollAddressPage("right")}
                className="flex size-11 items-center justify-center rounded-[12px] bg-white text-gray-900 shadow-[0_12px_30px_rgba(15,23,42,0.14)] transition hover:-translate-y-0.5 hover:text-primary"
              >
                <ChevronRight size={22} strokeWidth={2.5} />
              </button>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
