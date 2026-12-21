"use client";

import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A panel that slides up from the bottom on phones and in from the right on wider
 * screens. Built on Radix Dialog, so focus is trapped and Escape closes it.
 */
export const Sheet = Dialog.Root;
export const SheetTrigger = Dialog.Trigger;
export const SheetClose = Dialog.Close;

export function SheetContent({
  title,
  description,
  children,
  className,
  ...props
}: ComponentProps<typeof Dialog.Content> & { title: string; description?: ReactNode }) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px] overlay-motion" />
      <Dialog.Content
        className={cn(
          "glass-panel fixed z-50 flex flex-col gap-4 overflow-y-auto p-5 shadow-2xl outline-none",
          "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-2xl pb-[max(1.25rem,env(safe-area-inset-bottom))]",
          "sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[26rem] sm:rounded-none sm:rounded-l-2xl",
          "sheet-motion",
          className,
        )}
        {...(description ? {} : { "aria-describedby": undefined })}
        {...props}
      >
        <div className="mx-auto h-1.5 w-10 shrink-0 rounded-full bg-muted-foreground/30 sm:hidden" aria-hidden="true" />
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
            {description ? <Dialog.Description className="text-sm text-muted-foreground">{description}</Dialog.Description> : null}
          </div>
          <Dialog.Close className="-m-2 grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-muted" aria-label="Close">
            <X className="size-5" aria-hidden="true" />
          </Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  );
}
