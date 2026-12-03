import { getRequest } from "@/services/http";
import { normalizeApiArray } from "@/components/pages/Items/utils/restaurant-card-utils";
import type { MenuItem } from "@/components/pages/Items/types";
import { normalizeBrandingApiResponse } from "../lib/branding";
import {
  isHomeBranch,
  isLandingPopup,
  normalizeHomeCategories,
  normalizePromotions,
} from "../lib/home";
import { getMeta } from "../lib/response";
import { normalizeHomeOrderingConfig } from "../types/home";
import type {
  CustomerHomeData,
  CustomerHomeResponse,
  HomeCategory,
  HomeConfig,
  HomeContactInfo,
  HomeFooter,
  HomeLoyaltyProgram,
  HomeRestaurant,
} from "../types/home";
import { normalizeHomeGiftCards } from "../types/gift-cards";

const HOME_CATEGORIES_PAGE_LIMIT = 50;
const HOME_CATEGORIES_MAX_PAGES = 30;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const assertSuccessfulResponse = (response: unknown) => {
  if (!isRecord(response)) return;

  const responseError = response.error;
  const hasError =
    typeof responseError === "string"
      ? Boolean(responseError.trim())
      : responseError !== undefined &&
        responseError !== null &&
        responseError !== false;
  const failed =
    response.success === false ||
    hasError ||
    response.aborted === true ||
    response.timedOut === true;

  if (!failed) return;

  const message =
    typeof response.error === "string" && response.error.trim()
      ? response.error
      : "Failed to load categories";

  throw new Error(message);
};

const unwrapHomeData = (value: unknown) => {
  if (!isRecord(value)) {
    return {};
  }

  const firstData = value.data;

  if (isRecord(firstData) && isRecord(firstData.data)) {
    return firstData.data;
  }

  return isRecord(firstData) ? firstData : value;
};

const normalizeHomeConfig = (value: unknown): HomeConfig | null => {
  if (!isRecord(value)) {
    return null;
  }

  return {
    currency: typeof value.currency === "string" ? value.currency : null,
    branding: isRecord(value.branding) ? value.branding : undefined,
    ordering: normalizeHomeOrderingConfig(value.ordering),
  };
};

const normalizeHomeRestaurant = (value: unknown): HomeRestaurant | null => {
  if (!isRecord(value)) {
    return null;
  }

  return value;
};

const getFiniteNumber = (value: unknown): number | null => {
  if (
    typeof value !== "number" &&
    !(typeof value === "string" && value.trim())
  ) {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const normalizeHomeLoyaltyProgram = (
  value: unknown,
): HomeLoyaltyProgram | null => {
  if (!isRecord(value) || typeof value.isActive !== "boolean") {
    return null;
  }

  const pointsPerCurrencyUnit = getFiniteNumber(value.pointsPerCurrencyUnit);
  const currencyAmountPerPoint = getFiniteNumber(value.currencyAmountPerPoint);
  const minimumRedeemPoints = getFiniteNumber(value.minimumRedeemPoints);
  const pointsExpiryDays =
    value.pointsExpiryDays === null || value.pointsExpiryDays === undefined
      ? null
      : getFiniteNumber(value.pointsExpiryDays);

  if (
    pointsPerCurrencyUnit === null ||
    currencyAmountPerPoint === null ||
    minimumRedeemPoints === null ||
    (value.pointsExpiryDays !== null &&
      value.pointsExpiryDays !== undefined &&
      pointsExpiryDays === null)
  ) {
    return null;
  }

  return {
    isActive: value.isActive,
    pointsPerCurrencyUnit,
    currencyAmountPerPoint,
    minimumRedeemPoints,
    pointsExpiryDays,
  };
};

const getString = (value: unknown) => {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }

  if (typeof value === "number") {
    return String(value);
  }

  return null;
};

const normalizeHomeContactInfo = (value: unknown): HomeContactInfo | null => {
  if (!isRecord(value)) {
    return null;
  }

  const contactInfo = {
    phone: getString(value.phone),
    whatsapp: getString(value.whatsapp),
    email: getString(value.email),
  };

  return contactInfo.phone || contactInfo.whatsapp || contactInfo.email
    ? contactInfo
    : null;
};

const normalizeHomeFooter = (value: unknown): HomeFooter | null => {
  if (!isRecord(value)) {
    return null;
  }

  const contactInfo =
    normalizeHomeContactInfo(value.contactInfo) ??
    normalizeHomeContactInfo(value.contacts) ??
    normalizeHomeContactInfo(value);

  return {
    logoUrl: getString(value.logoUrl),
    restaurantLogoUrl: getString(value.restaurantLogoUrl),
    branchLogoUrl: getString(value.branchLogoUrl),
    contactInfo,
    contacts: contactInfo,
    phone: getString(value.phone) ?? contactInfo?.phone ?? null,
    whatsapp: getString(value.whatsapp) ?? contactInfo?.whatsapp ?? null,
    email: getString(value.email) ?? contactInfo?.email ?? null,
    address: isRecord(value.address) ? value.address : null,
    socialMediaLinks: isRecord(value.socialMediaLinks)
      ? (value.socialMediaLinks as Record<string, string | null | undefined>)
      : null,
  };
};

const getMetaNumber = (meta: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    const parsed = Number(meta[key]);

    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }

  return null;
};

