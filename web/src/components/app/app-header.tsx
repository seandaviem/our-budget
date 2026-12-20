import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/db/client";
import { getHouseholdName } from "@/server/households";
import { requireHousehold } from "@/server/session";

async function HouseholdName() {
  const ctx = await requireHousehold();
  return <span className="text-muted-foreground">{await getHouseholdName(db, ctx)}</span>;
}

export function AppHeader() {
  return (
    <header className="border-b bg-card/80 backdrop-blur">
      <nav className="mx-auto flex h-14 max-w-5xl items-center gap-6 px-4 text-sm">
        <Link href="/dashboard" className="font-semibold">
          Our Budget
        </Link>
        <Suspense fallback={null}>
          <HouseholdName />
        </Suspense>
        <div className="ml-auto flex gap-4">
          <Link href="/dashboard" className="hover:underline">
            Dashboard
          </Link>
          <Link href="/settings" className="hover:underline">
            Settings
          </Link>
        </div>
      </nav>
    </header>
  );
}
