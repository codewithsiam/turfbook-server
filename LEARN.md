# TurfBook শেখার গাইড (বাংলায়)

এই ফাইল পড়লে তুমি interview-তে বা video-তে পুরো project বুঝিয়ে বলতে পারবে।

## ০. এক মিনিটে পুরো project
Browser → **Next.js (client)** → `/api/*` rewrite → **Express (server)** → **MongoDB**।
টাকা দেওয়ার সময়: server → **SSLCommerz** → আবার server (callback) → validation → client-এর page।

তিনটা role: `player` (booking করে), `owner` (turf চালায়), `admin` (সব দেখে)।

একটা request server-এর ভিতরে যে পথে যায় (এটা মুখস্থ রাখো):

```
app.js (helmet, cors, json, cookie)
  → routes/*.js → verifyToken → verifyRole → validate(zod)
  → controllers/*.js → services / models → MongoDB
  → কোনো error হলে middleware/errorHandler.js
```

## ১. server folder

### root ফাইল
| ফাইল | কাজ |
|---|---|
| `package.json` | dependency আর script (`start`, `dev`, `seed`, `test`)। `"type": "module"` মানে `import` syntax |
| `.env.example` | কোন কোন secret লাগে তার নমুনা। আসল `.env` git-এ যায় না |
| `README.md`, `DEPLOY.md` | পরিচিতি আর deploy-এর ধাপ |

### `src/`
- `index.js`: আগে database connect, cron চালু, তারপর `listen`। connect না হলে server চালুই হয় না।
- `app.js`: Express app বানায়। আলাদা রাখা হয়েছে যাতে test port না খুলেই app চালাতে পারে।
  `trust proxy` (Render-এর proxy-র পিছনে), `helmet` (security header), `cors` (শুধু `CLIENT_URL`)।

### `src/config/`
- `env.js`: সব environment variable এক জায়গায় পড়ে। `JWT_SECRET` না থাকলে সাথে সাথে error।
- `db.js`: Mongoose connect করে, আর `model.init()` দিয়ে **index তৈরি শেষ হওয়া পর্যন্ত অপেক্ষা** করে।
  কারণ unique index না থাকলে double booking আটকাবে না।

### `src/models/` (database-এর আকার)
- `User.js`: name, email (unique), `passwordHash` (`select: false`, তাই ভুলেও response-এ যায় না), `googleId`, role, `isBlocked`।
- `Turf.js`: owner, sport, area, price, `openHour`/`closeHour`, rating, `isActive` (লুকানো/দেখানো)।
- `Booking.js`: player, owner, turf, `date`, `slot`, `price` (booking-এর সময়ের দাম), `status`, `holdExpiresAt`। **সবচেয়ে গুরুত্বপূর্ণ দুটা unique partial index এখানে।**
- `Payment.js`: amount, `tranId` (unique), `valId`, `status` (`initiated, paid, failed, cancelled, refund_due`)।

### `src/middleware/`
- `auth.js`: `verifyToken`, `optionalAuth`, `verifyPlayer`, `verifyOwner`, `verifyAdmin`।
- `validate.js`: zod দিয়ে `body`/`query`/`params` check করে পরিষ্কার data `req.data`-তে রাখে।
  (Express 5-এ `req.query` বদলানো যায় না, তাই আলাদা জায়গা।)
- `errorHandler.js`: সব error এক জায়গায়। `11000` → 409, `CastError` → 400, বাকি অজানা → 500।
  client কখনো stack trace দেখে না। Express 5-এ `async` function-এ `throw` করলেই এখানে আসে।

### `src/validators/`
`common.js` (ObjectId, pagination), `auth.js`, `turf.js`, `booking.js`, `payment.js`, `admin.js`।
প্রতিটা endpoint কী কী নিতে পারবে তার তালিকা। তালিকার বাইরের field ফেলে দেওয়া হয়, তাই কেউ `owner` বা `price` পাঠিয়ে কিছু বদলাতে পারে না।

