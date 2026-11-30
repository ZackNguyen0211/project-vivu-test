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

## 4. User ticket behavior

In **My Tickets**:

- `PENDING` is labeled **Unpaid**.
- Clicking an unpaid ticket displays: "Please pay in cash to the operator to confirm your ticket."
- `PAID` is labeled **Valid Ticket**.
- `CANCELLED_UNPAID` is labeled **Cancelled - unpaid**.
- Only valid tickets can open the electronic ticket page.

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
| `supabase/migrations/202611200001_core_schema.sql` | Core tables, RLS policies, cash-only payment constraint, and unique `(trip_id, seat_code)` index |
| `supabase/migrations/202611200002_auth_partner.sql` | User profile trigger, partner applications, and optional demo accounts |
| `supabase/migrations/202611200003_cash_booking.sql` | Booking, seat-locking, and cash confirmation/rejection RPC functions |
| `supabase/seed.sql` | Demo operators, routes, bookings, and related records; includes 30 rolling future FUTA trips across seven routes and 22/36/45-seat coaches |

## 6. Main RPC functions

| Function | Purpose |
| --- | --- |
| `create_pending_booking` | Create an unpaid booking and reserve seats. |
| `confirm_cash_booking` | Operator confirms receipt of cash. |
| `reject_cash_booking` | Operator rejects an unpaid booking. |
| `submit_partner_application` | Submit a partner application. |
| `handle_new_user` | Create a `USER` profile after signup. |

## 7. API routes

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/bookings/create` | `POST` | Create a pending cash booking. |
| `/api/operator/bookings/confirm` | `POST` | Confirm a pending booking. |
| `/api/operator/bookings/reject` | `POST` | Reject a pending booking. |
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
| `/me/bookings` | `src/app/(customer)/me/bookings/page.tsx` | `getMyBookings`; `MyBookingsClient` |
| `/login` | `src/app/(customer)/login/page.tsx` | Customer authentication |
| `/partner/register` | `src/app/(customer)/partner/register/page.tsx` | `PartnerRegistrationClient` |
| `/admin/dashboard` | `src/app/admin/dashboard/page.tsx` | `getAdminPlatformOperators` |
| `/admin/reconciliation` | `src/app/admin/reconciliation/page.tsx` | `getAdminReconciliationPayouts` |
| `/operator/trips` | `src/app/operator/trips/page.tsx` | `getOperatorScheduleTrips` |
| `/operator/seat-manifest` | `src/app/operator/seat-manifest/page.tsx` | `getTripManifestPassengers` |
| `/api/auth/callback` | `src/app/api/auth/callback/route.ts` | Supabase OAuth/email callback |
| `/api/bookings/create` | `src/app/api/bookings/create/route.ts` | `create_pending_booking` RPC |
| `/api/operator/bookings/confirm` | `src/app/api/operator/bookings/confirm/route.ts` | `confirm_cash_booking` RPC |
| `/api/operator/bookings/reject` | `src/app/api/operator/bookings/reject/route.ts` | `reject_cash_booking` RPC |
| `/403` | `src/app/403/page.tsx` | Access denied page |

The root layout is `src/app/layout.tsx`. The `(customer)`, `admin`, and `operator` route groups use their corresponding layouts. The `(customer)` route group name is not part of the public URL.

## 9. Project structure

```text
src/
  app/                      App Router pages, layouts, API handlers, and global styles
    (customer)/             Customer pages, booking, and partner registration
    admin/                  Administrator dashboard and reconciliation
    operator/               Operator trips and passenger manifest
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
  migrations/                Three ordered schema, auth, and booking migrations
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
| Operator portal | `src/services/operator.service.ts`, `src/types/portal.ts`, `src/components/operator/` |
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

1. `supabase/migrations/202611200001_core_schema.sql` — core tables, Row Level Security, cash-only payments, and the unique trip-seat index.
2. `supabase/migrations/202611200002_auth_partner.sql` — signup trigger, optional demo accounts, and partner applications.
3. `supabase/migrations/202611200003_cash_booking.sql` — booking, seat locking, and cash confirmation/rejection RPC functions.

`supabase/seed.sql` is a separate optional demo-data script, not a migration. One-time SQL patches that have already been applied are not kept as additional setup files. For future changes to an existing database, create and track a forward-only migration; do not rewrite a migration that has already been applied.

Run them in order in the Supabase SQL Editor for a new database. The presence of a migration file in the repository does **not** prove it has run in a live Supabase project. Verify deployment through that environment's migration history or dashboard. Do not infer deployment state from `.env.local`.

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
