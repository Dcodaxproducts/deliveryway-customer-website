import { expect, test, type Page } from "@playwright/test";

const DELIVERY_LOCATION_KEY = "deliveryway:last-user-location";
const RESTAURANT_ID = "cmrt14mh8000907pdvayjjgst";
const BRANCH_ID = "cmrt14mhg000a07pdu8kkphk6";
const MODE_KEY =
  "deliveryway.home.checkoutType.v1:american-corner.de:cmrt14mh8000907pdvayjjgst";
const GUEST_FULFILLMENT_KEY =
  `deliveryway.home.fulfillment.v2:american-corner.de:${RESTAURANT_ID}:${BRANCH_ID}:guest`;
const AUTH_FULFILLMENT_KEY =
  `deliveryway.home.fulfillment.v2:american-corner.de:${RESTAURANT_ID}:${BRANCH_ID}:customer-address-e2e`;
const artifactDir = "/opt/artifacts/deliveryway/address-rejection-20261215";
const fulfillmentArtifactDir =
  "/opt/artifacts/deliveryway/customer-order-type-switcher-20261215";
let productionHomeJson = "";
const address = {
  street: "Katernberger Straße",
  houseNumber: "7-9",
  postalCode: "45327",
  city: "Essen",
  state: "Nordrhein-Westfalen",
  country: "Deutschland",
};

const dismissAvailabilityPopup = async (page: Page) => {
  const addressDialog = page
    .getByRole("dialog")
    .filter({ hasText: /Neue Adresse|Add new address/i })
    .last();
  const availabilityDialog = page
    .getByRole("dialog")
    .filter({
      has: page.getByRole("button", {
        name: /Ich verstehe|Menü ansehen|I understand|View menu/i,
      }),
    })
    .first();
  const dismiss = availabilityDialog.getByRole("button", {
    name: /Ich verstehe|Menü ansehen|I understand|View menu/i,
  }).first();

  if (await addressDialog.isVisible()) return;

  const appeared = await dismiss
    .waitFor({ state: "visible", timeout: 5_000 })
    .then(() => true)
    .catch(() => false);

  if (!appeared || await addressDialog.isVisible()) return;

  try {
    await dismiss.click({ timeout: 2_000 });
  } catch (error) {
    if (await addressDialog.isVisible()) return;
    throw error;
  }
};

const choosePickupIfRequired = async (page: Page) => {
  const dialog = page
    .locator('[role="dialog"][data-state="open"]')
    .filter({ hasText: /Wie möchten Sie bestellen|How would you like your order/i });
  const appeared = await dialog
    .waitFor({ state: "visible", timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  if (!appeared) return;
  await dialog.getByRole("button", { name: /Abholung|Pickup/i }).click();
  await expect(dialog).toHaveCount(0);
};

const delayNextDeliveryLocationWrite = async (page: Page) => {
  await page.evaluate((storageKey) => {
    localStorage.removeItem(storageKey);
    window.__delayNextDeliveryLocationWrite = true;
  }, DELIVERY_LOCATION_KEY);
};

test.beforeEach(async ({ page, request }) => {
  const fixtureHeaders = { "accept-language": "de" };
  const domainResponse = await request.get(
    "https://api.delivery-way.de/api/v1/customer-app/domain-context?host=american-corner.de",
    { headers: fixtureHeaders },
  );
  const homeResponse = await request.get(
    "https://api.delivery-way.de/api/v1/customer-app/home?restaurantId=cmrt14mh8000907pdvayjjgst&branchId=cmrt14mhg000a07pdu8kkphk6",
    { headers: fixtureHeaders },
  );
  expect(domainResponse.ok()).toBe(true);
  expect(homeResponse.ok()).toBe(true);
  const domainBody = await domainResponse.body();
  const homeBody = await homeResponse.body();
  productionHomeJson = homeBody.toString("utf8");

  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const body = url.pathname.endsWith("/domain-context")
      ? domainBody
      : url.pathname.endsWith("/home")
        ? homeBody
        : Buffer.from(JSON.stringify({ data: [], meta: {} }));
    await route.fulfill({
      status: 200,
      headers: {
        "access-control-allow-origin": "*",
        "content-type": "application/json",
      },
      body,
    });
  });
  await page.route("https://nominatim.openstreetmap.org/reverse**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        display_name: "Katernberger Str. 7-9, 45327 Essen, Deutschland",
        address: {
          road: address.street,
          house_number: address.houseNumber,
          postcode: address.postalCode,
          city: address.city,
          state: address.state,
          country: address.country,
        },
      }),
    });
  });
  await page.addInitScript(({ storageKey, restaurantId, branchId }) => {
    if (!localStorage.getItem("deliveryway-e2e-initialized")) {
      localStorage.clear();
      sessionStorage.clear();
      localStorage.setItem("deliveryway-e2e-initialized", "true");
      localStorage.setItem(
        "deliveryway-public-branch",
        JSON.stringify({
          restaurantId,
          branch: {
            id: branchId,
            name: "American Corner",
            restaurantId,
            isActive: true,
            isMain: true,
            isOnlyBranch: true,
            settings: {
              allowedOrderTypes: ["DELIVERY", "TAKEAWAY"],
            },
          },
        }),
      );
    }
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (success: PositionCallback) =>
          success({
            coords: {
              latitude: 51.496563,
              longitude: 7.0480415,
              accuracy: 10,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: Date.now(),
            toJSON: () => ({}),
          }),
      },
    });
    window.__deliveryGeocodeMode = "exact";
    window.google = {
      maps: {
        Map: class {
          setCenter() {}
          setZoom() {}
        },
        Marker: class {
          setPosition() {}
          getPosition() {
            return { lat: () => 51.496563, lng: () => 7.0480415 };
          }
        },
        Geocoder: class {
          geocode(
            _request: unknown,
            callback: (results: Array<Record<string, unknown>>, status: string) => void,
          ) {
            if (window.__deliveryGeocodeMode === "not-found") {
              callback([], "ZERO_RESULTS");
              return;
            }
            callback([
              {
                formatted_address: "Katernberger Str. 7-9, 45327 Essen, Deutschland",
                address_components: [
                  { long_name: "Katernberger Straße", short_name: "Katernberger Str.", types: ["route"] },
                  { long_name: "7-9", short_name: "7-9", types: ["street_number"] },
                  { long_name: "45327", short_name: "45327", types: ["postal_code"] },
                  { long_name: "Essen", short_name: "Essen", types: ["locality"] },
                  { long_name: "Nordrhein-Westfalen", short_name: "NRW", types: ["administrative_area_level_1"] },
                  { long_name: "Deutschland", short_name: "DE", types: ["country"] },
                ],
                geometry: {
                  location: { lat: () => 51.496563, lng: () => 7.0480415 },
                },
              },
            ], "OK");
          }
        },
        event: { addListener() {}, clearInstanceListeners() {} },
        places: {
          AutocompleteService: class {},
          PlacesService: class {},
          PlacesServiceStatus: { OK: "OK", ZERO_RESULTS: "ZERO_RESULTS" },
        },
        GeocoderStatus: { OK: "OK", ZERO_RESULTS: "ZERO_RESULTS" },
      },
    } as unknown as typeof window.google;
    window.__delayNextDeliveryLocationWrite = false;
    const nativeSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === storageKey && window.__delayNextDeliveryLocationWrite) {
        window.__delayNextDeliveryLocationWrite = false;
        window.setTimeout(() => nativeSetItem.call(this, key, value), 250);
        return;
      }
      nativeSetItem.call(this, key, value);
    };
  }, {
    storageKey: DELIVERY_LOCATION_KEY,
    restaurantId: RESTAURANT_ID,
    branchId: BRANCH_ID,
  });
});

