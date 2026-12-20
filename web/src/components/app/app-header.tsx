import { Wallet } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/db/client";
import { getHouseholdName } from "@/server/households";
import { requireHousehold } from "@/server/session";
import { BottomTabBar, TopNavLinks } from "./nav-links";

async function HouseholdName() {
  const ctx = await requireHousehold();
  return <span className="truncate text-muted-foreground">{await getHouseholdName(db, ctx)}</span>;
}

export function AppHeader() {
  return (
    <>
      <header className="glass-bar sticky top-0 z-30 border-b pt-[env(safe-area-inset-top)]">
        <nav aria-label="Top" className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 text-sm">
          <Link href="/dashboard" className="flex items-center gap-2 font-semibold">
            <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Wallet className="size-4" aria-hidden="true" />
            </span>
            Our Budget
          </Link>
          <Suspense fallback={null}>
            <HouseholdName />
          </Suspense>
          <TopNavLinks />
        </nav>
      </header>
      <BottomTabBar />
    </>
  );
}
