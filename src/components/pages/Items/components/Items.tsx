"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RestaurantCard } from "./RestaurantCard";
import useItems from "@/hooks/useItems";
import { useAuth } from "@/hooks/useAuth";
import { useDomainContext } from "@/hooks/useDomainContext";
import { getStorefrontDomainIdentity } from "@/lib/storefront-request-identity";
import { resolveHomeBranchId, resolveHomeRestaurantId } from "@/lib/home";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { LoadingSkeleton } from "@/components/ui/loading-skeleton";
import type { ItemsCategory, MenuItem } from "@/components/pages/Items/types";
import {
  mergeUniqueById,
  resolveHasNext,
} from "@/components/pages/Items/utils/restaurant-card-utils";
import {
  getCategoryLoadOrder,
  getCategoryPlaceholderCount,
  getProgressiveCategoryLoadCandidates,
  isProgrammaticCategoryTargetReached,
  loadCategoryIdsInBatches,
} from "@/components/pages/Items/utils/category-scroll";

type MenuViewMode = "multiple" | "onePage";
type ItemsContentSource = "category" | "menu";

type ScrollTarget = {
  id: string;
  nonce: number;
} | null;

type ItemsSection = Omit<ItemsCategory, "items"> & {
  items?: Array<{
    id?: string | number | null;
    sortOrder?: string | number | null;
    menuItem?: MenuItem | null;
  }>;
};

type ItemsListingProps = {
  activeSectionId?: string;
  sections?: ItemsSection[];
  contentSource?: ItemsContentSource;
  viewMode?: MenuViewMode;
  scrollTarget?: ScrollTarget;
  onActiveCategoryChange?: (categoryId: string) => void;
  onCategoryItemCountChange?: (categoryId: string, count: number) => void;
  currency?: string | null;
  hideSectionHeading?: boolean;
  loading?: boolean;
  sectionLoadFailed?: boolean;
  onRetrySections?: () => void;
};

type CategoryItemsState = {
  items: MenuItem[];
  page: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  loadedOnce: boolean;
  failed: boolean;
  totalCount: number | null;
};

type CategoryRequest = {
  controller: AbortController;
  categoryId: string;
  page: number;
};

const ITEMS_PAGE_LIMIT = 50;
const CATEGORY_LOAD_BATCH_SIZE = 1;

export const createEmptyCategoryState = (): CategoryItemsState => ({
  items: [],
  page: 0,
  hasMore: false,
  loading: false,
  loadingMore: false,
  loadedOnce: false,
  failed: false,
  totalCount: null,
});

export const resolveFailedCategoryItemsState = (
  existing: CategoryItemsState,
): CategoryItemsState => ({
  ...existing,
  loading: false,
  loadingMore: false,
  loadedOnce: true,
  failed: true,
});

export const canCommitCategoryItemsRequest = (
  activeContext: string,
  requestContext: string,
  aborted = false,
) => !aborted && activeContext === requestContext;

export function ItemsGridSkeleton({
  count = 6,
  label = "Loading menu items",
  testId,
}: {
  count?: number;
  label?: string;
  testId?: string;
} = {}) {
  return (
    <div
      aria-busy="true"
      aria-label={label}
      data-testid={testId}
      role="status"
      className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 md:gap-4"
    >
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          data-testid="item-card-skeleton"
          className="min-h-[132px] rounded-xl border border-gray-100 bg-white p-3 shadow-[0_6px_18px_rgba(15,23,42,0.055)]"
        >
          <div className="flex min-w-0 justify-between gap-3 md:gap-4">
            <div className="order-2 min-w-0 flex-1 space-y-2 md:order-1">
              <div className="flex items-start justify-between gap-2">
              <LoadingSkeleton className="h-5 w-3/5 rounded-md" />
                <LoadingSkeleton className="h-7 w-7 rounded-full" />
            </div>
            <LoadingSkeleton className="h-4 w-full rounded-md" />
            <LoadingSkeleton className="h-4 w-4/5 rounded-md" />
              <LoadingSkeleton className="h-4 w-20 rounded-md" />
            </div>
            <LoadingSkeleton className="order-1 h-[104px] w-[104px] shrink-0 rounded-lg md:order-2" />
          </div>
        </div>
      ))}
    </div>
  );
}

