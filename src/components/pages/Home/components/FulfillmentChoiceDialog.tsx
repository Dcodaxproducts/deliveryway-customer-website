"use client";

import { ShoppingBag, Truck } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CheckoutTypePreference } from "@/lib/checkout-type-preference";

type FulfillmentChoiceDialogProps = {
  open: boolean;
  availableModes: CheckoutTypePreference[];
  busy?: boolean;
  onSelect: (mode: CheckoutTypePreference) => void | Promise<void>;
};

export function FulfillmentChoiceDialog({
  open,
  availableModes,
  busy = false,
  onSelect,
}: FulfillmentChoiceDialogProps) {
  const t = useTranslations("home.fulfillmentChoice");

  return (
    <Dialog open={open}>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        className="max-w-[calc(100%-2rem)] rounded-[28px] border-0 p-0 shadow-[0_28px_90px_rgba(15,23,42,0.28)] sm:max-w-xl"
      >
        <div className="rounded-[28px] bg-white p-5 sm:p-7">
          <DialogHeader className="text-left">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">{t("eyebrow")}</p>
            <DialogTitle className="mt-2 text-2xl font-black leading-tight text-gray-950 sm:text-3xl">{t("title")}</DialogTitle>
            <DialogDescription className="mt-2 text-sm leading-6 text-gray-600">{t("description")}</DialogDescription>
          </DialogHeader>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {availableModes.map((mode) => {
              const Icon = mode === "delivery" ? Truck : ShoppingBag;
              return (
                <button
                  key={mode}
                  type="button"
                  disabled={busy}
                  aria-label={t(mode)}
                  autoFocus={mode === availableModes[0]}
                  onClick={() => void onSelect(mode)}
                  className="group flex min-h-32 flex-col items-start justify-between rounded-[22px] border border-gray-200 bg-white p-5 text-left transition hover:-translate-y-0.5 hover:border-primary hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60 motion-reduce:transform-none"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-white">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="mt-5">
                    <span className="block text-base font-bold text-gray-950">{t(mode)}</span>
                    <span className="mt-1 block text-xs leading-5 text-gray-500">{t(`${mode}Description`)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
