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
| Administrator | Review system dashboards, partner applications, and reconciliation information. |

### 2.1 Customer account registration and login

1. Customers can create an account or sign in with Google when the Google provider is configured in Supabase, or register/sign in with email and password. Phone/OTP authentication is not supported.
2. Email registration requires a name and a password with at least eight characters. The database trigger creates each new account with the `USER` role.
3. If Supabase requires email confirmation, the signup link returns through `/api/auth/callback`. If confirmation is disabled, signup returns an active session immediately.
4. The callback routes administrators to `/admin/dashboard`, operators to `/operator/trips`, and customers to a requested in-app destination when supplied or `/`.

#### Google OAuth configuration

Google sign-in requires OAuth credentials in Google Cloud and the Google provider enabled in the Supabase project; showing the sign-in button alone does not enable the provider.

1. In Google Cloud Console, configure the OAuth consent screen (or Google Auth Platform). For a class/demo project, **External** audience in **Testing** mode is suitable; add each tester's Google account as a test user.
2. Create a **Web application** OAuth client.
3. Add the Supabase callback shown on the Supabase Google provider page to the Google client's **Authorized redirect URIs**: `https://<project-ref>.supabase.co/auth/v1/callback`.
4. Enable Google under Supabase **Authentication → Sign In / Providers → Google**, then enter the OAuth client ID and secret.
5. In Supabase Auth **URL Configuration → Redirect URLs**, allow each application callback URL, such as `http://localhost:3000/api/auth/callback` and the deployed equivalent. The Google Cloud callback points to Supabase; this allowlist points to the application.

Basic Google OAuth sign-in has no usage fee. Keep the client secret private. The Supabase response `Unsupported provider: provider is not enabled` means Google is not enabled for that Supabase project; if it is enabled, verify the client credentials and callback URLs.

To enter an approved operator account with Google, the Google identity must resolve to the same Supabase Auth user ID as the approved application. A different Auth user does not inherit the operator role.

### 2.2 Partner registration and approval

1. A prospective operator submits the registration form. Supabase creates the account with the default `USER` role. This is the same Supabase Auth identity used for customer sign-in, not a separate shop login.
2. If email confirmation is required and signup does not return a session, the application is **not** submitted yet. The form temporarily stores only the brand name, phone, email, and fleet size in browser `localStorage` for up to 24 hours; it never stores the password. The confirmation link returns through `/api/auth/callback` to `/partner/register`.
3. After confirmation, the applicant returns to the restored form and submits it. The `submit_partner_application` RPC requires an authenticated user, a confirmed email matching the account, and the `USER` role; it stores the application with a linked `user_id` and `PENDING` status.
4. An administrator reviews pending applications on `/admin/dashboard`. Approval atomically creates an `ACTIVE` operator and changes the same profile from `USER` to `OPERATOR`, assigning its `operator_id`; the account keeps the same credentials and does not hold both roles simultaneously. Rejection changes the application to `REJECTED` and leaves the account as `USER`.

The application does not send an email when an administrator approves or rejects a submission. Routes and coaches are not created by approval and must be configured separately before the operator can schedule trips.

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
| `partner_applications` | Operator applications and their `PENDING`, `APPROVED`, or `REJECTED` review status |
| `testimonials` | Customer testimonials |
| `admin_payouts` | Operator reconciliation records |

### Database setup files

- **`202611200001_core_schema.sql`** — core tables, RLS policies, cash-only payment constraint, and booking/dashboard/trip-seat indexes.
- **`202611200002_auth_partner.sql`** — user profile trigger, partner applications, and optional demo accounts.
- **`202611200003_cash_booking.sql`** — booking and seat-locking functions, cash confirmation/rejection, operator/admin dashboard RPCs, and trip-status updates.
- **`202612010001_partner_application_review.sql`** — email-confirmed partner applications, admin review queue, and atomic operator account activation.
- **`supabase/seed.sql`** — optional demo operators, routes, bookings and related records, including 406 generated FUTA trips from December 3 through December 31, 2026.

Run the four migration files in numeric order. The seed is separate and optional.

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
| `submit_partner_application` | Submit an application only for the authenticated account after email confirmation. |
| `get_admin_pending_partner_applications` | List pending partner applications to an authenticated administrator. |
| `review_admin_partner_application` | Approve or reject a pending application; approval creates an active operator and assigns its verified user as `OPERATOR` atomically. |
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
| `/api/admin/partner-applications/review` | `POST` | Admin-only approval or rejection of a partner application. |
| `/api/auth/callback` | `GET` | Complete Supabase OAuth or email-confirmation callback. |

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
- **`/partner/register`** — `src/app/(customer)/partner/register/page.tsx`; `PartnerRegistrationClient` creates an account, waits for email confirmation when required, then submits the application.

### Operator and admin pages

- **`/operator/trips`** — `src/app/operator/trips/page.tsx`; operator-owned trips, paginated by 10, trip creation, status changes, and authenticated KPI data.
- **`/operator/seat-manifest`** — `src/app/operator/seat-manifest/page.tsx`; operator booking list with optional `tripId` filter.
- **`/admin/dashboard`** — `src/app/admin/dashboard/page.tsx`; shared metrics, per-operator upcoming trip counts, and partner application review queue.
- **`/admin/reconciliation`** — `src/app/admin/reconciliation/page.tsx`; payout/reconciliation rows.
- **`/403`** — `src/app/403/page.tsx`; access-denied page.

