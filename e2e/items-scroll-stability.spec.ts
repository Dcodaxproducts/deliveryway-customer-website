import { expect, test, type Page } from "@playwright/test";

const RESTAURANT_ID = "scroll-restaurant-e2e";
const BRANCH_ID = "scroll-branch-e2e";
const artifactDir =
  "/opt/artifacts/deliveryway/customer-items-scroll-stability-20261215";

const categories = Array.from({ length: 4 }, (_, index) => ({
  id: `scroll-category-${index + 1}`,
  name: `Scroll Category ${index + 1}`,
  description: `Sequential category ${index + 1}`,
  itemCount: 4,
  sortOrder: index + 1,
}));

const branch = {
  id: BRANCH_ID,
  name: "Scroll Test Branch",
  restaurantId: RESTAURANT_ID,
  isActive: true,
  isMain: true,
  isOnlyBranch: true,
  selectedOrderType: "TAKEAWAY",
  settings: { allowedOrderTypes: ["DELIVERY", "TAKEAWAY"] },
};

const deal = {
  id: "scroll-deal-e2e",
  title: "Deal above the continuous menu",
  description: "Stable content before lazy categories",
  discountValue: 10,
  dealSelectionMode: "FIXED_ITEMS",
  dealRequiredQuantity: 1,
  isActive: true,
  isCurrentlyActive: true,
  restaurant: { id: RESTAURANT_ID, name: "Scroll Test Restaurant" },
  branch,
  scopeCategories: [],
  scopeCategoryRules: [],
  scopeMenuItems: [],
};

type ScrollFixture = {
  requestCount: (categoryId: string) => number;
};

const setupScrollFixture = async (
  page: Page,
  { withDeals }: { withDeals: boolean },
): Promise<ScrollFixture> => {
  const itemRequests = new Map<string, number>();

  await page.addInitScript(
    ({ restaurantId, branchId, selectedBranch }) => {
      localStorage.setItem(
        "deliveryway-public-branch",
        JSON.stringify({ restaurantId, branch: selectedBranch }),
      );
      localStorage.setItem(
        `deliveryway.home.fulfillment.v2:american-corner.de:${restaurantId}:${branchId}:guest`,
        JSON.stringify({ mode: "pickup" }),
      );
      localStorage.setItem(
        "deliveryway-domain-context",
        JSON.stringify({
          cachedAt: Date.now(),
          context: {
            tenantId: "scroll-tenant-e2e",
            restaurantId,
            restaurantName: "Scroll Test Restaurant",
            branchId,
            branchName: "Scroll Test Branch",
            host: "american-corner.de",
          },
        }),
      );
    },
    {
      restaurantId: RESTAURANT_ID,
      branchId: BRANCH_ID,
      selectedBranch: branch,
    },
  );

  await page.route("**/slow-menu-image.svg", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({
      status: 200,
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="104" height="104"><rect width="104" height="104" fill="#f1e7df"/></svg>',
    });
  });

  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    let body: unknown = { success: true, data: [] };

    if (path.endsWith("/customer-app/domain-context")) {
      body = {
        data: {
          tenantId: "scroll-tenant-e2e",
          restaurantId: RESTAURANT_ID,
          restaurantName: "Scroll Test Restaurant",
          branchId: BRANCH_ID,
          branchName: "Scroll Test Branch",
          host: "american-corner.de",
        },
      };
    } else if (path.endsWith("/customer-app/home")) {
      body = {
        data: {
          config: { currency: "EUR" },
          restaurant: { id: RESTAURANT_ID, name: "Scroll Test Restaurant" },
          branch,
        },
      };
    } else if (path.endsWith("/customer-app/categories")) {
      body = {
        success: true,
        data: categories,
        meta: { page: 1, total: categories.length, totalPages: 1 },
      };
    } else if (path.endsWith("/customer-app/items")) {
      const categoryId = url.searchParams.get("categoryId") || "unknown";
      itemRequests.set(categoryId, (itemRequests.get(categoryId) ?? 0) + 1);
      await new Promise((resolve) => setTimeout(resolve, 350));
      const items = Array.from({ length: 4 }, (_, index) => ({
        id: `${categoryId}-item-${index + 1}`,
        name: `${categoryId} item ${index + 1}`,
        description:
          "A stable-height item loaded over a deliberately slow response.",
        imageUrl: "/slow-menu-image.svg",
        basePrice: 10 + index,
        isActive: true,
        sortOrder: index + 1,
        variations: [],
        modifiers: [],
      }));
      body = {
        success: true,
        data: items,
        meta: { page: 1, total: items.length, totalPages: 1 },
      };
    } else if (path.endsWith("/customer-app/deals")) {
      body = { data: { deals: withDeals ? [deal] : [] } };
    } else if (path.includes("/customer-app/branches")) {
      body = { data: [branch] };
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  return {
    requestCount: (categoryId) => itemRequests.get(categoryId) ?? 0,
  };
};

