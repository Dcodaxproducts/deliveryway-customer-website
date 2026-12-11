import { z } from "zod";
import { getCustomerNameValidationError } from "@/lib/customer-name";

export type AuthValidationMessages = {
  emailRequired: string;
  emailInvalid: string;
  passwordRequired: string;
  nameRequired: string;
  nameInvalid: string;
  nameTooLong: string;
  phoneRequired: string;
  guestNameRequired?: string;
  confirmPasswordRequired: string;
  acceptTermsRequired: string;
  passwordsDoNotMatch: string;
  otpRequired: string;
  newPasswordRequired: string;
};

export const defaultEnglishValidationMessages: AuthValidationMessages = {
  emailRequired: "Please enter your email",
  emailInvalid: "Please enter a valid email",
  passwordRequired: "Please enter your password",
  nameRequired: "Please enter your name",
  nameInvalid: "Please enter a valid name",
  nameTooLong: "Name must be 100 characters or fewer",
  phoneRequired: "Please enter phone",
  guestNameRequired: "Please enter your name",
  confirmPasswordRequired: "Please confirm your password",
  acceptTermsRequired: "Please accept the terms and privacy policy",
  passwordsDoNotMatch: "Passwords do not match",
  otpRequired: "Please enter the OTP",
  newPasswordRequired: "Please enter a new password",
};

const requiredString = (message: string) => z.string().trim().min(1, message);

const customerName = (messages: AuthValidationMessages) =>
  z.string().superRefine((value, context) => {
    const error = getCustomerNameValidationError(value);
    if (!error) return;
    context.addIssue({
      code: "custom",
      message: error === "required"
        ? messages.nameRequired
        : error === "tooLong"
          ? messages.nameTooLong
          : messages.nameInvalid,
    });
  });

export const createLoginSchema = (messages: AuthValidationMessages) =>
  z.object({
    email: requiredString(messages.emailRequired).email(messages.emailInvalid),
    password: requiredString(messages.passwordRequired),
  });

export const createGuestLoginSchema = () =>
  z.object({
    name: z.string().trim().optional(),
  });

export const createSignupSchema = (messages: AuthValidationMessages) =>
  z
    .object({
      name: customerName(messages),
      email: requiredString(messages.emailRequired).email(messages.emailInvalid),
      phone: z.string().trim(),
      password: requiredString(messages.passwordRequired),
      confirmPassword: requiredString(messages.confirmPasswordRequired),
      tenantId: z.string().trim(),
      acceptTerms: z.boolean().refine((value) => value, {
        message: messages.acceptTermsRequired,
      }),
    })
    .refine((values) => values.password === values.confirmPassword, {
      path: ["confirmPassword"],
      message: messages.passwordsDoNotMatch,
    });

export const createForgotPasswordSchema = (messages: AuthValidationMessages) =>
  z.object({
    email: requiredString(messages.emailRequired).email(messages.emailInvalid),
  });

export const createResetPasswordSchema = (messages: AuthValidationMessages) =>
  z.object({
    email: requiredString(messages.emailRequired).email(messages.emailInvalid),
    otp: requiredString(messages.otpRequired),
    newPassword: requiredString(messages.newPasswordRequired),
  })
;

export const loginSchema = createLoginSchema(defaultEnglishValidationMessages);
export const guestLoginSchema = createGuestLoginSchema();
export const signupSchema = createSignupSchema(defaultEnglishValidationMessages);
export const forgotPasswordSchema = createForgotPasswordSchema(defaultEnglishValidationMessages);
export const resetPasswordSchema = createResetPasswordSchema(defaultEnglishValidationMessages);

export type LoginFormValues = z.infer<typeof loginSchema>;
export type GuestLoginFormValues = z.infer<typeof guestLoginSchema>;
export type SignupFormValues = z.infer<typeof signupSchema>;
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;
