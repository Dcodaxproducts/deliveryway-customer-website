import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  getHome,
  getHomeCategories,
  getHomePromotions,
  getPromotionalItems,
} from "./home";

const getRequestMock = vi.hoisted(() => vi.fn());

vi.mock("@/services/http", () => ({
  getRequest: getRequestMock,
}));

describe("getHome", () => {
  beforeEach(() => {
    getRequestMock.mockReset();
  });

  it("calls customer-app home with only present restaurantId param", async () => {
    getRequestMock.mockResolvedValue({
      data: {
        restaurant: { name: "Demo" },
        loyaltyProgram: {
          isActive: true,
          pointsPerCurrencyUnit: "0.1",
          currencyAmountPerPoint: "0.5",
          minimumRedeemPoints: "50",
          pointsExpiryDays: "90",
        },
        config: {
          currency: "USD",
          branding: { theme: { primaryColor: "#111111" } },
          ordering: { preorderEnabled: false, tipsEnabled: false },
        },
        giftCards: {
          isEnabled: true,
          items: [
            {
              id: "gift-card-1",
              title: "Dinner for two",
              amount: "2500",
            },
          ],
        },
        cuisines: [{ id: "c1" }],
        promotionalItems: [{ id: "p1" }],
        faqs: [{ id: "f1" }],
      },
    });

    const response = await getHome("restaurant-1", null);

    expect(getRequestMock).toHaveBeenCalledWith(
      "/customer-app/home?restaurantId=restaurant-1",
    );
    expect(response.data.restaurant?.name).toBe("Demo");
    expect(response.data.loyaltyProgram).toEqual({
      isActive: true,
      pointsPerCurrencyUnit: 0.1,
      currencyAmountPerPoint: 0.5,
      minimumRedeemPoints: 50,
      pointsExpiryDays: 90,
    });
    expect(response.data.config?.currency).toBe("USD");
    expect(response.data.config?.ordering).toEqual({
      preorderEnabled: false,
      tipsEnabled: false,
    });
    expect(response.data.branding.primaryColor).toBe("#111111");
    expect(response.data.giftCards?.isEnabled).toBe(true);
    expect(response.data.giftCards?.items[0].amount).toBe(2500);
    expect(response.data.cuisines).toHaveLength(1);
  });

  it("rejects malformed loyalty programs instead of rendering misleading values", async () => {
    getRequestMock.mockResolvedValue({
      data: {
        loyaltyProgram: {
          isActive: true,
          pointsPerCurrencyUnit: "not-a-number",
          currencyAmountPerPoint: 0.5,
          minimumRedeemPoints: 50,
        },
      },
    });

    const response = await getHome("restaurant-1", "branch-1");

    expect(response.data.loyaltyProgram).toBeNull();
  });

  it("defaults missing ordering controls to enabled", async () => {
    getRequestMock.mockResolvedValue({ data: { config: { ordering: {} } } });

    const response = await getHome("restaurant-1", "branch-1");

    expect(response.data.config?.ordering).toEqual({
      preorderEnabled: true,
      tipsEnabled: true,
    });
  });

  it("passes restaurantId and branchId params only when present", async () => {
    getRequestMock.mockResolvedValue({ data: {} });

    await getHome("restaurant-1", "branch-1");
    await getHome(null, "branch-1");

    expect(getRequestMock).toHaveBeenNthCalledWith(
      1,
      "/customer-app/home?restaurantId=restaurant-1&branchId=branch-1",
    );
    expect(getRequestMock).toHaveBeenNthCalledWith(
      2,
      "/customer-app/home?branchId=branch-1",
    );
  });

  it("does not duplicate api or v1 segments", async () => {
    getRequestMock.mockResolvedValue({ data: {} });

    await getHome();

    expect(getRequestMock).toHaveBeenCalledWith("/customer-app/home");
    expect(getRequestMock.mock.calls[0][0]).not.toContain("/api/v1");
  });
});

