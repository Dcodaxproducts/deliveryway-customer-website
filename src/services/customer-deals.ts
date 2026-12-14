import { httpClient } from "@/lib/axios";
import { cleanParams } from "@/lib/params";
import {
  normalizeCustomerDealsResponse,
  type CustomerDealsParams,
  type CustomerDealsResponse,
} from "@/types/customer-deals";

const CUSTOMER_DEALS_ENDPOINT = "/customer-app/deals";
export const CUSTOMER_DEALS_MAX_LIMIT = 20;

export const resolveCustomerDealsLimit = (limit?: number | null) => {
  if (!Number.isFinite(limit) || !limit) {
    return CUSTOMER_DEALS_MAX_LIMIT;
  }

  return Math.min(Math.max(Math.trunc(limit), 1), CUSTOMER_DEALS_MAX_LIMIT);
};

export const getCustomerDeals = async (
  params: CustomerDealsParams,
  signal?: AbortSignal,
): Promise<CustomerDealsResponse> => {
  const response = await httpClient.get<unknown>(CUSTOMER_DEALS_ENDPOINT, {
    signal,
    params: cleanParams({
      restaurantId: params.restaurantId,
      branchId: params.branchId,
      locale: params.locale,
      limit: resolveCustomerDealsLimit(params.limit),
    }),
  });

  return normalizeCustomerDealsResponse(response.data);
};
