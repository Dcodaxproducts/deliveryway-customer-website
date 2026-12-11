"use client";

import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { SignatureSelectionContent } from "@/components/pages/Items/components/signature-selection/SignatureSelectionContent";
import { OrderCartSidebar } from "@/components/pages/Items/components/signature-selection/OrderCartSidebar";
import { MenuPageSkeleton } from "@/components/pages/Menu/MenuLoadingSkeleton";
import { CustomerDealsSection } from "@/components/pages/Home/components/CustomerDealsSection";
import { useAuth } from "@/hooks/useAuth";
import { useAppLocale } from "@/hooks/useAppLocale";
import { useCustomerDeals } from "@/hooks/useCustomerDeals";
import { useAddDealToCart } from "@/hooks/useCart";
import { useHome } from "@/hooks/useHome";
import { useDomainContext } from "@/hooks/useDomainContext";
import { resolveHomeBranchId, resolveHomeRestaurantId } from "@/lib/home";
import { resolveCustomerCurrency } from "@/lib/money";
import type { CustomerDeal } from "@/types/customer-deals";
import { getSelectedOrderType } from "@/lib/branch-selector";
import {
  getStoredCheckoutTypePreference,
  resolveSelectedCheckoutType,
  type CheckoutTypePreference,
} from "@/lib/checkout-type-preference";
import { dispatchCartChanged } from "@/lib/cart-events";
import {
  getCartSnapshotState,
  getServerCartSnapshotState,
  subscribeCartSnapshotState,
} from "@/lib/cart-snapshot-store";

function MenuPageContent() {
  const { restaurantId: authRestaurantId, user, loading } = useAuth();
  const { context: domainContext } = useDomainContext();
  const { locale } = useAppLocale();
  const restaurantId = resolveHomeRestaurantId(
    user,
    authRestaurantId,
    domainContext,
  );
  const branchId = resolveHomeBranchId(user, domainContext);
  const dealsQuery = useCustomerDeals({
    restaurantId,
    branchId,
    locale,
    limit: 20,
  });
  const homeQuery = useHome(restaurantId, branchId, Boolean(restaurantId && branchId));
  const addDealMutation = useAddDealToCart(branchId);
  const currency = resolveCustomerCurrency({
    configCurrency: homeQuery.data?.data.config?.currency,
    restaurant: homeQuery.data?.data.restaurant,
  });
  const cartState = useSyncExternalStore(
    subscribeCartSnapshotState,
    getCartSnapshotState,
    getServerCartSnapshotState,
  );
  const [storedCheckoutType, setStoredCheckoutType] =
    useState<CheckoutTypePreference | null>(null);
  const checkoutType = resolveSelectedCheckoutType(
    getSelectedOrderType(user),
    storedCheckoutType,
  );

  useEffect(() => {
    setStoredCheckoutType(getStoredCheckoutTypePreference());
  }, []);

  const handleCartRefresh = () => dispatchCartChanged({ refreshCart: true });
  const handleAddDeal = (deal: CustomerDeal, selectedMenuItemIds?: string[]) => {
    addDealMutation.mutate({ deal, selectedMenuItemIds });
  };

  if (loading) {
    return <MenuPageSkeleton />;
  }

  return (
    <div className="min-h-screen overflow-x-hidden">
      <div className="mx-auto overflow-x-hidden">
        <div className="grid min-h-screen grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 overflow-x-hidden">
            <section id="deals">
              <CustomerDealsSection
                deals={dealsQuery.deals}
                isLoading={dealsQuery.isLoading}
                isError={dealsQuery.isError}
                addingDealId={
                  addDealMutation.isPending
                    ? (addDealMutation.variables?.deal.id ?? null)
                    : null
                }
                branchId={branchId}
                currency={currency}
                onAddDeal={handleAddDeal}
              />
            </section>
            <SignatureSelectionContent
              restaurantId={restaurantId}
              customerId={user?.id}
              branchId={user?.branchId}
              onCartRefresh={handleCartRefresh}
            />
          </div>

          <div className="min-w-0">
            <OrderCartSidebar
              customerId={user?.id}
              cartRefreshKey={cartState.cartRefreshKey}
              cartSnapshot={cartState.cartSnapshot}
              cartLoadState={cartState.cartLoadState}
              managedSnapshot
              onCartRetry={handleCartRefresh}
              onCartRefresh={handleCartRefresh}
              checkoutType={checkoutType}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function MenuPage() {
  return (
    <Suspense fallback={<MenuPageSkeleton />}>
      <MenuPageContent />
    </Suspense>
  );
}
