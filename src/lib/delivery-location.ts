import {
  safeGetLocalStorageItem,
  safeRemoveLocalStorageItem,
  safeSetLocalStorageItem,
} from "@/lib/browser-storage";
import type {
  GoogleAddressDetails,
  GoogleLatLngLiteral,
} from "@/types/google-maps";
import { hasStreetName } from "@/lib/address-validation";

const DELIVERY_LOCATION_STORAGE_KEY = "deliveryway:last-user-location";
const SELECTED_DELIVERY_ADDRESS_STORAGE_PREFIX =
  "deliveryway:selected-delivery-address";

export type StoredDeliveryLocation = GoogleLatLngLiteral & {
  label?: string;
  address?: GoogleAddressDetails;
};

export type SavedDeliveryAddressCandidate = {
  id: string;
  street?: string;
  houseNumber?: string;
  area?: string;
  postalCode?: string;
  city?: string;
  lat?: string;
  lng?: string;
  isDefault?: boolean;
};

export type SelectedDeliveryAddressScope = {
  hostname?: string | null;
  restaurantId?: string | null;
  branchId?: string | null;
};

type DeliveryCoverageBranch = {
  address?: {
    lat?: number | string | null;
    lng?: number | string | null;
  } | null;
  settings?: {
    deliveryConfig?: unknown;
  } | null;
};

type AcceptDeliveryCoordinates = (
  coordinates: GoogleLatLngLiteral,
  label?: string,
  address?: GoogleAddressDetails,
) => void;

const normalizeAddressField = (value?: string) => value?.trim() || undefined;

export const acceptManualSearchLocation = ({
  acceptCoordinates,
  coordinates,
  label,
  address,
  fallbackLabel,
}: {
  acceptCoordinates: AcceptDeliveryCoordinates;
  coordinates: GoogleLatLngLiteral;
  label?: string;
  address?: GoogleAddressDetails;
  fallbackLabel: string;
}) => {
  const normalizedAddress = address
    ? {
        street: normalizeAddressField(address.street),
        houseNumber: normalizeAddressField(address.houseNumber),
        postalCode: normalizeAddressField(address.postalCode),
        city: normalizeAddressField(address.city),
        state: normalizeAddressField(address.state),
        country: normalizeAddressField(address.country),
      }
    : undefined;

  acceptCoordinates(
    coordinates,
    normalizeAddressField(label) ?? fallbackLabel,
    normalizedAddress,
  );
};

export const hasRequiredDeliveryAddress = (
  location: StoredDeliveryLocation | null,
) =>
  Boolean(
    hasStreetName(location?.address?.street) &&
      location.address.houseNumber?.trim() &&
      location.address.city?.trim(),
  );

export const formatStoredDeliveryAddress = (
  location: StoredDeliveryLocation | null,
) => {
  if (!location?.address) return location?.label?.trim() ?? "";

  const streetLine = [
    location.address.street?.trim(),
    location.address.houseNumber?.trim(),
  ]
    .filter(Boolean)
    .join(" ");
  const cityLine = [
    location.address.postalCode?.trim(),
    location.address.city?.trim(),
  ]
    .filter(Boolean)
    .join(" ");

  return [streetLine, cityLine].filter(Boolean).join(", ");
};

export const requiresDeliveryAddressCapture = ({
  usesSavedAddresses,
  savedAddressCount = 0,
  hasGuestLocation = false,
}: {
  usesSavedAddresses: boolean;
  savedAddressCount?: number;
  hasGuestLocation?: boolean;
}) =>
  usesSavedAddresses ? savedAddressCount === 0 : !hasGuestLocation;

const isFiniteCoordinate = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value);

const isStoredDeliveryLocation = (
  value: unknown,
): value is StoredDeliveryLocation => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const location = value as Record<string, unknown>;

  return (
    isFiniteCoordinate(location.lat) &&
    isFiniteCoordinate(location.lng) &&
    (location.label === undefined || typeof location.label === "string") &&
    (location.address === undefined ||
      (typeof location.address === "object" &&
        location.address !== null &&
        !Array.isArray(location.address)))
  );
};

