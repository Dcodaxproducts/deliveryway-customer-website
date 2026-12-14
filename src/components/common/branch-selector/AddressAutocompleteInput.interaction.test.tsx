// @vitest-environment jsdom

import React, { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  GoogleAddressDetails,
  GooglePlacePrediction,
} from "@/types/google-maps";
import type { GooglePlaceResolution } from "@/lib/google-place-resolution";

const testState = vi.hoisted(() => {
  const state = {
    predictionCallbacks: [] as Array<(
      predictions: GooglePlacePrediction[] | null,
      status: string,
    ) => void>,
    resolutions: [] as Array<Promise<GooglePlaceResolution>>,
    resolvePlace: vi.fn(),
  };
  const googleMaps = {
    maps: {
      places: {
        AutocompleteService: class {
          getPlacePredictions(
            request: unknown,
            callback: (
              predictions: GooglePlacePrediction[] | null,
              status: string,
            ) => void,
          ) {
            state.predictionCallbacks.push(callback);
          }
        },
        PlacesService: class {},
        PlacesServiceStatus: { OK: "OK", ZERO_RESULTS: "ZERO_RESULTS" },
      },
    },
  };
  return { ...state, googleMaps };
});

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/hooks/useGoogleMaps", () => ({
  useGoogleMaps: () => ({ isReady: true, googleMaps: testState.googleMaps }),
}));

testState.resolvePlace.mockImplementation(() => {
  const resolution = testState.resolutions.shift();
  if (!resolution) throw new Error("Missing queued place resolution");
  return resolution;
});

vi.mock("@/lib/google-place-resolution", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/google-place-resolution")>();
  return { ...original, resolveGooglePlacePrediction: testState.resolvePlace };
});

import { AddressAutocompleteInput } from "./AddressAutocompleteInput";

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
};

const prediction = (placeId: string, description: string) => ({
  place_id: placeId,
  description,
  structured_formatting: { main_text: description },
});

const completeResult = (
  street: string,
  houseNumber = "7-9",
  postalCode = "45327",
): GooglePlaceResolution => ({
  status: "resolved",
  coordinates: { lat: 51.49, lng: 7.04 },
  label: street + " " + houseNumber,
  details: {
    street,
    houseNumber,
    postalCode,
    city: "Essen",
    state: "Nordrhein-Westfalen",
    country: "Deutschland",
  },
});

function Harness({
  requestScope = "branch-a",
  onSelected,
}: {
  requestScope?: string;
  onSelected?: () => void;
}) {
  const [address, setAddress] = useState<GoogleAddressDetails>({
    street: "",
    houseNumber: "stale-house",
    postalCode: "stale-postcode",
    city: "stale-city",
  });
  const [coordinates, setCoordinates] = useState("");

  return (
    <>
      <AddressAutocompleteInput
        id="street"
        value={address.street ?? ""}
        requestScope={requestScope}
        onChange={(street) => {
          setAddress({
            street,
            houseNumber: "",
            postalCode: "",
            city: "",
            state: "",
            country: "",
          });
          setCoordinates("");
        }}
        onSelect={(nextCoordinates, label, details) => {
          onSelected?.();
          setAddress(details);
          setCoordinates(String(nextCoordinates.lat) + "," + String(nextCoordinates.lng));
        }}
      />
      <output data-testid="address">{JSON.stringify(address)}</output>
      <output data-testid="coordinates">{coordinates}</output>
    </>
  );
}

const search = async (value: string) => {
  const input = screen.getByRole("combobox");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  await act(async () => vi.advanceTimersByTime(251));
};

const returnPredictions = async (...items: GooglePlacePrediction[]) => {
  const callback = testState.predictionCallbacks.shift();
  if (!callback) throw new Error("Missing prediction callback");
  await act(async () => callback(items, "OK"));
};

