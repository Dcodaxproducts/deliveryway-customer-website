"use client";

import { Loader2, MapPin, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";

import { AddressAutocompleteRequestGuard } from "@/components/common/branch-selector/address-autocomplete-request-guard";
import { useGoogleMaps } from "@/hooks/useGoogleMaps";
import { resolveGooglePlacePrediction } from "@/lib/google-place-resolution";
import type {
  GoogleAddressDetails,
  GoogleLatLngLiteral,
  GooglePlacePrediction,
} from "@/types/google-maps";

type AddressAutocompleteInputProps = {
  id: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  onSelect: (
    coordinates: GoogleLatLngLiteral,
    label: string,
    details: GoogleAddressDetails,
  ) => void;
  placeholder?: string;
  className?: string;
  autoComplete?: string;
  ariaLabel?: string;
  requestScope?: string;
};

const MIN_QUERY_LENGTH = 3;
const MAX_SUGGESTIONS = 5;
const DEBOUNCE_MS = 250;

export function AddressAutocompleteInput({
  id,
  name,
  value,
  onChange,
  onSelect,
  placeholder,
  className,
  autoComplete,
  ariaLabel,
  requestScope = "default",
}: AddressAutocompleteInputProps) {
  const t = useTranslations("locationPicker");
  const { googleMaps, isReady } = useGoogleMaps();
  const listboxId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const requestGuardRef = useRef(new AddressAutocompleteRequestGuard());
  const lastValueRef = useRef(value);
  const pendingSelectionValueRef = useRef<string | null>(null);
  const [predictions, setPredictions] = useState<GooglePlacePrediction[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [selectionError, setSelectionError] = useState("");

  useEffect(() => {
    requestGuardRef.current.setScope(requestScope);
    setSelectionError("");
  }, [requestScope]);

  useEffect(() => {
    if (value !== lastValueRef.current) {
      if (pendingSelectionValueRef.current === value) {
        pendingSelectionValueRef.current = null;
      } else {
        requestGuardRef.current.recordManualEdit();
      }
      lastValueRef.current = value;
    }

    const query = value.trim();
    if (!isReady || !googleMaps || query.length < MIN_QUERY_LENGTH) {
      requestGuardRef.current.invalidateAll();
      setPredictions([]);
      setActiveIndex(-1);
      setLoading(false);
      return;
    }
    if (!open) {
      requestGuardRef.current.invalidatePredictions();
      setPredictions([]);
      setActiveIndex(-1);
      setLoading(false);
      return;
    }

    const sequence = requestGuardRef.current.beginPredictions();
    const timer = window.setTimeout(() => {
      setLoading(true);
      const service = new googleMaps.maps.places.AutocompleteService();
      service.getPlacePredictions(
        { input: query, types: ["geocode"] },
        (results, status) => {
          if (!requestGuardRef.current.isLatestPredictions(sequence)) return;
          setLoading(false);
          setActiveIndex(-1);
          setPredictions(
            status === googleMaps.maps.places.PlacesServiceStatus.OK && results
              ? results.slice(0, MAX_SUGGESTIONS)
              : [],
          );
        },
      );
    }, DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      if (requestGuardRef.current.isLatestPredictions(sequence)) {
        requestGuardRef.current.invalidatePredictions();
      }
    };
  }, [googleMaps, isReady, open, value]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        requestGuardRef.current.invalidateAll();
        setPredictions([]);
        setActiveIndex(-1);
        setLoading(false);
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  useEffect(() => () => {
    requestGuardRef.current.invalidateAll();
  }, []);

  const selectPrediction = (prediction: GooglePlacePrediction) => {
    if (!googleMaps) return;
    requestGuardRef.current.invalidatePredictions();
    setOpen(false);
    setPredictions([]);
    setActiveIndex(-1);
    setSelectionError("");
    const detailsToken = requestGuardRef.current.beginDetails();
    pendingSelectionValueRef.current = prediction.description;
    onChange(prediction.description);
    void resolveGooglePlacePrediction(googleMaps, prediction).then((result) => {
      if (!requestGuardRef.current.isLatestDetails(detailsToken)) return;
      if (result.status !== "resolved") {
        pendingSelectionValueRef.current = null;
        onChange("");
        setSelectionError(
          result.status === "incomplete"
            ? t("incompleteAddress")
            : t("selectionUnavailable"),
        );
        return;
      }

      onSelect(result.coordinates, result.label, result.details);
    });
  };

  return (
    <div ref={rootRef} className="relative">
      <Search className="pointer-events-none absolute left-4 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-primary" aria-hidden="true" />
      <input
        id={id}
        name={name}
        value={value}
        onChange={(event) => {
          requestGuardRef.current.recordManualEdit();
          setSelectionError("");
          onChange(event.target.value);
          setActiveIndex(-1);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            requestGuardRef.current.invalidateAll();
            setPredictions([]);
            setActiveIndex(-1);
            setLoading(false);
            setOpen(false);
          } else if (event.key === "ArrowDown" && predictions.length > 0) {
            event.preventDefault();
            setActiveIndex((current) => Math.min(current + 1, predictions.length - 1));
          } else if (event.key === "ArrowUp" && predictions.length > 0) {
            event.preventDefault();
            setActiveIndex((current) => Math.max(current - 1, 0));
          } else if (event.key === "Enter" && activeIndex >= 0) {
            event.preventDefault();
            selectPrediction(predictions[activeIndex]);
          }
        }}
        role="combobox"
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={open && (loading || predictions.length > 0)}
        aria-controls={listboxId}
        aria-invalid={Boolean(selectionError)}
        aria-describedby={selectionError ? listboxId + "-error" : undefined}
        aria-activedescendant={
          activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined
        }
        autoComplete={autoComplete}
        placeholder={placeholder ?? t("searchPlaceholder")}
        className={className ?? "h-12 w-full rounded-xl border border-gray-200 bg-white pl-11 pr-4 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"}
      />
      {open && (loading || predictions.length > 0) ? (
        <div id={listboxId} role="listbox" className="absolute inset-x-0 top-[calc(100%+6px)] z-50 max-h-64 overflow-y-auto rounded-2xl border border-gray-100 bg-white py-1 shadow-[0_18px_45px_rgba(0,0,0,0.16)]">
          {loading ? (
            <div role="status" className="flex items-center gap-2 px-4 py-3 text-sm text-gray-500">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {t("searching")}
            </div>
          ) : (
            predictions.map((prediction, index) => (
              <button
                id={`${listboxId}-${index}`}
                key={prediction.place_id}
                type="button"
                role="option"
                aria-selected={activeIndex === index}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => selectPrediction(prediction)}
                className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-orange-50/60 focus:bg-orange-50/60 focus:outline-none ${activeIndex === index ? "bg-orange-50/60" : ""}`}
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-gray-900">{prediction.structured_formatting?.main_text ?? prediction.description}</span>
                  <span className="mt-0.5 block truncate text-xs text-gray-500">{prediction.structured_formatting?.secondary_text ?? prediction.description}</span>
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}
      {selectionError ? (
        <p
          id={listboxId + "-error"}
          role="alert"
          className="mt-2 text-sm font-medium text-red-700"
        >
          {selectionError}
        </p>
      ) : null}
    </div>
  );
}
