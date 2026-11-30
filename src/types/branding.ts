export type BrandLogo = {
  light?: string | null;
  dark?: string | null;
  default?: string | null;
};

export type BrandAssets = {
  coverImage?: string | null;
  heroImage?: string | null;
  bannerImage?: string | null;
  faviconUrl?: string | null;
};

export type CheckoutBranding = {
  accentColor?: string | null;
};

export type Branding = {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  radius: string;
  fontFamily: string;
  headingFontFamily: string;
  logo: BrandLogo;
  assets: BrandAssets;
  checkout: CheckoutBranding;
  restaurantName: string;
  tagline: string;
  showCategories: boolean;
  showPopularItems: boolean;
  showHeroBanner: boolean;
  showAppPromotion: boolean;
  announcementEnabled: boolean;
  announcementMessageEn: string;
  announcementMessageDe: string;
};

export type BrandingContextValue = {
  branding: Branding;
  isLoading: boolean;
};
