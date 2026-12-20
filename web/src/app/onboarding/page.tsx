import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/server/session";
import { HouseholdForm } from "./household-form";

export const metadata: Metadata = { title: "Set up your household" };

async function Greeting() {
  const session = await requireUser();
  return <p className="text-sm text-muted-foreground">Signed in as {session.user.email}</p>;
}

export default function OnboardingPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6 rounded-xl border bg-card p-8 shadow-sm">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">Create your household</h1>
          <Suspense fallback={<p className="text-sm text-muted-foreground">&nbsp;</p>}>
            <Greeting />
          </Suspense>
        </div>
        <HouseholdForm />
      </div>
    </main>
  );
}
