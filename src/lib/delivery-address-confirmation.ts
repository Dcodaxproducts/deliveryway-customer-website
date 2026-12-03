import type {
  GoogleAddressComponent,
  GoogleAddressDetails,
  GoogleGeocoderResult,
  GoogleLatLngLiteral,
  GoogleMapsApi,
} from "@/types/google-maps";

export type DeliveryAddressResolution =
  | {
      status: "exact";
      coordinates: GoogleLatLngLiteral;
      label: string;
      address: GoogleAddressDetails;
    }
  | { status: "not-found" | "ambiguous" | "unavailable" };

const getComponent = (
  components: GoogleAddressComponent[] | undefined,
  type: string,
) => components?.find((component) => component.types.includes(type))?.long_name ?? "";

export const parseGoogleAddress = (
  components: GoogleAddressComponent[] | undefined,
): GoogleAddressDetails => ({
  street: getComponent(components, "route"),
  houseNumber: getComponent(components, "street_number"),
  postalCode: getComponent(components, "postal_code"),
  city:
    getComponent(components, "locality") ||
    getComponent(components, "postal_town") ||
    getComponent(components, "administrative_area_level_2") ||
    getComponent(components, "sublocality"),
  state: getComponent(components, "administrative_area_level_1"),
  country: getComponent(components, "country"),
});

const normalizeIdentityPart = (value?: string) =>
  (value ?? "")
    .trim()
    .toLocaleLowerCase("de-DE")
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\bstr\.(?=\s|$)/g, "strasse")
    .replace(/\bstraße\b/g, "strasse")
    .replace(/[^a-z0-9]+/g, "");

export const normalizeDeliveryAddress = (address: GoogleAddressDetails) => ({
  street: address.street?.trim() ?? "",
  houseNumber: address.houseNumber?.trim() ?? "",
  postalCode: address.postalCode?.trim() ?? "",
  city: address.city?.trim() ?? "",
  state: address.state?.trim() ?? "",
  country: address.country?.trim() ?? "",
});

export const isExactDeliveryAddressMatch = (
  requested: GoogleAddressDetails,
  resolved: GoogleAddressDetails,
) =>
  (["street", "houseNumber", "postalCode", "city"] as const).every(
    (field) =>
      normalizeIdentityPart(requested[field]) !== "" &&
      normalizeIdentityPart(requested[field]) ===
        normalizeIdentityPart(resolved[field]),
  );

export const formatDeliveryAddressQuery = (address: GoogleAddressDetails) => {
  const normalized = normalizeDeliveryAddress(address);
  return `${normalized.street} ${normalized.houseNumber}, ${normalized.postalCode} ${normalized.city}`;
};

const getExactResult = (
  result: GoogleGeocoderResult,
  requested: GoogleAddressDetails,
) => {
  const address = parseGoogleAddress(result.address_components);
  const location = result.geometry?.location;
  if (!location || !isExactDeliveryAddressMatch(requested, address)) return null;

  return {
    status: "exact" as const,
    coordinates: { lat: location.lat(), lng: location.lng() },
    label: result.formatted_address ?? formatDeliveryAddressQuery(address),
    address,
  };
};

export const resolveExactDeliveryAddress = (
  requestedAddress: GoogleAddressDetails,
  googleMaps: GoogleMapsApi | undefined =
    typeof window === "undefined" ? undefined : window.google,
): Promise<DeliveryAddressResolution> => {
  const requested = normalizeDeliveryAddress(requestedAddress);
  if (!isExactDeliveryAddressMatch(requested, requested)) {
    return Promise.resolve({ status: "not-found" });
  }
  if (!googleMaps) return Promise.resolve({ status: "unavailable" });

  return new Promise((resolve) => {
    const geocoder = new googleMaps.maps.Geocoder();
    geocoder.geocode(
      { address: formatDeliveryAddressQuery(requested) },
      (results, status) => {
        if (
          status !== googleMaps.maps.GeocoderStatus.OK ||
          !results?.length
        ) {
          resolve({ status: "not-found" });
          return;
        }

        const exactResults = results
          .map((result) => getExactResult(result, requested))
          .filter((result): result is NonNullable<typeof result> => Boolean(result));

        resolve(
          exactResults.length === 1
            ? exactResults[0]
            : { status: exactResults.length === 0 ? "not-found" : "ambiguous" },
        );
      },
    );
  });
};
