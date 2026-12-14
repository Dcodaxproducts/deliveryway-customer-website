import type {
  GoogleAddressComponent,
  GoogleAddressDetails,
} from "@/types/google-maps";

const getAddressComponent = (
  components: GoogleAddressComponent[] | undefined,
  type: string,
) =>
  components?.find((component) => component.types.includes(type))?.long_name ??
  "";

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");

const getFirstAddressLine = (value: string | undefined) =>
  (value || "").split(",")[0]?.trim() || "";

const stripStreetNumberFromStreet = (street: string, streetNumber: string) => {
  const trimmedStreet = street.trim();
  if (!streetNumber) return trimmedStreet;
  if (
    trimmedStreet.localeCompare(streetNumber.trim(), undefined, {
      sensitivity: "base",
    }) === 0
  ) {
    return "";
  }

  const escapedStreetNumber = escapeRegExp(streetNumber.trim());
  return trimmedStreet
    .replace(new RegExp("^" + escapedStreetNumber + "\\s+", "i"), "")
    .replace(new RegExp("\\s+" + escapedStreetNumber + "$", "i"), "")
    .trim();
};

export const parseGoogleAddressDetails = (
  components: GoogleAddressComponent[] | undefined,
  fallbackLabel?: string,
): GoogleAddressDetails => {
  const streetNumber = getAddressComponent(components, "street_number");
  const route = getAddressComponent(components, "route");
  const city =
    getAddressComponent(components, "locality") ||
    getAddressComponent(components, "postal_town") ||
    getAddressComponent(components, "administrative_area_level_2") ||
    getAddressComponent(components, "sublocality") ||
    getAddressComponent(components, "neighborhood");
  const firstAddressLine = getFirstAddressLine(fallbackLabel);
  const fallbackStreet =
    firstAddressLine.localeCompare(city, undefined, { sensitivity: "base" }) ===
    0
      ? ""
      : stripStreetNumberFromStreet(firstAddressLine, streetNumber);

  return {
    street: route || fallbackStreet,
    houseNumber: streetNumber,
    postalCode: getAddressComponent(components, "postal_code"),
    city,
    state: getAddressComponent(components, "administrative_area_level_1"),
    country: getAddressComponent(components, "country"),
  };
};

export const hasDeliverableGoogleAddress = (details: GoogleAddressDetails) =>
  Boolean(
    details.street?.trim() &&
      details.houseNumber?.trim() &&
      details.postalCode?.trim() &&
      details.city?.trim(),
  );

export const mergeGoogleAddressDetails = (
  primary: GoogleAddressDetails,
  fallback: GoogleAddressDetails,
): GoogleAddressDetails => ({
  street: primary.street?.trim() || fallback.street?.trim() || "",
  houseNumber:
    primary.houseNumber?.trim() || fallback.houseNumber?.trim() || "",
  postalCode:
    primary.postalCode?.trim() || fallback.postalCode?.trim() || "",
  city: primary.city?.trim() || fallback.city?.trim() || "",
  state: primary.state?.trim() || fallback.state?.trim() || "",
  country: primary.country?.trim() || fallback.country?.trim() || "",
});