### `src/routes/`
URL → কোন middleware → কোন controller। `index.js` সব router জোড়া লাগায়।
`auth.js`, `turfs.js`, `bookings.js`, `payments.js`, `stats.js`, `admin.js`।
`turfs.js`-এ `/mine` অবশ্যই `/:id`-এর আগে, না হলে "mine" কে id ভাববে।

### `src/controllers/` (request-এর আসল কাজ)
- `authController.js`: register, login, Google login, logout, me।
- `turfController.js`: public list (search/filter/sort/pagination), details, slots, owner CRUD।
- `bookingController.js`: hold, list, release, approve/decline/complete, rate।
- `paymentController.js`: payment শুরু, SSLCommerz-এর চারটা callback, history।
- `statsController.js`: dashboard-এর সংখ্যা আর chart।
- `adminController.js`: user role/block, turf hide, সব booking আর payment।

### `src/services/` (একাধিক জায়গায় লাগে এমন logic)
- `google.js`: Google ID token verify।
- `holds.js`: মেয়াদ শেষ hold-কে `expired` করে, আর প্রতি মিনিটের cron চালায়।
- `rating.js`: booking থেকে turf-এর average rating হিসাব।
- `sslcommerz.js`: gateway-র দুটা API call (session তৈরি, validation)।
- `confirmPayment.js`: payment সত্যি কিনা যাচাই করে booking `paid` করে।
- `monthlyChart.js`: গত ৬ মাসের chart data (খালি মাসে ০)।

### `src/utils/` (ছোট helper)
`ApiError.js` (status সহ error), `token.js` (JWT আর cookie), `time.js` (Dhaka সময়),
`paginate.js` (`{items,total,page,pages}`), `regex.js` (search text নিরাপদ করা)।

### `api/index.js`, `vercel.json`
Server Vercel-এ চললে শুরু এখান থেকে। Vercel-এ সবসময় চালু server থাকে না, প্রতিটা request-এ function চলে।
তাই database connection একবার করে রেখে দেয়। cron এখানে চলে না, তবু নিরাপদ, কারণ route নিজেই hold-এর সময় দেখে।

### `scripts/seed.js`
সব data মুছে demo data বসায়। তারিখগুলো আজকের সাপেক্ষে, তাই যেদিনই চালাও chart আর upcoming booking থাকবে।
production-এ `--force` ছাড়া চলে না।

### `tests/`
`helpers.js` (memory-তে MongoDB), `auth`, `turfs`, `bookings`, `holds`, `payments`, `admin` test। `npm test`।
SSLCommerz-কে `fetch` mock করে নকল করা হয়।

## ২. client folder
| ফাইল | কাজ |
|---|---|
| `next.config.mjs` | `/api/*` request Express-এ পাঠায় (rewrite) |
| `postcss.config.mjs`, `jsconfig.json` | Tailwind চালু, আর `@/` মানে `src/` |

### `src/app/` (folder-ই URL)
| folder/ফাইল | page |
|---|---|
| `layout.js`, `globals.css` | সব page-এর কাঠামো (header, footer, font, রং) |
| `page.js` | home: search আর top rated turf |
| `error.js`, `not-found.js`, `icon.svg` | error page, 404, tab-এর icon |
| `(auth)/login`, `(auth)/register` | login আর register। `(auth)` bracket মানে URL-এ আসে না |
| `turfs/page.js`, `turfs/[id]/page.js` | turf list আর details (slot বাছাই, booking) |
| `checkout/[id]/page.js` | hold-এর countdown, Pay আর Cancel |
| `payment/refund/page.js` | টাকা এসেছে কিন্তু slot হারিয়েছে |
| `payment/success`, `fail`, `cancel` | gateway থেকে ফিরে আসার page |
| `dashboard/page.js` | role দেখে নিজের dashboard-এ পাঠায় |
| `dashboard/player/*` | overview, bookings, history, payments |
| `dashboard/owner/*` | overview, turfs (list, new, edit), bookings, earnings |
| `dashboard/admin/*` | overview, users, turfs, bookings, payments |