const hasNextCategoriesPage = (
  response: unknown,
  page: number,
  receivedCount: number,
) => {
  const meta = getMeta(response);
  const currentPage = getMetaNumber(meta, ["page", "currentPage"]) ?? page;
  const totalPages = getMetaNumber(meta, ["totalPages", "pages", "pageCount"]);
  const totalItems = getMetaNumber(meta, ["total", "totalItems", "count"]);
  const hasNextPage = meta.hasNextPage ?? meta.hasNext;

  if (typeof hasNextPage === "boolean") {
    return hasNextPage;
  }

  if (totalPages !== null) {
    return currentPage < totalPages;
  }

  if (totalItems !== null) {
    return page * HOME_CATEGORIES_PAGE_LIMIT < totalItems;
  }

  return receivedCount >= HOME_CATEGORIES_PAGE_LIMIT;
};

const normalizeHomeData = (value: unknown): CustomerHomeData => {
  const data = unwrapHomeData(value);
  const record = isRecord(data) ? data : {};

  return {
    restaurant: normalizeHomeRestaurant(record.restaurant),
    loyaltyProgram: normalizeHomeLoyaltyProgram(record.loyaltyProgram),
    config: normalizeHomeConfig(record.config),
    branch: isHomeBranch(record.branch) ? record.branch : null,
    contactInfo: normalizeHomeContactInfo(record.contactInfo),
    contacts:
      normalizeHomeContactInfo(record.contacts) ??
      normalizeHomeContactInfo(record.contactInfo),
    footer: normalizeHomeFooter(record.footer),
    landingPopup: isLandingPopup(record.landingPopup)
      ? record.landingPopup
      : null,
    cuisines: normalizeHomeCategories(record.cuisines),
    promotionalItems: normalizePromotions(record.promotionalItems),
    giftCards: normalizeHomeGiftCards(record.giftCards),
    faqs: Array.isArray(record.faqs) ? record.faqs.filter(isRecord) : [],
    branding: normalizeBrandingApiResponse(record),
  };
};

export const getHomeCategories = async (restaurantId: string) => {
  const categories: HomeCategory[] = [];
  const seenCategoryIds = new Set<string>();
  let page = 1;

  while (page <= HOME_CATEGORIES_MAX_PAGES) {
    const params = new URLSearchParams({
      restaurantId,
      page: String(page),
      limit: String(HOME_CATEGORIES_PAGE_LIMIT),
      sortBy: "sortOrder",
      sortOrder: "ASC",
    });

    const response = await getRequest(
      `/customer-app/categories?${params.toString()}`,
    );
    assertSuccessfulResponse(response);
    const pageCategories = normalizeHomeCategories(response);

    for (const category of pageCategories) {
      if (seenCategoryIds.has(category.id)) {
        continue;
      }

      seenCategoryIds.add(category.id);
      categories.push(category);
    }

    if (!hasNextCategoriesPage(response, page, pageCategories.length)) {
      break;
    }

    page += 1;
  }

  return categories;
};

export const getHomePromotions = async (
  restaurantId: string,
  branchId?: string | null,
  token?: string | null,
) => {
  const params = new URLSearchParams();
  params.set("restaurantId", restaurantId);

  if (branchId) {
    params.set("branchId", branchId);
  }

  return normalizePromotions(
    await getRequest(`/customer-app/promotions?${params.toString()}`, token),
  );
};

export const getPromotionalItems = async ({
  restaurantId,
  branchId,
  limit = 8,
  locale,
}: {
  restaurantId?: string | null;
  branchId?: string | null;
  limit?: number;
  locale?: string | null;
}) => {
  const params = new URLSearchParams();

  if (restaurantId) {
    params.set("restaurantId", restaurantId);
  }

  if (branchId) {
    params.set("branchId", branchId);
  }

  if (locale) {
    params.set("locale", locale);
  }

  params.set("limit", String(limit));

  const response = await getRequest(
    `/customer-app/promotional-items?${params.toString()}`,
  );

  return normalizeApiArray<MenuItem>(response);
};

export const getHome = async (
  restaurantId?: string | null,
  branchId?: string | null,
  signal?: AbortSignal,
): Promise<CustomerHomeResponse> => {
  const params = new URLSearchParams();

  if (restaurantId) {
    params.set("restaurantId", restaurantId);
  }

  if (branchId) {
    params.set("branchId", branchId);
  }

  const query = params.toString();
  const endpoint = `/customer-app/home${query ? `?${query}` : ""}`;
  const response = signal
    ? await getRequest(endpoint, undefined, { signal })
    : await getRequest(endpoint);

  if (response.error) {
    throw new Error(response.error);
  }

  return {
    data: normalizeHomeData(response),
  };
};
