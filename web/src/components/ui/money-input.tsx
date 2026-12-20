"use client";

import { useState, type ComponentProps } from "react";
import { finishAmount, formatAmountTyping } from "@/lib/amount-input";
import { cn } from "@/lib/utils";

/**
 * Amount field that groups thousands as you type ("1,234.56") and tidies to two
 * decimals on blur. It submits the formatted text; the server parses it to cents.
 */
export function MoneyInput({
  defaultValue = "",
  className,
  size = "default",
  onBlur,
  ...props
}: Omit<ComponentProps<"input">, "defaultValue" | "value" | "onChange" | "type" | "size"> & {
  defaultValue?: string;
  size?: "default" | "lg";
}) {
  const [value, setValue] = useState(() => formatAmountTyping(defaultValue));
  return (
    <div
      className={cn(
        "flex w-full items-center rounded-md border border-input bg-card px-3 focus-within:ring-2 focus-within:ring-ring has-aria-invalid:border-destructive",
        size === "lg" ? "h-14" : "h-10",
        className,
      )}
    >
      <span className={cn("text-muted-foreground", size === "lg" ? "text-2xl" : "text-sm")} aria-hidden="true">
        $
      </span>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        {...props}
        value={value}
        onChange={(e) => setValue(formatAmountTyping(e.target.value))}
        onBlur={(e) => {
          setValue(finishAmount(value));
          onBlur?.(e);
        }}
        className={cn(
          "h-full w-full min-w-0 bg-transparent pl-1 tabular-nums outline-none placeholder:text-muted-foreground",
          size === "lg" ? "text-2xl font-semibold" : "text-sm",
        )}
      />
    </div>
  );
}