প্রতিটা dashboard-এর `layout.js` নিজের menu দিয়ে `DashboardShell` বসায়।

### `src/components/`
| ফাইল | কাজ |
|---|---|
| `Header`, `Footer`, `AuthShell` | উপরের menu, নিচের অংশ, login/register-এর কাঠামো |
| `GoogleButton` | Google sign-in button (env না থাকলে দেখায় না) |
| `PrivateRoute` | login/role না থাকলে সরিয়ে দেয় |
| `DashboardShell`, `StatsOverview`, `BarChartCard` | dashboard menu, stat card, recharts chart |
| `ListSection`, `DataTable`, `Pagination` | server list-এর table, filter, page বদল |
| `TurfCard`, `TurfImage`, `CourtArt`, `TopRated`, `TurfFilters`, `TurfForm` | turf দেখানো, ছবি না থাকলে আঁকা court, filter, তৈরি/edit form |
| `BookingPanel`, `SlotPicker` | তারিখ+slot বাছা, Next |
| `Checkout`, `HoldTimer`, `BookingSummary` | checkout page, mm:ss countdown, booking-এর সারাংশ |
| `PaymentResult` | booking-এর আসল status server থেকে পড়ে দেখায় |
| `Field`, `ConfirmDialog`, `StatusBadge`, `States` | input, নিশ্চিতকরণ, status-এর রং, loading/empty/error |

### `src/lib/`, `src/hooks/`, `src/providers/`
- `lib/api.js`: সব API call এক জায়গায়, error-কে `ApiError` বানায়।
- `lib/schemas.js`: client-এর zod schema (দ্রুত feedback-এর জন্য, আসল নিরাপত্তা server-এ)।
- `lib/format.js`: টাকা, সময়, তারিখ দেখানো। `lib/columns.js`: table-এর column।
- `lib/forms.js`: server-এর field error form-এ দেখায়। `lib/redirect.js`: বাইরের site-এ redirect আটকায়।
- `hooks/useHold.js`: server-time countdown আর page ছাড়লে hold release।
- `hooks/useAuth.js`: বর্তমান user (`/auth/me`), login-এর পরের কাজ, logout।
- `hooks/useAction.js`: যেকোনো পরিবর্তনের button, শেষে data refresh। `hooks/usePay.js`: payment page-এ নেয়।
- `providers/QueryProvider.js`: TanStack Query setup।

## ৩. JWT + role middleware: ধাপে ধাপে
**Login:**
1. client `POST /api/auth/login` পাঠায়।
2. `validate` zod দিয়ে check করে।
3. controller email দিয়ে user খোঁজে, `bcrypt.compare` দিয়ে password মেলায়। (database-এ password নয়, hash থাকে।)
4. `setAuthCookie`: `jwt.sign({ sub: userId })`, ৭ দিন, `httpOnly` cookie `token`।

**পরের প্রতিটা private request:**
1. browser নিজে থেকেই cookie পাঠায়।
2. `verifyToken`: cookie নেই বা signature ভুল বা মেয়াদ শেষ → **401**।
3. token-এর `sub` দিয়ে database থেকে user আনে। `isBlocked` হলে **403**।
4. `req.user = user`।
5. `verifyOwner`/`verifyAdmin`/`verifyPlayer`: role না মিললে **403**, token ঠিক থাকলেও।
6. তারপর **ownership check**: owner হলেই হবে না, turf-টা *তার* হতে হবে (`turf.owner.equals(req.user._id)`)।

**মনে রাখো:** 401 = "তুমি কে জানি না", 403 = "জানি, কিন্তু অনুমতি নেই"।

