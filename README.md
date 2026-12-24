# TurfBook API

Server of **TurfBook**, an hourly turf and court booking app for Bangladesh.

## Problem
Booking a turf in Dhaka usually means phone calls and Messenger chats. Players do not know which
hours are free, and owners sometimes promise the same hour to two teams. TurfBook shows free slots,
takes payment online and makes double booking impossible.

## Live links
| What | Link |
|---|---|
| Client (Vercel) | _add after deploy_ |
| API (Render) | _add after deploy_ |
| Client repository | _add after deploy_ |

## Roles
- **player**: search turfs, hold a slot, pay, release a hold, rate a finished one.
- **owner**: manage own turfs, approve / decline / complete bookings, see earnings.
- **admin**: change roles, block users, hide turfs, see all bookings and payments.

## Features
- Email/password and Google sign-in; JWT in an httpOnly cookie; role middleware.
- Turf search, filters, sorting and pagination, all done in the database.
- Hourly slots per date (Bangladesh time), up to 30 days ahead.
- No double booking; a selected slot is held for 10 minutes with a countdown.
- SSLCommerz sandbox payment, verified with the SSLCommerz validation API.
- Dashboard stats with a 6 month chart for every role.

## Tech stack
Node.js 22, Express 5, MongoDB with Mongoose 9, zod 4, jsonwebtoken, bcryptjs,
google-auth-library, helmet, cors. Tests: node:test, supertest, mongodb-memory-server.
Client: Next.js (App Router), Tailwind CSS, TanStack Query, react-hook-form + zod.

## Test logins
Created by `npm run seed`. Password for every account: **`Turf@1234`**

| Role | Email |
|---|---|
| **Admin** | **admin@turfbook.test** |
| Owner | owner1@turfbook.test |
| Owner | owner2@turfbook.test |
| Player | player1@turfbook.test |
| Player | player2@turfbook.test |
| Player | player3@turfbook.test |

## Where the token is stored, and why
The server signs a JWT (7 days) and sends it in a cookie called `token`.

- **httpOnly**: JavaScript cannot read it, so an XSS bug cannot steal it. `localStorage` can be read
  by any script on the page.
- **secure + sameSite=none** (production): sent only over HTTPS, and allowed between two domains.
  In development it is `sameSite=lax`, because localhost has no HTTPS.
- The client calls `/api/*` on its own domain and Next.js forwards it here. The cookie is then a
  *first-party* cookie, which matters because Safari and others block third-party cookies.
  CORS (`CLIENT_URL` with credentials) is also set, so direct cross-domain calls work too.
- CSRF: the API accepts only JSON bodies (except the public payment callbacks), so another website
  cannot send a change with a plain HTML form, and CORS blocks its scripts.

Each request loads the user from the database, so blocking or role changes apply immediately.

## Main design decision: slot hold + unique index
Like a bus ticket seat: pressing **Next** reserves the slot for `HOLD_MINUTES` (10) while the player pays.

```mermaid
stateDiagram-v2
    [*] --> held: Next (10 min)
    held --> paid: valid payment
    held --> expired: time is over
    held --> cancelled: released / new hold
    expired --> paid: late payment, slot still free
    paid --> approved: owner approves
    approved --> completed: owner completes
    paid --> cancelled: owner declines (refund_due)
    approved --> cancelled: owner declines (refund_due)
```

`held`, `paid`, `approved` and `completed` occupy a slot; `cancelled` and `expired` do not.

Three layers protect a slot:

1. **Route check**: `POST /bookings` first marks lapsed holds of that slot `expired`, then refuses a
   slot that is paid, or held by another player. A refused attempt keeps the player's old hold.
2. **Unique index**: two requests can both pass the check, so the database decides:

   ```js
   bookingSchema.index(
     { turf: 1, date: 1, slot: 1 },
     { unique: true, partialFilterExpression: { status: { $in: ['held', 'paid', 'approved', 'completed'] } } },
   );
   ```
   The losers get error `11000` -> `409 Someone is holding this slot`. A second partial unique index
   on `player` (status `held`) allows only one hold per player, even with parallel requests.
3. **Expiry**: every read and write compares `holdExpiresAt` with the current time. A partial index
   filter cannot use the current time, so this cannot live in the index.