export const getStoredDeliveryLocation = () => {
  const stored = safeGetLocalStorageItem(DELIVERY_LOCATION_STORAGE_KEY);

  if (!stored) return null;

  try {
    const parsed = JSON.parse(stored) as unknown;
    return isStoredDeliveryLocation(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

export const setStoredDeliveryLocation = (
  location: StoredDeliveryLocation,
) => {
  safeSetLocalStorageItem(
    DELIVERY_LOCATION_STORAGE_KEY,
    JSON.stringify(location),
  );
};

export const clearStoredDeliveryLocation = () => {
  safeRemoveLocalStorageItem(DELIVERY_LOCATION_STORAGE_KEY);
};

const normalizeScopePart = (value?: string | null) =>
  encodeURIComponent(value?.trim().toLowerCase() || "unknown");

const getSelectedDeliveryAddressStorageKey = (
  userId: string,
  scope?: SelectedDeliveryAddressScope,
) =>
  scope
    ? `${SELECTED_DELIVERY_ADDRESS_STORAGE_PREFIX}:v2:${normalizeScopePart(scope.hostname)}:${normalizeScopePart(scope.restaurantId)}:${normalizeScopePart(scope.branchId)}:${encodeURIComponent(userId)}`
    : `${SELECTED_DELIVERY_ADDRESS_STORAGE_PREFIX}:${userId}`;

export const getStoredSelectedDeliveryAddressId = (
  userId: string,
  scope?: SelectedDeliveryAddressScope,
) => safeGetLocalStorageItem(getSelectedDeliveryAddressStorageKey(userId, scope));

export const getLegacyStoredSelectedDeliveryAddressId = (userId: string) =>
  safeGetLocalStorageItem(getSelectedDeliveryAddressStorageKey(userId));

export const clearStoredSelectedDeliveryAddressId = (
  userId: string,
  scope?: SelectedDeliveryAddressScope,
) => {
  safeRemoveLocalStorageItem(getSelectedDeliveryAddressStorageKey(userId, scope));
  if (scope) {
    safeRemoveLocalStorageItem(getSelectedDeliveryAddressStorageKey(userId));
  }
};

export const setStoredSelectedDeliveryAddressId = (
  userId: string,
  addressId: string,
  scope?: SelectedDeliveryAddressScope,
) => {
  safeSetLocalStorageItem(
    getSelectedDeliveryAddressStorageKey(userId, scope),
    addressId,
  );

  // Checkout still consumes the customer-scoped legacy key. Keep it in sync
  // while Home uses the stricter storefront scope above.
  if (scope) {
    safeSetLocalStorageItem(
      getSelectedDeliveryAddressStorageKey(userId),
      addressId,
    );
  }
};

const getFiniteNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const getRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const calculateDistanceKm = (
  first: { lat: number; lng: number },
  second: { lat: number; lng: number },
) => {
  const earthRadiusKm = 6371;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(second.lat - first.lat);
  const longitudeDelta = toRadians(second.lng - first.lng);
  const latitudeA = toRadians(first.lat);
  const latitudeB = toRadians(second.lat);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(latitudeA) *
      Math.cos(latitudeB) *
      Math.sin(longitudeDelta / 2) ** 2;

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
};

const isPointInPolygon = (
  point: { lat: number; lng: number },
  polygon: unknown,
) => {
  if (!Array.isArray(polygon) || polygon.length < 3) return false;

  const coordinates = polygon
    .map((entry) => {
      const coordinate = getRecord(entry);
      const lat = getFiniteNumber(coordinate?.lat);
      const lng = getFiniteNumber(coordinate?.lng);
      return lat === null || lng === null ? null : { lat, lng };
    })
    .filter((entry): entry is { lat: number; lng: number } => Boolean(entry));

  if (coordinates.length < 3) return false;

  let inside = false;
  for (let index = 0, previous = coordinates.length - 1; index < coordinates.length; previous = index++) {
    const currentPoint = coordinates[index];
    const previousPoint = coordinates[previous];
    const intersects =
      currentPoint.lng > point.lng !== previousPoint.lng > point.lng &&
      point.lat <
        ((previousPoint.lat - currentPoint.lat) *
          (point.lng - currentPoint.lng)) /
          (previousPoint.lng - currentPoint.lng) +
          currentPoint.lat;

    if (intersects) inside = !inside;
  }

  return inside;
};

const isAddressInsideDeliveryArea = (
  address: SavedDeliveryAddressCandidate,
  branch?: DeliveryCoverageBranch | null,
) => {
  const deliveryConfig = getRecord(branch?.settings?.deliveryConfig);
  if (!deliveryConfig) return true;

  const addressLat = getFiniteNumber(address.lat);
  const addressLng = getFiniteNumber(address.lng);
  if (addressLat === null || addressLng === null) return false;

  const mode = String(deliveryConfig.mode || "RADIUS").toUpperCase();
  if (mode === "POSTAL_CODE") {
    const postalCode = address.postalCode?.trim().toLowerCase();
    return Boolean(
      postalCode &&
        Array.isArray(deliveryConfig.postalCodeRules) &&
        deliveryConfig.postalCodeRules.some((entry) => {
          const rule = getRecord(entry);
          return String(rule?.postalCode || "").trim().toLowerCase() === postalCode;
        }),
    );
  }

  if (mode === "ZONE") {
    return (
      Array.isArray(deliveryConfig.zones) &&
      deliveryConfig.zones.some((entry) =>
        isPointInPolygon(
          { lat: addressLat, lng: addressLng },
          getRecord(entry)?.polygon,
        ),
      )
    );
  }

  const branchLat = getFiniteNumber(branch?.address?.lat);
  const branchLng = getFiniteNumber(branch?.address?.lng);
  if (branchLat === null || branchLng === null) return false;

  const distanceKm = calculateDistanceKm(
    { lat: addressLat, lng: addressLng },
    { lat: branchLat, lng: branchLng },
  );

  if (mode === "ZONE_BANDS") {
    return (
      Array.isArray(deliveryConfig.zoneBands) &&
      deliveryConfig.zoneBands.some((entry) => {
        const band = getRecord(entry);
        const fromKm = getFiniteNumber(band?.fromKm);
        const toKm = getFiniteNumber(band?.toKm);
        return (
          fromKm !== null &&
          toKm !== null &&
          distanceKm >= fromKm &&
          distanceKm <= toKm
        );
      })
    );
  }

  const radiusKm = getFiniteNumber(deliveryConfig.radiusKm);
  return radiusKm !== null && radiusKm >= 0 && distanceKm <= radiusKm;
};

export const isConfirmedGuestDeliveryLocation = (
  location: StoredDeliveryLocation | null,
  branch?: DeliveryCoverageBranch | null,
) => {
  if (!location || !hasRequiredDeliveryAddress(location)) return false;

  return isAddressInsideDeliveryArea(
    {
      id: "guest-location",
      street: location.address?.street,
      houseNumber: location.address?.houseNumber,
      postalCode: location.address?.postalCode,
      city: location.address?.city,
      lat: String(location.lat),
      lng: String(location.lng),
    },
    branch,
  );
};

export const savedDeliveryAddressToStoredLocation = (
  address: SavedDeliveryAddressCandidate,
): StoredDeliveryLocation | null => {
  const lat = getFiniteNumber(address.lat);
  const lng = getFiniteNumber(address.lng);
  if (lat === null || lng === null) return null;

  const location: StoredDeliveryLocation = {
    lat,
    lng,
    address: {
      street: address.street,
      houseNumber: address.houseNumber || address.area,
      postalCode: address.postalCode,
      city: address.city,
    },
  };

  return hasRequiredDeliveryAddress(location) ? location : null;
};

export const resolveConfirmedSavedDeliveryAddressId = ({
  addresses,
  storedAddressId,
  branch,
  allowConfirmedPreferenceFallback = false,
}: {
  addresses: SavedDeliveryAddressCandidate[];
  storedAddressId: string | null;
  branch?: DeliveryCoverageBranch | null;
  allowConfirmedPreferenceFallback?: boolean;
}) => {
  const selectedAddress = storedAddressId
    ? addresses.find(({ id }) => id === storedAddressId)
    : allowConfirmedPreferenceFallback
      ? addresses.find(({ isDefault }) => isDefault) ??
        (addresses.length === 1 ? addresses[0] : undefined)
      : undefined;
  if (!selectedAddress) return null;

  const lat = getFiniteNumber(selectedAddress.lat);
  const lng = getFiniteNumber(selectedAddress.lng);
  const hasCompleteAddress = Boolean(
    hasStreetName(selectedAddress.street) &&
      (selectedAddress.houseNumber?.trim() || selectedAddress.area?.trim()) &&
      selectedAddress.city?.trim() &&
      lat !== null &&
      lng !== null,
  );

  return hasCompleteAddress && isAddressInsideDeliveryArea(selectedAddress, branch)
    ? selectedAddress.id
    : null;
};

export const resolvePreferredSavedDeliveryAddressId = ({
  addresses,
  location,
  storedAddressId,
}: {
  addresses: SavedDeliveryAddressCandidate[];
  location: StoredDeliveryLocation | null;
  storedAddressId: string | null;
}) => {
  if (storedAddressId && addresses.some(({ id }) => id === storedAddressId)) {
    return storedAddressId;
  }

  if (location) {
    const coordinateMatch = addresses.find((address) => {
      const lat = Number(address.lat);
      const lng = Number(address.lng);

      return (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        Math.abs(lat - location.lat) < 0.00001 &&
        Math.abs(lng - location.lng) < 0.00001
      );
    });

    if (coordinateMatch) {
      return coordinateMatch.id;
    }
  }

  return (
    addresses.find(({ isDefault }) => isDefault)?.id ??
    (addresses.length === 1 ? addresses[0].id : null)
  );
};