describe("AddressAutocompleteInput", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    testState.predictionCallbacks.length = 0;
    testState.resolutions.length = 0;
    testState.resolvePlace.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("ignores a stale prediction response after a newer query", async () => {
    render(<Harness />);
    await search("ber");
    await search("esse");

    await returnPredictions(prediction("berlin", "Berlin"));
    expect(screen.queryByText("Berlin")).toBeNull();
    await returnPredictions(prediction("essen", "Essen"));
    expect(screen.getAllByText("Essen").length).toBeGreaterThan(0);
  });

  it("hydrates every structured field and hidden coordinates after selection", async () => {
    const selected = deferred<GooglePlaceResolution>();
    testState.resolutions.push(selected.promise);
    render(<Harness />);
    await search("katernberger");
    await returnPredictions(prediction("exact", "Katernberger Straße 7-9"));

    fireEvent.click(screen.getByRole("option"));
    await act(async () => selected.resolve(completeResult("Katernberger Straße")));

    expect(screen.getByTestId("address").textContent).toContain(
      '"houseNumber":"7-9"',
    );
    expect(screen.getByTestId("address").textContent).toContain(
      '"postalCode":"45327"',
    );
    expect(screen.getByTestId("address").textContent).toContain('"city":"Essen"');
    expect(screen.getByTestId("coordinates").textContent).toBe("51.49,7.04");
  });

  it("rejects stale detail hydration after a newer selection", async () => {
    const first = deferred<GooglePlaceResolution>();
    const second = deferred<GooglePlaceResolution>();
    testState.resolutions.push(first.promise, second.promise);
    render(<Harness />);

    await search("first");
    await returnPredictions(prediction("first", "First Straße 1"));
    fireEvent.click(screen.getByRole("option"));
    await search("second");
    await returnPredictions(prediction("second", "Second Straße 2"));
    fireEvent.click(screen.getByRole("option"));

    await act(async () => first.resolve(completeResult("First Straße", "1")));
    expect(screen.getByTestId("address").textContent).not.toContain("First Straße");
    await act(async () => second.resolve(completeResult("Second Straße", "2")));
    expect(screen.getByTestId("address").textContent).toContain("Second Straße");
  });

  it("clears stale fields on manual edit and rejects the pending detail", async () => {
    const selected = deferred<GooglePlaceResolution>();
    testState.resolutions.push(selected.promise);
    render(<Harness />);
    await search("selected");
    await returnPredictions(prediction("selected", "Selected Straße 7"));
    fireEvent.click(screen.getByRole("option"));

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "Manual Straße" },
    });
    expect(screen.getByTestId("address").textContent).toBe(
      JSON.stringify({
        street: "Manual Straße",
        houseNumber: "",
        postalCode: "",
        city: "",
        state: "",
        country: "",
      }),
    );
    await act(async () => selected.resolve(completeResult("Selected Straße")));
    expect(screen.getByTestId("address").textContent).toContain("Manual Straße");
    expect(screen.getByTestId("coordinates").textContent).toBe("");
  });

  it("shows clear validation and stores no coordinates for incomplete suggestions", async () => {
    const selected = deferred<GooglePlaceResolution>();
    testState.resolutions.push(selected.promise);
    render(<Harness />);
    await search("ber");
    await returnPredictions(prediction("berlin", "Berlin"));
    fireEvent.click(screen.getByRole("option"));

    await act(async () =>
      selected.resolve({
        status: "incomplete",
        coordinates: { lat: 52.52, lng: 13.405 },
        label: "Berlin",
        details: { street: "", houseNumber: "", postalCode: "", city: "Berlin" },
      }),
    );

    expect(screen.getByRole("alert").textContent).toBe("incompleteAddress");
    expect(screen.getByRole("combobox").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByTestId("coordinates").textContent).toBe("");
  });

  it("does not hydrate after unmount or a request-scope change", async () => {
    const unmounted = deferred<GooglePlaceResolution>();
    const crossScope = deferred<GooglePlaceResolution>();
    testState.resolutions.push(unmounted.promise, crossScope.promise);
    const onSelected = vi.fn();
    const first = render(
      <Harness requestScope="branch-a" onSelected={onSelected} />,
    );
    await search("unmount");
    await returnPredictions(prediction("unmount", "Unmount Straße 1"));
    fireEvent.click(screen.getByRole("option"));
    first.unmount();
    await act(async () => unmounted.resolve(completeResult("Unmount Straße", "1")));

    const second = render(
      <Harness requestScope="branch-a" onSelected={onSelected} />,
    );
    await search("scope");
    await returnPredictions(prediction("scope", "Scope Straße 2"));
    fireEvent.click(screen.getByRole("option"));
    second.rerender(
      <Harness requestScope="branch-b" onSelected={onSelected} />,
    );
    await act(async () => crossScope.resolve(completeResult("Scope Straße", "2")));

    expect(onSelected).not.toHaveBeenCalled();
    expect(screen.getByTestId("address").textContent).toContain('"houseNumber":""');
    expect(screen.getByTestId("address").textContent).not.toContain("45327");
    expect(screen.getByTestId("coordinates").textContent).toBe("");
  });
});
