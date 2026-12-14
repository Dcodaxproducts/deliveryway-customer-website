import {
  hasDeliverableGoogleAddress,
  mergeGoogleAddressDetails,
  parseGoogleAddressDetails,
} from "@/lib/google-address-details";
import type {
  GoogleAddressDetails,
  GoogleLatLngLiteral,
  GoogleMapsApi,
  GooglePlacePrediction,
} from "@/types/google-maps";

export type GooglePlaceResolution =
  | {
      status: "resolved" | "incomplete";
      coordinates: GoogleLatLngLiteral;
      label: string;
      details: GoogleAddressDetails;
    }
  | { status: "unavailable" };

const readCoordinates = (location?: {
  lat: () => number;
  lng: () => number;
}): GoogleLatLngLiteral | null => {
  if (!location) return null;
  const lat = location.lat();
  const lng = location.lng();
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
};

export const resolveGooglePlacePrediction = (
  googleMaps: GoogleMapsApi,
  prediction: GooglePlacePrediction,
): Promise<GooglePlaceResolution> =>
  new Promise((resolve) => {
    const placesService = new googleMaps.maps.places.PlacesService(
      document.createElement("div"),
    );
    placesService.getDetails(
      {
        placeId: prediction.place_id,
        fields: ["address_components", "formatted_address", "geometry"],
      },
      (place, status) => {
        const placeCoordinates = readCoordinates(place?.geometry?.location);
        if (
          status !== googleMaps.maps.places.PlacesServiceStatus.OK ||
          !placeCoordinates
        ) {
          resolve({ status: "unavailable" });
          return;
        }

        const placeLabel = place?.formatted_address ?? prediction.description;
        const placeDetails = parseGoogleAddressDetails(
          place?.address_components,
          placeLabel,
        );
        if (hasDeliverableGoogleAddress(placeDetails)) {
          resolve({
            status: "resolved",
            coordinates: placeCoordinates,
            label: placeLabel,
            details: placeDetails,
          });
          return;
        }

        const geocoder = new googleMaps.maps.Geocoder();
        geocoder.geocode(
          { placeId: prediction.place_id },
          (results, geocoderStatus) => {
            const result = results?.[0];
            const details = mergeGoogleAddressDetails(
              placeDetails,
              parseGoogleAddressDetails(
                result?.address_components,
                result?.formatted_address,
              ),
            );
            const coordinates =
              readCoordinates(result?.geometry?.location) ?? placeCoordinates;
            const label = result?.formatted_address || placeLabel;
            resolve({
              status:
                geocoderStatus === googleMaps.maps.GeocoderStatus.OK &&
                hasDeliverableGoogleAddress(details)
                  ? "resolved"
                  : "incomplete",
              coordinates,
              label,
              details,
            });
          },
        );
      },
    );
  });
