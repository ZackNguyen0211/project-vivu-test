# ViVuCoach Technical Design Document

> **At a glance**
> - **Product:** multi-operator intercity coach booking platform.
> - **Stack:** Next.js, React, TypeScript, Tailwind CSS, Supabase PostgreSQL/Auth.
> - **Payment:** cash paid directly to the operator; no online payment gateway.
> - **Main user journeys:** customer booking, operator trip/booking management, admin overview.

## Contents

1. [Project scope](#1-project-scope)
2. [User roles](#2-user-roles)
3. [Booking lifecycle](#3-booking-lifecycle)
4. [User ticket behavior](#4-user-ticket-behavior)
5. [Database](#5-database)
6. [Main RPC functions](#6-main-rpc-functions)
7. [API routes](#7-api-routes)
8. [Application routes and entry points](#8-application-routes-and-entry-points)
9. [Project structure](#9-project-structure)
10. [Architecture and developer guide](#10-architecture-and-developer-guide)
11. [Database migrations and deployment notes](#11-database-migrations-and-deployment-notes)
12. [Security](#12-security)
13. [Local setup](#13-local-setup)

## 1. Project scope

ViVuCoach is a multi-operator intercity coach booking platform. It provides public trip search, seat-map selection, passenger booking, account ticket management, operator-side payment confirmation, and administrator dashboards.

> **Payment scope:** Cash payment directly to the coach operator. SePay, VietQR, MoMo, and online payment webhooks are not integrated.

## 2. User roles

| Role | Responsibilities |
| --- | --- |
| Guest/User | Search trips, select seats and stops, submit a booking, and view the ticket through an account. |
| Operator | Review pending passenger bookings, confirm cash receipt, reject unpaid bookings, and review trip manifests. |
| Administrator | Review system dashboards and reconciliation information. |

## 3. Booking lifecycle

```text
PENDING
  -> PAID when the operator confirms cash receipt
  -> CANCELLED_UNPAID when the operator rejects the booking

PENDING
  -> EXPIRED when the expiry function runs for a past `expired_at` value

PAID
  -> CHECKED_IN when passenger check-in is recorded
```

`expire_pending_bookings()` exists in the SQL migration, but no scheduler/invocation mechanism for it is configured in this repository. `CHECKED_IN` is recognized by booking/ticket queries and dashboard counts, but the current app has no check-in API or operator action.

### 3.1. Pending booking

When a user creates a booking:

- The booking status is `PENDING`.
- The payment provider is `CASH`.
- The payment status is `PENDING`.
- The ticket remains inactive and has no valid ticket QR token.
- Selected seats are protected by the database booking-seat unique constraint.

### 3.2. Operator confirmation

The operator confirms a pending booking after receiving cash. The server verifies:

- The caller is authenticated.
- The caller has the `OPERATOR` role.
- The caller belongs to the operator that owns the trip.
- The booking is still `PENDING`.

Confirmation changes the booking to `PAID`, creates a valid ticket token, and changes the cash payment record to `PAID`.

### 3.3. Operator rejection

If the operator rejects the booking:

- The booking changes to `CANCELLED_UNPAID`.
- The payment record changes to `CANCELLED`.
- The ticket token is cleared.
- The booking-seat records are removed so the seats can be sold again.

### 3.4. Trip status

Operators update a trip's persisted status through the operator dashboard. Allowed transitions are:

```text
SCHEDULED -> BOARDING -> ON_ROUTE -> COMPLETED
SCHEDULED -> CANCELLED
BOARDING  -> CANCELLED
```

`COMPLETED` and `CANCELLED` are terminal. Cancelling a trip changes the trip status only; it does not automatically cancel existing bookings or issue refunds, and pending cash confirmations are blocked. Customers with a booking can see that the trip was cancelled, and its electronic ticket QR is unavailable. Public search and seat selection only allow `SCHEDULED` and `BOARDING` trips.

### 3.5. Operator trip creation

The operator trip form uses the homepage location list for its origin and destination dropdowns, but only allows saving a pair that matches a route owned by the signed-in operator. It also requires an active operator-owned coach, departure and arrival date-times in Vietnam time, and a positive ticket price. The server verifies route and coach ownership, generates a trip code, and inserts the trip with status `SCHEDULED`.

## 4. User ticket behavior

In **My Tickets**:

- `PENDING` is labeled **Waiting for operator confirmation**.
- A pending ticket explains that the operator activates it after confirming cash payment.
- While pending tickets are open, the list refreshes periodically so operator decisions appear without a manual reload.
- `PAID` is labeled **Valid Ticket**.
- `CANCELLED_UNPAID` is labeled **Cancelled - unpaid**.
- Only valid tickets on non-cancelled trips can open the electronic ticket page.

## 5. Database

The application uses Supabase PostgreSQL.

### Core tables

| Table | Purpose |
| --- | --- |
| `operators` | Coach operators |
| `users` | Application profiles and RBAC roles |
| `locations` | Provinces and stations |
| `routes` | Operator routes |
| `route_stops` | Pickup and drop-off stops |
| `coaches` | Operator vehicles and seat layouts |
| `trips` | Scheduled trips |
| `bookings` | Passenger bookings |
| `booking_seats` | Seats assigned to bookings |
| `payments` | Cash payment records |
| `partner_applications` | Coach operator applications |
| `testimonials` | Customer testimonials |
| `admin_payouts` | Operator reconciliation records |

### Database setup files

- **`202611200001_core_schema.sql`** — core tables, RLS policies, cash-only payment constraint, and booking/dashboard/trip-seat indexes.
- **`202611200002_auth_partner.sql`** — user profile trigger, partner applications, and optional demo accounts.
- **`202611200003_cash_booking.sql`** — booking and seat-locking functions, cash confirmation/rejection, operator/admin dashboard RPCs, and trip-status updates.
- **`supabase/seed.sql`** — optional demo operators, routes, bookings and related records, including 406 generated FUTA trips from December 3 through December 31, 2026.

Run the three migration files in numeric order. The seed is separate and optional.

## 6. Main RPC functions

| Function | Purpose |
| --- | --- |
| `expire_pending_bookings` | Mark pending bookings expired after `expired_at`; the caller/scheduler is external to this repository. |
| `is_seat_occupied` | Check whether a seat is held or occupied for a trip. |
| `create_pending_booking` | Create an unpaid booking and reserve seats. |
| `confirm_cash_booking` | Operator confirms receipt of cash. |
| `reject_cash_booking` | Operator rejects an unpaid booking. |
| `get_operator_booking_confirmations` | Return bookings only for the authenticated operator, with an optional trip filter. |
| `get_operator_dashboard_stats` | Return today's operator-scoped trip, seat, check-in, and cash revenue totals. |
| `update_operator_trip_status` | Update a trip status only when the authenticated operator owns the trip and the transition is allowed. |
| `get_admin_dashboard_metrics` | Return all-time operator counts, confirmed ticket/GMV totals, and confirmation rates across all operators only to an authenticated administrator. |
| `get_admin_dashboard_upcoming_trips` | Return each operator's count of non-cancelled trips whose departure time has not passed; administrator-only. |
| `submit_partner_application` | Submit a partner application. |
| `handle_new_user` | Create a `USER` profile after signup. |

## 7. API routes

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/bookings/create` | `POST` | Create a pending cash booking. |
| `/api/operator/bookings/confirm` | `POST` | Confirm a pending booking. |
| `/api/operator/bookings/reject` | `POST` | Reject a pending booking. |
| `/api/operator/manifest` | `GET` | Return the authenticated operator's bookings; accepts an optional `tripId` filter. |
| `/api/operator/trips/create` | `POST` | Create a scheduled trip after verifying operator ownership of its route and active coach. |
| `/api/operator/trips/status` | `POST` | Update a trip's status through an operator-scoped RPC. |
| `/api/auth/callback` | `GET` | Complete Supabase OAuth callback. |

## 8. Application routes and entry points

### Customer pages

- **`/`** — `src/app/(customer)/page.tsx`; homepage services and components in `src/components/home/`.
- **`/search`** — `src/app/(customer)/search/page.tsx`; `searchAvailableTrips`, locations, and `SearchScheduleClient`.
- **`/trips/[tripId]/seats`** — `src/app/(customer)/trips/[tripId]/seats/page.tsx`; `getTripSeatMap` and `SeatSelectionClient`.
- **`/checkout`** — `src/app/(customer)/checkout/page.tsx`; `CheckoutPaymentClient`.
- **`/bookings/lookup`** — `src/app/(customer)/bookings/lookup/page.tsx`; public form for entering a booking code.
- **`/bookings/[code]`** — `src/app/(customer)/bookings/[code]/page.tsx`; `getElectronicTicketByCode` and `ElectronicTicketClient`.
- **`/me/bookings`** — `src/app/(customer)/me/bookings/page.tsx`; streams `MyBookingsClient` while `getMyBookings` loads. The query is scoped to the signed-in user and joins only the selected pickup/drop-off stops.
- **`/login`** — `src/app/(customer)/login/page.tsx`; customer authentication.
- **`/partner/register`** — `src/app/(customer)/partner/register/page.tsx`; `PartnerRegistrationClient`.

### Operator and admin pages

- **`/operator/trips`** — `src/app/operator/trips/page.tsx`; operator-owned trips, paginated by 10, trip creation, status changes, and authenticated KPI data.
- **`/operator/seat-manifest`** — `src/app/operator/seat-manifest/page.tsx`; operator booking list with optional `tripId` filter.
- **`/admin/dashboard`** — `src/app/admin/dashboard/page.tsx`; shared all-time metrics and per-operator upcoming trip counts from the configured Supabase database.
- **`/admin/reconciliation`** — `src/app/admin/reconciliation/page.tsx`; payout/reconciliation rows.
- **`/403`** — `src/app/403/page.tsx`; access-denied page.

The root layout is `src/app/layout.tsx`. The `(customer)`, `admin`, and `operator` route groups use their corresponding layouts. The `(customer)` route group name is not part of the public URL.

The booking-code form is public, but viewing details at `/bookings/[code]` requires the signed-in booking owner; the service and database policies enforce that boundary.

## 9. Project structure

```text
src/
  app/                      App Router pages, layouts, API handlers, and global styles
    (customer)/             Customer pages, booking, and partner registration
    admin/                  Administrator dashboard and reconciliation
    operator/               Operator layout, trips/loading, and seat manifest
    api/                    Auth callback, booking, operator manifest, and trip APIs
  components/
    layout/                 Customer shell, booking progress, dashboard shells
    home/                   Home page sections
    search/                 Trip search UI
    seats/                  Seat selection UI
    checkout/               Booking checkout UI
    ticket/                 Ticket lookup and electronic ticket UI
    my-bookings/             Account ticket list
    partner/                 Partner registration UI
    operator/                Operator portal UI
  services/                 Server-side data access and UI data mapping
  lib/supabase/              Browser, server, config, and admin Supabase clients
  types/                     Shared domain types
  proxy.ts                   Session refresh and route access control
supabase/
  migrations/                Ordered schema, auth, booking, and operator operation migrations
  seed.sql                   Demo operators, routes, trips, and related data
.github/instructions/        File-specific development instructions
TEAM_CONTRIBUTION_PLAN.md    Team file ownership and contribution split
```

## 10. Architecture and developer guide

### Route and component boundaries

- `src/app/**/page.tsx` files are Server Components. They resolve route parameters and retrieve data through `src/services/`.
- Browser interactions belong in feature client components under `src/components/<feature>/`.
- Reuse the route group's existing layout: customer pages use the customer layout; admin and operator pages use their portal layouts. Do not add a separate header or footer to an individual page.
- Read `.github/instructions/new-page.instructions.md` before creating or modifying a page.
- `/admin/dashboard` and `/operator/trips` defer authenticated, request-specific work behind a `Suspense` boundary and call Next.js `connection()` before reading the session. This avoids evaluating Supabase session-expiry time during prerender with Cache Components.

### Services, types, and Supabase clients

#### Data access and authorization

- Services centralize Supabase queries and map database rows into UI-facing types. Avoid duplicating the same query in pages and client components.
- `/operator/trips` requests one 10-trip page from Supabase using range pagination; changing pages fetches only that page.
- Trip status is read from the database, not inferred from the clock. Operators can move trips forward through the allowed lifecycle on `/operator/trips`; the API calls a `SECURITY DEFINER` RPC that verifies the authenticated operator owns the trip and enforces the same transitions.
- Operator trip reads include only that operator's trips, including cancelled ones. Customers can read a cancelled trip only when they have a booking for it; cancelled trips are excluded from public search and seat selection.
- Operator dashboard KPIs are scoped to the signed-in operator. Trip, occupancy, and check-in totals use departures today; cash revenue uses payments recorded today, in `Asia/Ho_Chi_Minh`.
- Admin dashboard metrics aggregate all operators and bookings in the configured Supabase database without a date filter. Tickets and GMV include only `PAID`/`CHECKED_IN` bookings; tickets count booking-seat rows, while confirmation rate is confirmed bookings divided by all bookings. Route totals include all configured routes because routes have no status field; coach totals include only `ACTIVE` coaches. Commission is omitted because no policy is stored.
- The admin operator table shows each operator's non-cancelled trips with `departure_time >= now()`. The seed generates 14 FUTA trips per day across 29 days (December 3–31, 2026), totaling 406 upcoming trips while those departures are still in the future.
- Admin dashboard queries use the authenticated Supabase session and an RPC that independently verifies the `ADMIN` role; do not cache these user-specific metrics.

#### Caching and fallback data

- Public homepage data is cached with Next.js Cache Components for one hour and revalidated in the background; keep user-specific or booking availability data out of these cached services.
- Static fallback/demo behavior is limited to specific services: homepage data falls back when Supabase is unavailable or returns no usable data; the operator trip list falls back when its Supabase client is unavailable; reconciliation payouts fall back when the query cannot provide data. Operator dashboard KPIs and admin dashboard metrics instead report configuration/query errors. Confirm the active data source before presenting results as live database data.

#### Shared types and Supabase clients

- Shared domain types live in `src/types/`.
- `src/lib/supabase/client.ts` is for browser access; `server.ts` is for server-side access; `admin.ts` is for trusted server-side service-role operations.
- Never import the admin client into a client component or expose a service-role key to the browser.
- Use the `@/*` alias for imports from `src/`.

### Quick lookup by feature

| Feature | Start with |
| --- | --- |
| Home page and locations/routes | `src/app/(customer)/page.tsx`, `src/services/home.service.ts`, `src/types/home.ts` |
| Search, seat selection, and booking | `src/services/booking.service.ts`, `src/types/booking.ts`, `src/app/api/bookings/create/route.ts` |
| Cash payment confirmation | `src/components/checkout/CheckoutPaymentClient.tsx`, operator booking confirmation/rejection APIs |
| Ticket lookup and account tickets | `src/app/(customer)/bookings/`, `src/components/ticket/`, `src/components/my-bookings/` |
| Operator portal and ticket confirmation | `getOperatorBookingConfirmations` in `src/services/operator.service.ts`, `src/types/portal.ts`, `src/components/operator/` |
| Admin dashboard and reconciliation | `src/services/admin.service.ts`, `src/types/portal.ts`, `src/components/layout/PortalShell.tsx` |
| Authentication and role guards | `src/proxy.ts`, `src/app/api/auth/callback/route.ts`, `src/lib/supabase/` |
| Database schema, RLS, seed data, and RPCs | `supabase/migrations/` and `supabase/seed.sql` |
| Colors, fonts, and icons | `src/app/globals.css` and `src/app/layout.tsx` |

### Design system

- Fonts: `Plus Jakarta Sans` for display typography and `Inter` for body text.
- Icons: Google Material Symbols.
- Prefer the Tailwind theme tokens defined in `src/app/globals.css`, including `surface`, `primary-container`, `secondary-container`, `outline`, and `error`.

## 11. Database migrations and deployment notes

The canonical database setup consists of these three migrations:

1. `supabase/migrations/202611200001_core_schema.sql` — core tables, Row Level Security, cash-only payments, booking lookup and admin dashboard indexes, and the unique trip-seat index.
2. `supabase/migrations/202611200002_auth_partner.sql` — signup trigger, optional demo accounts, and partner applications.
3. `supabase/migrations/202611200003_cash_booking.sql` — booking, seat locking, cash confirmation/rejection, operator-scoped booking list and dashboard stats, admin-authorized all-time metrics and upcoming trip counts, and guarded trip-status RPC functions.

`supabase/seed.sql` is a separate optional demo-data script, not a migration. One-time SQL patches that have already been applied are not kept as additional setup files. For future changes to an existing database, create and track a forward-only migration; do not rewrite a migration that has already been applied.

Some database changes were originally applied as one-off SQL and have since been consolidated into the canonical migration files for fresh installations. The repository records the intended schema and RPC definitions; a file's presence does **not** prove it is deployed to a particular Supabase project.

For a new database, run the three migrations in order. For an existing database, verify its migration history and deployed function definitions first, then apply only the required forward changes. The new `get_admin_dashboard_upcoming_trips` RPC must also be applied to an existing database; apply only its function definition from migration 003, not the whole historical migration. Do not infer deployment state from `.env.local`.

The demo accounts in the auth/partner migration are for local or presentation environments. Change or remove their credentials before any public deployment.

## 12. Security

- Supabase Auth identifies the signed-in user.
- The `proxy.ts` route guard allows access to the booking-code lookup form, protects booking details and account booking routes, and rejects role mismatches for admin/operator routes. The ticket service and database policies still require the booking owner to be authenticated before returning ticket details.
- The operator RPC functions verify the operator role and operator ownership.
- Booking and seat reads are restricted through Row Level Security.
- The service-role key is server-only and must never use a `NEXT_PUBLIC_` prefix.

## 13. Local setup

1. Copy `.env.example` to `.env.local`.
2. Configure the Supabase URL and anon key.
3. Run the three SQL migrations in order, as listed above.
4. Execute `supabase/seed.sql` only when demo data is needed.
5. Run `pnpm install`.
6. Run `pnpm dev`.
