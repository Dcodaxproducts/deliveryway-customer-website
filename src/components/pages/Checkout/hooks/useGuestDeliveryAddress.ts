"use client";

import { useEffect, useState } from "react";

import {
  getGuestDeliveryAddressFromStoredLocation,
  hasGuestDeliveryAddress,
} from "@/components/pages/Checkout/utils/guest-delivery-address";
import { getStoredDeliveryLocation } from "@/lib/delivery-location";
import type { CheckoutAddressValues } from "@/validations/checkout";

export const EMPTY_GUEST_DELIVERY_ADDRESS: CheckoutAddressValues = {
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

export const useGuestDeliveryAddress = (isGuest: boolean) => {
  const [address, setAddress] = useState<CheckoutAddressValues>(
    EMPTY_GUEST_DELIVERY_ADDRESS,
  );

  useEffect(() => {
    if (!isGuest) return;

    const storedAddress = getGuestDeliveryAddressFromStoredLocation(
      getStoredDeliveryLocation(),
    );

    if (!storedAddress) return;

    setAddress((currentAddress) =>
      hasGuestDeliveryAddress(currentAddress) ? currentAddress : storedAddress,
    );
  }, [isGuest]);

  return [address, setAddress] as const;
};