describe("getHomeCategories", () => {
  beforeEach(() => {
    getRequestMock.mockReset();
  });

  it("fetches all paginated category pages", async () => {
    getRequestMock
      .mockResolvedValueOnce({
        data: {
          data: [
            { id: "c1", name: "Pizza", imageUrl: "pizza.png" },
            { id: "c2", name: "Pasta", imageUrl: "pasta.png" },
          ],
          pagination: { page: 1, totalPages: 2 },
        },
      })
      .mockResolvedValueOnce({
        data: {
          data: [{ id: "c3", name: "Dessert", imageUrl: "dessert.png" }],
          pagination: { page: 2, totalPages: 2 },
        },
      });

    const categories = await getHomeCategories("restaurant-1");

    expect(categories.map((category) => category.id)).toEqual([
      "c1",
      "c2",
      "c3",
    ]);
    expect(getRequestMock).toHaveBeenNthCalledWith(
      1,
      "/customer-app/categories?restaurantId=restaurant-1&page=1&limit=50&sortBy=sortOrder&sortOrder=ASC",
    );
    expect(getRequestMock).toHaveBeenNthCalledWith(
      2,
      "/customer-app/categories?restaurantId=restaurant-1&page=2&limit=50&sortBy=sortOrder&sortOrder=ASC",
    );
  });

  it("rejects transient first-load failures instead of caching a false empty state", async () => {
    getRequestMock.mockResolvedValue({
      data: undefined,
      error: "Temporary category request failure",
      status: 503,
    });

    await expect(getHomeCategories("restaurant-1")).rejects.toThrow(
      "Temporary category request failure",
    );
  });

  it("deduplicates categories across pages", async () => {
    getRequestMock.mockResolvedValue({
      data: {
        data: [
          { id: "c1", name: "Pizza" },
          { id: "c1", name: "Pizza" },
        ],
        pagination: { page: 1, totalPages: 1 },
      },
    });

    const categories = await getHomeCategories("restaurant-1");

    expect(categories).toHaveLength(1);
    expect(categories[0].id).toBe("c1");
  });
});

describe("getHomePromotions", () => {
  beforeEach(() => {
    getRequestMock.mockReset();
  });

  it("preserves happy-hour identity and daily schedule", async () => {
    getRequestMock.mockResolvedValue({
      data: [
        {
          id: "happy-1",
          kind: "HAPPY_HOUR",
          title: "Lunch happy hour",
          activeDays: [1, 2, 3, 4, 5],
          dailyStartTime: "12:00",
          dailyEndTime: "14:00",
          isCurrentlyActive: true,
        },
      ],
    });

    const promotions = await getHomePromotions("restaurant-1", "branch-1");

    expect(promotions[0]).toMatchObject({
      kind: "HAPPY_HOUR",
      activeDays: [1, 2, 3, 4, 5],
      dailyStartTime: "12:00",
      dailyEndTime: "14:00",
      isCurrentlyActive: true,
    });
  });

  it("passes auth and preserves registered-only promotion eligibility", async () => {
    getRequestMock.mockResolvedValue({
      data: [
        {
          id: "members-1",
          audience: "REGISTERED",
          isEligible: false,
          requiresRegistration: true,
        },
      ],
    });

    const promotions = await getHomePromotions(
      "restaurant-1",
      "branch-1",
      "token-1",
    );

    expect(getRequestMock).toHaveBeenCalledWith(
      "/customer-app/promotions?restaurantId=restaurant-1&branchId=branch-1",
      "token-1",
    );
    expect(promotions[0]).toMatchObject({
      audience: "REGISTERED",
      isEligible: false,
      requiresRegistration: true,
    });
  });
});

describe("getPromotionalItems", () => {
  beforeEach(() => {
    getRequestMock.mockReset();
  });

  it("calls promotional-items with restaurant, branch, locale, and limit params", async () => {
    getRequestMock.mockResolvedValue({
      data: [
        {
          id: "item-1",
          name: "Promo Pizza",
          basePrice: 12,
          discountedBasePrice: 9,
        },
      ],
    });

    const items = await getPromotionalItems({
      restaurantId: "restaurant-1",
      branchId: "branch-1",
      locale: "en",
      limit: 8,
    });

    expect(getRequestMock).toHaveBeenCalledWith(
      "/customer-app/promotional-items?restaurantId=restaurant-1&branchId=branch-1&locale=en&limit=8",
    );
    expect(items[0]?.id).toBe("item-1");
  });
});
