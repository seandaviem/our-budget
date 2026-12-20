"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function AccountActions() {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const addPasskey = () =>
    startTransition(async () => {
      setMessage(null);
      const result = await authClient.passkey.addPasskey({ name: navigator.platform || "This device" });
      setMessage(result?.error ? (result.error.message ?? "Couldn't add a passkey.") : "Passkey added. You can use it to sign in next time.");
    });

  const signOut = () =>
    startTransition(async () => {
      await authClient.signOut();
      router.push("/sign-in");
    });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <Button onClick={addPasskey} disabled={pending}>
          Add a passkey (Face ID / Touch ID)
        </Button>
        <Button variant="outline" onClick={signOut} disabled={pending}>
          Sign out
        </Button>
      </div>
      {message ? (
        <p className="text-sm" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}
