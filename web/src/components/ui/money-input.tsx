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
  value: controlled,
  onValueChange,
  className,
  size = "default",
  onBlur,
  ...props
}: Omit<ComponentProps<"input">, "defaultValue" | "value" | "onChange" | "type" | "size"> & {
  defaultValue?: string;
  /** Pass with onValueChange to control the field from outside (autofill sets it). */
  value?: string;
  onValueChange?: (formatted: string) => void;
  /** "hero" is the big centred amount at the top of the add form. */
  size?: "default" | "hero";
}) {
  const [own, setOwn] = useState(() => formatAmountTyping(defaultValue));
  const value = controlled ?? own;
  const setValue = (next: string) => {
    if (controlled === undefined) setOwn(next);
    onValueChange?.(next);
  };
  const hero = size === "hero";
  return (
    <div
      className={cn(
        hero
          ? "flex w-full items-baseline justify-center gap-0.5"
          : "flex h-12 w-full items-center rounded-xl border border-input bg-card px-4 focus-within:ring-2 focus-within:ring-ring has-aria-invalid:border-destructive",
        className,
      )}
    >
      <span className={cn("text-muted-foreground", hero ? "text-3xl font-semibold" : "text-[15px]")} aria-hidden="true">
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
        style={hero ? { width: `${heroWidth(value || "0.00")}ch` } : undefined}
        className={cn(
          "min-w-0 bg-transparent tabular-nums outline-none placeholder:text-muted-foreground/60",
          hero
            ? "max-w-full rounded-lg text-center text-[52px] font-bold leading-tight tracking-tight focus-visible:ring-2 focus-visible:ring-ring aria-invalid:text-destructive"
            : "h-full w-full pl-1 text-[15px]",
        )}
      />
    </div>
  );
}

/** Width in `ch` for the hero amount: digits are about 1ch in Inter bold, "." and "," about half. */
function heroWidth(text: string): number {
  let width = 0.3;
  for (const char of text) width += char === "." || char === "," ? 0.45 : 1;
  return Math.max(3, width);
}
