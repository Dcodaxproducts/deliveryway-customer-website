import type { AuthUser } from "@/types/auth";
import { getCustomerNameValidationError, joinCustomerName, normalizeCustomerName, splitCustomerName } from "@/lib/customer-name";

export type GuestContactValues = {
  name: string;
  phone: string;
  email: string;
};

export type GuestContactErrors = Partial<
  Record<keyof GuestContactValues, "required" | "invalid">
>;

export const GUEST_CONTACT_INPUT_IDS = {
  name: "customer-name",
  phone: "customer-phone",
  email: "customer-email",
} as const satisfies Record<keyof GuestContactValues, string>;

const GUEST_CONTACT_FIELD_ORDER = ["name", "phone", "email"] as const;

export const getFirstInvalidGuestContactInputId = (
  errors: GuestContactErrors,
) => {
  const field = GUEST_CONTACT_FIELD_ORDER.find((candidate) => errors[candidate]);
  return field ? GUEST_CONTACT_INPUT_IDS[field] : null;
};

export const focusFirstInvalidGuestContactInput = (
  errors: GuestContactErrors,
  root: Pick<Document, "getElementById"> = document,
) => {
  const inputId = getFirstInvalidGuestContactInputId(errors);

  if (!inputId) return null;

  root.getElementById(inputId)?.focus();
  return inputId;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[+()\d\s./-]+$/;
const GENERATED_GUEST_EMAIL_PATTERN = /@guest\.deliveryways?(?:\.local)?$/i;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const getString = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

const normalizeGuestName = (value: string) => {
  const name = value.trim();
  const normalized = name.toLowerCase();

  return normalized === "guest" || normalized === "guest customer" ? "" : name;
};

const normalizeGuestEmail = (value: string) => {
  const email = value.trim();

  return GENERATED_GUEST_EMAIL_PATTERN.test(email) ? "" : email;
};

export const getSavedGuestContact = (
  user: AuthUser | null,
): GuestContactValues => {
  const metadata = isRecord(user?.profile?.metadata)
    ? user.profile.metadata
    : {};
  const guestContact = isRecord(metadata.guestContact)
    ? metadata.guestContact
    : {};
  const profileName = joinCustomerName(user?.profile?.firstName, user?.profile?.lastName);

  return {
    name: normalizeGuestName(profileName),
    phone: getString(guestContact.phone) || getString(user?.profile?.phone),
    email:
      normalizeGuestEmail(getString(guestContact.email)) ||
      normalizeGuestEmail(getString(user?.email)),
  };
};

export const mergeSavedGuestContact = (
  current: GuestContactValues,
  saved: GuestContactValues,
): GuestContactValues => ({
  name: normalizeGuestName(current.name) || saved.name,
  phone: current.phone.trim() || saved.phone,
  email: normalizeGuestEmail(current.email) || saved.email,
});

export const saveGuestContactOnUser = (
  user: AuthUser,
  contact: GuestContactValues,
): AuthUser => {
  const metadata = isRecord(user.profile?.metadata)
    ? user.profile.metadata
    : {};
  const existingGuestContact = isRecord(metadata.guestContact)
    ? metadata.guestContact
    : {};
  const name = normalizeCustomerName(contact.name);
  const phone = contact.phone.trim();
  const email = contact.email.trim().toLowerCase();

  return {
    ...user,
    profile: {
      ...user.profile,
      ...splitCustomerName(name),
      avatarUrl: user.profile?.avatarUrl ?? "",
      phone,
      metadata: {
        ...metadata,
        guestContact: {
          ...existingGuestContact,
          email,
          phone,
        },
      },
    },
  };
};

export const getGuestContactErrors = (
  customer: GuestContactValues,
): GuestContactErrors => {
  const name = customer.name.trim();
  const email = customer.email.trim();
  const phone = customer.phone.trim();
  const phoneDigits = phone.replace(/\D/g, "");
  const errors: GuestContactErrors = {};

  const nameError = getCustomerNameValidationError(name);
  if (nameError) errors.name = nameError === "required" ? "required" : "invalid";

  if (!phone) errors.phone = "required";
  else if (
    !PHONE_PATTERN.test(phone) ||
    phoneDigits.length < 7 ||
    phoneDigits.length > 15
  ) {
    errors.phone = "invalid";
  }

  if (!email) errors.email = "required";
  else if (
    !EMAIL_PATTERN.test(email) ||
    GENERATED_GUEST_EMAIL_PATTERN.test(email)
  ) {
    errors.email = "invalid";
  }

  return errors;
};

export const hasGuestContact = (customer: GuestContactValues) =>
  Object.keys(getGuestContactErrors(customer)).length === 0;

export const getGuestContactPayload = (
  customer: GuestContactValues,
  privacyPolicyAccepted: boolean,
) => ({
  ...splitCustomerName(customer.name),
  email: customer.email.trim(),
  phone: customer.phone.trim(),
  privacyPolicyAccepted,
});
