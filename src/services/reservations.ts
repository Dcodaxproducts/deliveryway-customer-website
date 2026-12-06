import { createDomainApiService } from "@/services/domain-api";
import { normalizeBranch } from "@/lib/branch-selector";
import type { ApiResult } from "@/services/http";
import type { BranchRecord } from "@/types/branch-selector";
import type {
  Reservation,
  ReservationMeta,
  ReservationPayload,
} from "@/types/reservations";
export type {
  Reservation,
  ReservationBranch,
  ReservationMeta,
  ReservationPayload,
  ReservationStatus,
} from "@/types/reservations";
export {
  getReservationStatusLabel,
  getReservationStatusLabelKey,
} from "@/types/reservations";

const reservationsService = createDomainApiService();

export const getReservations = reservationsService.get;
export const postReservations = reservationsService.post;
export const patchReservations = reservationsService.patch;
export const deleteReservations = reservationsService.del;

const getRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const normalizeReservationList = (response: ApiResult): Reservation[] => {
  const data = response.data;
  const dataRecord = getRecord(data);
  const nestedData = getRecord(dataRecord?.data);

  const candidate = Array.isArray(data)
    ? data
    : Array.isArray(dataRecord?.data)
      ? dataRecord.data
      : Array.isArray(dataRecord?.items)
        ? dataRecord.items
        : Array.isArray(nestedData?.items)
          ? nestedData.items
          : [];

  return candidate as Reservation[];
};

const normalizeReservationMeta = (
  response: ApiResult,
): ReservationMeta | null => {
  const dataRecord = getRecord(response.data);
  const nestedData = getRecord(dataRecord?.data);
  const meta =
    dataRecord?.meta ||
    dataRecord?.pagination ||
    nestedData?.meta ||
    nestedData?.pagination ||
    response.meta;

  return getRecord(meta) as ReservationMeta | null;
};

export const normalizeReservationBranches = (
  response: ApiResult,
): BranchRecord[] => {
  const dataRecord = getRecord(response.data);
  const candidate = Array.isArray(response.data)
    ? response.data
    : Array.isArray(dataRecord?.data)
      ? dataRecord.data
      : Array.isArray(dataRecord?.items)
        ? dataRecord.items
        : [];

  return candidate
    .map((branch) => normalizeBranch(branch))
    .filter((branch): branch is BranchRecord => Boolean(branch));
};

export const selectDefaultReservationBranch = (
  branches: BranchRecord[],
): BranchRecord | null =>
  branches.find((branch) => branch.isMain && branch.isActive !== false) ??
  (branches.length === 1 && branches[0].isActive !== false
    ? branches[0]
    : null);

export const reservationWallTimeToIso = (
  dateValue: string,
  timeValue: string,
  timezone?: string | null,
) => {
  if (!timezone) {
    return new Date(dateValue + "T" + timeValue + ":00").toISOString();
  }

  const [year, month, day] = dateValue.split("-").map(Number);
  const [hour, minute] = timeValue.split(":").map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  let instant = target;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = formatter.formatToParts(new Date(instant));
    const read = (type: Intl.DateTimeFormatPartTypes) =>
      Number(parts.find((part) => part.type === type)?.value);
    const represented = Date.UTC(
      read("year"),
      read("month") - 1,
      read("day"),
      read("hour"),
      read("minute"),
    );
    instant += target - represented;
  }

  return new Date(instant).toISOString();
};

export const normalizeReservationResponse = (
  response: ApiResult,
): Reservation | null => {
  const dataRecord = getRecord(response.data);
  const nestedData = getRecord(dataRecord?.data);

  return (nestedData || dataRecord) as Reservation | null;
};

export const fetchReservations = async (token?: string | null) => {
  const response = await getReservations(
    "/customer-app/table-reservations",
    token,
  );

  return {
    response,
    reservations: response?.error ? [] : normalizeReservationList(response),
    meta: response?.error ? null : normalizeReservationMeta(response),
  };
};

export const createReservation = ({
  payload,
  token,
}: {
  payload: ReservationPayload;
  token?: string | null;
}) =>
  postReservations("/customer-app/table-reservations/public", payload, token);

export const cancelReservation = ({
  reservationId,
  token,
}: {
  reservationId: string;
  token?: string | null;
}) =>
  postReservations(
    `/customer-app/table-reservations/${reservationId}/cancel`,
    {},
    token,
  );

export const fetchReservationBranch = async ({
  branchId,
  restaurantId,
  token,
}: {
  branchId: string;
  restaurantId?: string | number | null;
  token?: string | null;
}) => {
  const response = token
    ? await getReservations(`/v1/branches/${branchId}`, token)
    : await getReservations(
        `/v1/customer-app/branches?restaurantId=${encodeURIComponent(String(restaurantId ?? ""))}`,
      );
  const dataRecord = getRecord(response.data);
  const nestedData = getRecord(dataRecord?.data);
  const branch = token
    ? normalizeBranch(nestedData || dataRecord)
    : (normalizeReservationBranches(response).find(
        (item) => String(item.id) === branchId,
      ) ?? null);

  return {
    response,
    branch,
  };
};

export const fetchReservationBranches = ({
  restaurantId,
  search,
  page,
  token,
}: {
  restaurantId?: string | number | null;
  search?: string;
  page?: number;
  token?: string | null;
}) =>
  getReservations(
    token
      ? `/v1/branches?restaurantId=${restaurantId ?? ""}&search=${search ?? ""}&page=${page ?? 1}`
      : `/v1/customer-app/branches?restaurantId=${encodeURIComponent(String(restaurantId ?? ""))}&search=${encodeURIComponent(search ?? "")}&page=${page ?? 1}`,
    token,
  );
