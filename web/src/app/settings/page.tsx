import type { Metadata } from "next";
import { Suspense } from "react";
import { AppHeader } from "@/components/app/app-header";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/db/client";
import { type CatalogKind, listCatalogForSettings } from "@/server/catalog";
import { requireHousehold, requireUser } from "@/server/session";
import { listTags } from "@/server/transactions";
import { AccountActions } from "./account-actions";
import { CatalogSettings } from "./catalog-settings";
import { InstallApp } from "./install-app";
import { TagSettings } from "./tag-settings";

export const metadata: Metadata = { title: "Settings" };

async function Account() {
  await requireHousehold();
  const session = await requireUser();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Account</CardTitle>
        <p className="text-sm text-muted-foreground">Signed in as {session.user.email}</p>
      </CardHeader>
      <CardContent>
        <AccountActions />
      </CardContent>
    </Card>
  );
}

async function Catalog({ kind }: { kind: CatalogKind }) {
  const ctx = await requireHousehold();
  const rows = await listCatalogForSettings(db, ctx, kind);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{kind === "category" ? "Categories" : "Cards"}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {kind === "category"
            ? "The order here is the order you pick from when adding an entry."
            : "The cards and accounts you pay with, in the order you pick from."}
        </p>
      </CardHeader>
      <CardContent>
        <CatalogSettings kind={kind} rows={rows} />
      </CardContent>
    </Card>
  );
}

async function Tags() {
  const ctx = await requireHousehold();
  const tags = await listTags(db, ctx);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tags</CardTitle>
        <p className="text-sm text-muted-foreground">
          Entries with a tag you leave out don&apos;t count toward spending, unless you tick &ldquo;Include big purchases&rdquo; on the dashboard.
        </p>
      </CardHeader>
      <CardContent>
        <TagSettings tags={tags} />
      </CardContent>
    </Card>
  );
}

export default function SettingsPage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 p-4 sm:p-6">
        <h1 className="text-xl font-semibold">Settings</h1>
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <p className="text-sm text-muted-foreground">Light, dark, or match this device.</p>
          </CardHeader>
          <CardContent>
            <ThemeToggle />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Install on your phone</CardTitle>
            <p className="text-sm text-muted-foreground">Open it from your home screen like any other app, full screen.</p>
          </CardHeader>
          <CardContent>
            <InstallApp />
          </CardContent>
        </Card>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
          <Catalog kind="category" />
        </Suspense>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
          <Catalog kind="card" />
        </Suspense>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
          <Tags />
        </Suspense>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
          <Account />
        </Suspense>
      </main>
    </>
  );
}