The root layout is `src/app/layout.tsx`. The `(customer)`, `admin`, and `operator` route groups use their corresponding layouts. The `(customer)` route group name is not part of the public URL.

The booking-code form is public, but viewing details at `/bookings/[code]` requires the signed-in booking owner; the service and database policies enforce that boundary.

## 9. Project structure

```text
src/
  app/                      App Router pages, layouts, API handlers, and global styles
    (customer)/             Customer pages, booking, and partner registration
    admin/                  Administrator dashboard, partner review, and reconciliation
    operator/               Operator layout, trips/loading, and seat manifest
    api/                    Auth callback, booking, admin review, operator manifest, and trip APIs
  components/
    auth/                   Customer login, registration, and Google OAuth UI
    layout/                 Customer shell, booking progress, dashboard shells
    home/                   Home page sections
    search/                 Trip search UI
    seats/                  Seat selection UI
    checkout/               Booking checkout UI
    ticket/                 Ticket lookup and electronic ticket UI
    my-bookings/             Account ticket list
    admin/                   Admin partner-application review UI
    partner/                 Partner registration UI
    operator/                Operator portal UI
  services/                 Server-side data access and UI data mapping
  lib/supabase/              Browser, server, config, and admin Supabase clients
  types/                     Shared domain types
  proxy.ts                   Session refresh and route access control
supabase/
  migrations/                Ordered schema, auth, booking, operator, and partner-review migrations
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
- Partner applicants must confirm their account email before submission; the application form temporarily saves non-password fields in browser storage for up to 24 hours so they survive the email-confirmation redirect. Admin approval creates the operator and assigns the verified account its `OPERATOR` role in one database transaction. See [Partner registration and approval](#22-partner-registration-and-approval) for the full flow.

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
| Admin dashboard, partner application review, and reconciliation | `src/services/admin.service.ts`, `src/types/portal.ts`, `src/components/admin/PartnerApplicationsClient.tsx`, `src/components/layout/PortalShell.tsx` |
| Authentication and role guards | `src/proxy.ts`, `src/app/api/auth/callback/route.ts`, `src/lib/supabase/` |
| Database schema, RLS, seed data, and RPCs | `supabase/migrations/` and `supabase/seed.sql` |
| Colors, fonts, and icons | `src/app/globals.css` and `src/app/layout.tsx` |

### Design system

- Fonts: `Plus Jakarta Sans` for display typography and `Inter` for body text.
- Icons: Google Material Symbols.
- Prefer the Tailwind theme tokens defined in `src/app/globals.css`, including `surface`, `primary-container`, `secondary-container`, `outline`, and `error`.

## 11. Database migrations and deployment notes

The canonical database setup consists of these four migrations:

1. `supabase/migrations/202611200001_core_schema.sql` — core tables, Row Level Security, cash-only payments, booking lookup and admin dashboard indexes, and the unique trip-seat index.
2. `supabase/migrations/202611200002_auth_partner.sql` — signup trigger, optional demo accounts, and partner applications.
3. `supabase/migrations/202611200003_cash_booking.sql` — booking, seat locking, cash confirmation/rejection, operator-scoped booking list and dashboard stats, admin-authorized all-time metrics and upcoming trip counts, and guarded trip-status RPC functions.
4. `supabase/migrations/202612010001_partner_application_review.sql` — verified-email partner submission and admin-only application listing/review functions.

`supabase/seed.sql` is a separate optional demo-data script, not a migration. One-time SQL patches that have already been applied are not kept as additional setup files. For future changes to an existing database, create and track a forward-only migration; do not rewrite a migration that has already been applied.

Some database changes were originally applied as one-off SQL and have since been consolidated into the canonical migration files for fresh installations. The repository records the intended schema and RPC definitions; a file's presence does **not** prove it is deployed to a particular Supabase project.

For a new database, run the four migrations in order. For an existing database, verify its migration history and deployed function definitions first, then apply only the required forward changes. The partner review flow requires migration 202612010001; apply it to the deployed Supabase project before using the registration form or admin review queue. Do not infer deployment state from `.env.local`.

For email confirmation, set Supabase Auth **Site URL** to the app's origin and add `/api/auth/callback` to the **Redirect URLs** allowlist for each local or deployed host. Partner registration also uses the callback with `?redirect=%2Fpartner%2Fregister`. Google OAuth setup is optional; when used, configure the provider credentials and the two distinct callback URLs as described in [Google OAuth configuration](#google-oauth-configuration).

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
3. Run the four SQL migrations in order, as listed above.
4. Execute `supabase/seed.sql` only when demo data is needed.
5. Run `pnpm install`.
6. Run `pnpm dev`.

Google OAuth is optional. To use it locally, complete the Google Cloud and Supabase provider setup in [Google OAuth configuration](#google-oauth-configuration) and allow `http://localhost:3000/api/auth/callback` in Supabase Auth Redirect URLs.