const expectActiveMode = async (page: Page, name: RegExp) => {
  await expect(
    page.locator("main button.bg-primary").filter({ hasText: name }),
  ).toHaveCount(1);
};

const storedAddress = {
  lat: 51.496563,
  lng: 7.0480415,
  label: "Katernberger Str. 7-9, 45327 Essen, Deutschland",
  address,
};

const authenticatedUser = {
  id: "customer-address-e2e",
  email: "customer@american-corner.de",
  role: "CUSTOMER",
  tenantId: "cmrt14mgy000807pd06tuvsvf",
  restaurantId: RESTAURANT_ID,
  branchId: BRANCH_ID,
  selectedOrderType: "DELIVERY",
  branch: {
    id: BRANCH_ID,
    name: "American Corner",
    restaurantId: RESTAURANT_ID,
    isOnlyBranch: true,
    selectedOrderType: "DELIVERY",
    settings: { allowedOrderTypes: ["DELIVERY", "TAKEAWAY"] },
  },
};
const savedAddress = {
  id: "saved-address-1",
  ...address,
  lat: String(storedAddress.lat),
  lng: String(storedAddress.lng),
  isDefault: true,
};
const selectedAddressScopeKey =
  `deliveryway:selected-delivery-address:v2:american-corner.de:${RESTAURANT_ID}:${BRANCH_ID}:${authenticatedUser.id}`;

const mockAuthenticatedAddressBook = async (
  page: Page,
  addresses: Array<typeof savedAddress>,
) => {
  await page.route("**/api/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith("/v1/auth/me")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: authenticatedUser }),
      });
      return;
    }
    if (pathname.endsWith("/v1/addresses")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: addresses }),
      });
      return;
    }
    await route.fallback();
  });
  await page.addInitScript((user) => {
    localStorage.setItem(
      "auth",
      JSON.stringify({ accessToken: "address-e2e-token", user }),
    );
  }, authenticatedUser);
};