A `node-cron` job marks lapsed holds `expired` every minute. It only tidies up. A MongoDB TTL index
was not used: it can run up to 60s late and it deletes the record instead of marking it.

**Release early**: Cancel and leaving the checkout page call `DELETE /bookings/:id/hold`. That is a
courtesy; the expiry is the safety net.

**Payment**: `/payments/init` needs a live hold. A validated payment that arrives after expiry is
honoured while the slot is still free and has not started. Otherwise (taken, started, released) the
payment becomes `refund_due` and the player sees "Payment received but slot was lost, refund pending".

`tests/bookings.test.js` sends 10 requests at once (one `201`, nine `409`); `tests/holds.test.js`
covers expiry, release and late payments.

## API
All paths start with `/api`. Errors look like `{ message, errors?: { field: message } }`.
Lists return `{ items, total, page, pages }` and accept `page` and `limit`.

| Method and path | Who | Purpose |
|---|---|---|
| GET /health | public | health check |
| POST /auth/register, /auth/login, /auth/google | public | sign in (register cannot create admin) |
| POST /auth/logout | public | clear cookie |
| GET /auth/me | logged in | current user |
| GET /turfs, /turfs/meta | public | list (search, area, sport, minPrice, maxPrice, sort), filter options |
| GET /turfs/:id, /turfs/:id/slots?date= | public | details, slot availability |
| GET /turfs/mine; POST /turfs; PATCH, DELETE /turfs/:id | owner | own turfs |
| POST /bookings | player | hold a slot; returns `booking.holdExpiresAt`, `serverTime` |
| DELETE /bookings/:id/hold | that player | release the hold (`released: false` if not held) |
| GET /bookings/mine, /bookings/owner | player, owner | lists |
| GET /bookings/:id | own player, turf owner, admin | details and `serverTime` |
| PATCH /bookings/:id/rate | player | rate a completed booking |
| PATCH /bookings/:id/status | owner | approve, decline, complete |
| POST /payments/init | player | get the SSLCommerz page |
| POST /payments/success, /fail, /cancel, /ipn | SSLCommerz | callbacks |
| GET /payments/mine, /payments/owner | player, owner | history |
| GET /stats/player, /stats/owner, /stats/admin | that role | dashboard numbers |
| GET /admin/users, /turfs, /bookings, /payments | admin | everything |
| PATCH /admin/users/:id, /admin/turfs/:id | admin | role, block, hide |

## Run locally
Needs Node 20.19+ and MongoDB 6+ (local or Atlas).

```bash
npm install
cp .env.example .env     # Windows: copy .env.example .env
# set JWT_SECRET (and MONGODB_URI if not local) in .env
npm run seed             # WARNING: deletes existing data
npm run dev              # http://localhost:5000/api/health
npm test                 # downloads a test MongoDB the first time
```

## Environment variables
| Name | Purpose |
|---|---|
| PORT | default 5000 (Render sets it) |
| NODE_ENV | `production` on the live server |
| MONGODB_URI | database connection string |
| JWT_SECRET | required; the server will not start without it |
| CLIENT_URL | client address: CORS and redirect after payment |
| SERVER_URL | public API address for SSLCommerz callbacks |
| HOLD_MINUTES | how long a slot is held, default 10 |
| GOOGLE_CLIENT_ID | optional; Google login is off when empty |
| SSLCZ_STORE_ID, SSLCZ_STORE_PASSWORD, SSLCZ_BASE_URL | SSLCommerz sandbox |

## Folders
`src/routes` URL to middleware to controller, `src/controllers` request logic, `src/services`
shared business logic, `src/models` Mongoose schemas, `src/middleware` auth, validation, errors,
`src/validators` zod schemas, `src/utils` small helpers, `scripts` seed, `tests` API tests.

See [DEPLOY.md](DEPLOY.md) to deploy and [LEARN.md](LEARN.md) for a Bangla walkthrough.

## Known limitations
- Reloading the checkout page releases the hold.
- A player can hold the same slot again and again; there is no cooldown.
- On Render free the cron job sleeps with the service. This is safe: the route checks do the guarding.
- After updating from a version without holds, run `npm run seed` again (the indexes changed).
- `refund_due` only marks the payment; the refund itself is done by hand in SSLCommerz.
- An owner can switch on a turf that an admin has hidden.
- Blocking an owner does not hide their turfs; the admin hides them separately.
- No rate limiting on login.
