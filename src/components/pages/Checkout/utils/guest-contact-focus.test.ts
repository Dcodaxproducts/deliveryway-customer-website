// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";

import {
  focusFirstInvalidGuestContactInput,
  GUEST_CONTACT_INPUT_IDS,
  type GuestContactErrors,
} from "./guest-contact";

const renderInputs = () => {
  document.body.innerHTML = Object.values(GUEST_CONTACT_INPUT_IDS)
    .map((id) => `<input id="${id}" />`)
    .join("");
};

const expectFocusedField = (
  errors: GuestContactErrors,
  expectedId: string,
) => {
  expect(focusFirstInvalidGuestContactInput(errors)).toBe(expectedId);
  expect(document.activeElement).toBe(document.getElementById(expectedId));
};

describe("guest checkout invalid-field focus", () => {
  beforeEach(renderInputs);

  it("focuses the name input when name is the first invalid field", () => {
    expectFocusedField({ name: "required" }, GUEST_CONTACT_INPUT_IDS.name);
  });

  it("focuses the phone input when phone is the first invalid field", () => {
    expectFocusedField({ phone: "invalid" }, GUEST_CONTACT_INPUT_IDS.phone);
  });

  it("focuses the email input when email is the first invalid field", () => {
    expectFocusedField({ email: "invalid" }, GUEST_CONTACT_INPUT_IDS.email);
  });

  it("uses canonical name, phone, email order when several fields are invalid", () => {
    expectFocusedField(
      { name: "required", phone: "required", email: "required" },
      GUEST_CONTACT_INPUT_IDS.name,
    );
  });
});
