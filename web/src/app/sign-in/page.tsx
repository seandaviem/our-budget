import type { Metadata } from "next";
import { SignInButtons } from "./sign-in-buttons";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6 rounded-xl border bg-card p-8 shadow-sm">
        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Our Budget</h1>
          <p className="text-sm text-muted-foreground">Sign in to your household</p>
        </div>
        <SignInButtons />
        <p className="text-center text-xs text-muted-foreground">
          Passkeys work once you&apos;ve added one in Settings after your first Google sign-in.
        </p>
      </div>
    </main>
  );
}
