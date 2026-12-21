import { Plus } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db/client";
import { cn } from "@/lib/utils";
import { getHouseholdName } from "@/server/households";
import { requireHousehold } from "@/server/session";
import { BottomTabBar, BottomTabBarFallback, TopNavLinks, TopNavLinksFallback } from "./nav-links";

async function HouseholdName() {
  const ctx = await requireHousehold();
  return <span className="truncate text-sm text-muted-foreground sm:hidden">{await getHouseholdName(db, ctx)}</span>;
}

export function AppHeader() {
  return (
    <>
      <header className="glass-bar sticky top-0 z-30 border-b pt-[env(safe-area-inset-top)]">
        <nav aria-label="Top" className="mx-auto flex min-h-16 max-w-[1240px] items-center gap-x-8 gap-y-2 px-4 sm:px-8">
          <Link href="/dashboard" className="text-lg font-bold tracking-tight">
            Our Budget
          </Link>
          <Suspense fallback={null}>
            <HouseholdName />
          </Suspense>
          <Suspense fallback={<TopNavLinksFallback />}>
            <TopNavLinks />
          </Suspense>
          <Link href="/add" className={cn(buttonVariants(), "hidden sm:inline-flex")}>
            <Plus className="size-[18px]" aria-hidden="true" />
            Add entry
          </Link>
        </nav>
      </header>
      <Suspense fallback={<BottomTabBarFallback />}>
        <BottomTabBar />
      </Suspense>
    </>
  );
}
