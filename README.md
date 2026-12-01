# ViVuCoach

ViVuCoach is a full-stack intercity coach booking platform built with Next.js, React, Supabase, and TypeScript. It supports public trip search, seat selection, account booking history, operator cash-payment confirmation, and administrator dashboards.

## Payment flow

ViVuCoach currently supports one payment method only:

1. The user searches for a trip and selects seats.
2. The user submits passenger details and creates a pending booking.
3. The ticket is displayed as **Unpaid** in **My Tickets**.
4. The user pays the operator directly in cash.
5. The operator confirms or rejects the booking.
6. Confirmation changes the ticket to **Valid**; rejection changes it to **Cancelled - unpaid**.
7. Clicking an unpaid ticket shows a reminder to pay the operator in cash.

SePay, VietQR, MoMo, payment webhooks, and online QR payment flows are not part of this project.

## Technology

- Next.js 16 App Router
- React 19
- TypeScript
- Tailwind CSS 4
- Supabase Auth and PostgreSQL
- pnpm
- Supabase Row Level Security and RPC functions

## Supabase SQL files

The database setup is kept to three ordered migrations and one separate demo-data seed:

| File | Purpose |
| --- | --- |
| `supabase/migrations/202611200001_core_schema.sql` | Core tables, RLS policies, cash-only payments, and booking and trip-seat indexes |
| `supabase/migrations/202611200002_auth_partner.sql` | User profile trigger, partner applications, and optional demo accounts |
| `supabase/migrations/202611200003_cash_booking.sql` | Booking, operator, and admin dashboard RPCs, including per-operator upcoming trip counts |
| `supabase/seed.sql` | Optional demo operators, routes, trips, and related records |

## Getting started

Requirements:

- Node.js 20 or newer
- pnpm 10 or newer
- A Supabase project

Install dependencies:

```bash
pnpm install
```

Create the local environment file:

```bash
cp .env.example .env.local
```

Set:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

Run the three database migrations in numeric order in the Supabase SQL Editor:

1. `supabase/migrations/202611200001_core_schema.sql`
2. `supabase/migrations/202611200002_auth_partner.sql`
3. `supabase/migrations/202611200003_cash_booking.sql`

For a demo environment only, load sample data after the migrations:

```sql
-- Execute the complete contents of supabase/seed.sql in the Supabase SQL Editor.
```

Start the application:

```bash
pnpm dev
```

Open `http://localhost:3000`.

## Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@vivucoach.vn` | `ViVuCoach@2026` |
| Operator | `shop@vivucoach.vn` | `ViVuCoach@2026` |
| User | `user@vivucoach.vn` | `ViVuCoach@2026` |

Change or remove demo accounts before any public deployment.

## Main routes

| Route | Purpose |
| --- | --- |
| `/` | Landing page |
| `/search` | Search available trips |
| `/trips/[tripId]/seats` | Select seats and pickup/drop-off stops |
| `/checkout` | Enter passenger details and choose cash payment |
| `/me/bookings` | View and refresh personal tickets |
| `/bookings/[code]` | Open a valid electronic ticket |
| `/operator/seat-manifest` | Confirm or reject pending cash bookings |
| `/operator/trips` | Review operator trips |
| `/admin/dashboard` | View all-time platform metrics from the shared Supabase database |
| `/admin/reconciliation` | Review reconciliation data |

## Validation

```bash
pnpm lint
pnpm build
```

## Security notes

- Never add `SUPABASE_SERVICE_ROLE_KEY` to browser or `NEXT_PUBLIC_` variables.
- Operator confirmation and rejection RPC functions verify the authenticated user's `OPERATOR` role and assigned operator.
- Row Level Security policies restrict ticket access to the account owner or matching customer email.


## Project tree