for (const { width, withDeals } of [
  { width: 320, withDeals: true },
  { width: 375, withDeals: false },
  { width: 390, withDeals: true },
  { width: 430, withDeals: false },
]) {
  test(`continuous mobile category loading preserves the visual anchor at ${width}px`, async ({
    page,
  }) => {
    const fixture = await setupScrollFixture(page, { withDeals });
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/items");
    await expect(
      page.getByRole("heading", { name: "Scroll Category 1" }),
    ).toBeVisible();
    await expect(page.getByText("scroll-category-1 item 1")).toBeVisible();

    await page.evaluate(() => {
      const state = window as Window & { __issue18ScrollSamples?: number[] };
      state.__issue18ScrollSamples = [window.scrollY];
      window.addEventListener(
        "scroll",
        () => state.__issue18ScrollSamples?.push(window.scrollY),
        { passive: true },
      );
    });

    for (let attempt = 0; attempt < 24; attempt += 1) {
      const allLoaded = categories.every(
        (category) => fixture.requestCount(String(category.id)) === 1,
      );
      if (allLoaded) break;
      await page.mouse.wheel(0, 420);
      await page.waitForTimeout(180);
    }

    await expect
      .poll(() =>
        categories.map((category) => fixture.requestCount(String(category.id))),
      )
      .toEqual([1, 1, 1, 1]);
    await expect(page.getByText("scroll-category-4 item 4")).toBeVisible();
    await page.waitForTimeout(450);

    const scrollProof = await page.evaluate(() => {
      const samples =
        (window as Window & { __issue18ScrollSamples?: number[] })
          .__issue18ScrollSamples ?? [];
      const deltas = samples
        .slice(1)
        .map((value, index) => value - samples[index]);
      return {
        sampleCount: samples.length,
        minimumDelta: deltas.length ? Math.min(...deltas) : 0,
        finalScrollTop: window.scrollY,
        horizontalOverflow:
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      };
    });
    expect(scrollProof.sampleCount).toBeGreaterThan(2);
    expect(scrollProof.minimumDelta).toBeGreaterThanOrEqual(-2);
    expect(scrollProof.finalScrollTop).toBeGreaterThan(0);
    expect(scrollProof.horizontalOverflow).toBeLessThanOrEqual(1);

    const stickyProof = await page.evaluate(() => {
      const navbar = document.querySelector<HTMLElement>(
        "[data-storefront-navbar]",
      );
      const tabs = document.querySelector<HTMLElement>(
        '[data-testid="mobile-category-tabs"]',
      );

      if (!navbar || !tabs) return null;

      const navbarRect = navbar.getBoundingClientRect();
      const tabsRect = tabs.getBoundingClientRect();
      const tabsStyle = window.getComputedStyle(tabs);

      return {
        navbarBottom: navbarRect.bottom,
        tabsTop: tabsRect.top,
        tabsBottom: tabsRect.bottom,
        tabsPosition: tabsStyle.position,
        tabsOverflowX: tabsStyle.overflowX,
        stickyOffset: window.getComputedStyle(document.documentElement)
          .getPropertyValue("--storefront-sticky-offset")
          .trim(),
        horizontalOverflow:
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      };
    });
    expect(stickyProof).not.toBeNull();
    expect(stickyProof?.tabsPosition).toBe("sticky");
    expect(stickyProof?.tabsOverflowX).toBe("auto");
    expect(stickyProof?.stickyOffset).toMatch(/^\d+(?:\.\d+)?px$/);
    expect(Math.abs((stickyProof?.tabsTop ?? 0) - (stickyProof?.navbarBottom ?? 0))).toBeLessThanOrEqual(2);
    expect(stickyProof?.tabsBottom ?? 0).toBeGreaterThan(stickyProof?.tabsTop ?? 0);
    expect(stickyProof?.horizontalOverflow ?? Infinity).toBeLessThanOrEqual(1);

    await page.screenshot({
      path: `${artifactDir}/items-sticky-tabs-${width}-${withDeals ? "deals" : "no-deals"}.png`,
      fullPage: false,
    });

    await page.evaluate(() => {
      const state = window as Window & {
        __issue18ExplicitScrollCalls?: number;
      };
      state.__issue18ExplicitScrollCalls = 0;
      const nativeScrollIntoView = HTMLElement.prototype.scrollIntoView;
      HTMLElement.prototype.scrollIntoView = function (...args) {
        state.__issue18ExplicitScrollCalls =
          (state.__issue18ExplicitScrollCalls ?? 0) + 1;
        nativeScrollIntoView.apply(this, args);
      };
    });
    await page
      .getByRole("button", { name: "Scroll Category 4" })
      .first()
      .click();
    await expect
      .poll(() =>
        page
          .locator('[data-category-id="scroll-category-4"]')
          .evaluate((element) =>
            Math.abs(element.getBoundingClientRect().top - 128),
          ),
      )
      .toBeLessThanOrEqual(10);
    const categoryFourTop = await page
      .locator('[data-category-id="scroll-category-4"]')
      .evaluate((element) => element.getBoundingClientRect().top);
    expect(Math.abs(categoryFourTop - 128)).toBeLessThanOrEqual(10);
    const explicitNavigationScrollCalls = await page.evaluate(
      () =>
        (window as Window & { __issue18ExplicitScrollCalls?: number })
          .__issue18ExplicitScrollCalls ?? 0,
    );
    expect(explicitNavigationScrollCalls).toBe(1);

    await page.setViewportSize({ width: 844, height: width });
    await page.waitForTimeout(250);
    const afterOrientationResize = await page.evaluate(() => ({
      horizontalOverflow:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    }));
    await expect(
      page.locator('[data-category-id="scroll-category-4"]'),
    ).toBeVisible();
    expect(afterOrientationResize.horizontalOverflow).toBeLessThanOrEqual(1);
    expect(
      categories.map((category) => fixture.requestCount(String(category.id))),
    ).toEqual([1, 1, 1, 1]);

    await page.screenshot({
      path: `${artifactDir}/items-scroll-${width}-${withDeals ? "deals" : "no-deals"}.png`,
      fullPage: false,
    });
  });
}
