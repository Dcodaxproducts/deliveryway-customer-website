import { describe, expect, it } from "vitest";

import {
  isExactDeliveryAddressMatch,
  resolveExactDeliveryAddress,
} from "@/lib/delivery-address-confirmation";
import type {
  GoogleAddressComponent,
  GoogleGeocoderResult,
  GoogleMapsApi,
} from "@/types/google-maps";

const components = ({
  street = "Katernberger Straße",
  houseNumber = "7-9",
  postalCode = "45327",
  city = "Essen",
}: Partial<Record<"street" | "houseNumber" | "postalCode" | "city", string>> = {}): GoogleAddressComponent[] => [
  { long_name: street, short_name: street, types: ["route"] },
  { long_name: houseNumber, short_name: houseNumber, types: ["street_number"] },
  { long_name: postalCode, short_name: postalCode, types: ["postal_code"] },
  { long_name: city, short_name: city, types: ["locality"] },
  { long_name: "Deutschland", short_name: "DE", types: ["country"] },
];

const result = (
  addressComponents = components(),
  lat = 51.496563,
  lng = 7.0480415,
): GoogleGeocoderResult => ({
  formatted_address: "Katernberger Str. 7-9, 45327 Essen, Deutschland",
  address_components: addressComponents,
  geometry: { location: { lat: () => lat, lng: () => lng } },
});

const googleMapsWithResults = (
  results: GoogleGeocoderResult[] | null,
  status = "OK",
): GoogleMapsApi =>
  ({
    maps: {
      Geocoder: class {
        geocode(
          _request: unknown,
          callback: (value: GoogleGeocoderResult[] | null, serviceStatus: string) => void,
        ) {
          callback(results, status);
        }
      },
      GeocoderStatus: { OK: "OK", ZERO_RESULTS: "ZERO_RESULTS" },
    },
  }) as unknown as GoogleMapsApi;

const requested = {
  street: "Katernberger Straße",
  houseNumber: "7-9",
  postalCode: "45327",
  city: "Essen",
};

describe("delivery address confirmation", () => {
  it("accepts one exact normalized result and returns its coordinate identity", async () => {
    await expect(
      resolveExactDeliveryAddress(requested, googleMapsWithResults([result()])),
    ).resolves.toEqual(
      expect.objectContaining({
        status: "exact",
        coordinates: { lat: 51.496563, lng: 7.0480415 },
        address: expect.objectContaining(requested),
      }),
    );
  });

  it("rejects coordinates whose resolved city does not match edited fields", async () => {
    expect(
      isExactDeliveryAddressMatch(requested, {
        ...requested,
        city: "Oberhausen",
      }),
    ).toBe(false);
    await expect(
      resolveExactDeliveryAddress(
        requested,
        googleMapsWithResults([result(components({ city: "Oberhausen" }), 51.516348, 6.8754387)]),
      ),
    ).resolves.toEqual({ status: "not-found" });
  });

  it("rejects ambiguous and not-found addresses", async () => {
    await expect(
      resolveExactDeliveryAddress(
        requested,
        googleMapsWithResults([result(), result(components(), 51.496564, 7.048042)]),
      ),
    ).resolves.toEqual({ status: "ambiguous" });
    await expect(
      resolveExactDeliveryAddress(requested, googleMapsWithResults(null, "ZERO_RESULTS")),
    ).resolves.toEqual({ status: "not-found" });
  });
});