test("canonical selector locks duplicate in-flight Delivery checks", async ({
  page,
}) => {
  await mockAuthenticatedAddressBook(page, [savedAddress]);
  let addressRequests = 0;
  await page.route("**/api/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (!pathname.endsWith("/v1/addresses")) {
      await route.fallback();
      return;
    }

    addressRequests += 1;
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: [savedAddress] }),
    });
  });
  await page.addInitScript((fulfillmentKey) => {
    localStorage.setItem(fulfillmentKey, JSON.stringify({ mode: "pickup" }));
  }, AUTH_FULFILLMENT_KEY);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await dismissAvailabilityPopup(page);

  const selector = page.getByTestId("fulfillment-mode-selector");
  const delivery = selector.locator("button").filter({
    hasText: /Lieferung|Delivery/i,
  });
  await expect(selector).toHaveCount(1);
  await expectActiveMode(page, /Abholung|Pickup/i);

  await delivery.evaluate((button) => {
    (button as HTMLButtonElement).click();
    (button as HTMLButtonElement).click();
  });
  await expect(selector).toHaveAttribute("aria-busy", "true");
  await expect(delivery).toBeDisabled();
  await expect.poll(() => addressRequests).toBe(1);
  await expect(delivery).toBeEnabled();
  await expect(selector).not.toHaveAttribute("aria-busy");
  expect(addressRequests).toBe(1);
  await expect(selector).toHaveCount(1);
});

const disableDelivery = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(disableDelivery);
  if (!value || typeof value !== "object") return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      key === "allowedOrderTypes" && Array.isArray(entry)
        ? entry.filter((orderType) => orderType !== "DELIVERY")
        : disableDelivery(entry),
    ]),
  );
};

const useClosedBranchFixture = async (page: Page) => {
  const payload = JSON.parse(productionHomeJson) as {
    data?: { branch?: { isOpen?: boolean } };
  };
  if (!payload.data?.branch) {
    throw new Error("The home fixture must include a branch");
  }
  payload.data.branch.isOpen = false;
  await page.route("**/customer-app/home**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  });
};

test("authenticated selected saved address stays confirmed across two reloads", async ({ page }) => {
  await mockAuthenticatedAddressBook(page, [savedAddress]);
  await page.addInitScript(
    ({ modeKey, fulfillmentKey, locationKey, scopeKey, location }) => {
      localStorage.setItem(modeKey, "delivery");
      localStorage.setItem(
        fulfillmentKey,
        JSON.stringify({ mode: "delivery", addressId: "saved-address-1" }),
      );
      localStorage.setItem(locationKey, JSON.stringify(location));
      localStorage.setItem(scopeKey, "saved-address-1");
    },
    {
      modeKey: MODE_KEY,
      fulfillmentKey: AUTH_FULFILLMENT_KEY,
      locationKey: DELIVERY_LOCATION_KEY,
      scopeKey: selectedAddressScopeKey,
      location: storedAddress,
    },
  );

  await page.goto("/");
  await dismissAvailabilityPopup(page);
  const expectedAddress = "Katernberger Straße 7-9, 45327 Essen";
  const originalStoredAddress = await page.evaluate(
    (key) => localStorage.getItem(key),
    DELIVERY_LOCATION_KEY,
  );

  for (let reload = 0; reload < 2; reload += 1) {
    await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);
    await expectActiveMode(page, /Lieferung|Delivery/i);
    await expect(
      page.getByRole("main").getByText(expectedAddress, { exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate((key) => localStorage.getItem(key), DELIVERY_LOCATION_KEY),
    ).toBe(originalStoredAddress);
    await page.reload();
    await dismissAvailabilityPopup(page);
  }

  await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);
  await expectActiveMode(page, /Lieferung|Delivery/i);
  await expect(
    page.getByRole("main").getByText(expectedAddress, { exact: true }),
  ).toBeVisible();
});

test("first visit requires fulfillment when the hero banner is disabled", async ({ page }) => {
  const payload = JSON.parse(productionHomeJson) as Record<string, unknown>;
  const disableHero = (value: unknown): void => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach(disableHero);
      return;
    }
    const record = value as Record<string, unknown>;
    if (Object.prototype.hasOwnProperty.call(record, "showHeroBanner")) {
      record.showHeroBanner = false;
    }
    Object.values(record).forEach(disableHero);
  };
  disableHero(payload);
  await page.route("**/customer-app/home**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(payload) });
  });

  await page.goto("/");

  const choice = page
    .locator('[role="dialog"][data-state="open"]')
    .filter({ hasText: /Wie möchten Sie bestellen|How would you like your order/i });
  await expect(choice).toBeVisible();
  await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(1);
  await expect(page.getByText(/Filiale ist derzeit geschlossen|branch is closed right now/i)).toHaveCount(0);
  await expect(choice.getByRole("button", { name: /Lieferung|Delivery/i })).toBeVisible();
  await expect(choice.getByRole("button", { name: /Abholung|Pickup/i })).toBeVisible();
});

test("clean first visit requires a choice and never reopens after pickup", async ({ page }) => {
  await mockAuthenticatedAddressBook(page, [savedAddress]);
  await page.goto("/");

  const choice = page
    .locator('[role="dialog"][data-state="open"]')
    .filter({ hasText: /Wie möchten Sie bestellen|How would you like your order/i });
  await expect(choice).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(choice).toBeVisible();
  await choice.getByRole("button", { name: /Abholung|Pickup/i }).click();
  await dismissAvailabilityPopup(page);

  for (let visit = 0; visit < 3; visit += 1) {
    await expectActiveMode(page, /Abholung|Pickup/i);
    await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);
    if (visit < 2) {
      await page.reload();
      await dismissAvailabilityPopup(page);
    }
  }

  await page.getByRole("button", { name: /Lieferung|Delivery/i }).click();
  await expect(
    page.getByRole("dialog").filter({ hasText: /Neue Adresse|Add new address/i }),
  ).toBeVisible();
});

