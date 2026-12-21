"use client";

import { LayoutDashboard, ListOrdered, Plus, Repeat, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const links = [
  { href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { href: "/activity", label: "Activity", Icon: ListOrdered },
  { href: "/recurring", label: "Recurring", Icon: Repeat },
  { href: "/settings", label: "Settings", Icon: Settings },
] as const;

function useActive() {
  const pathname = usePathname();
  return (href: string) => pathname === href || pathname.startsWith(`${href}/`);
}

type IsActive = (href: string) => boolean;
const none: IsActive = () => false;

/** Pill links in the top bar on wider screens; the current page is the dark pill. */
export function TopNavLinks() {
  return <TopLinks isActive={useActive()} />;
}

/** The same links before the current page is known (pages with ids in their address). */
export function TopNavLinksFallback() {
  return <TopLinks isActive={none} />;
}

function TopLinks({ isActive }: { isActive: IsActive }) {
  return (
    <div className="hidden flex-1 flex-wrap gap-1 sm:flex">
      {links.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={isActive(href) ? "page" : undefined}
          className="rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground aria-[current=page]:bg-foreground aria-[current=page]:text-background"
        >
          {label}
        </Link>
      ))}
    </div>
  );
}

/** Tab bar along the bottom on phones, with Add entry in the middle. */
export function BottomTabBar() {
  return <BottomTabs isActive={useActive()} />;
}

export function BottomTabBarFallback() {
  return <BottomTabs isActive={none} />;
}

function BottomTabs({ isActive }: { isActive: IsActive }) {
  const tab = (href: string, label: string, Icon: (typeof links)[number]["Icon"]) => (
    <li key={href}>
      <Link
        href={href}
        aria-current={isActive(href) ? "page" : undefined}
        className="flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground aria-[current=page]:text-primary-strong"
      >
        <Icon className="size-[22px]" aria-hidden="true" />
        {label}
      </Link>
    </li>
  );
  return (
    <nav aria-label="Main" className="glass-bar fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] sm:hidden">
      <ul className="mx-auto grid max-w-md grid-cols-5 items-center">
        {tab(links[0].href, links[0].label, links[0].Icon)}
        {tab(links[1].href, links[1].label, links[1].Icon)}
        <li className="grid place-items-center">
          <Link
            href="/add"
            aria-label="Add entry"
            aria-current={isActive("/add") ? "page" : undefined}
            className={cn("btn-glossy grid size-12 place-items-center rounded-full")}
          >
            <Plus className="size-6" aria-hidden="true" />
          </Link>
        </li>
        {tab(links[2].href, links[2].label, links[2].Icon)}
        {tab(links[3].href, links[3].label, links[3].Icon)}
      </ul>
    </nav>
  );
}
