"use client";

import {
  Loader2,
  MapPin,
  MousePointer2,
  Navigation,
  Search,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { useGoogleMaps } from "@/hooks/useGoogleMaps";
import type {
  GoogleAddressComponent,
  GoogleAddressDetails,
  GoogleLatLngLiteral,
  GoogleMapInstance,
  GoogleMarkerInstance,
  GooglePlacePrediction,
} from "@/types/google-maps";

type AddressLocationPickerProps = {
  coordinates: GoogleLatLngLiteral | null;
  locationLabel?: string;
  onSelectLocation: (
    coordinates: GoogleLatLngLiteral,
    label?: string,
    details?: GoogleAddressDetails,
  ) => void;
  onUseCurrentLocation?: () => void;
  isLocating?: boolean;
  compact?: boolean;
  showSelectedLabel?: boolean;
  actionsBelow?: boolean;
  trailingAction?: ReactNode;
  mapOpen?: boolean;
  onMapOpenChange?: (open: boolean) => void;
  showCurrentLocationAction?: boolean;
  showMapToggle?: boolean;
};

const DEFAULT_MAP_CENTER: GoogleLatLngLiteral = {
  lat: 51.1657,
  lng: 10.4515,
};

const MIN_QUERY_LENGTH = 3;

const COORDINATE_QUERY_PATTERN =
  /^\s*(-?(?:\d+(?:\.\d+)?|\.\d+))\s*,\s*(-?(?:\d+(?:\.\d+)?|\.\d+))\s*$/;

export const parseCoordinateQuery = (
  value: string,
): GoogleLatLngLiteral | null => {
  const match = value.match(COORDINATE_QUERY_PATTERN);

  if (!match) return null;

  const lat = Number(match[1]);
  const lng = Number(match[2]);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;

  return { lat, lng };
};

export const shouldFetchAddressPredictions = ({
  isPredictionPanelOpen,
  isReady,
  hasGoogleMaps,
  query,
}: {
  isPredictionPanelOpen: boolean;
  isReady: boolean;
  hasGoogleMaps: boolean;
  query: string;
}) =>
  isPredictionPanelOpen &&
  isReady &&
  hasGoogleMaps &&
  query.length >= MIN_QUERY_LENGTH &&
  !parseCoordinateQuery(query);

const getAddressComponent = (
  components: GoogleAddressComponent[] | undefined,
  type: string,
  name: "long_name" | "short_name" = "long_name",
) =>
  components?.find((component) => component.types.includes(type))?.[name] ?? "";

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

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
    .replace(new RegExp(`^${escapedStreetNumber}\\s+`, "i"), "")
    .replace(new RegExp(`\\s+${escapedStreetNumber}$`, "i"), "")
    .trim();
};

