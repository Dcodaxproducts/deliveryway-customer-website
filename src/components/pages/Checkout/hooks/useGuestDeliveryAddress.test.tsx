// @vitest-environment jsdom

import React, { useEffect, useState } from "react";
import { render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { useGuestDeliveryAddress } from "@/components/pages/Checkout/hooks/useGuestDeliveryAddress";
import { hasRequiredDeliveryAddress, setStoredDeliveryLocation } from "@/lib/delivery-location";
import { useUserLocation } from "@/hooks/useUserLocation";

const storedLocation = {
  lat: 52.52,
  lng: 13.405,
  label: "Petra Hryhorenka Avenue 33/44, 46000 Berlin",
  address: {
    street: "Petra Hryhorenka Avenue",
    houseNumber: "33/44",
    postalCode: "46000",
    city: "Berlin",
    state: "Berlin",
    country: "Germany",
  },
};

function PromptProbe() {
  const { coordinates, isHydrated } = useUserLocation();
  const [openCount, setOpenCount] = useState(0);

  useEffect(() => {
    if (!isHydrated) return;
    const complete = hasRequiredDeliveryAddress(
      coordinates ? storedLocation : null,
    );
    if (!complete) setOpenCount((count) => count + 1);
  }, [coordinates, isHydrated]);

  return <output data-testid="prompt-count">{openCount}</output>;
}

describe("home-to-checkout delivery address state", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setStoredDeliveryLocation(storedLocation);
  });

  it("hydrates before prompt evaluation so a confirmed modal does not reopen", async () => {
    render(<PromptProbe />);

    await waitFor(() =>
      expect(screen.getByTestId("prompt-count").textContent).toBe("0"),
    );
  });

  it("hydrates the complete structured homepage address into checkout state", async () => {
    const { result } = renderHook(() => useGuestDeliveryAddress(true));

    await waitFor(() => expect(result.current[0].street).toBe("Petra Hryhorenka Avenue"));
    expect(result.current[0]).toMatchObject({
      houseNumber: "33/44",
      postalCode: "46000",
      city: "Berlin",
      state: "Berlin",
      country: "Germany",
      lat: "52.52",
      lng: "13.405",
    });
  });
});
