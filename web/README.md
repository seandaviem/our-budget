# Our Budget (rebuild)

The new Our Budget app. It lives in `web/` next to the old app, which stays live
from the repository root until cutover.

**Stack:** Next.js 16 (App Router, Cache Components) on Vercel Hobby · Postgres on
Neon Free · Drizzle ORM · Better Auth (Google + passkeys, organizations as
households) · Tailwind CSS v4 with shadcn/ui conventions · Zod · Vitest + PGlite ·
Playwright · GitHub Actions. Everything runs on free tiers.

## How the code is organised

| Path | What lives there |
| --- | --- |
| `src/db/schema/` | Drizzle schema: `auth.ts` (Better Auth tables) and `app.ts` (budget tables) |
| `drizzle/` | Generated SQL migrations. Never edit by hand; run `npm run db:generate` |
| `src/lib/` | Pure helpers: money in cents, calendar dates and recurrence, env, auth config |
| `src/lib/validation/` | Zod schemas for every form and server action |
| `src/server/` | Data access. Every function takes a `HouseholdContext` and scopes its queries to it |
| `src/app/` | Routes, pages and server actions |
| `e2e/` | Playwright tests |

## UI conventions

- Shared controls live in `src/components/ui/`: `MoneyInput` (formats as you type, submits text the
  server parses to cents), `DatePicker` (Today / Yesterday chips plus a calendar, submits `YYYY-MM-DD`),
  `Sheet` (bottom sheet on phones, side panel on desktop) and the `Toaster`.
- Liquid Glass is plain CSS: `glass-bar` for the header and tab bar, `glass-panel` for sheets, popovers
  and toasts. Keep lists, forms and charts on solid cards so they stay readable.
- Themes come from `next-themes` (class on `<html>`); use the tokens in `globals.css`, never raw colours.
- Deleting an entry returns a signed, two-minute undo token (`src/lib/undo-token.ts`); Undo restores it
  with the same id, tags and reimbursements.

## Rules the foundation enforces

- **Money is integer cents**, parsed from text without floating point (`src/lib/money.ts`),
  and Postgres rejects zero or negative amounts. The entry's type says which way it flows.
- **Dates are calendar dates** (`YYYY-MM-DD`, Postgres `date`), so entries never move a day across time zones.
- **Every row belongs to a household.** Server actions validate input with Zod, then call
  `requireHousehold()`, which checks the session *and* re-checks membership in the database.
  A household id is never read from a form or URL.
- **Postgres enforces household boundaries too.** References between household-owned rows are
  composite foreign keys on `(household_id, id)`, so an entry can't point at another household's
  category, card, tag, person or recurring rule even if app code forgets a check.
- **Archive, don't delete.** Categories and payment methods can't be deleted while entries use them.
- **Only invited emails can sign up** (`ALLOWED_EMAILS`).

## Local development

Needs Node 22 and a Postgres 16 (local install or Docker).

```bash
cd web
npm install
cp .env.example .env.local      # fill in DATABASE_URL and BETTER_AUTH_SECRET at least
npm run db:migrate              # creates the tables
npm run dev
```

Without Google credentials you can still run every test; sign-in in the browser needs a
Google OAuth client whose redirect URI is `<BETTER_AUTH_URL>/api/auth/callback/google`.

## Tests

```bash
npm test            # unit + database tests (PGlite: real Postgres in-process, no setup)
npm run build && npm run test:e2e   # Playwright against the production build; needs DATABASE_URL
```

The database tests run the real migrations, so they also prove the constraints hold.
End-to-end tests sign in through a test-only Better Auth instance (`e2e/test-auth.ts`)
that is never imported by the app.

## Schema changes

1. Edit `src/db/schema/*.ts`.
2. `npm run db:generate -- --name <what-changed>` and commit the new file in `drizzle/`.
3. `npm run db:migrate` against your database.

CI fails if the schema and the migrations disagree.

## Deploying a preview (Vercel Hobby + Neon Free)

1. **Database:** a Neon database for the preview, separate from the live app's. Run
   `DATABASE_URL=<neon url> npm run db:migrate` once.
2. **Vercel:** a new project from this repository with **Root Directory `web`**.
   Environment variables: everything in `.env.example`. Set `BETTER_AUTH_URL` to the
   project's stable branch URL, not a per-deployment URL, and add the same URL's
   `/api/auth/callback/google` to the Google OAuth client.
3. Keep the old Vercel project as it is: it builds the old app from the repository root.

A new Vercel project only builds branches that receive a push after it was created, so the
first preview of an existing branch appears on its next push.
