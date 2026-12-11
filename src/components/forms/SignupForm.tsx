"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { FaFacebook } from "react-icons/fa";
import { FcGoogle } from "react-icons/fc";
import { toast } from "sonner";
import { useTranslations } from "next-intl";

import { MUTED_TEXT_CLASS } from "@/components/common/common-classes";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { getAuthErrorMessage } from "@/lib/auth";
import { useDomainContext } from "@/hooks/useDomainContext";
import {
  clearSignupAccessToken,
  getSignupAccessToken,
  setSignupAccessToken,
} from "@/lib/cart";
import { roboto } from "@/lib/fonts";
import { signupCustomer, verifySignupOtp } from "@/services/auth";
import {
  createSignupSchema,
  type AuthValidationMessages,
  type SignupFormValues,
} from "@/validations/auth";
import { splitCustomerName } from "@/lib/customer-name";

const useAuthValidationMessages = (): AuthValidationMessages => {
  const t = useTranslations("validation");

  return useMemo(
    () => ({
      emailRequired: t("emailRequired"),
      emailInvalid: t("emailInvalid"),
      passwordRequired: t("passwordRequired"),
      nameRequired: t("nameRequired"),
      phoneRequired: t("phoneRequired"),
      confirmPasswordRequired: t("confirmPasswordRequired"),
      acceptTermsRequired: t("acceptTermsRequired"),
      passwordsDoNotMatch: t("passwordsDoNotMatch"),
      otpRequired: t("otpRequired"),
      newPasswordRequired: t("newPasswordRequired"),
    }),
    [t],
  );
};