```
project-vivu-test
├─ .tsupgrader
│  └─ runtime-validation
│     ├─ eval-plan.json
│     ├─ playwright-scripts
│     ├─ recording-requests
│     │  ├─ artifacts
│     │  │  └─ c8450b391b2d4649930f09a39286263b
│     │  │     ├─ capture.json
│     │  │     ├─ driver.cjs
│     │  │     └─ electron-node-preload.cjs
│     │  ├─ c8450b391b2d4649930f09a39286263b.json
│     │  └─ reservations
│     │     └─ public-homepage-smoke.lock
│     ├─ standalone-result.json
│     └─ tests
│        └─ admin-dashboard-prerender.test.cjs
├─ AGENTS.md
├─ Document for ViVuCoach.md
├─ eslint.config.mjs
├─ next.config.ts
├─ package.json
├─ pnpm-lock.yaml
├─ pnpm-workspace.yaml
├─ README.md
├─ src
│  ├─ app
│  │  ├─ (customer)
│  │  │  ├─ bookings
│  │  │  │  ├─ lookup
│  │  │  │  │  └─ page.tsx
│  │  │  │  └─ [code]
│  │  │  │     └─ page.tsx
│  │  │  ├─ checkout
│  │  │  │  └─ page.tsx
│  │  │  ├─ layout.tsx
│  │  │  ├─ login
│  │  │  │  └─ page.tsx
│  │  │  ├─ me
│  │  │  │  └─ bookings
│  │  │  │     └─ page.tsx
│  │  │  ├─ page.tsx
│  │  │  ├─ partner
│  │  │  │  └─ register
│  │  │  │     └─ page.tsx
│  │  │  ├─ search
│  │  │  │  └─ page.tsx
│  │  │  └─ trips
│  │  │     └─ [tripId]
│  │  │        └─ seats
│  │  │           └─ page.tsx
│  │  ├─ 403
│  │  │  └─ page.tsx
│  │  ├─ admin
│  │  │  ├─ dashboard
│  │  │  │  └─ page.tsx
│  │  │  ├─ layout.tsx
│  │  │  └─ reconciliation
│  │  │     └─ page.tsx
│  │  ├─ api
│  │  │  ├─ auth
│  │  │  │  └─ callback
│  │  │  │     └─ route.ts
│  │  │  ├─ bookings
│  │  │  │  └─ create
│  │  │  │     └─ route.ts
│  │  │  └─ operator
│  │  │     ├─ bookings
│  │  │     │  ├─ confirm
│  │  │     │  │  └─ route.ts
│  │  │     │  └─ reject
│  │  │     │     └─ route.ts
│  │  │     ├─ manifest
│  │  │     │  └─ route.ts
│  │  │     └─ trips
│  │  │        ├─ create
│  │  │        │  └─ route.ts
│  │  │        └─ status
│  │  │           └─ route.ts
│  │  ├─ globals.css
│  │  ├─ layout.tsx
│  │  └─ operator
│  │     ├─ layout.tsx
│  │     ├─ seat-manifest
│  │     │  └─ page.tsx
│  │     └─ trips
│  │        ├─ loading.tsx
│  │        └─ page.tsx
│  ├─ components
│  │  ├─ checkout
│  │  │  └─ CheckoutPaymentClient.tsx
│  │  ├─ home
│  │  │  ├─ HeroSearchSection.tsx
│  │  │  ├─ PopularRoutesSection.tsx
│  │  │  ├─ TestimonialsAndCta.tsx
│  │  │  ├─ ValuePropsSection.tsx
│  │  │  └─ VerifiedOperatorsSection.tsx
│  │  ├─ layout
│  │  │  ├─ BookingStepHeader.tsx
│  │  │  ├─ BookingStepProgress.tsx
│  │  │  ├─ CustomerFooter.tsx
│  │  │  ├─ CustomerHeader.tsx
│  │  │  └─ PortalShell.tsx
│  │  ├─ my-bookings
│  │  │  └─ MyBookingsClient.tsx
│  │  ├─ operator
│  │  │  ├─ OperatorTripsClient.tsx
│  │  │  └─ SeatManifestClient.tsx
│  │  ├─ partner
│  │  │  └─ PartnerRegistrationClient.tsx
│  │  ├─ search
│  │  │  └─ SearchScheduleClient.tsx
│  │  ├─ seats
│  │  │  └─ SeatSelectionClient.tsx
│  │  └─ ticket
│  │     ├─ ElectronicTicketClient.tsx
│  │     └─ TicketLookupClient.tsx
│  ├─ lib
│  │  └─ supabase
│  │     ├─ admin.ts
│  │     ├─ client.ts
│  │     ├─ config.ts
│  │     └─ server.ts
│  ├─ proxy.ts
│  ├─ services
│  │  ├─ admin.service.ts
│  │  ├─ booking.service.ts
│  │  ├─ home.service.ts
│  │  └─ operator.service.ts
│  └─ types
│     ├─ booking.ts
│     ├─ home.ts
│     └─ portal.ts
├─ supabase
│  ├─ migrations
│  │  ├─ 202611200001_core_schema.sql
│  │  ├─ 202611200002_auth_partner.sql
│  │  └─ 202611200003_cash_booking.sql
│  └─ seed.sql
├─ TEAM_CONTRIBUTION_PLAN.md
└─ tsconfig.json

```