test("closed branch queues availability behind fulfillment with one active dialog", async ({ page }) => {
  await useClosedBranchFixture(page);

  await page.goto("/");
  const openDialogs = page.locator('[role="dialog"][data-state="open"]');
  const choice = openDialogs.filter({
    hasText: /Wie möchten Sie bestellen|How would you like your order/i,
  });
  await expect(choice).toBeVisible();
  await expect(openDialogs).toHaveCount(1);
  await expect(page.getByText(/Filiale ist derzeit geschlossen|branch is closed right now/i)).toHaveCount(0);

  await choice.getByRole("button", { name: /Lieferung|Delivery/i }).click();
  await expect(openDialogs).toHaveCount(1);
  await expect(
    openDialogs.filter({ hasText: /Lieferstandort|delivery location/i }),
  ).toBeVisible();
  await expect(choice).toHaveCount(0);
  await page.keyboard.press("Escape");

  await expect(choice).toBeVisible();
  await expect(openDialogs).toHaveCount(1);
  await choice.getByRole("button", { name: /Abholung|Pickup/i }).click();

  const availability = openDialogs.filter({
    hasText: /Filiale ist derzeit geschlossen|branch is closed right now/i,
  });
  await expect(availability).toBeVisible();
  await expect(openDialogs).toHaveCount(1);
  await expect(choice).toHaveCount(0);
  await availability
    .getByRole("button", { name: /Menü ansehen|View menu/i })
    .click();
  await expect(openDialogs).toHaveCount(0);
  expect(
    JSON.parse(
      (await page.evaluate((key) => localStorage.getItem(key), GUEST_FULFILLMENT_KEY)) ?? "null",
    ),
  ).toEqual({ mode: "pickup" });
});

test("stale Delivery reload downgrades silently and prompts only after explicit Delivery", async ({ page }) => {
  await mockAuthenticatedAddressBook(page, [savedAddress]);
  await page.addInitScript(
    ({ modeKey, fulfillmentKey, locationKey, scopeKey, location }) => {
      localStorage.setItem(modeKey, "delivery");
      localStorage.setItem(
        fulfillmentKey,
        JSON.stringify({ mode: "delivery", addressId: "deleted-address" }),
      );
      localStorage.setItem(locationKey, JSON.stringify(location));
      localStorage.setItem(scopeKey, "deleted-address");
    },
    {
      modeKey: MODE_KEY,
      fulfillmentKey: AUTH_FULFILLMENT_KEY,
      locationKey: DELIVERY_LOCATION_KEY,
      scopeKey: selectedAddressScopeKey,
      location: storedAddress,
    },
  );

  await page.goto("/");
  await dismissAvailabilityPopup(page);

  await expectActiveMode(page, /Abholung|Pickup/i);
  await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), MODE_KEY)).toBeNull();
  expect(await page.evaluate((key) => localStorage.getItem(key), selectedAddressScopeKey)).toBeNull();

  await page.getByRole("button", { name: /Lieferung|Delivery/i }).click();
  await expect(
    page.getByRole("dialog").filter({ hasText: /Neue Adresse|Add new address/i }),
  ).toBeVisible();
});

test("one real confirmation click persists the complete address and stays closed", async ({ page }) => {
  await useClosedBranchFixture(page);
  await page.goto("/");

  await page.getByRole("button", { name: /Lieferung|Delivery/i }).click();
  const dialog = page.getByRole("dialog").last();
  await expect(dialog).toContainText(/Lieferstandort|delivery location/i);
  await dialog
    .getByRole("button", { name: /Aktueller Standort|current location/i })
    .click();
  const confirm = dialog.getByRole("button", {
    name: /Lieferadresse bestätigen|Confirm delivery address/i,
  });
  await expect(confirm).toBeVisible();
  await expect(dialog.locator("input").nth(1)).toHaveValue(address.street);
  await expect(dialog.locator("input").nth(2)).toHaveValue(address.houseNumber);
  await expect(dialog.locator("input").nth(3)).toHaveValue(address.postalCode);
  await expect(dialog.locator("input").nth(4)).toHaveValue(address.city);

  await delayNextDeliveryLocationWrite(page);
  await confirm.click();

  await page.waitForTimeout(75);
  await expect(
    page
      .locator('[role="dialog"][data-state="open"]')
      .filter({ hasText: /Filiale ist derzeit geschlossen|branch is closed right now/i }),
  ).toBeVisible();
  await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(1);
  await dismissAvailabilityPopup(page);
  await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);

  const stored = await page.evaluate((storageKey) =>
    JSON.parse(localStorage.getItem(storageKey) ?? "null"), DELIVERY_LOCATION_KEY);
  expect(stored).toMatchObject({
    lat: 51.496563,
    lng: 7.0480415,
    address,
  });
  expect(await page.evaluate((key) => localStorage.getItem(key), MODE_KEY)).toBeNull();
  expect(
    JSON.parse(
      (await page.evaluate((key) => localStorage.getItem(key), GUEST_FULFILLMENT_KEY)) ?? "null",
    ),
  ).toMatchObject({ mode: "delivery", deliveryLocation: storedAddress });

  for (let reload = 0; reload < 2; reload += 1) {
    await page.reload();
    await dismissAvailabilityPopup(page);
    await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);
    await expectActiveMode(page, /Lieferung|Delivery/i);
  }
});

