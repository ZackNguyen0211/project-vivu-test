# ViVuCoach Technical Design Document

## 1. Project scope

ViVuCoach is a multi-operator intercity coach booking platform. It provides public trip search, seat-map selection, passenger booking, account ticket management, operator-side payment confirmation, and administrator dashboards.

The current release uses one payment method:

- Cash payment directly to the coach operator.
- No SePay, VietQR, MoMo, or online payment webhook integration.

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
  -> EXPIRED if a legacy or configured expiry policy applies

PAID
  -> CHECKED_IN when the passenger boards
```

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

The application uses Supabase PostgreSQL with these core tables:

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

Database setup consists of three ordered migrations plus a separate optional demo seed:

| File | Contents |
| --- | --- |
| `supabase/migrations/202611200001_core_schema.sql` | Core tables, RLS policies including operator-owned and booked-customer trip reads, cash-only payment constraint, and booking lookup, admin dashboard, and unique trip-seat indexes |
| `supabase/migrations/202611200002_auth_partner.sql` | User profile trigger, partner applications, and optional demo accounts |
| `supabase/migrations/202611200003_cash_booking.sql` | Booking, seat-locking, cash confirmation/rejection, operator and all-time admin dashboard, booking-list, and trip-status RPC functions |
| `supabase/seed.sql` | Demo operators, routes, bookings, and related records; includes 30 rolling future FUTA trips across seven routes and 22/36/45-seat coaches |

## 6. Main RPC functions

| Function | Purpose |
| --- | --- |
| `create_pending_booking` | Create an unpaid booking and reserve seats. |
| `confirm_cash_booking` | Operator confirms receipt of cash. |
| `reject_cash_booking` | Operator rejects an unpaid booking. |
| `get_operator_booking_confirmations` | Return bookings only for the authenticated operator, with an optional trip filter. |
| `get_operator_dashboard_stats` | Return today's operator-scoped trip, seat, check-in, and cash revenue totals. |
| `update_operator_trip_status` | Update a trip status only when the authenticated operator owns the trip and the transition is allowed. |
| `get_admin_dashboard_metrics` | Return all-time operator counts, confirmed ticket/GMV totals, and confirmation rates across all operators only to an authenticated administrator. |
| `submit_partner_application` | Submit a partner application. |
| `handle_new_user` | Create a `USER` profile after signup. |

## 7. API routes

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/bookings/create` | `POST` | Create a pending cash booking. |
| `/api/operator/bookings/confirm` | `POST` | Confirm a pending booking. |
| `/api/operator/bookings/reject` | `POST` | Reject a pending booking. |
| `/api/operator/trips/create` | `POST` | Create a scheduled trip after verifying operator ownership of its route and active coach. |
| `/api/operator/trips/status` | `POST` | Update a trip's status through an operator-scoped RPC. |
| `/api/auth/callback` | `GET` | Complete Supabase OAuth callback. |

## 8. Application routes and entry points

| Route | Page / API entry point | Main data source or component |
| --- | --- | --- |
| `/` | `src/app/(customer)/page.tsx` | `home.service.ts`; components in `src/components/home/` |
| `/search` | `src/app/(customer)/search/page.tsx` | `searchAvailableTrips`, `getActiveLocations`; `SearchScheduleClient` |
| `/trips/[tripId]/seats` | `src/app/(customer)/trips/[tripId]/seats/page.tsx` | `getTripSeatMap`; `SeatSelectionClient` |
| `/checkout` | `src/app/(customer)/checkout/page.tsx` | `CheckoutPaymentClient` |
| `/bookings/lookup` | `src/app/(customer)/bookings/lookup/page.tsx` | `TicketLookupClient`; requires sign-in |
| `/bookings/[code]` | `src/app/(customer)/bookings/[code]/page.tsx` | `getElectronicTicketByCode`; `ElectronicTicketClient` |
| `/me/bookings` | `src/app/(customer)/me/bookings/page.tsx` | Streams `MyBookingsClient` while `getMyBookings` loads; the query is scoped to the signed-in user and joins only each booking's selected pickup/drop-off stops |
| `/login` | `src/app/(customer)/login/page.tsx` | Customer authentication |
| `/partner/register` | `src/app/(customer)/partner/register/page.tsx` | `PartnerRegistrationClient` |
| `/admin/dashboard` | `src/app/admin/dashboard/page.tsx` | `getAdminDashboardMetrics`; shows shared all-time metrics from the configured Supabase database |
| `/admin/reconciliation` | `src/app/admin/reconciliation/page.tsx` | `getAdminReconciliationPayouts` |
| `/operator/trips` | `src/app/operator/trips/page.tsx` | `getOperatorScheduleTrips` paginates 10 trips owned by the signed-in operator; the creation form uses homepage locations, operator-owned routes, and active coaches to save trips; operators advance persisted trip statuses through a protected API/RPC; `getOperatorDashboardStats` loads real KPI data |
| `/operator/seat-manifest` | `src/app/operator/seat-manifest/page.tsx` | `getOperatorBookingConfirmations`; lists operator bookings and supports an optional `tripId` filter |
| `/api/auth/callback` | `src/app/api/auth/callback/route.ts` | Supabase OAuth/email callback |
| `/api/bookings/create` | `src/app/api/bookings/create/route.ts` | `create_pending_booking` RPC |
| `/api/operator/bookings/confirm` | `src/app/api/operator/bookings/confirm/route.ts` | `confirm_cash_booking` RPC |
| `/api/operator/bookings/reject` | `src/app/api/operator/bookings/reject/route.ts` | `reject_cash_booking` RPC |
| `/api/operator/trips/status` | `src/app/api/operator/trips/status/route.ts` | `update_operator_trip_status` RPC |
| `/403` | `src/app/403/page.tsx` | Access denied page |

