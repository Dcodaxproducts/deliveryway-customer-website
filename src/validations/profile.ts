import { z } from "zod";
import { getCustomerNameValidationError } from "@/lib/customer-name";

export type ProfileValidationMessages = {
  nameRequired: string;
  nameInvalid: string;
  nameTooLong: string;
  avatarUrlInvalid: string;
};

export const defaultEnglishProfileValidationMessages: ProfileValidationMessages = {
  nameRequired: "Name is required",
  nameInvalid: "Enter a valid name",
  nameTooLong: "Name must be 100 characters or fewer",
  avatarUrlInvalid: "Avatar must be a valid URL or relative path",
};

const createOptionalAvatarUrl = (message: string) => z
  .string()
  .trim()
  .refine((value) => {
    if (!value) return true;
    if (value.startsWith("/")) return true;

    try {
      new URL(value);
      return true;
    } catch {
      return false;
    }
  }, message);

export const createProfileSchema = (messages: ProfileValidationMessages) => z.object({
  name: z.string().superRefine((value, context) => {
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
  }),
  email: z.string().trim(),
  phone: z.string().trim(),
  avatarUrl: createOptionalAvatarUrl(messages.avatarUrlInvalid),
  bio: z.string().trim(),
  gender: z.string().trim(),
  country: z.string().trim(),
  language: z.string().trim(),
});

export const profileSchema = createProfileSchema(defaultEnglishProfileValidationMessages);

export type ProfileFormValues = z.infer<typeof profileSchema>;
