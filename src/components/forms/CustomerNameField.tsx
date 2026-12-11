import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";

type Props = Omit<ComponentProps<typeof Input>, "aria-describedby" | "aria-invalid"> & {
  label: string;
  error?: string;
};

export function CustomerNameField({ id = "name", label, error, ...props }: Props) {
  const errorId = id + "-error";
  return (
    <div>
      <label htmlFor={id} className="sr-only">{label}</label>
      <Input
        {...props}
        id={id}
        autoComplete="name"
        maxLength={100}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
      />
      {error ? (
        <p id={errorId} className="mt-1 text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
