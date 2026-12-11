export type CustomerNameParts = {
  firstName: string;
  lastName: string;
};

export const CUSTOMER_NAME_MAX_LENGTH = 100;
export type CustomerNameValidationError = "required" | "invalid" | "tooLong";

export const normalizeCustomerName = (value: string) =>
  value.trim().replace(/\s+/gu, " ");

export const getCustomerNameValidationError = (
  value: string,
): CustomerNameValidationError | null => {
  const normalized = normalizeCustomerName(value);
  if (!normalized) return "required";
  if (Array.from(normalized).length > CUSTOMER_NAME_MAX_LENGTH) return "tooLong";
  if (!/\p{L}/u.test(normalized)) return "invalid";
  return null;
};

export const joinCustomerName = (
  firstName: string | null | undefined,
  lastName: string | null | undefined,
) => normalizeCustomerName([firstName, lastName].filter(Boolean).join(" "));

// Keep the API's firstName/lastName contract without exposing two inputs.
// The first token is firstName; all remaining tokens are lastName.
export const splitCustomerName = (value: string): CustomerNameParts => {
  const normalized = normalizeCustomerName(value);
  const separator = normalized.indexOf(" ");

  if (separator < 0) return { firstName: normalized, lastName: "" };

  return {
    firstName: normalized.slice(0, separator),
    lastName: normalized.slice(separator + 1),
  };
};