test("one canonical selector stays stable with production EN and DE labels", async ({ page }) => {
  await page.goto("/");
  await page.evaluate((fulfillmentKey) => {
    localStorage.setItem(fulfillmentKey, JSON.stringify({ mode: "pickup" }));
    localStorage.setItem("deliveryway-customer-locale", "en");
  }, GUEST_FULFILLMENT_KEY);

  for (const viewport of [
    { width: 390, height: 844, name: "mobile" },
    { width: 1440, height: 1000, name: "desktop" },
  ]) {
    await page.setViewportSize(viewport);
    for (const locale of ["en", "de"] as const) {
      await page.goto("/");
      await page.evaluate((nextLocale) => {
        localStorage.setItem("deliveryway-customer-locale", nextLocale);
      }, locale);
      await page.reload();
      await dismissAvailabilityPopup(page);

      const selector = page.getByTestId("fulfillment-mode-selector");
      await expect(selector).toHaveCount(1);
      await expect(selector).toBeVisible();
      await expect(
        selector.getByRole("button", {
          name: locale === "de" ? "Lieferung" : "Delivery",
        }),
      ).toBeVisible();
      await expect(
        selector.getByRole("button", {
          name: locale === "de" ? "Abholung" : "Pickup",
        }),
      ).toBeVisible();

      const layout = await selector.evaluate(async (element) => {
        await document.fonts.ready;
        const before = element.getBoundingClientRect();
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        const after = element.getBoundingClientRect();
        const descendants = [element, ...Array.from(element.querySelectorAll("*"))];
        const overflowing = descendants
          .filter((node) => {
            const style = window.getComputedStyle(node);
            return (
              style.position !== "absolute" &&
              node.clientWidth > 0 &&
              node.clientHeight > 0 &&
              node.scrollWidth > node.clientWidth + 1
            );
          })
          .map((node) => `${node.tagName.toLowerCase()}.${node.className}`);
        return {
          documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          overflowing,
          shift: Math.max(
            Math.abs(after.x - before.x),
            Math.abs(after.y - before.y),
            Math.abs(after.width - before.width),
            Math.abs(after.height - before.height),
          ),
        };
      });
      expect(layout.documentOverflow).toBeLessThanOrEqual(1);
      expect(layout.overflowing).toEqual([]);
      expect(layout.shift).toBeLessThanOrEqual(1);

      await page.screenshot({
        path: `${fulfillmentArtifactDir}/selector-${locale}-${viewport.name}.png`,
        fullPage: false,
      });
    }
  }
});

test("manual out-of-area address uses the approved German delivery rejection", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const selector = page.getByTestId("fulfillment-mode-selector");
  await expect(selector).toHaveCount(1);
  await expect(selector).toBeVisible();
  await page.waitForTimeout(500);

  await page.evaluate(() => {
    window.dispatchEvent(new Event("deliveryway:request-delivery"));
  });
  const dialog = page.getByRole("dialog").last();
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("textbox", { name: /Adresse suchen|Search address/i })
    .fill("51.496563, 7.0480415");
  await dialog
    .getByRole("button", { name: /Adresse suchen|Search address/i })
    .click();
  await expect(dialog.locator("input").nth(4)).toHaveValue(address.city);
  await dialog.locator("input").nth(4).fill("Gelsenkirchen");
  await page.evaluate(() => {
    window.__deliveryGeocodeMode = "not-found";
  });
  await dialog
    .getByRole("button", {
      name: /Lieferadresse bestätigen|Confirm delivery address/i,
    })
    .click();

  const rejection =
    "Adresse außerhalb des Liefergebiets. Bitte andere Adresse wählen oder auf Abholung wechseln";
  const rejectionToast = page.getByText(rejection);
  await expect(rejectionToast).toBeVisible();
  await expect(
    page.getByText(
      "Die eingegebene Adresse konnte nicht eindeutig gefunden werden. Bitte wählen Sie eine passende Adresse aus.",
    ),
  ).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await page.screenshot({
    path: `${artifactDir}/manual-out-of-area-de-390.png`,
  });
  await rejectionToast.screenshot({
    path: `${artifactDir}/manual-out-of-area-toast-de.png`,
  });
});

test("pickup remains selected after reload", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: /Abholung|Pickup/i }).click();
  await dismissAvailabilityPopup(page);
  await expectActiveMode(page, /Abholung|Pickup/i);
  await page.reload();

  await expectActiveMode(page, /Abholung|Pickup/i);
  expect(await page.evaluate((key) => localStorage.getItem(key), MODE_KEY)).toBeNull();
  expect(
    JSON.parse(
      (await page.evaluate((key) => localStorage.getItem(key), GUEST_FULFILLMENT_KEY)) ?? "null",
    ),
  ).toEqual({ mode: "pickup" });
});

