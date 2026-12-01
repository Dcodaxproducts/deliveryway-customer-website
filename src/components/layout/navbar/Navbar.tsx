"use client";

import Image from "next/image";
import {
  Search,
  ShoppingBag,
  User,
  ChevronDown,
  LogOut,
  HelpCircle,
  Menu,
  X,
  Bell,
  CalendarDays,
  Coffee,
  Heart,
  ImageOff,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useAuthContext } from "@/hooks/useAuth";
import { useAuth } from "@/hooks/useAuth";
import useMenu from "@/hooks/useMenu";
import { BranchSwitcher } from "@/components/common/branch-selector/BranchSwitcher";
import { BrandLogo } from "@/components/common/BrandLogo";
import { CouponPerkBanner } from "@/components/layout/navbar/CouponPerkBanner";
import { LanguageSelector } from "@/components/layout/navbar/LanguageSelector";
import { useCustomerCoupons } from "@/hooks/useCustomerCoupons";
import { useDomainContext } from "@/hooks/useDomainContext";
import { useHome } from "@/hooks/useHome";
import { CART_CHANGED_EVENT, type CartChangedDetail } from "@/lib/cart-events";
import { isCustomerAccountUser } from "@/lib/auth";
import {
  captureBodyScrollStyles,
  getNavbarStickyOffset,
  resolveDrawerKeyAction,
  restoreBodyScrollStyles,
} from "@/lib/mobile-drawer";
import {
  MOBILE_NAVBAR_MEDIA_QUERY,
  resolveResponsiveNavbarVisibility,
} from "@/lib/navbar-scroll";
import {
  GROUP_ORDER_LOBBY_CHANGED_EVENT,
  getStoredGroupOrderCode,
  getStoredGroupOrderLobbyId,
} from "@/lib/group-order";
import {
  resolveHomeBranchId,
  resolveHomeRestaurantId,
  resolveTableReservationsEnabled,
} from "@/lib/home";
import { formatMoney, resolveCustomerCurrency } from "@/lib/money";
import { fetchCustomerCart } from "@/services/cart";
import type {
  MenuItem as CustomerMenuItem,
  MenuVariation,
  VariationPriceOverride,
} from "@/components/pages/Items/types";
import { getMenuItemCardPrice } from "@/components/pages/Items/utils/product-pricing";

type MenuItem = {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  sku: string;
  basePrice: string | number | null;
  prepTimeMinutes: number;
  dietaryFlags: string[];
  allergenFlags: string[];
  isActive?: boolean | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  restaurant?: {
    id: string;
    name: string;
    slug: string;
    logoUrl?: string;
    coverImage?: string | null;
  };
  category?: {
    id: string;
    name: string;
    slug: string;
    imageUrl?: string;
    variations?: MenuVariation[];
  };
  menuLinks?: Array<{
    id: string;
    restaurantMenuId: string;
    menuItemId: string;
    sortOrder: number;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
    restaurantMenu?: {
      id: string;
      name: string;
      slug: string;
      isActive: boolean;
    };
  }>;
  variations?: MenuVariation[];
  variationPriceOverrides?: VariationPriceOverride[];
  modifierLinks?: unknown[];
  _count?: {
    variations: number;
    modifierLinks: number;
    menuLinks: number;
  };
};

type SearchResponse = {
  success: boolean;
  data: MenuItem[];
  message?: string;
  meta?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrevious: boolean;
  };
};

const isSearchResponse = (value: unknown): value is SearchResponse =>
  typeof value === "object" && value !== null && "success" in value;

const normalizeSearchImageUrl = (src?: string | null) => {
  const trimmed = src?.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) return trimmed;

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? trimmed
      : null;
  } catch {
    return null;
  }
};

const SearchResultImage = ({
  imageUrl,
  name,
}: {
  imageUrl?: string | null;
  name: string;
}) => {
  const normalizedImageUrl = normalizeSearchImageUrl(imageUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [normalizedImageUrl]);

  return (
    <div className="relative flex h-[72px] w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-gray-100 bg-gray-50 text-gray-300">
      {normalizedImageUrl && !failed ? (
        <Image
          src={normalizedImageUrl}
          alt={name}
          fill
          className="object-cover"
          unoptimized
          onError={() => setFailed(true)}
        />
      ) : (
        <ImageOff size={24} strokeWidth={1.6} aria-hidden="true" />
      )}
    </div>
  );
};

const NAV_LINKS = [
  { href: "/", labelKey: "home" },
  { href: "/items", labelKey: "items" },
  { href: "/group-order", labelKey: "groupOrder" },
  { href: "/reservetable", labelKey: "reservations" },
] as const;

const toCartQuantity = (value: unknown) => {
  const quantity = Number(value);
  return Number.isFinite(quantity) ? Math.max(0, Math.floor(quantity)) : 0;
};

