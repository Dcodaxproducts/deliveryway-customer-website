import { expect, test, type Page } from "@playwright/test";

const DELIVERY_LOCATION_KEY = "deliveryway:last-user-location";
const address = {
  street: "Katernberger Straße",
  houseNumber: "7-9",
  postalCode: "45327",
  city: "Essen",
  state: "Nordrhein-Westfalen",
  country: "Deutschland",
};

const dismissAvailabilityPopup = async (page: Page) => {
  const dismiss = page.getByRole("button", {
    name: /Ich verstehe|Menü ansehen|I understand|View menu/i,
  }).first();

  const appeared = await dismiss
    .waitFor({ state: "visible", timeout: 5_000 })
    .then(() => true)
    .catch(() => false);

  if (appeared) {
    await dismiss.click();
  }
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

  await page.route("https://api.delivery-way.de/**", async (route) => {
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
  await page.addInitScript((storageKey) => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(
      "deliveryway-public-branch",
      JSON.stringify({
        restaurantId: "cmrt14mh8000907pdvayjjgst",
        branch: {
          id: "cmrt14mhg000a07pdu8kkphk6",
          name: "American Corner",
          restaurantId: "cmrt14mh8000907pdvayjjgst",
          isActive: true,
          isMain: true,
          isOnlyBranch: true,
          settings: {
            allowedOrderTypes: ["DELIVERY", "TAKEAWAY"],
          },
        },
      }),
    );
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
  }, DELIVERY_LOCATION_KEY);
});

test("one real confirmation click persists the complete address and stays closed", async ({ page }) => {
  await page.goto("/");
  await dismissAvailabilityPopup(page);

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
  await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);
  await page.waitForTimeout(350);
  await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);

  const stored = await page.evaluate((storageKey) =>
    JSON.parse(localStorage.getItem(storageKey) ?? "null"), DELIVERY_LOCATION_KEY);
  expect(stored).toMatchObject({
    lat: 51.496563,
    lng: 7.0480415,
    address,
  });

  await page.reload();
  await dismissAvailabilityPopup(page);
  await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);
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
  await dismissAvailabilityPopup(page);
  await page.getByRole("button", { name: /Abholung|Pickup/i }).click();
  await page.getByRole("button", { name: /Lieferung|Delivery/i }).click();
  await page.waitForTimeout(100);
  await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);
});

declare global {
  interface Window {
    __delayNextDeliveryLocationWrite: boolean;
  }
}