test("legacy incomplete delivery cannot bypass the scoped first-visit gate", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(
    ({ modeKey, locationKey }) => {
      localStorage.setItem(modeKey, "delivery");
      localStorage.setItem(
        locationKey,
        JSON.stringify({
          lat: 51.496563,
          lng: 7.0480415,
          address: { street: "Katernberger Straße", city: "Essen" },
        }),
      );
    },
    { modeKey: MODE_KEY, locationKey: DELIVERY_LOCATION_KEY },
  );
  await page.reload();

  const choice = page
    .locator('[role="dialog"][data-state="open"]')
    .filter({ hasText: /Wie möchten Sie bestellen|How would you like your order/i });
  await expect(choice).toBeVisible();
  await choice.getByRole("button", { name: /Lieferung|Delivery/i }).click();
  await expect(
    page
      .locator('[role="dialog"][data-state="open"]')
      .filter({ hasText: /Lieferstandort|delivery location|Lieferadresse/i })
      .last(),
  ).toBeVisible();
});

test("custom-domain header omits the restaurant location chip", async ({ page }) => {
  await page.goto("/");
  await choosePickupIfRequired(page);
  await dismissAvailabilityPopup(page);

  await expect(page.locator("nav").getByText("American Corner", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("main").getByRole("heading", { name: "American Corner" }),
  ).toBeVisible();
});

test("switching to German updates all visible ordering copy atomically", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("deliveryway-customer-locale", "en");
  });
  await page.goto("/");
  await choosePickupIfRequired(page);
  await dismissAvailabilityPopup(page);

  await expect(page.getByText("Ready to order?", { exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: /Change language/i }).click();
  await page.getByRole("option", { name: "Deutsch" }).click();

  await expect(page.getByText("Bereit zum Bestellen?", { exact: true })).toBeVisible();
  await expect(page.getByText("Live-Verfolgung", { exact: true })).toBeVisible();
  await expect(page.getByText("Beste Angebote", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Lieferung" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Abholung" })).toBeVisible();
  await expect(page.getByText("Ready to order?", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Live tracking", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Best offers", { exact: true })).toHaveCount(0);
});

test("menu shows only active deals with one bounded deals request and no item fanout", async ({ page }) => {
  let dealsRequests = 0;
  let itemDetailRequests = 0;
  const activeDeal = {
    id: "menu-deal-active",
    title: "Menu Active Deal",
    status: "ACTIVE",
    isActive: true,
    isCurrentlyActive: true,
    discountType: "FIXED_PRICE",
    discountValue: 12.5,
    dealSelectionMode: "FIXED_ITEMS",
    scopeMenuItems: [{
      id: "menu-item-1",
      name: "Deal Burger",
      basePrice: 15,
      variations: [],
      modifierGroups: [],
      modifiers: [],
      modifierLinks: [],
    }],
    scopeCategories: [],
  };
  await page.route("**/api/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith("/customer-app/deals")) {
      dealsRequests += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: [activeDeal, { ...activeDeal, id: "menu-deal-inactive", title: "Menu Inactive Deal", isActive: false }],
        }),
      });
      return;
    }
    if (/\/customer-app\/items\/[^/]+$/.test(pathname)) {
      itemDetailRequests += 1;
    }
    await route.fallback();
  });

  await page.goto("/menu");
  await expect(page.getByText("Menu Active Deal", { exact: true })).toBeVisible();
  await expect(page.getByText("Menu Inactive Deal", { exact: true })).toHaveCount(0);
  expect(dealsRequests).toBe(1);
  expect(itemDetailRequests).toBe(0);
});