export const parseAddressDetails = (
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

export function AddressLocationPicker({
  coordinates,
  locationLabel,
  onSelectLocation,
  onUseCurrentLocation,
  isLocating = false,
  compact = false,
  showSelectedLabel = true,
  actionsBelow = false,
  trailingAction,
  mapOpen,
  onMapOpenChange,
  showCurrentLocationAction = true,
  showMapToggle = true,
}: AddressLocationPickerProps) {
  const t = useTranslations("locationPicker");
  const { googleMaps, status, errorMessage, isReady } = useGoogleMaps();
  const [query, setQuery] = useState(locationLabel ?? "");
  const [predictions, setPredictions] = useState<GooglePlacePrediction[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isGeocodingQuery, setIsGeocodingQuery] = useState(false);
  const [isPredictionPanelOpen, setIsPredictionPanelOpen] = useState(false);
  const [internalMapOpen, setInternalMapOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const mapElementRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const markerRef = useRef<GoogleMarkerInstance | null>(null);

  const trimmedQuery = query.trim();
  const selectedLabel =
    locationLabel || (coordinates ? t("selectedMapLocation") : "");
  const center = useMemo(
    () => coordinates ?? DEFAULT_MAP_CENTER,
    [coordinates],
  );
  const isMapOpen = mapOpen ?? internalMapOpen;
  const setMapOpenState = useCallback(
    (nextOpen: boolean | ((current: boolean) => boolean)) => {
      const resolvedOpen =
        typeof nextOpen === "function" ? nextOpen(isMapOpen) : nextOpen;

      if (mapOpen === undefined) {
        setInternalMapOpen(resolvedOpen);
      }

      onMapOpenChange?.(resolvedOpen);
    },
    [isMapOpen, mapOpen, onMapOpenChange],
  );

  useEffect(() => {
    setQuery(locationLabel ?? "");
  }, [locationLabel]);

  useEffect(() => {
    if (!isPredictionPanelOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;

      if (!(target instanceof Node)) return;
      if (pickerRef.current?.contains(target)) return;

      setIsPredictionPanelOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsPredictionPanelOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isPredictionPanelOpen]);

  useEffect(() => {
    if (
      !googleMaps ||
      !shouldFetchAddressPredictions({
        isPredictionPanelOpen,
        isReady,
        hasGoogleMaps: true,
        query: trimmedQuery,
      })
    ) {
      setPredictions([]);
      setIsSearching(false);
      return;
    }

    let active = true;
    const timer = window.setTimeout(() => {
      setIsSearching(true);

      const service = new googleMaps.maps.places.AutocompleteService();
      service.getPlacePredictions(
        {
          input: trimmedQuery,
          types: ["geocode"],
        },
        (results, serviceStatus) => {
          if (!active) return;

          setIsSearching(false);
          setPredictions(
            serviceStatus === googleMaps.maps.places.PlacesServiceStatus.OK &&
              results
              ? results.slice(0, 5)
              : [],
          );
          setIsPredictionPanelOpen(true);
        },
      );
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [googleMaps, isPredictionPanelOpen, isReady, trimmedQuery]);

  const reverseGeocode = useCallback(
    (nextCoordinates: GoogleLatLngLiteral) => {
      if (!googleMaps) {
        onSelectLocation(nextCoordinates, t("selectedMapLocation"));
        return;
      }

      const geocoder = new googleMaps.maps.Geocoder();

      geocoder.geocode(
        { location: nextCoordinates },
        (results, geocoderStatus) => {
          const firstResult = results?.[0];
          const label =
            geocoderStatus === googleMaps.maps.GeocoderStatus.OK &&
            firstResult?.formatted_address
              ? firstResult.formatted_address
              : t("selectedMapLocation");

          onSelectLocation(
            nextCoordinates,
            label,
            parseAddressDetails(
              firstResult?.address_components,
              firstResult?.formatted_address,
            ),
          );
        },
      );
    },
    [googleMaps, onSelectLocation],
  );

  const syncMarker = useCallback(
    (nextCoordinates: GoogleLatLngLiteral) => {
      if (!googleMaps || !mapRef.current) return;

      if (!markerRef.current) {
        markerRef.current = new googleMaps.maps.Marker({
          map: mapRef.current,
          position: nextCoordinates,
          draggable: true,
        });

        googleMaps.maps.event.addListener(markerRef.current, "dragend", () => {
          const markerPosition = markerRef.current?.getPosition();

          if (!markerPosition) return;

          reverseGeocode({
            lat: markerPosition.lat(),
            lng: markerPosition.lng(),
          });
        });
      } else {
        markerRef.current.setPosition(nextCoordinates);
      }
    },
    [googleMaps, reverseGeocode],
  );

  useEffect(() => {
    if (!isMapOpen || !isReady || !googleMaps || !mapElementRef.current) {
      return;
    }

    if (!mapRef.current) {
      mapRef.current = new googleMaps.maps.Map(mapElementRef.current, {
        center,
        zoom: coordinates ? 15 : 2,
        disableDefaultUI: false,
        zoomControl: true,
        streetViewControl: false,
        fullscreenControl: false,
        mapTypeControl: false,
      });

      googleMaps.maps.event.addListener(mapRef.current, "click", (event) => {
        if (!event.latLng) return;

        const nextCoordinates = {
          lat: event.latLng.lat(),
          lng: event.latLng.lng(),
        };

        syncMarker(nextCoordinates);
        reverseGeocode(nextCoordinates);
      });
    }

    mapRef.current.setCenter(center);
    mapRef.current.setZoom(coordinates ? 15 : 2);

    if (coordinates) {
      syncMarker(coordinates);
    }
  }, [
    center,
    coordinates,
    googleMaps,
    isReady,
    isMapOpen,
    reverseGeocode,
    syncMarker,
  ]);

  const handleCoordinateSearch = () => {
    const nextCoordinates = parseCoordinateQuery(trimmedQuery);

    if (!nextCoordinates) return false;

    setPredictions([]);
    setIsPredictionPanelOpen(false);
    setQuery(`${nextCoordinates.lat}, ${nextCoordinates.lng}`);
    setMapOpenState(true);
    syncMarker(nextCoordinates);
    reverseGeocode(nextCoordinates);

    return true;
  };

  const applyGeocodeResult = (
    nextCoordinates: GoogleLatLngLiteral,
    label: string,
    components: GoogleAddressComponent[] | undefined,
  ) => {
    setPredictions([]);
    setIsPredictionPanelOpen(false);
    setQuery(label);
    setMapOpenState(true);
    syncMarker(nextCoordinates);
    onSelectLocation(
      nextCoordinates,
      label,
      parseAddressDetails(components, label),
    );
  };

  const handleAddressSearch = () => {
    if (handleCoordinateSearch()) return;
    if (!googleMaps || trimmedQuery.length < MIN_QUERY_LENGTH) return;

    setIsGeocodingQuery(true);
    const geocoder = new googleMaps.maps.Geocoder();

    geocoder.geocode({ address: trimmedQuery }, (results, geocoderStatus) => {
      setIsGeocodingQuery(false);

      const firstResult = results?.[0];
      const location = firstResult?.geometry?.location;

      if (
        geocoderStatus !== googleMaps.maps.GeocoderStatus.OK ||
        !firstResult ||
        !location
      ) {
        setIsPredictionPanelOpen(false);
        return;
      }

      applyGeocodeResult(
        {
          lat: location.lat(),
          lng: location.lng(),
        },
        firstResult.formatted_address || trimmedQuery,
        firstResult.address_components,
      );
    });
  };

  const handlePredictionSelect = (prediction: GooglePlacePrediction) => {
    if (!googleMaps) return;

    setPredictions([]);
    setIsPredictionPanelOpen(false);
    setQuery(prediction.description);

    const placesService = new googleMaps.maps.places.PlacesService(
      document.createElement("div"),
    );
    placesService.getDetails(
      {
        placeId: prediction.place_id,
        fields: ["address_components", "formatted_address", "geometry"],
      },
      (place, placeStatus) => {
        const location = place?.geometry?.location;

        if (
          placeStatus !== googleMaps.maps.places.PlacesServiceStatus.OK ||
          !location
        ) {
          return;
        }

        const nextCoordinates = {
          lat: location.lat(),
          lng: location.lng(),
        };

        onSelectLocation(
          nextCoordinates,
          place.formatted_address ?? prediction.description,
          parseAddressDetails(
            place.address_components,
            place.formatted_address ?? prediction.description,
          ),
        );
      },
    );
  };

  const unavailableCopy =
    status === "missing-key" ? t("searchUnavailable") : errorMessage;

  return (
    <div ref={pickerRef} className="space-y-3">
      <div
        className={
          actionsBelow
            ? "grid gap-3"
            : "grid gap-3 md:grid-cols-[1fr_auto_auto]"
        }
      >
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
          <input
            type="text"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setIsPredictionPanelOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                handleAddressSearch();
              }
            }}
            onFocus={() => {
              if (predictions.length > 0 || isSearching) {
                setIsPredictionPanelOpen(true);
              }
            }}
            placeholder={t("searchPlaceholder")}
            className="h-[49px] w-full rounded-xl border border-transparent bg-[#F5F5F5] pl-11 pr-12 text-sm text-gray-700 outline-none transition focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/10"
            disabled={status === "missing-key" || status === "error"}
          />

          <button
            type="button"
            onClick={handleAddressSearch}
            disabled={
              isGeocodingQuery ||
              trimmedQuery.length < MIN_QUERY_LENGTH ||
              status === "missing-key" ||
              status === "error"
            }
            aria-label={t("searchAriaLabel")}
            className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg bg-primary text-white transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-primary/35"
          >
            {isGeocodingQuery ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
          </button>

          {isPredictionPanelOpen && (isSearching || predictions.length > 0) && (
            <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-30 max-h-[min(260px,42vh)] overflow-y-auto rounded-2xl border border-gray-100 bg-white shadow-[0_18px_45px_rgba(0,0,0,0.14)]">
              {isSearching ? (
                <div className="flex items-center gap-2 px-4 py-4 text-sm text-gray-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t("searching")}
                </div>
              ) : (
                predictions.map((prediction) => (
                  <button
                    key={prediction.place_id}
                    type="button"
                    onClick={() => handlePredictionSelect(prediction)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-orange-50/60"
                  >
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-[#111827]">
                        {prediction.structured_formatting?.main_text ??
                          prediction.description}
                      </span>
                      <span className="mt-1 block truncate text-xs text-[#6B7280]">
                        {prediction.structured_formatting?.secondary_text ??
                          prediction.description}
                      </span>
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div
          className={
            actionsBelow
              ? `grid gap-2 sm:gap-3 ${trailingAction ? "grid-cols-3" : showCurrentLocationAction && showMapToggle ? "grid-cols-2" : "grid-cols-1"}`
              : "contents"
          }
        >
          {showCurrentLocationAction && onUseCurrentLocation ? (
            <button
              type="button"
              onClick={onUseCurrentLocation}
              disabled={isLocating}
              className="inline-flex h-[49px] min-w-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-primary/20 bg-white px-2.5 text-xs font-semibold text-primary transition hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-70 sm:px-4 sm:text-sm"
            >
              {isLocating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Navigation className="h-4 w-4" />
              )}
              {t("currentLocation")}
            </button>
          ) : null}

          {showMapToggle ? (
            <button
              type="button"
              onClick={() => setMapOpenState((current) => !current)}
              disabled={status === "missing-key" || status === "error"}
              className="inline-flex h-[49px] min-w-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-primary/20 bg-white px-2.5 text-xs font-semibold text-primary transition hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-70 sm:px-4 sm:text-sm"
            >
              <MousePointer2 className="h-4 w-4" />
              {isMapOpen ? t("hideMap") : t("pickOnMap")}
            </button>
          ) : null}

          {trailingAction}
        </div>
      </div>

      {showSelectedLabel && selectedLabel ? (
        <p className="flex min-w-0 items-start gap-2 text-xs leading-5 text-[#6B7280]">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="min-w-0 break-words">{selectedLabel}</span>
        </p>
      ) : null}

      {unavailableCopy && status !== "ready" && status !== "loading" ? (
        <p className="rounded-xl bg-[#F9FAFB] px-4 py-3 text-xs leading-5 text-[#6B7280]">
          {unavailableCopy}
        </p>
      ) : null}

      {isMapOpen ? (
        <div
          className={`overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] ${compact ? "h-[220px]" : "h-[280px]"}`}
        >
          {isReady ? (
            <div ref={mapElementRef} className="h-full w-full" />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-[#6B7280]">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              {t("loadingGoogleMap")}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