const getSortOrder = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const getMenuSectionItems = (section?: ItemsSection | null): MenuItem[] => {
  if (!Array.isArray(section?.items)) return [];

  return section.items
    .filter((entry) => entry?.menuItem && entry.menuItem.isActive !== false)
    .sort((a, b) => getSortOrder(a?.sortOrder) - getSortOrder(b?.sortOrder))
    .map((entry) => entry.menuItem)
    .filter((item): item is MenuItem => Boolean(item?.id));
};

const isFailedPublicItemsResponse = (response: {
  success?: boolean;
  error?: unknown;
}) => response.success === false || Boolean(response.error);

export function ItemsListing({
  activeSectionId = "",
  sections = [],
  contentSource = "category",
  viewMode = "multiple",
  scrollTarget,
  onActiveCategoryChange,
  onCategoryItemCountChange,
  currency,
  hideSectionHeading = false,
  loading = false,
  sectionLoadFailed = false,
  onRetrySections,
}: ItemsListingProps) {
  const t = useTranslations("items.common");
  const { restaurantId: authRestaurantId, user } = useAuth();
  const { context: domainContext } = useDomainContext();
  const { fetchMenuItemsPage } = useItems(null);

  const [categoryItemsMap, setCategoryItemsMap] = useState<
    Record<string, CategoryItemsState>
  >({});
  const [supportsIntersectionObserver, setSupportsIntersectionObserver] =
    useState(false);
  const categoryItemsMapRef = useRef(categoryItemsMap);

  useEffect(() => {
    categoryItemsMapRef.current = categoryItemsMap;
  }, [categoryItemsMap]);

  useEffect(() => {
    setSupportsIntersectionObserver("IntersectionObserver" in window);
  }, []);

  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const inFlightRequestsRef = useRef<Map<string, AbortController>>(new Map());
  const requestControllersRef = useRef<Map<string, CategoryRequest>>(new Map());
  const handledScrollNonceRef = useRef<number | null>(null);
  const programmaticScrollTargetRef = useRef<string | null>(null);

  const restaurantId = useMemo(() => {
    return resolveHomeRestaurantId(user, authRestaurantId, domainContext);
  }, [authRestaurantId, domainContext, user]);

  const branchId = useMemo(() => {
    return String(resolveHomeBranchId(user, domainContext));
  }, [domainContext, user]);

  const categoryIdsKey = useMemo(() => {
    return sections.map((category) => String(category?.id || "")).join("|");
  }, [sections]);

  const requestContextKey = `${getStorefrontDomainIdentity()}:${restaurantId}:${branchId}`;
  const requestContextRef = useRef(requestContextKey);

  useEffect(() => {
    requestControllersRef.current.forEach(({ controller }) =>
      controller.abort(),
    );
    requestControllersRef.current.clear();
    requestContextRef.current = requestContextKey;
    inFlightRequestsRef.current.clear();
    categoryItemsMapRef.current = {};
    setCategoryItemsMap({});

    return () => {
      requestControllersRef.current.forEach(({ controller }) =>
        controller.abort(),
      );
      requestControllersRef.current.clear();
    };
  }, [requestContextKey]);

  const activeCategoryId = useMemo(() => {
    return String(activeSectionId || sections?.[0]?.id || "");
  }, [activeSectionId, sections]);

  const activeCategory = useMemo(() => {
    return (
      sections.find(({ id }) => String(id || "") === activeCategoryId) ||
      sections?.[0]
    );
  }, [sections, activeCategoryId]);

  const fetchCategoryItems = async ({
    categoryId,
    page = 1,
    append = false,
  }: {
    categoryId: string;
    page?: number;
    append?: boolean;
  }) => {
    if (!categoryId || !restaurantId) return;

    const requestContext = requestContextKey;
    const requestKey = `items:${restaurantId}:${branchId}:${categoryId}:${page}`;

    if (inFlightRequestsRef.current.has(requestKey)) return;

    const controller = new AbortController();

    try {
      inFlightRequestsRef.current.set(requestKey, controller);
      requestControllersRef.current.set(requestKey, {
        controller,
        categoryId,
        page,
      });

      queueMicrotask(() => {
        setCategoryItemsMap((prev) => {
          if (
            !canCommitCategoryItemsRequest(
              requestContextRef.current,
              requestContext,
              controller.signal.aborted,
            )
          )
            return prev;

          const existing = prev[categoryId] || createEmptyCategoryState();

          return {
            ...prev,
            [categoryId]: {
              ...existing,
              loading: !append,
              loadingMore: append,
              loadedOnce: append ? existing.loadedOnce : false,
              failed: false,
            },
          };
        });
      });

      const pageResult = await fetchMenuItemsPage({
        restaurantId: String(restaurantId),
        branchId,
        categoryId: String(categoryId),
        page,
        limit: ITEMS_PAGE_LIMIT,
        signal: controller.signal,
      });

      if (!pageResult || isFailedPublicItemsResponse(pageResult.response)) {
        throw new Error("Public menu items request failed");
      }

      const { items: fetchedItems, meta } = pageResult;

      queueMicrotask(() => {
        setCategoryItemsMap((prev) => {
          if (
            !canCommitCategoryItemsRequest(
              requestContextRef.current,
              requestContext,
              controller.signal.aborted,
            )
          )
            return prev;

          const existing = prev[categoryId] || createEmptyCategoryState();

          const nextItems = append
            ? mergeUniqueById(existing.items, fetchedItems)
            : fetchedItems;
          const parsedTotal = Number(meta?.total);
          const totalCount =
            Number.isFinite(parsedTotal) && parsedTotal >= 0
              ? parsedTotal
              : nextItems.length;

          return {
            ...prev,
            [categoryId]: {
              items: nextItems,
              page: Number(meta?.page ?? page),
              hasMore: resolveHasNext({
                meta,
                page,
                limit: ITEMS_PAGE_LIMIT,
                receivedCount: fetchedItems.length,
                totalLoaded: nextItems.length,
              }),
              loading: false,
              loadingMore: false,
              loadedOnce: true,
              failed: false,
              totalCount,
            },
          };
        });
      });
    } catch (err) {
      if (controller.signal.aborted) {
        queueMicrotask(() => {
          setCategoryItemsMap((prev) => {
            const replacement = requestControllersRef.current.get(requestKey);
            if (replacement && replacement.controller !== controller) {
              return prev;
            }
            if (requestContextRef.current !== requestContext) return prev;

            const existing = prev[categoryId];
            if (!existing) return prev;

            return {
              ...prev,
              [categoryId]: {
                ...existing,
                loading: false,
                loadingMore: false,
              },
            };
          });
        });
        return;
      }

      queueMicrotask(() => {
        setCategoryItemsMap((prev) => {
          if (
            !canCommitCategoryItemsRequest(
              requestContextRef.current,
              requestContext,
              controller.signal.aborted,
            )
          )
            return prev;

          const existing = prev[categoryId] || createEmptyCategoryState();

          return {
            ...prev,
            [categoryId]: resolveFailedCategoryItemsState(existing),
          };
        });
      });
    } finally {
      if (inFlightRequestsRef.current.get(requestKey) === controller) {
        inFlightRequestsRef.current.delete(requestKey);
      }
      if (
        requestControllersRef.current.get(requestKey)?.controller === controller
      ) {
        requestControllersRef.current.delete(requestKey);
      }
    }
  };

  /* ================= MULTIPLE MODE: LOAD ACTIVE CATEGORY ================= */

  useEffect(() => {
    if (contentSource !== "category") return;
    if (viewMode !== "multiple") return;
    if (!activeCategoryId || !restaurantId) return;

    const existing = categoryItemsMapRef.current[activeCategoryId];
    if (existing?.loadedOnce) return;

    requestControllersRef.current.forEach((request, requestKey) => {
      if (request.page === 1 && request.categoryId !== activeCategoryId) {
        request.controller.abort();
        requestControllersRef.current.delete(requestKey);
        if (
          inFlightRequestsRef.current.get(requestKey) === request.controller
        ) {
          inFlightRequestsRef.current.delete(requestKey);
        }
      }
    });

    queueMicrotask(() => {
      fetchCategoryItems({
        categoryId: activeCategoryId,
        page: 1,
        append: false,
      });
    });
  }, [
    contentSource,
    viewMode,
    activeCategoryId,
    restaurantId,
    branchId,
    requestContextKey,
  ]);

  const activeCategoryState = categoryItemsMap[activeCategoryId];

  useEffect(() => {
    if (!activeCategoryId || !activeCategoryState?.loadedOnce) return;

    onCategoryItemCountChange?.(
      activeCategoryId,
      activeCategoryState.totalCount ?? activeCategoryState.items.length,
    );
  }, [
    activeCategoryId,
    activeCategoryState?.items.length,
    activeCategoryState?.loadedOnce,
    activeCategoryState?.totalCount,
    onCategoryItemCountChange,
  ]);

  /* ================= ONE PAGE MODE: LOAD EACH DISPLAYED CATEGORY ================= */

  useEffect(() => {
    if (contentSource !== "category") return;
    if (viewMode !== "onePage") return;
    if (!restaurantId || !sections.length) return;

    const categoryIdsToLoad = getCategoryLoadOrder(sections, scrollTarget?.id);
    const requestedTargetId = categoryIdsToLoad[0];
    let cancelled = false;

    if (scrollTarget?.id) {
      programmaticScrollTargetRef.current = String(scrollTarget.id);
    }

    if (requestedTargetId) {
      requestControllersRef.current.forEach((request, requestKey) => {
        if (request.page === 1 && request.categoryId !== requestedTargetId) {
          request.controller.abort();
          requestControllersRef.current.delete(requestKey);
          if (
            inFlightRequestsRef.current.get(requestKey) === request.controller
          ) {
            inFlightRequestsRef.current.delete(requestKey);
          }
        }
      });
    }

    void loadCategoryIdsInBatches({
      categoryIds: categoryIdsToLoad,
      batchSize: CATEGORY_LOAD_BATCH_SIZE,
      shouldContinue: () => !cancelled,
      load: async (categoryId) => {
        if (cancelled) return;

        const state = categoryItemsMapRef.current[categoryId];

        if (state?.loadedOnce) return;

        await fetchCategoryItems({
          categoryId,
          page: 1,
          append: false,
        });
      },
    });

    return () => {
      cancelled = true;
    };
  }, [
    contentSource,
    viewMode,
    restaurantId,
    branchId,
    categoryIdsKey,
    scrollTarget?.id,
    requestContextKey,
  ]);

  useEffect(() => {
    if (contentSource !== "category" || viewMode !== "onePage") return;
    if (!restaurantId || !sections.length) return;
    if (!supportsIntersectionObserver) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleIds = entries
          .filter((entry) => entry.isIntersecting)
          .map((entry) =>
            String((entry.target as HTMLElement).dataset.categoryId || ""),
          )
          .filter(Boolean);

        const categoryIdsToLoad = getProgressiveCategoryLoadCandidates({
          visibleCategoryIds: visibleIds.filter((categoryId) => {
            const state = categoryItemsMapRef.current[categoryId];
            const hasPageOneRequest = Array.from(
              requestControllersRef.current.values(),
            ).some(
              (request) =>
                request.page === 1 && request.categoryId === categoryId,
            );

            return !state?.loadedOnce && !state?.loading && !hasPageOneRequest;
          }),
          programmaticTargetId: programmaticScrollTargetRef.current,
        });

        void loadCategoryIdsInBatches({
          categoryIds: categoryIdsToLoad,
          batchSize: CATEGORY_LOAD_BATCH_SIZE,
          load: async (visibleCategoryId) => {
            const state = categoryItemsMapRef.current[visibleCategoryId];
            if (state?.loadedOnce || state?.loading) return;

            await fetchCategoryItems({
              categoryId: visibleCategoryId,
              page: 1,
              append: false,
            });
          },
        });
      },
      { rootMargin: "160px 0px", threshold: 0.01 },
    );

    sections.forEach((section) => {
      const id = String(section.id || "");
      const element = sectionRefs.current[id];
      if (element) observer.observe(element);
    });

    return () => observer.disconnect();
  }, [
    contentSource,
    viewMode,
    restaurantId,
    branchId,
    categoryIdsKey,
    supportsIntersectionObserver,
    requestContextKey,
  ]);

  useEffect(() => {
    if (contentSource !== "category" || viewMode !== "onePage") return;
    if (!restaurantId || !sections.length || supportsIntersectionObserver)
      return;

    let frameId: number | null = null;

    const loadNearestVisibleCategory = () => {
      frameId = null;
      const viewportHeight =
        window.innerHeight || document.documentElement.clientHeight || 0;
      const nextCategoryId = sections
        .map((section) => String(section.id || ""))
        .find((id) => {
          if (!id) return false;
          const state = categoryItemsMapRef.current[id];
          if (state?.loadedOnce || state?.loading) return false;

          const rect = sectionRefs.current[id]?.getBoundingClientRect();
          return Boolean(
            rect && rect.top <= viewportHeight + 400 && rect.bottom >= -400,
          );
        });

      if (nextCategoryId) {
        void fetchCategoryItems({
          categoryId: nextCategoryId,
          page: 1,
          append: false,
        });
      }
    };

    const scheduleFallbackLoad = () => {
      if (frameId !== null) return;
      frameId = window.requestAnimationFrame(loadNearestVisibleCategory);
    };

    window.addEventListener("scroll", scheduleFallbackLoad, { passive: true });
    window.addEventListener("resize", scheduleFallbackLoad);

    return () => {
      window.removeEventListener("scroll", scheduleFallbackLoad);
      window.removeEventListener("resize", scheduleFallbackLoad);
      if (frameId !== null) window.cancelAnimationFrame(frameId);
    };
  }, [
    contentSource,
    viewMode,
    restaurantId,
    branchId,
    categoryIdsKey,
    sections,
    supportsIntersectionObserver,
    requestContextKey,
  ]);

  /* ================= PRUNE OLD CATEGORY STATES AFTER SEARCH ================= */

  useEffect(() => {
    if (contentSource !== "category") return;
    if (!sections.length) return;

    const validIds = new Set(sections.map((category) => String(category.id)));

    queueMicrotask(() => {
      setCategoryItemsMap((prev) => {
        const next: Record<string, CategoryItemsState> = {};

        Object.entries(prev).forEach(([id, state]) => {
          if (validIds.has(String(id))) {
            next[id] = state;
          }
        });

        return next;
      });
    });
  }, [contentSource, categoryIdsKey, sections]);

  /* ================= ONE PAGE SCROLL TARGET ================= */

  useEffect(() => {
    if (viewMode !== "onePage") return;
    if (!scrollTarget?.id) return;
    if (handledScrollNonceRef.current === scrollTarget.nonce) return;

    const targetId = String(scrollTarget.id);
    programmaticScrollTargetRef.current = targetId;

    if (contentSource === "category") {
      const targetPositionIsStable =
        categoryItemsMap[targetId]?.loadedOnce === true;

      if (!targetPositionIsStable) return;
    }

    let frameId = 0;
    let attempts = 0;

    const scrollWhenReady = () => {
      const el = sectionRefs.current[targetId];

      if (!el) {
        attempts += 1;
        if (attempts < 20) {
          frameId = window.requestAnimationFrame(scrollWhenReady);
        }
        return;
      }

      el.scrollIntoView({
        behavior: "auto",
        block: "start",
      });
      handledScrollNonceRef.current = scrollTarget.nonce;
      frameId = window.requestAnimationFrame(() => {
        if (programmaticScrollTargetRef.current !== targetId) return;

        programmaticScrollTargetRef.current = null;
        onActiveCategoryChange?.(targetId);
      });
    };

    frameId = window.requestAnimationFrame(scrollWhenReady);

    return () => window.cancelAnimationFrame(frameId);
  }, [
    categoryIdsKey,
    sections.length,
    viewMode,
    scrollTarget?.id,
    scrollTarget?.nonce,
    contentSource,
    categoryItemsMap,
    onActiveCategoryChange,
  ]);

  /* ================= ONE PAGE ACTIVE CATEGORY TRACKING ================= */

  useEffect(() => {
    if (viewMode !== "onePage") return;
    if (!sections.length) return;

    let frameId: number | null = null;
    let observer: IntersectionObserver | null = null;

    const categoryIds = sections
      .map((category) => String(category?.id || ""))
      .filter(Boolean);

    if (!categoryIds.length) return;

    const getScrollParents = () => {
      const firstSection = categoryIds
        .map((id) => sectionRefs.current[id])
        .find(Boolean);

      const parents: Array<HTMLElement | Window> = [window];
      let parent = firstSection?.parentElement || null;

      while (parent && parent !== document.body) {
        const style = window.getComputedStyle(parent);
        const overflowY = style.overflowY;

        if (
          /(auto|scroll|overlay)/.test(overflowY) &&
          parent.scrollHeight > parent.clientHeight
        ) {
          parents.push(parent);
        }

        parent = parent.parentElement;
      }

      return parents;
    };

    const getScrollableBottomState = () => {
      const scrollParents = getScrollParents();

      for (const parent of scrollParents) {
        if (parent === window) {
          const scrollTop = window.scrollY || window.pageYOffset || 0;
          const viewportHeight =
            window.innerHeight || document.documentElement.clientHeight || 0;

          const documentHeight = Math.max(
            document.body.scrollHeight,
            document.documentElement.scrollHeight,
            document.body.offsetHeight,
            document.documentElement.offsetHeight,
          );

          if (scrollTop + viewportHeight >= documentHeight - 140) {
            return true;
          }

          continue;
        }

        const element = parent as HTMLElement;

        if (
          element.scrollTop + element.clientHeight >=
          element.scrollHeight - 140
        ) {
          return true;
        }
      }

      return false;
    };

    const updateActiveCategory = () => {
      frameId = null;

      const availableIds = categoryIds.filter((id) => sectionRefs.current[id]);

      if (!availableIds.length) return;

      const lastCategoryId = availableIds[availableIds.length - 1];
      const atBottom = getScrollableBottomState();
      const programmaticTargetId = programmaticScrollTargetRef.current;

      if (programmaticTargetId) {
        const targetSection = sectionRefs.current[programmaticTargetId];
        const targetReached = targetSection
          ? isProgrammaticCategoryTargetReached({
              targetTop: targetSection.getBoundingClientRect().top,
              atBottom: atBottom && programmaticTargetId === lastCategoryId,
            })
          : false;

        if (!targetReached) return;

        programmaticScrollTargetRef.current = null;
        onActiveCategoryChange?.(programmaticTargetId);
        return;
      }

      if (atBottom) {
        onActiveCategoryChange?.(lastCategoryId);
        return;
      }

      const viewportHeight =
        window.innerHeight || document.documentElement.clientHeight || 0;

      /*
       * This line represents the reading position below the sticky header.
       * It works better than viewport center because restaurant sections can
       * be short, image heights can change after load, and some layouts scroll
       * inside an overflow container instead of the window.
       */
      const activationY = Math.min(260, Math.max(120, viewportHeight * 0.28));

      let nextActiveId = availableIds[0];

      for (const id of availableIds) {
        const section = sectionRefs.current[id];

        if (!section) continue;

        const rect = section.getBoundingClientRect();

        if (rect.top <= activationY) {
          nextActiveId = id;
          continue;
        }

        break;
      }

      onActiveCategoryChange?.(nextActiveId);
    };

    const scheduleUpdate = () => {
      if (frameId !== null) return;
      frameId = window.requestAnimationFrame(updateActiveCategory);
    };

    const scrollParents = getScrollParents();

    scrollParents.forEach((parent) => {
      parent.addEventListener("scroll", scheduleUpdate, { passive: true });
    });

    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("orientationchange", scheduleUpdate);

    if ("IntersectionObserver" in window) {
      observer = new IntersectionObserver(
        () => {
          scheduleUpdate();
        },
        {
          root: null,
          rootMargin: "-96px 0px -60% 0px",
          threshold: [0, 0.01, 0.1, 0.25, 0.5, 0.75, 1],
        },
      );

      for (const id of categoryIds) {
        const section = sectionRefs.current[id];

        if (!section) continue;

        observer.observe(section);
      }
    }

    scheduleUpdate();

    const lateLayoutTimer = window.setTimeout(scheduleUpdate, 450);

    return () => {
      scrollParents.forEach((parent) => {
        parent.removeEventListener("scroll", scheduleUpdate);
      });

      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("orientationchange", scheduleUpdate);
      window.clearTimeout(lateLayoutTimer);

      if (observer) {
        observer.disconnect();
      }

      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, [viewMode, categoryIdsKey, sections, onActiveCategoryChange]);

  const handleLoadMoreItems = (categoryId: string) => {
    const state = categoryItemsMap[categoryId] || createEmptyCategoryState();

    if (state.loading || state.loadingMore || !state.hasMore) return;

    fetchCategoryItems({
      categoryId,
      page: state.page + 1,
      append: true,
    });
  };

  const renderItemsGrid = ({
    categoryId,
    category,
    emptyLabel = t("noItems"),
  }: {
    categoryId: string;
    category?: ItemsSection | null;
    emptyLabel?: string;
  }) => {
    const state = categoryItemsMap[categoryId] || createEmptyCategoryState();
    const placeholderCount = getCategoryPlaceholderCount(
      category,
      ITEMS_PAGE_LIMIT,
    );

    if (state.failed && !state.items.length) {
      return (
        <div className="flex min-h-[180px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-red-200 bg-red-50/40 px-6 text-center text-sm text-gray-600">
          <p>{t("loadItemsFailed")}</p>
          <button
            type="button"
            onClick={() => {
              void fetchCategoryItems({
                categoryId,
                page: 1,
                append: false,
              });
            }}
            className="inline-flex h-10 items-center justify-center rounded-full border border-primary px-5 text-sm font-semibold text-primary transition hover:bg-primary/5"
          >
            {t("retryItems")}
          </button>
        </div>
      );
    }

    if (!state.loadedOnce && !state.items.length) {
      if (!state.loading && !supportsIntersectionObserver) {
        return (
          <div className="flex min-h-[180px] items-center justify-center rounded-2xl border border-dashed border-gray-200 bg-white">
            <button
              type="button"
              data-testid={`load-category-${categoryId}`}
              onClick={() => {
                void fetchCategoryItems({
                  categoryId,
                  page: 1,
                  append: false,
                });
              }}
              className="inline-flex h-11 items-center justify-center rounded-full border border-primary px-6 text-sm font-semibold text-primary transition hover:bg-primary/5"
            >
              {t("loadCategoryItems")}
            </button>
          </div>
        );
      }

return (
        <ItemsGridSkeleton
          count={placeholderCount}
          label={t("loadingItems")}
          testId={`category-skeleton-${categoryId}`}
        />
      );
    }

    if (state.loadedOnce && state.items.length === 0) {
      return (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center text-sm text-gray-400">
          {emptyLabel}
        </div>
      );
    }

    return (
      <>
        <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 md:gap-4">
          {state.items.map((item) => (
            <RestaurantCard key={item.id} item={item} currency={currency} />
          ))}
        </div>

        {state.hasMore ? (
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => handleLoadMoreItems(categoryId)}
              disabled={state.loadingMore}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-primary px-6 text-sm font-semibold text-primary transition hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {state.loadingMore ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  {t("loadingMore")}
                </>
              ) : (
                t("loadMoreItems")
              )}
            </button>
          </div>
        ) : null}
      </>
    );
  };

  const renderMenuItemsGrid = (
    items: MenuItem[],
    emptyLabel = t("noItems"),
  ) => {
    if (!items.length) {
      return (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center text-sm text-gray-400">
          {emptyLabel}
        </div>
      );
    }

    return (
      <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 md:gap-4">
        {items.map((item) => (
          <RestaurantCard key={item.id} item={item} currency={currency} />
        ))}
      </div>
    );
  };

  if (viewMode === "onePage") {
    return (
      <div className="min-w-0 space-y-8">
        {loading && sections.length === 0 ? (
          <div className="space-y-4">
            <LoadingSkeleton className="h-7 w-44 rounded-lg" />
            <ItemsGridSkeleton />
          </div>
        ) : sectionLoadFailed ? (
          <div className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-red-200 bg-red-50/40 px-6 text-center text-sm text-gray-600">
            <p>{t("loadCategoriesFailed")}</p>
            <button
              type="button"
              onClick={onRetrySections}
              className="inline-flex h-10 items-center justify-center rounded-full border border-primary px-5 text-sm font-semibold text-primary transition hover:bg-primary/5"
            >
              {t("retryCategories")}
            </button>
          </div>
        ) : sections.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center text-sm text-gray-400">
            {contentSource === "menu" ? t("noMenus") : t("noCategories")}
          </div>
        ) : (
          sections.map((category) => {
            const id = String(category?.id || "");
            const state = categoryItemsMap[id] || createEmptyCategoryState();
            const menuItems =
              contentSource === "menu" ? getMenuSectionItems(category) : [];

            if (!id) return null;

            return (
              <section
                key={id}
                ref={(el) => {
                  sectionRefs.current[id] = el;
                }}
                data-category-id={id}
                style={{
                  scrollMarginTop:
                    "calc(var(--storefront-sticky-offset, 4rem) + var(--mobile-category-tabs-height, 4rem) + 0.5rem)",
                }}
              >
                <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <h2 className="text-xl font-semibold text-gray-900">
                      {category?.name || t("category")}
                    </h2>

                    {category?.description ? (
                      <p className="mt-1 text-sm text-gray-500">
                        {category.description}
                      </p>
                    ) : null}
                  </div>

                  <span className="w-fit rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-500">
                    {t("itemCount", {
                      count:
                        contentSource === "menu"
                          ? menuItems.length
                          : state.items.length,
                    })}
                  </span>
                </div>

                {contentSource === "menu"
                  ? renderMenuItemsGrid(menuItems, t("noItemsInMenu"))
                  : renderItemsGrid({
                      categoryId: id,
                      category,
                      emptyLabel: t("noItemsInCategory"),
                    })}
              </section>
            );
          })
        )}
      </div>
    );
  }

  return (
    <div>
      {!hideSectionHeading ? (
        <div className="mb-6 mt-1">
          <h2 className="text-xl font-semibold text-gray-900">
            {activeCategory?.name || t("menu")}
          </h2>

          {activeCategory?.description ? (
            <p className="mt-1 text-sm text-gray-500">
              {activeCategory.description}
            </p>
          ) : null}
        </div>
      ) : null}

      {loading && !activeCategoryId ? (
        <ItemsGridSkeleton />
      ) : sectionLoadFailed ? (
        <div className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-red-200 bg-red-50/40 px-6 text-center text-sm text-gray-600">
          <p>{t("loadCategoriesFailed")}</p>
          <button
            type="button"
            onClick={onRetrySections}
            className="inline-flex h-10 items-center justify-center rounded-full border border-primary px-5 text-sm font-semibold text-primary transition hover:bg-primary/5"
          >
            {t("retryCategories")}
          </button>
        </div>
      ) : !activeCategoryId ? (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center text-sm text-gray-400">
          {contentSource === "menu" ? t("selectMenu") : t("selectCategory")}
        </div>
      ) : contentSource === "menu" ? (
        renderMenuItemsGrid(
          getMenuSectionItems(activeCategory),
          t("noItemsInMenu"),
        )
      ) : (
        renderItemsGrid({
          categoryId: activeCategoryId,
          category: activeCategory,
          emptyLabel: t("noItems"),
        })
      )}
    </div>
  );
}