test("deal cart shows one package row and one charged total without component pseudo-prices", async ({ page }) => {
  const user = {
    id: "customer-e2e",
    email: "guest@american-corner.de",
    role: "GUEST",
    tenantId: RESTAURANT_ID,
    isGuest: true,
    restaurantId: RESTAURANT_ID,
    branchId: BRANCH_ID,
    branch: {
      id: BRANCH_ID,
      name: "American Corner",
      restaurantId: RESTAURANT_ID,
      isOnlyBranch: true,
      settings: { allowedOrderTypes: ["DELIVERY", "TAKEAWAY"] },
    },
    selectedOrderType: "DELIVERY",
  };
  const cart = {
    success: true,
    data: {
      items: [
        {
          id: "deal-row-1",
          type: "DEAL",
          name: "Komplett Angebot Pizza",
          price: 24.9,
          unitPrice: 24.9,
          unitPriceWithModifiers: 35.4,
          modifiersTotal: 10.5,
          lineTotal: 35.4,
          quantity: 1,
          dealId: "deal-1",
          deal: { id: "deal-1", code: "DEAL-81DEA723", fixedPrice: 24.9 },
          includedItems: [
            {
              id: "bun",
              name: "20. Pizza Bun",
              quantity: 1,
              selectedModifiers: [
                { id: "cheese", name: "Käserand", quantity: 2, total: 6 },
                { id: "cream", name: "Sweet-Chili", quantity: 1, total: 1.5 },
              ],
            },
          ],
        },
      ],
      quote: {
        currency: "EUR",
        subtotal: 35.4,
        deliveryFee: 0,
        totalAmount: 35.4,
        payableAmount: 35.4,
      },
    },
  };

  await page.route("**/api/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith("/v1/auth/me")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: user }) });
      return;
    }
    if (pathname.endsWith("/v1/cart")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(cart) });
      return;
    }
    await route.fallback();
  });
  await page.addInitScript(({ user }) => {
    localStorage.setItem("deliveryway-customer-locale", "de");
    localStorage.setItem("deliveryway.checkoutType", "delivery");
    localStorage.setItem("auth", JSON.stringify({ accessToken: "e2e-token", user }));
  }, { user });

  await page.goto("/checkout");
  const packageTitle = page.getByRole("heading", { name: "Komplett Angebot Pizza" });
  await expect(packageTitle).toBeVisible();
  const packageRow = packageTitle.locator("xpath=ancestor::div[contains(@class,'group')][1]");

  await expect(packageRow.getByText("Komplett Angebot Pizza", { exact: true })).toHaveCount(1);
  await expect(packageRow.getByText("Angebot enthält", { exact: true })).toBeVisible();
  await expect(packageRow.getByText("20. Pizza Bun", { exact: true })).toBeVisible();
  await expect(packageRow.getByText("Käserand × 2", { exact: true })).toBeVisible();
  await expect(packageRow.getByText("Sweet-Chili", { exact: true })).toBeVisible();
  await expect(packageRow.getByText(/Berechneter Gesamtpreis/)).toBeVisible();
  await expect(packageRow.getByText(/6[,.]00/)).toHaveCount(0);
  await expect(packageRow.getByText(/1[,.]50/)).toHaveCount(0);
  await expect(packageRow.getByText(/35[,.]40/)).toHaveCount(1);
});

test("mode preference does not leak across restaurant or domain scopes", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(
    ({ locationKey, location }) => {
      localStorage.setItem(locationKey, JSON.stringify(location));
      localStorage.setItem(
        "deliveryway.home.checkoutType.v1:other.example:cmrt14mh8000907pdvayjjgst",
        "delivery",
      );
      localStorage.setItem(
        "deliveryway.home.checkoutType.v1:american-corner.de:other-restaurant",
        "delivery",
      );
    },
    { locationKey: DELIVERY_LOCATION_KEY, location: storedAddress },
  );
  await page.reload();
  await dismissAvailabilityPopup(page);

  const choice = page
    .locator('[role="dialog"][data-state="open"]')
    .filter({ hasText: /Wie möchten Sie bestellen|How would you like your order/i });
  await expect(choice).toBeVisible();
  await expect(
    page.locator("main button.bg-primary").filter({ hasText: /Abholung|Pickup|Lieferung|Delivery/i }),
  ).toHaveCount(0);
});

test("stored delivery falls back when the restaurant disables delivery", async ({ page }) => {
  const pickupOnlyHomeBody = Buffer.from(
    JSON.stringify(disableDelivery(JSON.parse(productionHomeJson))),
  );
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (!url.pathname.endsWith("/home")) {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      headers: {
        "access-control-allow-origin": "*",
        "content-type": "application/json",
      },
      body: pickupOnlyHomeBody,
    });
  });
  await page.addInitScript(({ restaurantId, branchId }) => {
    localStorage.setItem(
      "deliveryway-public-branch",
      JSON.stringify({
        restaurantId,
        branch: {
          id: branchId,
          name: "American Corner",
          restaurantId,
          isActive: true,
          isMain: true,
          isOnlyBranch: true,
          settings: { allowedOrderTypes: ["TAKEAWAY"] },
        },
      }),
    );
  }, { restaurantId: RESTAURANT_ID, branchId: BRANCH_ID });
  await page.goto("/");
  await page.evaluate(
    ({ modeKey, locationKey, location }) => {
      localStorage.setItem(modeKey, "delivery");
      localStorage.setItem(locationKey, JSON.stringify(location));
    },
    { modeKey: MODE_KEY, locationKey: DELIVERY_LOCATION_KEY, location: storedAddress },
  );
  await page.reload();
  await dismissAvailabilityPopup(page);

  await expectActiveMode(page, /Abholung|Pickup/i);
  await expect(page.getByRole("button", { name: /Lieferung|Delivery/i })).toHaveCount(0);
});

test("the mobile variant does not resurrect the desktop address portal", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(({ storageKey, storedAddress }) => {
    localStorage.setItem(storageKey, JSON.stringify(storedAddress));
  }, {
    storageKey: DELIVERY_LOCATION_KEY,
    storedAddress: {
      lat: 51.496563,
      lng: 7.0480415,
      label: "Katernberger Str. 7-9, 45327 Essen, Deutschland",
      address,
    },
  });

  await page.goto("/");
  await page.getByRole("button", { name: /Abholung|Pickup/i }).click();
  await dismissAvailabilityPopup(page);
  await page.getByRole("button", { name: /Lieferung|Delivery/i }).click();
  await page.waitForTimeout(100);
  await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);
});

