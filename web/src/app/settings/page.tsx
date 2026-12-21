import type { Metadata } from "next";
import { Suspense } from "react";
import { AppHeader } from "@/components/app/app-header";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/db/client";
import { requireHousehold, requireUser } from "@/server/session";
import { listTags } from "@/server/transactions";
import { AccountActions } from "./account-actions";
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
