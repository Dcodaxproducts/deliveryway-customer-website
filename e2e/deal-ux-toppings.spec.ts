import { expect, test, type Page } from "@playwright/test";

const RESTAURANT_ID = "restaurant-e2e";
const BRANCH_ID = "branch-e2e";
const USER_ID = "customer-e2e";
const artifactDir = "/opt/artifacts/deliveryway/deal-ux-toppings-20261215";

const user = {
  id: USER_ID,
  email: "customer@example.com",
  role: "CUSTOMER",
  tenantId: "tenant-e2e",
  restaurantId: RESTAURANT_ID,
  branchId: BRANCH_ID,
  selectedOrderType: "TAKEAWAY",
  isGuest: false,
  branch: {
    id: BRANCH_ID,
    name: "Test Branch",
    restaurantId: RESTAURANT_ID,
    isActive: true,
    isMain: true,
    isOnlyBranch: true,
    selectedOrderType: "TAKEAWAY",
    settings: { allowedOrderTypes: ["DELIVERY", "TAKEAWAY"] },
  },
};

const deal = {
  id: "deal-e2e",
  title: "Pizza Deal Browser Proof",
  description: "Choose your pizza and toppings",
  discountValue: 10,
  dealSelectionMode: "FLEXIBLE_ITEMS",
  dealRequiredQuantity: 1,
  isActive: true,
  isCurrentlyActive: true,
  restaurant: { id: RESTAURANT_ID, name: "Test Restaurant" },
  branch: { id: BRANCH_ID, name: "Test Branch" },
  scopeCategories: [],
  scopeCategoryRules: [],
  scopeMenuItems: [
    {
      id: "pizza-e2e",
      name: "Pizza Margherita With A Deliberately Long Name",
      description: "Fresh pizza prepared for the responsive regression check",
      imageUrl: "/details-img.jpg",
      basePrice: 15,
      supportsDealIdCartPayload: true,
      hasConfigurableOptions: true,
      variations: [],
      modifiers: [],
      modifierLinks: [],
      modifierGroups: [],
      categoryModifierGroups: [],
      category: {
        id: "pizza-category",
        name: "Pizza",
        variations: [],
        modifierGroups: [],
        modifierLinks: [],
        categoryModifierGroups: [
          {
            id: "required-toppings",
            name: "Required toppings",
            selectionType: "SINGLE",
            minSelect: 1,
            maxSelect: 1,
            modifiers: [
              { id: "cheese", name: "Cheese", priceDelta: 1.5 },
            ],
          },
          {
            id: "optional-toppings",
            name: "Optional toppings",
            selectionType: "MULTIPLE",
            minSelect: 0,
            maxSelect: 2,
            modifiers: [
              { id: "onion", name: "Onion", priceDelta: 0.5 },
              { id: "pepper", name: "Pepper", priceDelta: 0.75 },
            ],
          },
        ],
      },
    },
  ],
};

