"use client";

import { LayoutDashboard, ListOrdered, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const links = [
  { href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { href: "/activity", label: "Activity", Icon: ListOrdered },
  { href: "/settings", label: "Settings", Icon: Settings },
] as const;

function useActive() {
  const pathname = usePathname();
  return (href: string) => pathname === href || pathname.startsWith(`${href}/`);
}

/** Links in the top bar on wider screens. */
export function TopNavLinks() {
  const isActive = useActive();
  return (
    <div className="ml-auto hidden gap-1 sm:flex">
      {links.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={isActive(href) ? "page" : undefined}
          className="rounded-full px-3 py-1.5 text-muted-foreground hover:text-foreground aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary"
        >
          {label}
        </Link>
      ))}
    </div>
  );
}

/** Tab bar along the bottom on phones, clear of the home indicator. */
export function BottomTabBar() {
  const isActive = useActive();
  return (
    <nav aria-label="Main" className="glass-bar fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] sm:hidden">
      <ul className="mx-auto grid max-w-md grid-cols-3">
        {links.map(({ href, label, Icon }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={cn("flex h-16 flex-col items-center justify-center gap-1 text-xs text-muted-foreground aria-[current=page]:text-primary")}
            >
              <Icon className="size-5" aria-hidden="true" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
