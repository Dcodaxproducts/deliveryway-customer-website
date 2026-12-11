import { describe, expect, it } from "vitest";

import {
  createLoginSchema,
  defaultEnglishValidationMessages,
  forgotPasswordSchema,
  guestLoginSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
} from "./auth";

const validLogin = {
  email: "customer@example.com",
  password: "secret123",
};

const validSignup = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  phone: "+923001234567",
  password: "secret123",
  confirmPassword: "secret123",
  tenantId: "tenant-1",
  acceptTerms: true,
};

describe("auth validation schemas", () => {
  it("requires login email and password", () => {
    const result = loginSchema.safeParse({ email: "", password: "" });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(
      expect.arrayContaining(["email", "password"])
    );
  });

  it("rejects invalid login email", () => {
    expect(loginSchema.safeParse({ ...validLogin, email: "not-an-email" }).success).toBe(false);
  });

  it("keeps English defaults while allowing translated schema factories", () => {
    const translatedLoginSchema = createLoginSchema({
      ...defaultEnglishValidationMessages,
      emailRequired: "E-Mail ist erforderlich",
    });

    const defaultResult = loginSchema.safeParse({ ...validLogin, email: "" });
    const translatedResult = translatedLoginSchema.safeParse({ ...validLogin, email: "" });

    expect(defaultResult.error?.issues[0]?.message).toBe("Please enter your email");
    expect(translatedResult.error?.issues[0]?.message).toBe("E-Mail ist erforderlich");
  });

  it("allows the optional guest display name used by the guest prompt", () => {
    expect(guestLoginSchema.safeParse({ name: "" }).success).toBe(true);
    expect(guestLoginSchema.safeParse({ name: "Ada Lovelace" }).success).toBe(true);
  });

  it("accepts a valid signup payload", () => {
    expect(signupSchema.safeParse(validSignup).success).toBe(true);
  });

  it.each(["Prince", "李", "A".repeat(100)])(
    "accepts one-token signup name %j",
    (name) => {
      expect(signupSchema.safeParse({ ...validSignup, name }).success).toBe(true);
    },
  );

  it.each(["   ", "123 --", "A".repeat(101)])(
    "rejects invalid signup name %j",
    (name) => {
      const result = signupSchema.safeParse({ ...validSignup, name });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["name"]);
    },
  );

  it("validates forgot and reset password required fields", () => {
    expect(forgotPasswordSchema.safeParse({ email: "" }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({ email: "", otp: "", newPassword: "" }).success).toBe(false);
    expect(forgotPasswordSchema.safeParse({ email: "ada@example.com" }).success).toBe(true);
    expect(
      resetPasswordSchema.safeParse({
        email: "ada@example.com",
        otp: "123456",
        newPassword: "secret123",
      }).success
    ).toBe(true);
  });
});