token-এ role রাখিনি কেন? রাখলে admin block বা role বদলালেও পুরনো token ৭ দিন কাজ করত।
প্রতিবার database থেকে পড়ায় সাথে সাথে কার্যকর হয়।

`localStorage` নয় কেন? page-এর যেকোনো script তা পড়তে পারে (XSS)। `httpOnly` cookie JavaScript পড়তে পারে না।

**Google login:** button থেকে Google একটা ID token (`credential`) দেয় → server Google-এর signature আর
`audience` (আমাদের client id) যাচাই করে → `email_verified` না হলে বাতিল → নিজের JWT দেয়।
ওই email-এ আগে password account থাকলে 409, যাতে কেউ অন্যের account দখল করতে না পারে।

**Cross-domain:** client নিজের domain-এর `/api` তে call করে, Next.js সেটা Render-এ পাঠায়। তাই cookie first-party,
Safari block করে না। production-এ `secure` + `sameSite: 'none'` আর CORS `credentials: true`ও রাখা আছে।

**Frontend private route:** `PrivateRoute` আগে `/auth/me`-র উত্তরের জন্য অপেক্ষা করে (তাই reload করলে
login-এ ছিটকে যায় না)। user না থাকলে `/login?redirect=...`, login শেষে সেই page-এ ফেরে।
এটা শুধু UX; আসল পাহারা server-এ।

## ৪. মূল design: slot hold + unique index
বাসের ticket-এর seat hold-এর মতো: slot বেছে **Next** চাপলে ১০ মিনিট (`HOLD_MINUTES`) slot-টা শুধু তোমার।
এর মধ্যে টাকা দিতে হবে।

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

`held`, `paid`, `approved`, `completed` slot আটকে রাখে। `cancelled` আর `expired` রাখে না।

### Hold ধাপে ধাপে (`POST /api/bookings` `{turf, date, slot}`)
1. `verifyToken` + `verifyPlayer`।
2. turf active কিনা, slot খোলা সময়ে কিনা, সময় পেরিয়ে গেছে কিনা (Dhaka = UTC+6), ৩০ দিনের বেশি দূরে কিনা।
3. `expireHolds`: এই slot-এর আর এই player-এর মেয়াদ শেষ hold → `expired`।
4. slot `paid/approved/completed` হলে, বা **অন্য কেউ** hold করে রাখলে → 409।
5. এবার player-এর আগের hold `cancelled` (একজন player-এর একটাই hold)। check-এর পরে করা হয়, যাতে
   ব্যর্থ চেষ্টায় আগের hold হারিয়ে না যায়।
6. `Booking.create` → `held`, `holdExpiresAt = এখন + ১০ মিনিট`। response-এ `serverTime`-ও যায়।

### তিন স্তরের পাহারা
| স্তর | কী করে | কেন লাগে |
|---|---|---|
| route check | পরিষ্কার error message দেয় | সাধারণ অবস্থার জন্য |
| unique index | একই সাথে আসা request-এর মধ্যে একজনকে জেতায় | check আর insert-এর মাঝের ফাঁক বন্ধ করে |
| expiry | `holdExpiresAt` পেরোলে slot খালি ধরা হয় | কেউ browser বন্ধ করে চলে গেলেও slot আটকে থাকে না |

দুটা request একই millisecond-এ এলে:
| সময় | Request A | Request B |
|---|---|---|
| t1 | check: খালি | |
| t2 | | check: খালি (A এখনো save করেনি) |
| t3 | insert → সফল (201) | |
| t4 | | insert → **E11000 duplicate key** → 409 |

```js
{ turf: 1, date: 1, slot: 1 },
{ unique: true, partialFilterExpression: { status: { $in: ['held','paid','approved','completed'] } } }
```
`partial` মানে `cancelled`/`expired` document index-এর বাইরে, তাই history থাকে আবার slot-ও খালি হয়।
আরেকটা partial unique index আছে `{ player: 1 }` (শুধু `held`): একজন player parallel request পাঠালেও একটাই hold থাকে।
test-এ ১০ জন একসাথে পাঠালে ১টা 201, ৯টা 409।