for (const scenario of [
  {
    mode: "delivery" as const,
    buttonName: /Lieferung|Delivery/i,
    initialViewport: { width: 390, height: 844 },
    resizedViewports: [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ],
  },
  {
    mode: "pickup" as const,
    buttonName: /Abholung|Pickup/i,
    initialViewport: { width: 1440, height: 900 },
    resizedViewports: [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ],
  },
]) {
  test(`fulfillment selector keeps DOM identity and ${scenario.mode} focus across breakpoint resizes`, async ({
    page,
  }) => {
    await page.setViewportSize(scenario.initialViewport);
    await page.addInitScript(
      ({ fulfillmentKey, locationKey, location, mode }) => {
        localStorage.setItem(
          fulfillmentKey,
          JSON.stringify({
            mode,
            deliveryLocation: mode === "delivery" ? location : undefined,
          }),
        );
        localStorage.setItem(locationKey, JSON.stringify(location));
      },
      {
        fulfillmentKey: GUEST_FULFILLMENT_KEY,
        locationKey: DELIVERY_LOCATION_KEY,
        location: storedAddress,
        mode: scenario.mode,
      },
    );

    await page.goto("/");
    await dismissAvailabilityPopup(page);

    const selector = page.getByTestId("fulfillment-mode-selector");
    const focusedMode = selector.getByRole("button", {
      name: scenario.buttonName,
    });
    await expect(selector).toHaveCount(1);
    await expect(focusedMode).toHaveAttribute("aria-pressed", "true");
    await focusedMode.focus();
    await expect(focusedMode).toBeFocused();
    const selectorHandle = await selector.elementHandle();
    const focusedModeHandle = await focusedMode.elementHandle();
    expect(selectorHandle).not.toBeNull();
    expect(focusedModeHandle).not.toBeNull();
    await selectorHandle?.evaluate((element) => {
      element.dataset.resizeIdentity = "issue-17-stable-selector";
    });
    await focusedModeHandle?.evaluate((element) => {
      element.dataset.resizeIdentity = "issue-17-stable-mode";
    });

    for (const viewport of scenario.resizedViewports) {
      await page.setViewportSize(viewport);
      await expect(selector).toHaveCount(1);
      await expect(selector).toHaveAttribute(
        "data-resize-identity",
        "issue-17-stable-selector",
      );
      await expect(focusedMode).toHaveAttribute(
        "data-resize-identity",
        "issue-17-stable-mode",
      );
      await expect(focusedMode).toHaveAttribute("aria-pressed", "true");
      await expect(focusedMode).toBeFocused();
      expect(
        await page.evaluate(
          ({ selectorElement, focusedModeElement }) =>
            document.querySelector(
              '[data-testid="fulfillment-mode-selector"]',
            ) === selectorElement &&
            document.activeElement === focusedModeElement,
          {
            selectorElement: selectorHandle,
            focusedModeElement: focusedModeHandle,
          },
        ),
      ).toBe(true);
      expect(
        await page
          .locator("body")
          .evaluate((body) => body.scrollWidth <= window.innerWidth),
      ).toBe(true);
    }
  });
}

for (const width of [320, 375, 390, 430, 1440]) {
  test(`fulfillment selector is prominent and stable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 760 : 900 });
    await page.goto("/");

    const firstVisitChoice = page
      .locator('[role="dialog"][data-state="open"]')
      .filter({ hasText: /Wie möchten Sie bestellen|How would you like your order/i });
    await expect(firstVisitChoice).toBeVisible();
    await firstVisitChoice.getByRole("button", { name: /Abholung|Pickup/i }).click();
    await dismissAvailabilityPopup(page);

    const selector = page
      .getByRole("group", {
        name: /Lieferung oder Abholung wählen|Choose delivery or pickup/i,
      })
      .filter({ visible: true });
    await expect(selector).toHaveCount(1);

    const pickup = selector.getByRole("button", { name: /Abholung|Pickup/i });
    const delivery = selector.getByRole("button", { name: /Lieferung|Delivery/i });
    await expect(pickup).toHaveAttribute("aria-pressed", "true");
    await expect(delivery).toHaveAttribute("aria-pressed", "false");

    const [pickupBox, deliveryBox] = await Promise.all([
      pickup.boundingBox(),
      delivery.boundingBox(),
    ]);
    expect(pickupBox?.height ?? 0).toBeGreaterThanOrEqual(48);
    expect(deliveryBox?.height ?? 0).toBeGreaterThanOrEqual(48);
    expect(
      await page.locator("body").evaluate((body) => body.scrollWidth <= window.innerWidth),
    ).toBe(true);

    await pickup.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(pickup).toBeFocused();

    await page.screenshot({
      path: `${fulfillmentArtifactDir}/home-${width}.png`,
      fullPage: false,
    });
  });
}

declare global {
  interface Window {
    __delayNextDeliveryLocationWrite: boolean;
    __deliveryGeocodeMode: "exact" | "not-found";
  }
}
