# NoTension API

The backend for the NoTension web app: [Hono](https://hono.dev) with
[Zod](https://zod.dev) validation, [Drizzle ORM](https://orm.drizzle.team) on
Postgres + PostGIS.

It serves the **same paths and response shapes** the web app already calls
(`apps/web/src/api-endpoints`), so a module moves from demo data to the API
without changing its components. The shapes are defined once, as Zod schemas,
in `packages/shared/src/contract/` and used by both sides.

## Running it

```bash
npm run db:seed -w api   # create tables and load the demo data
npm run dev -w api       # http://localhost:4000
```

No database setup is needed: without `DATABASE_URL` the API uses
[PGlite](https://pglite.dev), Postgres compiled to WebAssembly, with PostGIS,
stored in `apps/api/.pglite/`. Delete that folder to start over.

To use a real Postgres (Neon, Supabase, local), set `DATABASE_URL`; the
PostGIS extension is created on first migration.

### Pointing the web app at it

Every service the API implements is live (`API_SERVICES` in
`apps/web/src/api-endpoints/live.js`): the web app calls it through its
`/api-proxy/<service>/*` rewrite (so the login cookie is first-party). In
development the proxy targets `http://localhost:4000`, in production
`https://notension-api.vercel.app` (override with `API_PROXY_TARGET`).

To keep a service on demo data, list it in
`NEXT_PUBLIC_DEMO_ONLY_SERVICES` (for example `FOOD,FASHION`).

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | (none: PGlite) | Postgres connection string |
| `PGLITE_DIR` | `./.pglite` | Where PGlite keeps its data |
| `PORT` | `4000` | HTTP port |
| `CORS_ORIGINS` | `http://localhost:3000,https://notension-web.vercel.app,https://notension-main.vercel.app` | Browser origins (also Better Auth's trusted origins) |
| `BETTER_AUTH_SECRET` | (generated, kept in `app_secret`) | Session signing secret, 32+ characters |
| `BETTER_AUTH_URL` | Vercel production URL or `http://localhost:PORT` | The API's public URL |
| `SMS_API_KEY`, `SMS_SENDER_ID` | (none) | [BulkSMSBD](https://bulksmsbd.net) credentials. Without them no SMS is sent and the OTP comes back in the send-otp response (demo behaviour) |
| `SUPER_ADMIN_PHONES` | (none) | Comma-separated numbers made `super_admin` on every deploy, and protected (see below) |
| `DEMO_LOGIN` | `true` | The "Log in as Demo User" shortcut (01700000000, no SMS) |

## Login and roles

Phone number + one-time code, with [Better Auth](https://better-auth.com)'s
phone-number plugin; the session is an HTTP-only cookie.

| Path | |
| --- | --- |
| `POST /api/v1/customer/send-otp` `{contact_no}` | Sends a 6-digit code (5 minutes, 5 tries) |
| `POST /api/v1/customer/verify-otp` `{contact_no, otp}` | Signs in (creates the account on first login). `is_new`: no name yet |
| `POST /api/v1/customer/register` | Saves name, address, location |
| `GET /api/v1/customer/me` | The signed-in customer, with `roles` |
| `POST /api/v1/customer/logout` | Ends the session |
| `POST /api/v1/customer/demo-login` | Signs in as the demo account |
| `/api/auth/*` | Better Auth's own endpoints |

Every new account is a `customer`. Without an SMS provider the API refuses
to echo codes for accounts holding any other role, so staff accounts are
only reachable by real SMS. Banned users (`user.banned`) can't sign in.

In routes: `requireUser`, and `requireRole(db, ["admin"])` or
`requireRole(db, ["merchant_manager"], { store: (c) => c.req.param("id") })`
(`src/auth/middleware.ts`); `super_admin` passes every check.

## Database

Schema: `src/db/schema/`. After changing it:

```bash
npm run db:generate -w api   # writes a SQL migration to drizzle/
npm run db:migrate -w api
```

- **Catalogue** (`catalog.ts`): districts, stores (one table for grocery,
  medicine, food and fashion, with a PostGIS point for "nearest store"),
  product types and subtypes, products, store items (per-store price and
  stock), sliders.
- **Accounts and roles** (`auth.ts`): Better Auth's tables (user, session,
  account, verification) plus `user_role`. A user can hold several roles.
  Platform roles are global (`super_admin`, `admin`, `support`, `finance`,
  `content_manager`); merchant roles are tied to one store
  (`merchant_owner`, `merchant_manager`, `merchant_staff`); service roles are
  `rider`, `doctor`, `service_provider`; everyone else is a `customer`.
- **Customers and orders** (`commerce.ts`): `customer` (profile: CUS0000001
  code, address, location), `order` + `order_item` (GRO-YYYYMMDD-NNNN codes;
  each line keeps a copy of the product as sold). Order amounts are always
  computed by the API from current store prices, never taken from the browser.
- **Food** (`food.ts`): restaurant categories, `food_store` (logo, rating,
  delivery time, VAT, categories of a food `store`), menu categories,
  `food_item` (dish fields of a `store_item`), `food_item_option`
  (variations: pick exactly one, its price replaces the dish price; add-ons:
  each adds its price), the options chosen on an order line, and sliders per
  district. Food orders use `order`/`order_item` with FOOD-YYYYMMDD-NNNN codes.
- IDs are 24-character hex strings, the format the web app's URLs and saved
  carts already use.

## Tests

`npm run test -w api` runs the auth/role/order tests (`test/auth-orders.test.ts`) and the parity tests: every grocery endpoint gets the
same requests as the web app's demo mode, the two responses must match, and
each API response is checked against the shared contract. They use an
in-memory PGlite database, so they need nothing installed.

## Status

| Module | Endpoints |
| --- | --- |
| Grocery | Stores (nearest, search, explore), items (search, by subtype, by custom type, details), orders (place, my orders) |
| Medicine | Stores (nearest, both paths; search, explore), items (search, by subtype, by custom type, details), orders (place, my orders). Seeded by `src/seed/medicine.ts` when no medicine store exists |
| Food | Module page (categories, sliders), stores (nearest, search, explore with menu), orders (place with variations/add-ons, my orders) |
| Fashion | Types, brands, categories, sub-categories, products (men/women/kids, filters), stores, orders (place with size/colour, my orders) |
| Health care | Medical/ambulance providers, doctors (by department, centre, nearest, profile), consultation centres, patients, appointment booking (server-checked slots and serials) |
| All care | Services and care providers (with distance) |
| Customers | Phone login, profile, logout, demo login, favourites (stores, items, lists) |
| Admin panel | `/api/v1/admin`: staff login (phone + password), setup links, dashboard stats, stores, store items, products, orders and status, users and roles. Merchants only see their own stores |
| Service panels | `/api/v1/admin` (`src/modules/admin/service-panels.ts`): riders, doctors and All Care providers, each seeing only their own work. See below |

### Staff and super admins

Staff (every role except `customer`) never sign in with an OTP. They sign in at
`/admin/login` with their phone number and a password. A new staff member gets a
one-time setup link (valid 7 days) and chooses their own password there.

Numbers in `SUPER_ADMIN_PHONES` become `super_admin` on every deploy. If such an
account has no password yet, the deploy log prints its setup link, and only the
Vercel project's members can read that log.

These accounts are **protected**: only the same person can block them, remove
their roles or issue them a setup link (everyone else gets 403), and Reset /
Restore keep them, their passwords and their `super_admin` role.

### Riders, doctors and service providers

These roles sign in like other staff (phone + password) and get their own panel.

| Path | Who | |
| --- | --- | --- |
| `GET /riders` | admin, support, store owner/manager | Riders to pick from, with open deliveries |
| `PATCH /orders/:id/rider` `{riderId \| null}` | admin, support, that store's owner/manager | Assign or remove the rider (`order.rider_id`, `assigned_at`) while the order is open |
| `GET /rider/orders?view=active\|done` | rider | Own deliveries: store and customer contacts, items, `cashToCollect` for cash orders |
| `PATCH /rider/orders/:id/status` `{status}` | rider | Own order only: Processing → On the way → Delivered |
| `GET /doctors?q&userId`, `PATCH /doctors/:id/user` `{userId \| null}` | admin | Link a doctor profile (`doctor.user_id`) to a user with the `doctor` role |
| `GET /care-providers?q&userId`, `PATCH /care-providers/:id/user` | admin | Link an All Care provider (`care_provider.user_id`) to a `service_provider` |
| `GET /doctor/profile`, `PATCH /doctor/profile` | doctor | Own profile and chambers; edits speciality, designation, qualifications, experience, fees |
| `PATCH /doctor/chambers/:id` `{bookingOpen, consultationFee, followUpFee}` | doctor | Own chambers only |
| `GET /doctor/appointments?date` | doctor | Own serials for one date, or today and later |
| `PATCH /doctor/appointments/:id` `{status}` | doctor | `Visited` (completed), `No-show` or `Cancelled`; own appointments only |
| `GET /provider/listings`, `PATCH /provider/listings/:id` | service provider | Own listing(s): contact, address, hours, details, active/inactive |

### Demo accounts

One public sign-in per role, listed once in
`packages/shared/src/demo-accounts.json` (shown on `/admin/login`,
`/demo-accounts` and in `apps/web/public/demo-accounts.pdf`, which super
admins download from the admin Data page). Every deploy
(`src/seed/demo-accounts.ts`, via `seedAll`) creates any that are missing,
re-grants their roles, unblocks them and resets the password to `Demo@1234`.

| Phone | Role |
| --- | --- |
| 01700000001 | super_admin |
| 01700000002 | admin |
| 01700000003 | support |
| 01700000004 | finance |
| 01700000005 | content_manager |
| 01700000006 … 09 | merchant_owner (grocery, medicine, food, fashion store) |
| 01700000010 | merchant_manager (grocery) |
| 01700000011 | merchant_staff (grocery) |
| 01700000012 | rider |
| 01700000013 | doctor (linked to doctor `6650d…01`) |
| 01700000014 | service_provider (linked to care provider `6a2c4…01`) |
| 01700000000 | the demo customer ("Log in as Demo User", no password) |

Demo accounts can't change their password (`POST /password` → 403) and never
get setup links. The demo numbers never count as `SUPER_ADMIN_PHONES`.

Regenerate the PDF after changing the list:
`node apps/web/scripts/demo-accounts-pdf.mjs` (needs Chrome or Edge).

### Backup, restore and reset (super admins)

The admin panel's **Data** page uses:

| Path | |
| --- | --- |
| `GET /api/v1/admin/backup` | Downloads `{ format: "notension-backup", version: 1, createdAt, tables: { name: rows } }`: every app table except `session`, `verification` and `app_secret`. `account` (password hashes) only for non-demo users |
| `POST /api/v1/admin/restore` | Body: that JSON. Validated, then replaces all data in one transaction, in foreign-key order. Protected super admins keep their user row, password, role and unused setup link even if the file lacks or changes them; demo accounts are re-applied; every session except the caller's ends |
| `POST /api/v1/admin/reset` `{confirm: "RESET"}` | Deletes all app data and runs `seedAll` (src/seed/all.ts), as on a fresh deploy. Keeps protected super admins (account, password, `super_admin`, unused setup link; no new link is issued) and the caller's session if their account is kept |

Both run inside the function's time limit (`maxDuration: 60` in
`vercel.json`); on PGlite a reset takes about 0.6 s in memory and a fresh
deploy seed a few seconds. Vercel caps request bodies at 4.5 MB, which the
demo data's backup is well under.