### filter-এ current time লেখা যায় না কেন?
partial index-এর filter index বানানোর সময়ই ঠিক হয়ে যায়; "`holdExpiresAt` এখনকার চেয়ে বড়" বলা যায় না,
কারণ "এখন" প্রতি মুহূর্তে বদলায়। তাই মেয়াদ শেষ hold-ও index-এ থেকে যায়, যতক্ষণ না status বদলাই।
এজন্য নতুন hold বানানোর ঠিক আগে একই route-এ সেগুলো `expired` করি।

### cron কেন, শুধু TTL index নয় কেন?
`node-cron` প্রতি মিনিটে মেয়াদ শেষ hold-কে `expired` বানায় (`services/holds.js`)। এটা শুধু গোছানোর কাজ;
নিরাপত্তা route-এর check-এ। তাই Render free ঘুমিয়ে পড়লে cron থেমে গেলেও সমস্যা নেই।
TTL index ৬০ সেকেন্ড পর্যন্ত দেরি করতে পারে, আর document **মুছে** ফেলে, status বদলায় না।

### আগেভাগে ছেড়ে দেওয়া
Cancel button বা checkout page ছাড়লে `DELETE /api/bookings/:id/hold`। শুধু নিজের `held` booking;
`paid` booking কখনো ছোঁয়া হয় না। এটা ভদ্রতা মাত্র, আসল safety net হলো expiry।

- `beforeunload`-এর বদলে `pagehide`: mobile-এ `beforeunload` প্রায়ই চলে না, আর `pagehide` back/forward cache নষ্ট করে না।
- **gateway-তে যাওয়ার সময় release করা হয় না** (`keep` ref), না হলে টাকা দেওয়ার আগেই slot চলে যেত।
- React StrictMode development-এ দুবার mount করে, তাই release একটু পরে (`setTimeout`) চালানো হয়, আবার mount হলে বাতিল।
- reload করলেও hold ছেড়ে যায়; page সেটা বলে দেয়।

### server-time দিয়ে countdown
user-এর ঘড়ি ভুল হতে পারে। server `serverTime` পাঠায়, client `offset = serverTime - Date.now()` রাখে,
আর `holdExpiresAt - (Date.now() + offset)` দেখায়। ০ হলে "Time expired, slot released", তারপর slot picker-এ ফেরে।
slot picker-এ অন্যের hold হলুদ "On hold"; TanStack Query প্রতি ১৫ সেকেন্ডে refetch করে।

### Status বদল
owner-এর approve/decline/complete `findOneAndUpdate({ _id, owner, status: ... })` দিয়ে: check আর update
**একটাই atomic কাজ**, তাই দুবার click করলেও একবারই হয়। owner শুধু payment হওয়া booking দেখে।

## ৫. Payment flow
1. "Pay" → `POST /payments/init`। hold এখনো live না হলে 409। server `tranId` বানায়, দাম **database থেকে** নেয়।
2. SSLCommerz-এ session চায় → `GatewayPageURL` পায় → browser সেখানে যায়।
3. টাকা দিলে SSLCommerz browser দিয়ে `/payments/success`-এ POST করে, আর আলাদাভাবে server-কে `/ipn` পাঠায়।
4. callback-কে **বিশ্বাস করি না** (যে কেউ POST করতে পারে)। `val_id` দিয়ে SSLCommerz-এর validation API-কে জিজ্ঞেস করি।
5. মেলাই: status `VALID/VALIDATED`, আমাদের `tran_id`, একই amount, `BDT`।
6. booking `held` বা `expired` → `paid` (atomic)।
7. success আর IPN একসাথে এলেও একবারই কাজ হয় (idempotent)।
8. server 303 redirect করে `/payment/success|fail|cancel|refund?booking=ID`-তে।