export const Navbar = () => {
  const { user, logout } = useAuthContext();
  const { token, loading: authLoading, restaurantId } = useAuth();
  const { context: domainContext, loading: domainLoading } = useDomainContext();
  const { get } = useMenu(token);
  const homeRestaurantId = resolveHomeRestaurantId(
    user,
    restaurantId,
    domainContext,
  );
  const branchId = resolveHomeBranchId(user, domainContext);
  const homeQuery = useHome(
    homeRestaurantId,
    branchId,
    Boolean(!authLoading && !domainLoading && homeRestaurantId),
  );
  const couponsQuery = useCustomerCoupons({
    restaurantId: homeRestaurantId,
    branchId,
  });

  const hasCustomerAccount = isCustomerAccountUser(user);
  const userId = user?.id;
  const userName =
    `${user?.profile?.firstName || ""} ${user?.profile?.lastName || ""}`.trim();
  const tableReservationsEnabled = resolveTableReservationsEnabled(
    homeQuery.data?.data.branch,
    user?.branch,
  );
  const restaurantLogoUrl = homeQuery.data?.data.restaurant?.logoUrl ?? null;
  const isRestaurantBrandingLoading =
    authLoading ||
    domainLoading ||
    (Boolean(homeRestaurantId) && !homeQuery.data);
  const restaurantName =
    homeQuery.data?.data.restaurant?.name?.trim() ||
    homeQuery.data?.data.branding.restaurantName?.trim() ||
    "DeliveryWay";
  const currency = resolveCustomerCurrency({
    configCurrency: homeQuery.data?.data.config?.currency,
    restaurant: homeQuery.data?.data.restaurant,
  });
  const locale = useLocale();
  const homeBranding = homeQuery.data?.data.branding;
  const announcementMessage =
    locale.toLowerCase().startsWith("de")
      ? homeBranding?.announcementMessageDe
      : homeBranding?.announcementMessageEn;
  const showAnnouncement = Boolean(
    homeBranding?.announcementEnabled && announcementMessage?.trim(),
  );

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navbarVisible, setNavbarVisible] = useState(true);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<MenuItem[]>([]);
  const [searchMeta, setSearchMeta] = useState<SearchResponse["meta"] | null>(
    null,
  );
  const [cartItemCount, setCartItemCount] = useState(0);
  const [activeGroupOrderCode, setActiveGroupOrderCode] = useState("");
  const [activeGroupOrderLobbyId, setActiveGroupOrderLobbyId] = useState("");

  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const navbarWrapRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const cartRefreshRequestRef = useRef(0);
  const pendingCartMutationsRef = useRef(0);
  const lastScrollYRef = useRef(0);
  const scrollFrameRef = useRef<number | null>(null);

  const router = useRouter();
  const pathname = usePathname();
  const tNav = useTranslations("navigation");
  const tCommon = useTranslations("common");

  const isNavLinkActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const isNavLinkDisabled = (href: string) =>
    href === "/reservetable" && !tableReservationsEnabled;

  useEffect(() => {
    const mobileQuery = window.matchMedia(MOBILE_NAVBAR_MEDIA_QUERY);
    const hasOpenOverlay = dropdownOpen || mobileOpen || searchOpen;

    const updateVisibility = () => {
      if (mobileQuery.matches || hasOpenOverlay) setNavbarVisible(true);
    };
    const handleScroll = () => {
      if (scrollFrameRef.current !== null) return;
      scrollFrameRef.current = window.requestAnimationFrame(() => {
        scrollFrameRef.current = null;
        const currentScrollY = Math.max(0, window.scrollY);
        setNavbarVisible((currentVisible) =>
          resolveResponsiveNavbarVisibility({
            isMobileViewport: mobileQuery.matches,
            currentScrollY,
            lastScrollY: lastScrollYRef.current,
            currentVisible,
            hasOpenOverlay,
          }),
        );
        lastScrollYRef.current = currentScrollY;
      });
    };

    lastScrollYRef.current = Math.max(0, window.scrollY);
    updateVisibility();
    mobileQuery.addEventListener("change", updateVisibility);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      mobileQuery.removeEventListener("change", updateVisibility);
      window.removeEventListener("scroll", handleScroll);
      if (scrollFrameRef.current !== null) {
        window.cancelAnimationFrame(scrollFrameRef.current);
        scrollFrameRef.current = null;
      }
    };
  }, [dropdownOpen, mobileOpen, searchOpen]);

  useEffect(() => {
    const navbar = navbarWrapRef.current;
    if (!navbar) return;

    const updateStickyOffset = () => {
      document.documentElement.style.setProperty(
        "--storefront-sticky-offset",
        getNavbarStickyOffset(navbar.offsetHeight),
      );
    };

    updateStickyOffset();
    const resizeObserver = new ResizeObserver(updateStickyOffset);
    resizeObserver.observe(navbar);

    return () => {
      resizeObserver.disconnect();
      document.documentElement.style.removeProperty("--storefront-sticky-offset");
    };
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;

    const previousBodyStyles = captureBodyScrollStyles(document.body.style);
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    const focusableSelector =
      'a[href]:not([aria-disabled="true"]), button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) document.body.style.paddingRight = scrollbarWidth + "px";

    const focusTimer = window.setTimeout(() => {
      mobileMenuRef.current?.querySelector<HTMLElement>(focusableSelector)?.focus();
    }, 20);

    const handleKeyDown = (event: KeyboardEvent) => {
      const focusable = mobileMenuRef.current
        ? Array.from(
            mobileMenuRef.current.querySelectorAll<HTMLElement>(focusableSelector),
          )
        : [];
      const activeIndex = focusable.findIndex(
        (element) => element === document.activeElement,
      );
      const action = resolveDrawerKeyAction({
        key: event.key,
        shiftKey: event.shiftKey,
        activeIndex,
        focusableCount: focusable.length,
      });

      if (action === "close") {
        event.preventDefault();
        setMobileOpen(false);
      } else if (action === "focus-first") {
        event.preventDefault();
        focusable[0]?.focus();
      } else if (action === "focus-last") {
        event.preventDefault();
        focusable.at(-1)?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      restoreBodyScrollStyles(document.body.style, previousBodyStyles);
      mobileMenuTriggerRef.current?.focus();
    };
  }, [mobileOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;

      if (dropdownRef.current && !dropdownRef.current.contains(target)) {
        setDropdownOpen(false);
      }

      if (navbarWrapRef.current && !navbarWrapRef.current.contains(target)) {
        setSearchOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 120);

      return () => clearTimeout(timer);
    }
  }, [searchOpen]);

  const handleLogout = () => {
    logout();
    toast.success(tNav("logoutSuccess"));
    setDropdownOpen(false);
    router.push("/auth/login");
  };

  const clearSearchState = () => {
    setSearchValue("");
    setSearchResults([]);
    setSearchMeta(null);
    setSearchLoading(false);
  };

  const handleToggleSearch = () => {
    setSearchOpen((prev) => {
      const next = !prev;
      if (!next) {
        clearSearchState();
      }
      return next;
    });
  };

  const handleSearchItemClick = (item: MenuItem) => {
    setSearchOpen(false);
    clearSearchState();
    router.push(`/items/details?itemId=${item.id}&slug=${item.slug}`);
  };

  const fetchMenuItems = async (keyword: string) => {
    const trimmedKeyword = keyword.trim();

    if (!trimmedKeyword || !restaurantId || authLoading) {
      setSearchResults([]);
      setSearchMeta(null);
      setSearchLoading(false);
      return;
    }

    try {
      setSearchLoading(true);

      const response = await get(
        `/customer-app/items?search=${encodeURIComponent(trimmedKeyword)}&restaurantId=${encodeURIComponent(
          restaurantId,
        )}${branchId ? `&branchId=${encodeURIComponent(branchId)}` : ""}`,
      );

      if (isSearchResponse(response) && response.success) {
        setSearchResults(Array.isArray(response.data) ? response.data : []);
        setSearchMeta(response.meta || null);
      } else {
        setSearchResults([]);
        setSearchMeta(null);
      }
    } catch {
      setSearchResults([]);
      setSearchMeta(null);
    } finally {
      setSearchLoading(false);
    }
  };

  const refreshCartItemCount = useCallback(async () => {
    const requestId = cartRefreshRequestRef.current + 1;
    cartRefreshRequestRef.current = requestId;

    if (!userId || authLoading) {
      setCartItemCount(0);
      return;
    }

    try {
      const { items } = await fetchCustomerCart({ customerId: userId, token });

      if (cartRefreshRequestRef.current !== requestId) return;

      setCartItemCount(
        items.reduce((total, item) => total + toCartQuantity(item.quantity), 0),
      );
    } catch {
      if (cartRefreshRequestRef.current !== requestId) return;

      setCartItemCount(0);
    }
  }, [authLoading, token, userId]);

  useEffect(() => {
    refreshCartItemCount();
  }, [refreshCartItemCount]);

  useEffect(() => {
    const refreshActiveGroupOrderCode = () => {
      setActiveGroupOrderCode(getStoredGroupOrderCode());
    };

    refreshActiveGroupOrderCode();
    window.addEventListener("storage", refreshActiveGroupOrderCode);
    window.addEventListener(
      "deliveryway:group-order:item-added",
      refreshActiveGroupOrderCode,
    );

    return () => {
      window.removeEventListener("storage", refreshActiveGroupOrderCode);
      window.removeEventListener(
        "deliveryway:group-order:item-added",
        refreshActiveGroupOrderCode,
      );
    };
  }, []);

  const activeGroupOrderHref = activeGroupOrderLobbyId
    ? `/group-order/lobby?groupOrderId=${encodeURIComponent(activeGroupOrderLobbyId)}`
    : "/group-order/lobby";
  const showActiveGroupOrderLink = Boolean(
    activeGroupOrderCode || activeGroupOrderLobbyId,
  );

  useEffect(() => {
    const handleCartChanged = (event: Event) => {
      const detail =
        event instanceof CustomEvent
          ? (event.detail as CartChangedDetail | undefined)
          : undefined;
      const mutationStatus = detail?.mutationStatus;

      if (mutationStatus === "pending") {
        pendingCartMutationsRef.current += 1;
      } else if (
        mutationStatus === "committed" ||
        mutationStatus === "rolled-back"
      ) {
        pendingCartMutationsRef.current = Math.max(
          0,
          pendingCartMutationsRef.current - 1,
        );
      }

      const itemCountDelta = detail?.itemCountDelta;

      if (typeof itemCountDelta === "number") {
        setCartItemCount((current) =>
          toCartQuantity(current + itemCountDelta),
        );

        if (
          mutationStatus !== "pending" &&
          pendingCartMutationsRef.current === 0
        ) {
          refreshCartItemCount();
        }
        return;
      }

      if (pendingCartMutationsRef.current > 0) {
        return;
      }

      if (typeof detail?.itemCount === "number") {
        cartRefreshRequestRef.current += 1;
        setCartItemCount(toCartQuantity(detail.itemCount));
        return;
      }

      refreshCartItemCount();
    };

    window.addEventListener(CART_CHANGED_EVENT, handleCartChanged);

    return () => {
      window.removeEventListener(CART_CHANGED_EVENT, handleCartChanged);
    };
  }, [refreshCartItemCount]);

  useEffect(() => {
    if (!searchOpen) return;

    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (!searchValue.trim()) {
      setSearchResults([]);
      setSearchMeta(null);
      setSearchLoading(false);
      return;
    }

    searchTimeoutRef.current = setTimeout(() => {
      fetchMenuItems(searchValue);
    }, 400);

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [searchValue, searchOpen, restaurantId, branchId, authLoading]);

  return (
    <>
      <div
        ref={navbarWrapRef}
        data-visible={navbarVisible}
        className={`sticky top-0 z-50 border-b border-black/[0.06] bg-white/95 shadow-[0_6px_20px_rgba(15,23,42,0.06)] backdrop-blur-[10px] transition-transform duration-300 ease-out will-change-transform supports-[backdrop-filter]:bg-white/88 motion-reduce:transition-none ${
          navbarVisible ? "translate-y-0" : "max-md:translate-y-0 md:-translate-y-full"
        }`}
      >
        {showAnnouncement ? (
          <div
            role="status"
            aria-live="polite"
            className="bg-slate-950 px-4 py-2 text-center text-sm font-semibold text-white"
          >
            {announcementMessage}
          </div>
        ) : null}
        {!showAnnouncement ? (
          <CouponPerkBanner coupons={couponsQuery.coupons} currency={currency} />
        ) : null}

        {/* NAVBAR */}
        <nav className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-5 py-2.5 lg:px-8 xl:gap-10 2xl:gap-14 2xl:px-10">
          {/* LEFT - LOGO */}
          <Link
            href="/"
            aria-label={`${restaurantName} home`}
            className="flex shrink-0 items-center"
          >
            <span className="relative h-9 w-12 shrink-0 overflow-hidden rounded-lg bg-white/80">
              {isRestaurantBrandingLoading ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 animate-pulse rounded-lg bg-gray-200"
                />
              ) : (
                <BrandLogo
                  alt={`${restaurantName} logo`}
                  fill
                  restaurantLogoUrl={restaurantLogoUrl}
                  className="object-contain"
                />
              )}
            </span>
          </Link>

          {/* DESKTOP NAV */}
          <div className="hidden min-w-0 flex-1 items-center justify-between gap-4 xl:flex">
            <div className="flex min-w-0 items-center gap-8 text-sm font-semibold text-[#20242A]">
              {NAV_LINKS.map((item) => {
                const isActive = isNavLinkActive(item.href);
                const isDisabled = isNavLinkDisabled(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-disabled={isDisabled}
                    tabIndex={isDisabled ? -1 : undefined}
                    onClick={(event) => {
                      if (isDisabled) {
                        event.preventDefault();
                      }
                    }}
                    className={`relative whitespace-nowrap py-2 transition-colors after:absolute after:left-1/2 after:-bottom-1 after:h-[3px] after:-translate-x-1/2 after:rounded-full after:transition-all ${
                      isDisabled
                        ? "pointer-events-none cursor-not-allowed text-gray-300 after:w-0 after:bg-transparent"
                        : isActive
                          ? "text-primary after:w-6 after:bg-primary"
                          : "hover:text-primary after:w-0 after:bg-transparent"
                    }`}
                  >
                    {tNav(item.labelKey)}
                  </Link>
                );
              })}
            </div>

            <div className="flex min-w-0 items-center justify-end gap-2">
              {/* Search */}
              <button
                onClick={handleToggleSearch}
                aria-label={tNav("searchFood")}
                title={tNav("searchFood")}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F7F7F8]/90 text-[#7A8088] transition-colors hover:bg-[#F1F2F4] hover:text-primary"
              >
                <Search size={18} className="shrink-0 text-primary" />
              </button>

              <BranchSwitcher presentation="navbar" />
              <LanguageSelector className="h-10 rounded-full border-none bg-[#F7F7F8]/90 px-3.5 text-[#20242A] shadow-none hover:bg-[#F1F2F4]" />

              {showActiveGroupOrderLink ? (
                <Link
                  href={activeGroupOrderHref}
                  className="relative flex h-10 shrink-0 items-center gap-2 rounded-full bg-emerald-50 px-3.5 text-sm font-semibold text-emerald-700 transition-colors hover:bg-emerald-100"
                >
                  <Users size={17} />
                  <span>{tNav("activeGroupOrder")}</span>
                </Link>
              ) : null}

              <Link
                href="/checkout"
                className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F7F7F8]/90 text-primary transition-colors hover:bg-[#F1F2F4]"
                aria-label={tNav("cart")}
              >
                <ShoppingBag size={19} />
                {cartItemCount > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
                    {cartItemCount > 99 ? "99+" : cartItemCount}
                  </span>
                ) : null}
              </Link>
              {/* USER */}
              {user ? (
                <div ref={dropdownRef} className="relative">
                  <button
                    onClick={() => setDropdownOpen(!dropdownOpen)}
                    className="flex h-10 max-w-[180px] cursor-pointer items-center gap-2 rounded-full bg-[#F7F7F8]/90 pl-1.5 pr-3 text-[#20242A] transition-colors hover:bg-[#F1F2F4] 2xl:max-w-[220px]"
                  >
                    <span className="relative h-7 w-7 overflow-hidden rounded-full bg-white">
                      <Image
                        src={
                          user?.profile?.avatarUrl?.startsWith("http")
                            ? user.profile.avatarUrl
                            : "/profile-user.png"
                        }
                        alt={userName || tNav("user")}
                        fill
                        className="object-cover"
                      />
                    </span>
                    <span className="truncate text-sm font-semibold">
                      {hasCustomerAccount && userName
                        ? userName
                        : tNav("user")}
                    </span>
                    <ChevronDown
                      size={15}
                      className="shrink-0 text-[#7A8088]"
                    />
                  </button>

                  {dropdownOpen && (
                    <div
                      style={{ zIndex: "99999" }}
                      className="absolute right-0 mt-3 w-[320px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#F1E6D9] bg-white shadow-[0_16px_42px_rgba(56,40,24,0.14)]"
                    >
                      <div
                        className="relative flex min-h-[92px] items-center gap-3 border-b border-[#E8C990] bg-[#FBF5EC] bg-cover bg-center px-6 py-4"
                        style={{
                          backgroundImage: "url('/profile-dropdown-bg.svg')",
                        }}
                      >
                        <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full border-2 border-white bg-white shadow-[0_7px_18px_rgba(49,34,20,0.16)]">
                          <Image
                            src={
                              user?.profile?.avatarUrl?.startsWith("http")
                                ? user.profile.avatarUrl
                                : "/profile-user.png"
                            }
                            alt={userName || tNav("user")}
                            fill
                            className="object-cover"
                          />
                        </span>

                        <div className="min-w-0">
                          <p className="truncate text-[15px] font-semibold leading-5 text-[#1D1712]">
                            {hasCustomerAccount && userName
                              ? userName
                              : tNav("user")}
                          </p>
                          {hasCustomerAccount ? (
                            <p className="mt-0.5 truncate text-[12px] leading-5 text-[#7F7167]">
                              {user.email}
                            </p>
                          ) : null}
                        </div>

                        <div className="absolute -bottom-[7px] left-0 right-0 flex items-center justify-center text-[#D8A95D]">
                          <span className="h-px w-[47%] bg-[#E8C990]" />
                          <span className="mx-1 h-2 w-2 rotate-45 rounded-[1px] border border-[#D8A95D] bg-white" />
                          <span className="h-px w-[47%] bg-[#E8C990]" />
                        </div>
                      </div>

                      <div className="space-y-2 px-5 py-4">
                        {hasCustomerAccount ? (
                          <Link
                            href="/profile"
                            onClick={() => setDropdownOpen(false)}
                            className="group flex min-h-9 items-center gap-3 rounded-xl text-[#1D1712] transition-colors hover:text-primary"
                          >
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F8F4EF] text-primary shadow-[0_7px_16px_rgba(42,27,14,0.07)] ring-1 ring-[#F1EAE2]">
                              <User size={17} strokeWidth={1.8} />
                            </span>
                            <span className="text-sm font-medium leading-5">
                              {tNav("myProfile")}
                            </span>
                          </Link>
                        ) : null}

                        <Link
                          href="/orders-history"
                          onClick={() => setDropdownOpen(false)}
                          className="group flex min-h-9 items-center gap-3 rounded-xl text-[#1D1712] transition-colors hover:text-primary"
                        >
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F8F4EF] text-primary shadow-[0_7px_16px_rgba(42,27,14,0.07)] ring-1 ring-[#F1EAE2]">
                            <ShoppingBag size={17} strokeWidth={1.8} />
                          </span>
                          <span className="text-sm font-medium leading-5">
                            {tNav("myOrders")}
                          </span>
                        </Link>

                        {hasCustomerAccount ? (
                          <>
                            <Link
                              href="/favourites"
                              onClick={() => setDropdownOpen(false)}
                              className="group flex min-h-9 items-center gap-3 rounded-xl text-[#1D1712] transition-colors hover:text-primary"
                            >
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F8F4EF] text-primary shadow-[0_7px_16px_rgba(42,27,14,0.07)] ring-1 ring-[#F1EAE2]">
                                <Heart size={17} strokeWidth={1.8} />
                              </span>
                              <span className="text-sm font-medium leading-5">
                                {tNav("myFavourites")}
                              </span>
                            </Link>

                            <Link
                              href="/reservations"
                              onClick={() => setDropdownOpen(false)}
                              className="group flex min-h-9 items-center gap-3 rounded-xl text-[#1D1712] transition-colors hover:text-primary"
                            >
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F8F4EF] text-primary shadow-[0_7px_16px_rgba(42,27,14,0.07)] ring-1 ring-[#F1EAE2]">
                                <CalendarDays size={17} strokeWidth={1.8} />
                              </span>
                              <span className="text-sm font-medium leading-5">
                                {tNav("myReservations")}
                              </span>
                            </Link>
                          </>
                        ) : null}

                        <Link
                          href="/notifications"
                          onClick={() => setDropdownOpen(false)}
                          className="group flex min-h-9 items-center gap-3 rounded-xl text-[#1D1712] transition-colors hover:text-primary"
                        >
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F8F4EF] text-primary shadow-[0_7px_16px_rgba(42,27,14,0.07)] ring-1 ring-[#F1EAE2]">
                            <Bell size={17} strokeWidth={1.8} />
                          </span>
                          <span className="text-sm font-medium leading-5">
                            {tNav("notifications")}
                          </span>
                        </Link>

                        <Link
                          href="/contact"
                          onClick={() => setDropdownOpen(false)}
                          className="group flex min-h-9 items-center gap-3 rounded-xl text-[#1D1712] transition-colors hover:text-primary"
                        >
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F8F4EF] text-primary shadow-[0_7px_16px_rgba(42,27,14,0.07)] ring-1 ring-[#F1EAE2]">
                            <HelpCircle size={17} strokeWidth={1.8} />
                          </span>
                          <span className="text-sm font-medium leading-5">
                            {tNav("helpCenter")}
                          </span>
                        </Link>
                      </div>

                      <div className="px-3 pb-3">
                        {hasCustomerAccount ? (
                          <button
                            onClick={handleLogout}
                            className="flex min-h-11 w-full items-center gap-3 rounded-xl bg-[#FCF7F6] px-5 text-left text-primary transition-colors hover:bg-[#FCEEEE]"
                          >
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F7EDED] text-primary ring-1 ring-[#F1DEDE]">
                              <LogOut size={17} strokeWidth={1.8} />
                            </span>
                            <span className="text-sm font-medium leading-5">
                              {tNav("logout")}
                            </span>
                          </button>
                        ) : (
                          <Link
                            href="/auth/login"
                            onClick={() => setDropdownOpen(false)}
                            className="flex min-h-11 w-full items-center gap-3 rounded-xl bg-[#FCF7F6] px-5 text-left text-primary transition-colors hover:bg-[#FCEEEE]"
                          >
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F7EDED] text-primary ring-1 ring-[#F1DEDE]">
                              <User size={17} strokeWidth={1.8} />
                            </span>
                            <span className="text-sm font-medium leading-5">
                              {tNav("login")}
                            </span>
                          </Link>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <Link
                  href="/auth/login"
                  className="flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-white shadow-[0_8px_18px_rgba(206,24,27,0.2)] transition hover:-translate-y-px hover:bg-primary/90 hover:shadow-[0_10px_22px_rgba(206,24,27,0.26)] active:translate-y-0"
                >
                  <User size={18} />
                  {tNav("login")}
                </Link>
              )}
            </div>
          </div>

          {/* MOBILE BUTTON */}
          <button
            ref={mobileMenuTriggerRef}
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-800 transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary xl:hidden"
            aria-label={tNav("openMenu")}
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
          >
            <Menu className="h-6 w-6" />
          </button>
        </nav>

        {/* ABSOLUTE SEARCH INPUT + RESULTS */}
        <div
          className={`absolute left-6 right-6 top-full 2xl:left-40 2xl:right-40 z-40 origin-top transition-all duration-300 ease-out ${
            searchOpen
              ? "pointer-events-auto translate-y-0 scale-y-100 opacity-100"
              : "pointer-events-none -translate-y-2 scale-y-95 opacity-0"
          }`}
        >
          <div className="mx-auto w-full max-w-4xl overflow-hidden rounded-3xl border border-[#eee] bg-white shadow-[0_20px_60px_rgba(0,0,0,0.12)]">
            <div className="flex items-center gap-3 border-b border-gray-100 px-5 py-4">
              <Search size={18} className="text-primary shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchValue}
                onChange={(e) => setSearchValue(e.target.value)}
                placeholder={tNav("searchPlaceholder")}
                className="w-full bg-transparent text-sm text-gray-800 outline-none placeholder:text-gray-400"
              />

              {searchValue && (
                <button
                  onClick={clearSearchState}
                  className="text-sm font-medium text-gray-400 hover:text-primary"
                >
                  {tCommon("clear")}
                </button>
              )}

              <button
                onClick={() => {
                  setSearchOpen(false);
                  clearSearchState();
                }}
                className="rounded-full p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
              >
                <X size={16} />
              </button>
            </div>

            <div className="max-h-[420px] overflow-y-auto">
              {searchLoading ? (
                <div className="px-5 py-10 text-center text-sm text-gray-500">
                  {tNav("searchingItems")}
                </div>
              ) : !searchValue.trim() ? (
                <div className="px-5 py-10 text-center text-sm text-gray-500">
                  {tNav("startTyping")}
                </div>
              ) : searchResults.length === 0 ? (
                <div className="px-5 py-10 text-center text-sm text-gray-500">
                  {tNav("noMenuItems")}
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {searchResults.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => handleSearchItemClick(item)}
                      className="flex w-full items-start gap-4 px-5 py-4 text-left transition hover:bg-orange-50/40"
                    >
                      <SearchResultImage
                        imageUrl={item.imageUrl}
                        name={item.name}
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <h4 className="truncate text-sm font-semibold text-gray-900">
                              {item.name}
                            </h4>
                            <p className="mt-1 text-xs font-medium text-primary">
                              {item.category?.name || tNav("uncategorized")}
                            </p>
                          </div>

                          <div className="shrink-0 text-sm font-semibold text-gray-900">
                            {formatMoney(
                              getMenuItemCardPrice(
                                item as unknown as CustomerMenuItem,
                              ),
                              currency,
                              {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                              },
                            )}
                          </div>
                        </div>

                        {item.description && (
                          <p className="mt-2 text-xs leading-5 text-gray-500 overflow-hidden text-ellipsis [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical]">
                            {item.description}
                          </p>
                        )}

                        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
                          {item.prepTimeMinutes ? (
                            <span className="rounded-full bg-gray-100 px-2.5 py-1">
                              {tNav("minutesShort", {
                                count: item.prepTimeMinutes,
                              })}
                            </span>
                          ) : null}

                          {item.menuLinks?.[0]?.restaurantMenu?.name ? (
                            <span className="rounded-full bg-orange-100 px-2.5 py-1 text-primary">
                              {item.menuLinks[0].restaurantMenu.name}
                            </span>
                          ) : null}

                          {item.isActive === false ? (
                            <span className="rounded-full bg-red-100 px-2.5 py-1 text-red-600">
                              {tCommon("inactive")}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!!searchResults.length && searchMeta && (
              <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3 text-xs text-gray-500">
                <span>
                  {tNav("showingResults", {
                    count: searchResults.length,
                    total: searchMeta.total,
                  })}
                </span>
                <span>
                  {tNav("pageOf", {
                    page: searchMeta.page,
                    totalPages: searchMeta.totalPages,
                  })}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MOBILE MENU */}
      <div
        className={`fixed inset-0 z-[70] overflow-x-hidden transition-opacity duration-300 motion-reduce:transition-none ${
          mobileOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-hidden={!mobileOpen}
        inert={!mobileOpen}
      >
        <button
          type="button"
          className="absolute inset-0 h-full w-full cursor-default bg-black/45 backdrop-blur-[2px]"
          onClick={() => setMobileOpen(false)}
          aria-label={tCommon("close")}
          tabIndex={mobileOpen ? 0 : -1}
        />
          <div
            id="mobile-navigation"
            ref={mobileMenuRef}
            role="dialog"
            aria-modal="true"
            aria-label={tNav("openMenu")}
            className={`absolute right-0 top-0 h-[100dvh] w-[min(88vw,360px)] flex-col gap-5 overflow-y-auto overscroll-contain bg-white px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-[calc(1.25rem+env(safe-area-inset-top))] shadow-[-20px_0_60px_rgba(15,23,42,0.2)] transition-transform duration-300 ease-out motion-reduce:transition-none ${
              mobileOpen ? "flex translate-x-0" : "hidden"
            }`}
          >
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="flex h-11 w-11 shrink-0 items-center justify-center self-end rounded-full bg-gray-100 text-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label={tCommon("close")}
              tabIndex={mobileOpen ? 0 : -1}
            >
              <X />
            </button>

            <div className="flex flex-col gap-2">
              {NAV_LINKS.map((item) => {
                const isActive = isNavLinkActive(item.href);
                const isDisabled = isNavLinkDisabled(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-disabled={isDisabled}
                    tabIndex={isDisabled ? -1 : undefined}
                    onClick={(event) => {
                      if (isDisabled) {
                        event.preventDefault();
                        return;
                      }

                      setMobileOpen(false);
                    }}
                    className={`rounded-2xl px-4 py-3 text-sm font-semibold transition-colors ${
                      isDisabled
                        ? "pointer-events-none cursor-not-allowed bg-gray-50 text-gray-300"
                        : isActive
                          ? "bg-primary text-white"
                          : "bg-gray-50 text-gray-800 hover:bg-primary/10"
                    }`}
                  >
                    {tNav(item.labelKey)}
                  </Link>
                );
              })}
            </div>

            <button
              onClick={() => {
                setMobileOpen(false);
                setTimeout(() => setSearchOpen(true), 150);
              }}
              aria-label={tNav("searchFood")}
              title={tNav("searchFood")}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-gray-50 text-primary"
            >
              <Search />
            </button>

            <BranchSwitcher
              presentation="navbar"
              className="w-full justify-between"
            />

            {showActiveGroupOrderLink ? (
              <Link
                href={activeGroupOrderHref}
                className="flex items-center gap-3 text-emerald-700"
              >
                <Users size={20} /> {tNav("activeGroupOrder")}
              </Link>
            ) : null}

            <Link
              href={tableReservationsEnabled ? "/reservetable" : "#"}
              aria-disabled={!tableReservationsEnabled}
              onClick={(event) => {
                if (!tableReservationsEnabled) {
                  event.preventDefault();
                }
              }}
              className={`flex items-center gap-3 text-primary ${
                tableReservationsEnabled ? "" : "cursor-not-allowed opacity-40"
              }`}
            >
              <Coffee size={20} /> {tNav("reserveTable")}
            </Link>

            <Link href="/checkout" className="flex items-center gap-3">
              <span className="relative">
                <ShoppingBag />
                {cartItemCount > 0 ? (
                  <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
                    {cartItemCount > 99 ? "99+" : cartItemCount}
                  </span>
                ) : null}
              </span>
              {tNav("cart")}
            </Link>

            <LanguageSelector className="w-full justify-between" />

            {user ? (
              <>
                <Link
                  href="/orders-history"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-3"
                >
                  <ShoppingBag /> {tNav("myOrders")}
                </Link>
                <Link
                  href="/notifications"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-3"
                >
                  <Bell /> {tNav("notifications")}
                </Link>
                <Link
                  href="/contact"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-3"
                >
                  <HelpCircle /> {tNav("helpCenter")}
                </Link>
              </>
            ) : null}

            {hasCustomerAccount ? (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  handleLogout();
                }}
                className="flex items-center gap-3 text-left"
              >
                <LogOut /> {tNav("logout")}
              </button>
            ) : (
              <Link
                href="/auth/login"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-11 items-center justify-center gap-3 rounded-xl bg-primary px-4 font-semibold text-white shadow-[0_8px_18px_rgba(206,24,27,0.2)]"
              >
                <User /> {tNav("login")}
              </Link>
            )}
          </div>
        </div>
    </>
  );
};