const setupFixture = async (
  page: Page,
  {
    authenticated = false,
    cartReject = false,
  }: { authenticated?: boolean; cartReject?: boolean } = {},
) => {
  let dealsRequests = 0;
  let itemDetailRequests = 0;
  const cartBodies: unknown[] = [];

  await page.addInitScript(({ authUser, restaurantId, branchId, branch }) => {
    if (authUser) {
      localStorage.setItem(
        "auth",
        JSON.stringify({ accessToken: "e2e-token", user: authUser }),
      );
    }
    localStorage.setItem(
      "deliveryway-public-branch",
      JSON.stringify({ restaurantId, branch }),
    );
    localStorage.setItem(
      "deliveryway-domain-context",
      JSON.stringify({
        cachedAt: Date.now(),
        context: {
          tenantId: "tenant-e2e",
          restaurantId,
          restaurantName: "Test Restaurant",
          branchId,
          branchName: "Test Branch",
          host: "american-corner.de",
        },
      }),
    );
  }, {
    authUser: authenticated ? user : null,
    restaurantId: RESTAURANT_ID,
    branchId: BRANCH_ID,
    branch: user.branch,
  });

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let body: unknown = { success: true, data: [] };

    if (path.endsWith("/customer-app/domain-context")) {
      body = {
        data: {
          tenantId: "tenant-e2e",
          restaurantId: RESTAURANT_ID,
          restaurantName: "Test Restaurant",
          branchId: BRANCH_ID,
          branchName: "Test Branch",
          host: "american-corner.de",
        },
      };
    } else if (path.endsWith("/auth/me")) {
      body = { data: user };
    } else if (path.endsWith("/customer-app/deals")) {
      dealsRequests += 1;
      body = { data: { deals: [deal] } };
    } else if (/\/customer-app\/items\/[^/]+$/.test(path)) {
      itemDetailRequests += 1;
      body = { data: null };
    } else if (path.includes("/customer-app/branches")) {
      body = { data: [user.branch] };
    } else if (request.method() === "POST" && path.includes("/cart")) {
      cartBodies.push(request.postDataJSON());
      body = cartReject
        ? {
            success: false,
            error: {
              code: "DELIVERY_ADDRESS_OUTSIDE_AREA",
              message:
                "We cannot deliver to this address. Choose another address or switch to pickup.",
            },
          }
        : { success: true, data: { items: [{ id: "cart-item-e2e" }] } };
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  return {
    getDealsRequests: () => dealsRequests,
    getItemDetailRequests: () => itemDetailRequests,
    cartBodies,
  };
};

const openConfiguredDeal = async (page: Page) => {
  await page.goto("/items");
  const card = page.getByTestId("available-deals-grid").locator("article");
  await card.getByRole("button").click();
  const dialog = page.getByRole("dialog", { name: deal.title });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("checkbox").first().click();
  await expect(dialog.getByText("Required toppings")).toBeVisible();
  await expect(dialog.getByText("Optional toppings")).toBeVisible();
  await dialog.getByRole("checkbox").nth(0).click();
  await dialog.getByRole("checkbox").nth(1).click();
  await expect(dialog.getByText(/12,00|12\.00/)).toBeVisible();
  return dialog;
};

for (const width of [375, 390, 430, 1024, 1440, 1920]) {
  test(`deal cards remain readable without image overlap at ${width}px`, async ({ page }) => {
    const network = await setupFixture(page);
    await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
    await page.goto("/items");

    const section = page.getByTestId("available-deals-grid");
    const card = section.locator("article");
    await expect(card).toHaveCount(1);
    await expect(card).toBeVisible();
    const title = card.getByRole("heading", { name: deal.title });
    const image = card.locator("img");
    await expect(title).toBeVisible();
    await expect(image).toBeVisible();

    const [cardBox, titleBox, imageBox] = await Promise.all([
      card.boundingBox(),
      title.boundingBox(),
      image.boundingBox(),
    ]);
    expect(cardBox).not.toBeNull();
    expect(titleBox).not.toBeNull();
    expect(imageBox).not.toBeNull();
    expect((cardBox?.width ?? 0) >= Math.min(width - 72, 350)).toBe(true);
    expect((titleBox?.x ?? 0) + (titleBox?.width ?? 0) <= (imageBox?.x ?? 0)).toBe(true);
    expect(await page.locator("body").evaluate((body) => body.scrollWidth <= window.innerWidth)).toBe(true);
    expect(network.getDealsRequests()).toBe(1);
    expect(network.getItemDetailRequests()).toBe(0);

    await page.screenshot({
      path: `${artifactDir}/items-${width}.png`,
      fullPage: true,
    });
  });
}

test("deal wizard selects toppings, updates total, and serializes cart payload", async ({ page }) => {
  const network = await setupFixture(page, { authenticated: true });
  await page.setViewportSize({ width: 1024, height: 1000 });
  const dialog = await openConfiguredDeal(page);

  const submit = dialog.getByRole("button", { name: /Ausgewählte Artikel hinzufügen|Add selected items/i });
  await expect(submit).toBeEnabled();
  await page.screenshot({ path: `${artifactDir}/wizard-1024-selected.png`, fullPage: true });
  await submit.click();
  await expect(dialog).toHaveCount(0);

  expect(network.cartBodies).toHaveLength(1);
  expect(JSON.stringify(network.cartBodies[0])).toContain('"modifierGroupId":"required-toppings"');
  expect(JSON.stringify(network.cartBodies[0])).toContain('"modifierGroupId":"optional-toppings"');
  expect(network.getItemDetailRequests()).toBe(0);
});

test("cart delivery-area rejection is localized in German", async ({ page }) => {
  await setupFixture(page, { authenticated: true, cartReject: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const dialog = await openConfiguredDeal(page);
  await dialog
    .getByRole("button", {
      name: /Ausgewählte Artikel hinzufügen|Add selected items/i,
    })
    .click();

  const localizedMessage =
    "Adresse außerhalb des Liefergebiets. Bitte andere Adresse wählen oder auf Abholung wechseln";
  await expect(page.getByText(localizedMessage)).toBeVisible();
  await expect(
    page.getByText(
      "We cannot deliver to this address. Choose another address or switch to pickup.",
    ),
  ).toHaveCount(0);
  await page.screenshot({
    path: `${artifactDir}/cart-error-de-390.png`,
    fullPage: true,
  });
});