### দেরিতে payment এলে (late payment)
| অবস্থা | ফল |
|---|---|
| hold শেষ, slot এখনো খালি, খেলার সময় শুরু হয়নি | `paid` (টাকা নিয়েছি, slot দেওয়াই ভালো) |
| এর মধ্যে অন্য কেউ slot নিয়েছে (unique index `11000`) | `refund_due` |
| slot-এর সময় শুরু হয়ে গেছে | `refund_due` |
| hold release/cancel করা হয়েছিল | `refund_due` |
| একই booking-এ দ্বিতীয়বার টাকা | `refund_due` |

`refund_due` হলে player দেখে "Payment received but slot was lost, refund pending", admin payments list-এ দেখে,
আর refund হাতে করতে হয়।

`fail`/`cancel` হলে booking `held`-ই থাকে, সময় বাকি থাকলে আবার চেষ্টা করা যায়।
owner paid booking decline করলেও payment `refund_due`। আয় হিসাবে শুধু `paid` ধরা হয়।

## ৬. সম্ভাব্য interview প্রশ্ন
**Q: Authentication আর authorization-এর পার্থক্য?**
কে তুমি (`verifyToken`) বনাম কী করতে পারো (`verifyOwner`, ownership check)।

**Q: CSRF থেকে কীভাবে বাঁচো?**
API শুধু JSON নেয়; অন্য site থেকে JSON পাঠাতে গেলে CORS preflight লাগে, যা আটকে যায়। সাধারণ HTML form-এর body পড়াই হয় না।

**Q: NoSQL injection?**
`{"email":{"$ne":null}}` পাঠালে zod বলে "string চাই" → 400।

**Q: price client থেকে নাও না কেন?** তাহলে কেউ ১ টাকায় book করত।

**Q: search/filter server-এ কেন?** সব data browser-এ আনা ধীর, আর pagination ভুল হয়।

**Q: `date` string রাখলে কেন?** slot হলো Bangladesh-এর ক্যালেন্ডার দিন+ঘণ্টা; `Date` রাখলে server-এর timezone দিয়ে দিন বদলে যেতে পারত।

**Q: index ছাড়া অন্য উপায়?** transaction বা distributed lock (Redis)। এই ক্ষেত্রে unique index সবচেয়ে সহজ আর নির্ভরযোগ্য।

**Q: Hold কেন? সরাসরি payment নয় কেন?** না হলে দুজন একই সাথে টাকা দিত, একজনকে refund করতে হতো।

**Q: browser বন্ধ করে দিলে?** release request না-ও যেতে পারে; ১০ মিনিট পরে expiry নিজেই slot খালি করে।

**Q: cron বন্ধ থাকলে?** কিছু ভাঙে না। query আর create route নিজেরাই `holdExpiresAt` দেখে।

**Q: cancel করা আর expired-এর পার্থক্য?** `cancelled` মানে ছেড়ে দেওয়া হয়েছে, `expired` মানে সময় শেষ। expired-এ দেরিতে টাকা এলে slot খালি থাকলে মানা হয়।

**Q: booking থাকা turf delete করা যায় না কেন?** history আর payment record অনাথ হয়ে যাবে; তাই hide।

**Q: আরও সময় পেলে কী করতে?** auto refund, login rate limit, email notification, client-side test।

**Q: AI ব্যবহার করেছ?** সত্যি বলো, তারপর দেখাও তুমি code বোঝো: এই গাইডের ৩ আর ৪ নম্বর অংশ নিজের ভাষায় বলতে পারা চাই।

## ৭. video-র জন্য ক্রম
1. demo (তিন role) → 2. architecture ছবি → 3. JWT middleware → 4. slot hold আর double booking (`npm test` দেখাও) → 5. payment → 6. deploy।
