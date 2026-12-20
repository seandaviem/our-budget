"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function SignInButtons() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const google = () =>
    startTransition(async () => {
      setError(null);
      const { error } = await authClient.signIn.social({ provider: "google", callbackURL: "/dashboard" });
      if (error) setError(error.message ?? "Google sign-in failed.");
    });

  const passkey = () =>
    startTransition(async () => {
      setError(null);
      const result = await authClient.signIn.passkey();
      if (result?.error) {
        setError(result.error.message ?? "Passkey sign-in failed.");
        return;
      }
      router.push("/dashboard");
    });

  return (
    <div className="space-y-3">
      <Button className="w-full" size="lg" onClick={google} disabled={pending}>
        Continue with Google
      </Button>
      <Button className="w-full" size="lg" variant="outline" onClick={passkey} disabled={pending}>
        Sign in with a passkey
      </Button>
      {error ? (
        <p className="text-center text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
