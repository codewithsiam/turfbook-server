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
- **player**: search turfs, book a slot, pay, cancel an unpaid booking, rate a finished one.
- **owner**: manage own turfs, approve / decline / complete bookings, see earnings.
- **admin**: change roles, block users, hide turfs, see all bookings and payments.

## Features
- Email/password and Google sign-in; JWT in an httpOnly cookie; role middleware.
- Turf search, filters, sorting and pagination, all done in the database.
- Hourly slots per date (Bangladesh time), up to 30 days ahead.
- No double booking; unpaid bookings hold a slot for 15 minutes.
- SSLCommerz sandbox payment, verified with the SSLCommerz validation API.
- Dashboard stats with a 6 month chart for every role.

Booking status flow:

```
pending --pay--> paid --approve--> approved --complete--> completed
   |              |                   |
   +--cancel /    +-----decline-------+--> cancelled (payment becomes refund_due)
      expired --> cancelled
```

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

## Design decision: the no-double-booking index
Checking "is the slot free?" and then saving is not enough: two requests can both pass the check
before either has saved. So the database enforces the rule:

```js
bookingSchema.index(
  { turf: 1, date: 1, slot: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['pending', 'paid', 'approved', 'completed'] } } },
);
```

- **Unique**: MongoDB accepts only one of the competing inserts; the others get error `11000`,
  which the API returns as `409 This slot is already booked`.
- **Partial**: cancelled bookings are not in the index, so a cancelled slot can be booked again and
  the cancelled record is still kept as history. (`$in` in a partial index needs MongoDB 6+.)

The route also checks first, only to give a friendly answer in the normal case.
`tests/bookings.test.js` sends 10 requests at once and gets exactly one `201` and nine `409`.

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
| POST /bookings | player | hold a slot |
| GET /bookings/mine, /bookings/owner | player, owner | lists |
| GET /bookings/:id | own player, turf owner, admin | details |
| PATCH /bookings/:id/cancel, /rate | player | cancel pending, rate completed |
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
| GOOGLE_CLIENT_ID | optional; Google login is off when empty |
| SSLCZ_STORE_ID, SSLCZ_STORE_PASSWORD, SSLCZ_BASE_URL | SSLCommerz sandbox |

## Folders
`src/routes` URL to middleware to controller, `src/controllers` request logic, `src/services`
shared business logic, `src/models` Mongoose schemas, `src/middleware` auth, validation, errors,
`src/validators` zod schemas, `src/utils` small helpers, `scripts` seed, `tests` API tests.

See [DEPLOY.md](DEPLOY.md) to deploy and [LEARN.md](LEARN.md) for a Bangla walkthrough.

## Known limitations
- `refund_due` only marks the payment; the refund itself is done by hand in SSLCommerz.
- An owner can switch on a turf that an admin has hidden.
- Blocking an owner does not hide their turfs; the admin hides them separately.
- No rate limiting on login.