The root layout is `src/app/layout.tsx`. The `(customer)`, `admin`, and `operator` route groups use their corresponding layouts. The `(customer)` route group name is not part of the public URL.

## 9. Project structure

```text
src/
  app/                      App Router pages, layouts, API handlers, and global styles
    (customer)/             Customer pages, booking, and partner registration
    admin/                  Administrator dashboard and reconciliation
    operator/               Operator trips and ticket confirmations
    api/                    Authentication, booking, and operator APIs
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
  lib/supabase/              Browser, server, and admin Supabase clients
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

### Services, types, and Supabase clients

- Services centralize Supabase queries and map database rows into UI-facing types. Avoid duplicating the same query in pages and client components.
- `/operator/trips` requests one 10-trip page from Supabase using range pagination; changing pages fetches only that page.
- Trip status is read from the database, not inferred from the clock. Operators can move trips forward through the allowed lifecycle on `/operator/trips`; the API calls a `SECURITY DEFINER` RPC that verifies the authenticated operator owns the trip and enforces the same transitions.
- Operator trip reads include only that operator's trips, including cancelled ones. Customers can read a cancelled trip only when they have a booking for it; cancelled trips are excluded from public search and seat selection.
- Operator dashboard KPIs are scoped to the signed-in operator. Trip, occupancy, and check-in totals use departures today; cash revenue uses payments recorded today, in `Asia/Ho_Chi_Minh`.
- Admin dashboard metrics aggregate all operators and bookings in the configured Supabase database without a date filter. Tickets and GMV include only `PAID`/`CHECKED_IN` bookings; tickets count booking-seat rows, while confirmation rate is confirmed bookings divided by all bookings. Route totals include all configured routes because routes have no status field; coach totals include only `ACTIVE` coaches. Commission is omitted because no policy is stored.
- Admin dashboard queries use the authenticated Supabase session and an RPC that independently verifies the `ADMIN` role; do not cache these user-specific metrics.
- Public homepage data is cached with Next.js Cache Components for one hour and revalidated in the background; keep user-specific or booking availability data out of these cached services.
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
3. `supabase/migrations/202611200003_cash_booking.sql` — booking, seat locking, cash confirmation/rejection, operator-scoped booking list and dashboard stats, admin-authorized all-time metrics, and guarded trip-status RPC functions.

`supabase/seed.sql` is a separate optional demo-data script, not a migration. One-time SQL patches that have already been applied are not kept as additional setup files. For future changes to an existing database, create and track a forward-only migration; do not rewrite a migration that has already been applied.

The operator booking-list RPC, trip-status update, admin dashboard metrics, and booking lookup/dashboard indexes were applied separately to the current Supabase database and are now consolidated into the canonical migrations for fresh installations. The trip-status RLS policies and indexes are in `202611200001_core_schema.sql`; the trip-status, operator dashboard, and admin dashboard RPCs and cancelled-trip confirmation guard are in `202611200003_cash_booking.sql`. This consolidation does not require rerunning any main migration on the current database.

The operator dashboard stats RPC and admin dashboard metrics RPC/indexes have already been run on the current Supabase database. The admin metrics function now uses all-time shared data; apply its updated `CREATE OR REPLACE` definition from `202611200003_cash_booking.sql` to that database, not the entire historical migration. Run the three migrations in order in the Supabase SQL Editor for a new database. The presence of a migration file in the repository does **not** prove it has run in a live Supabase project. Verify deployment through that environment's migration history or dashboard. Do not infer deployment state from `.env.local`.

The demo accounts in the auth/partner migration are for local or presentation environments. Change or remove their credentials before any public deployment.

## 12. Security

- Supabase Auth identifies the signed-in user.
- The `proxy.ts` route guard allows public ticket-code lookup, protects ticket details and account booking routes, and rejects role mismatches for admin/operator routes.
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