export function SignUpForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const {
    context: domainContext,
    loading: domainLoading,
    error: domainError,
  } = useDomainContext();

  const [isLoading, setIsLoading] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [accessToken, setAccessToken] = useState("");
  const [otp, setOtp] = useState("");
  const [showOtpField, setShowOtpField] = useState(false);
  const validationMessages = useAuthValidationMessages();
  const translatedSignupSchema = useMemo(
    () => createSignupSchema(validationMessages),
    [validationMessages],
  );

  const form = useForm<SignupFormValues>({
    resolver: zodResolver(translatedSignupSchema),
    defaultValues: {
      name: "",
      email: "",
      phone: "",
      password: "",
      confirmPassword: "",
      tenantId: "",
      acceptTerms: false,
    },
  });

  /* ================= REGISTER ================= */

  const handleSubmit = async (values: SignupFormValues) => {
    const restaurantId = domainContext?.restaurantId;
    if (!restaurantId) {
      toast.error(domainError?.message || t("restaurantContextUnavailable"));
      return;
    }

    try {
      setIsLoading(true);

      const data = await signupCustomer({
        email: values.email,
        password: values.password,
        ...splitCustomerName(values.name),
        phone: values.phone,
        restaurantId,
      });

      const token = data.accessToken;

      if (!token) {
        throw new Error("Access token not received");
      }

      /* ===== SAVE TOKEN ===== */

      setAccessToken(token);
      setSignupAccessToken(token);

      toast.success(t("accountCreatedVerifyEmail"));

      /* ===== SWITCH TO OTP MODE ===== */

      setShowOtpField(true);
    } catch (error) {
      toast.error(getAuthErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  };

  /* ================= VERIFY EMAIL ================= */

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();

    const token = accessToken || getSignupAccessToken();

    if (!otp) {
      toast.error(t("pleaseEnterOtp"));
      return;
    }

    if (!token) {
      toast.error(t("missingAccessToken"));
      return;
    }

    try {
      setIsVerifying(true);

      await verifySignupOtp(
        {
          otp: otp,
        },
        token,
      );

      toast.success(t("emailVerified"));

      clearSignupAccessToken();

      setTimeout(() => {
        router.push("/auth/login");
      }, 1200);
    } catch (error) {
      toast.error(getAuthErrorMessage(error, t("verificationFailed")));
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="w-full lg:mr-[79px]">
      <div className="space-y-1">
        <h1 className="text-headline-sm font-bold font-roboto text-primary">
          {showOtpField ? t("verifyEmail") : t("signUp")}
        </h1>

        <p className={MUTED_TEXT_CLASS}>
          {showOtpField ? t("verifyEmailDescription") : t("signupDescription")}
        </p>
      </div>

      {/* ================= OTP VIEW ================= */}

      {showOtpField ? (
        <form onSubmit={handleVerifyOtp} className="space-y-6 my-6">
          <Input
            id="otp"
            type="text"
            placeholder={t("enterOtp")}
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            required
          />

          <Button
            type="submit"
            disabled={isVerifying}
            className="w-full h-[50px] text-lg font-semibold bg-primary hover:bg-primary/90 text-white rounded-base"
          >
            {isVerifying ? t("verifying") : t("verifyEmail")}
          </Button>
        </form>
      ) : (
        /* ================= SIGNUP VIEW ================= */

        <form
          onSubmit={form.handleSubmit(handleSubmit)}
          className="space-y-4 my-6"
          noValidate
        >
          <div>
            <label htmlFor="name" className="sr-only">{t("name")}</label>
            <Input
              id="name"
              placeholder={t("name")}
              autoComplete="name"
              required
              aria-invalid={Boolean(form.formState.errors.name)}
              aria-describedby={form.formState.errors.name ? "name-error" : undefined}
              {...form.register("name")}
            />
            {form.formState.errors.name ? (
              <p id="name-error" className="mt-1 text-sm text-red-600" role="alert">
                {form.formState.errors.name.message}
              </p>
            ) : null}
          </div>

          {/* Email */}
          <Input
            id="email"
            type="email"
            placeholder={t("email")}
            required
            {...form.register("email")}
          />

          {/* Phone */}
          <Input
            id="phone"
            placeholder={t("phone")}
            {...form.register("phone")}
          />

          {/* Password */}
          <PasswordInput
            id="password"
            placeholder={t("password")}
            required
            {...form.register("password")}
          />

          {/* Confirm Password */}
          <PasswordInput
            id="confirmPassword"
            placeholder={t("confirmPassword")}
            required
            {...form.register("confirmPassword")}
          />

          {/* Terms */}
          <div className="flex items-center gap-2 py-[9.5px]">
            <Checkbox
              checked={form.watch("acceptTerms")}
              className="border-gray-400 border-2 rounded-none"
              onCheckedChange={(checked) =>
                form.setValue("acceptTerms", checked === true, {
                  shouldValidate: true,
                })
              }
            />
            <label className="text-sm text-gray-500">
              {t("acceptTermsPrefix")}{" "}
              <Link href="#" className="hover:underline">
                {t("terms")}
              </Link>
              {` ${t("and")} `}
              <Link href="#" className="hover:underline">
                {t("privacyPolicy")}
              </Link>
            </label>
          </div>

          {/* Signup */}
          <Button
            type="submit"
            disabled={isLoading || domainLoading}
            className="w-full h-[50px] text-lg font-semibold bg-primary hover:bg-primary/90 text-white rounded-base"
          >
            {isLoading ? t("signingUp") : t("signUp")}
          </Button>
        </form>
      )}

      {/* Social Buttons */}
      {!showOtpField && (
        <div className="space-y-9 flex flex-col items-center">
          <Link
            href="/auth/login"
            className="w-[345px] flex items-center justify-center h-[54px] font-medium bg-blue rounded-[10px] hover:bg-blue/90 text-white shadow-lg"
          >
            <FaFacebook className="w-[23px] h-[23px] mr-[15px]" />
            <span className={`${roboto.className} font-medium text-xl`}>
              {t("signInWithFacebook")}
            </span>
          </Link>

          <Link
            href="/auth/login"
            className="w-[345px] flex items-center justify-center h-[54px] font-medium bg-transparent rounded-[10px] hover:bg-gray-100 shadow-sm border border-gray-200"
          >
            <FcGoogle className="w-[24px] h-[24px] mr-[15px]" />
            <p
              className={`${roboto.className} font-medium text-xl text-gray-500`}
            >
              {t("signInWithGoogle")}
            </p>
          </Link>
        </div>
      )}

      {/* Login Link */}
      {!showOtpField && (
        <p className="text-center text-sm text-muted-foreground mt-2">
          {t("alreadyHaveAccount")}{" "}
          <Link href="/auth/login" className="text-blue hover:underline">
            {t("loginNow")}
          </Link>
        </p>
      )}
    </div>
  );
}
