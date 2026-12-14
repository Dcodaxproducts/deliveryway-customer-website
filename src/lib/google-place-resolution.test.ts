// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";

import { resolveGooglePlacePrediction } from "@/lib/google-place-resolution";
import type {
  GoogleAddressComponent,
  GoogleGeocoderResult,
  GoogleMapsApi,
  GooglePlaceDetails,
} from "@/types/google-maps";

const component = (long_name: string, types: string[]): GoogleAddressComponent => ({
  long_name,
  short_name: long_name,
  types,
});

const prediction = { place_id: "place-1", description: "Selected place" };
const location = (lat = 51.49, lng = 7.04) => ({
  lat: () => lat,
  lng: () => lng,
});

const createGoogleMaps = ({
  place,
  placeStatus = "OK",
  geocodeResults = [],
  geocodeStatus = "OK",
}: {
  place: GooglePlaceDetails | null;
  placeStatus?: string;
  geocodeResults?: GoogleGeocoderResult[];
  geocodeStatus?: string;
}) => {
  const getDetails = vi.fn((request, callback) => callback(place, placeStatus));
  const geocode = vi.fn((request, callback) =>
    callback(geocodeResults, geocodeStatus),
  );
  const googleMaps = {
    maps: {
      places: {
        PlacesService: class {
          getDetails = getDetails;
        },
        AutocompleteService: class {},
        PlacesServiceStatus: { OK: "OK", ZERO_RESULTS: "ZERO_RESULTS" },
      },
      Geocoder: class {
        geocode = geocode;
      },
      GeocoderStatus: { OK: "OK", ZERO_RESULTS: "ZERO_RESULTS" },
    },
  } as unknown as GoogleMapsApi;
  return { googleMaps, getDetails, geocode };
};

const completeComponents = [
  component("7-9", ["street_number"]),
  component("Katernberger Straße", ["route"]),
  component("45327", ["postal_code"]),
  component("Essen", ["locality"]),
  component("Deutschland", ["country"]),
];

describe("resolveGooglePlacePrediction", () => {
  it("maps a complete place detail without an extra geocode request", async () => {
    const { googleMaps, geocode } = createGoogleMaps({
      place: {
        formatted_address: "Katernberger Straße 7-9, 45327 Essen",
        address_components: completeComponents,
        geometry: { location: location() },
      },
    });

    await expect(resolveGooglePlacePrediction(googleMaps, prediction)).resolves.toMatchObject({
      status: "resolved",
      details: {
        street: "Katernberger Straße",
        houseNumber: "7-9",
        postalCode: "45327",
        city: "Essen",
      },
    });
    expect(geocode).not.toHaveBeenCalled();
  });

  it("fills missing place fields from one place-id geocode", async () => {
    const { googleMaps, geocode } = createGoogleMaps({
      place: {
        formatted_address: "Katernberger Straße 7-9, Essen",
        address_components: completeComponents.filter(
          (entry) => !entry.types.includes("postal_code"),
        ),
        geometry: { location: location() },
      },
      geocodeResults: [
        {
          formatted_address: "Katernberger Straße 7-9, 45327 Essen",
          address_components: completeComponents,
          geometry: { location: location() },
        },
      ],
    });

    const result = await resolveGooglePlacePrediction(googleMaps, prediction);
    expect(result).toMatchObject({
      status: "resolved",
      details: { postalCode: "45327", houseNumber: "7-9" },
    });
    expect(geocode).toHaveBeenCalledWith(
      { placeId: "place-1" },
      expect.any(Function),
    );
  });

  it("keeps city-only and missing-house results incomplete without fabricating a street", async () => {
    const cityComponents = [
      component("Berlin", ["locality"]),
      component("10115", ["postal_code"]),
      component("Deutschland", ["country"]),
    ];
    const { googleMaps } = createGoogleMaps({
      place: {
        formatted_address: "Berlin, Deutschland",
        address_components: cityComponents,
        geometry: { location: location(52.52, 13.405) },
      },
      geocodeResults: [
        {
          formatted_address: "Berlin, Deutschland",
          address_components: cityComponents,
          geometry: { location: location(52.52, 13.405) },
        },
      ],
    });

    await expect(resolveGooglePlacePrediction(googleMaps, prediction)).resolves.toMatchObject({
      status: "incomplete",
      details: { street: "", houseNumber: "", city: "Berlin" },
    });
  });

  it("returns unavailable when Places details cannot be read", async () => {
    const { googleMaps } = createGoogleMaps({
      place: null,
      placeStatus: "REQUEST_DENIED",
    });

    await expect(resolveGooglePlacePrediction(googleMaps, prediction)).resolves.toEqual({
      status: "unavailable",
    });
  });
});
