# Team Contribution and GitHub File Ownership Plan

This plan divides the project work among three members using the agreed contribution targets: **40% + 35% + 25%**.

> The percentages represent expected effort and responsibility, not a required share of lines of code or commits. The team should keep PRs and deliverables as evidence of actual contributions.

## Important: One shared GitHub repository

The team should upload the **complete application** to one GitHub repository. The file groups below define who owns and contributes changes to each area; they are not separate projects. Each member should work on a feature branch and submit a pull request. Merge all approved work into `main`.

## Member 1 — You: Backend, database, and integration (40%)

### Primary ownership

- `src/app/api/bookings/create/route.ts`
- `src/app/api/operator/bookings/`
  - `confirm/route.ts`
  - `reject/route.ts`
- `src/services/booking.service.ts`
- `src/lib/supabase/`
- `src/proxy.ts`
- `supabase/migrations/202611200001_core_schema.sql`
- `supabase/migrations/202611200002_auth_partner.sql`
- `supabase/migrations/202611200003_cash_booking.sql`
- `supabase/seed.sql`

The three ordered migrations are the canonical database setup. Keep demo fixtures in `seed.sql`; do not commit extra one-off SQL patches after their changes have been incorporated into the canonical migrations.

### Shared project setup

Own the initial setup and coordinate changes to:

- `package.json`
- `pnpm-lock.yaml`
- `tsconfig.json`
- `next.config.ts`
- `.gitignore`
- `.env.example`

### Responsibilities

- Maintain booking, seat reservation, cash confirmation, and rejection behavior.
- Keep database schema, Row Level Security (RLS), and API behavior consistent.
- Review and integrate the other members' pull requests.
- Run final lint and production build checks.
- Never commit `.env.local`, credentials, or other secrets.

## Member 2: Customer booking experience and report (35%)

### Primary ownership

- `src/app/(customer)/search/`
- `src/app/(customer)/trips/`
- `src/app/(customer)/checkout/`
- `src/app/(customer)/me/bookings/`
- `src/app/(customer)/bookings/`
- `src/components/search/`
- `src/components/seats/`
- `src/components/checkout/`
- `src/components/my-bookings/`
- `src/components/ticket/`

### Report deliverable

Create `docs/report.md` or the format requested by the instructor. Include:

- Project objectives and requirements.
- Customer booking flow and ticket states.
- Architecture and database overview.
- Screenshots of the main customer screens.
- Test cases and test results.

## Member 3: Operator/admin experience and presentation (25%)

### Primary ownership

- `src/app/operator/`
- `src/components/operator/`
- `src/services/operator.service.ts`
- `src/app/admin/`
- `src/services/admin.service.ts`

### Presentation deliverables

- `docs/slides.pptx`
- `docs/slides.pdf`
- A short demo script covering the booking flow and operator confirmation/rejection.

The operator interface should call the confirmation and rejection APIs owned by Member 1. Coordinate the API request/response contract before implementation.

## Shared files and change coordination

The following files are shared. Member 1 owns the final integration, but should coordinate any changes with the member whose feature needs them:

- `src/types/booking.ts`
- `src/types/portal.ts`
- `src/app/layout.tsx`
- `src/app/globals.css`
- `src/components/layout/`
- `README.md`
- `Document for ViVuCoach.md`
- `TEAM_CONTRIBUTION_PLAN.md`

Agree on shared type changes and API contracts before implementing dependent UI work. Avoid editing the same shared file in parallel.

## Suggested Git workflow

1. Member 1 creates the GitHub repository and uploads the project baseline, excluding `.env.local` and all secrets.
2. Each member creates a feature branch, for example:
   - `feature/backend-booking`
   - `feature/customer-booking-flow`
   - `feature/operator-admin-ui`
3. Keep each pull request focused on the assigned files and deliverables.
4. Member 1 reviews and merges pull requests after resolving conflicts.
5. Before merging, run:

   ```bash
   pnpm lint
   pnpm build
   ```

6. Update the README and project structure after integration. Confirm the final report and slide files are included in the repository if the instructor expects them there.

## Contribution evidence

Use the following evidence when reporting individual contributions:

- Pull requests and the files changed in each PR.
- Report and presentation deliverables.
- Test results, code reviews, and integration work.
- A short task log showing completed responsibilities.

Do not base the percentages only on commit counts or line counts. Make sure the final split reflects the work actually completed by each member.
