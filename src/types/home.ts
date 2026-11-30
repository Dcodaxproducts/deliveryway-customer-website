import type { Branding } from "@/types/branding";
import type {
  BranchScheduleTimings,
  BranchTemporaryClosure,
} from "@/types/branches";
import type { HomeGiftCards } from "@/types/gift-cards";
import type { HappyHourInfo, MenuItem } from "@/components/pages/Items/types";

export type HomeRestaurant = {
  id?: string | null;
  name?: string | null;
  legalBusinessName?: string | null;
  businessName?: string | null;
  ownerName?: string | null;
  owner?: string | null;
  representativeName?: string | null;
  email?: string | null;
  adminEmail?: string | null;
  contactInfo?: Record<string, unknown> | null;
  taxNumber?: string | null;
  vatNumber?: string | null;
  vatId?: string | null;
  taxId?: string | null;
  registrationNumber?: string | null;
  companyRegistrationNumber?: string | null;
  commercialRegisterNumber?: string | null;
  tagline?: string | null;
  bio?: string | null;
  description?: string | null;
  logoUrl?: string | null;
  coverImage?: string | null;
  coverImageUrl?: string | null;
  heroImageUrl?: string | null;
  socialMediaLinks?: Record<string, string | null | undefined> | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  accentColor?: string | null;
  backgroundColor?: string | null;
  textColor?: string | null;
  fontFamily?: string | null;
  settings?: Record<string, unknown> | null;
};

export type HomeBranch = {
  id?: string | null;
  name?: string | null;
  restaurantId?: string | null;
  email?: string | null;
  adminEmail?: string | null;
  contactInfo?: Record<string, unknown> | null;
  address?: Record<string, unknown>;
  settings?: Record<string, unknown>;
  scheduleTimings?: BranchScheduleTimings | null;
  tableReservationsEnabled?: boolean;
  isOpen?: boolean | null;
  isOnlyBranch?: boolean;
  availability?: {
    isTemporarilyClosed?: boolean;
    temporaryClosure?: BranchTemporaryClosure | null;
    status?: string | null;
    reason?: string | null;
  } | null;
};

export type HomeContactInfo = {
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
};

export type HomeFooter = {
  logoUrl?: string | null;
  restaurantLogoUrl?: string | null;
  branchLogoUrl?: string | null;
  contactInfo?: HomeContactInfo | null;
  contacts?: HomeContactInfo | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  address?: Record<string, unknown> | null;
  socialMediaLinks?: Record<string, string | null | undefined> | null;
};

export type HomeOrderingConfig = {
  preorderEnabled: boolean;
  tipsEnabled: boolean;
};

export const normalizeHomeOrderingConfig = (
  value: unknown,
): HomeOrderingConfig => {
  const ordering =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  return {
    preorderEnabled:
      typeof ordering.preorderEnabled === "boolean"
        ? ordering.preorderEnabled
        : true,
    tipsEnabled:
      typeof ordering.tipsEnabled === "boolean" ? ordering.tipsEnabled : true,
  };
};

export type HomeConfig = {
  currency?: string | null;
  branding?: Record<string, unknown>;
  ordering: HomeOrderingConfig;
};

export type LandingPopup = {
  show?: boolean;
  type?: string;
  title?: string;
  message?: string;
  period?: {
    fromDate?: string | null;
    toDate?: string | null;
  } | null;
  temporaryClosure?: BranchTemporaryClosure | null;
};

export type HomeCategory = {
  id: string;
  name: string;
  imageUrl?: string | null;
  happyHour?: HappyHourInfo | null;
};

export type PromotionCampaign = {
  id: string;
  kind?: "PROMOTION" | "HAPPY_HOUR" | string;
  audience?: "GUEST" | "REGISTERED" | "BOTH" | string;
  isEligible?: boolean;
  requiresRegistration?: boolean;
  title?: string;
  description?: string;
  code?: string;
  couponCode?: string;
  imageUrl?: string | null;
  thumbnailUrl?: string | null;
  applyMode?: "ORDER_TOTAL" | "SCOPED_ITEMS" | string;
  discountType?: "FLAT" | "PERCENTAGE" | string;
  discountValue?: number | string;
  maxDiscountAmount?: number | string;
  minOrderAmount?: number | string;
  maxUsesPerCustomer?: number | string;
  startsAt?: string;
  expiresAt?: string;
  activeDays?: number[];
  dailyStartTime?: string | null;
  dailyEndTime?: string | null;
  isCurrentlyActive?: boolean;
  branch?: {
    id?: string;
    name?: string;
  } | null;
  restaurant?: {
    id?: string;
    name?: string;
    slug?: string;
    logoUrl?: string | null;
    coverImage?: string | null;
  } | null;
  scopeMenuItems?: MenuItem[];
  scopeCategories?: {
    id?: string;
    name?: string;
    imageUrl?: string | null;
  }[];
};

export type HomeLoyaltyProgram = {
  isActive: boolean;
  pointsPerCurrencyUnit: number;
  currencyAmountPerPoint: number;
  minimumRedeemPoints: number;
  pointsExpiryDays?: number | null;
};

export type CustomerHomeData = {
  restaurant?: HomeRestaurant | null;
  loyaltyProgram?: HomeLoyaltyProgram | null;
  config?: HomeConfig | null;
  branch?: HomeBranch | null;
  contactInfo?: HomeContactInfo | null;
  contacts?: HomeContactInfo | null;
  footer?: HomeFooter | null;
  landingPopup?: LandingPopup | null;
  cuisines: HomeCategory[];
  promotionalItems: PromotionCampaign[];
  giftCards?: HomeGiftCards | null;
  faqs: Record<string, unknown>[];
  branding: Branding;
};

export type CustomerHomeResponse = {
  data: CustomerHomeData;
};
