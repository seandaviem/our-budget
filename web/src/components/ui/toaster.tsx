"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner } from "sonner";

export function Toaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      // Bottom, above the phone tab bar: in thumb reach for Undo, and clear of the form's top controls.
      position="bottom-center"
      offset={{ bottom: "1.5rem" }}
      mobileOffset={{ bottom: "calc(env(safe-area-inset-bottom) + 5rem)" }}
      toastOptions={{ classNames: { toast: "glass-panel !rounded-xl" } }}
    />
  );
}
