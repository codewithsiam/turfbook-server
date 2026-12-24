# Deploy TurfBook (MongoDB Atlas + Render + Vercel)

Commands work in PowerShell, Command Prompt and macOS/Linux unless noted.
Do the steps in order. You will collect two URLs:
`API` = the Render URL, `WEB` = the Vercel URL. Write them **without** a `/` at the end.

## 0. Check on your computer
Install Node 22 and Git. Then:

```bash
node -v
cd turfbook/server
npm install
npm test
```

## 1. Push two GitHub repositories
On github.com create two **empty** repositories (no README): `turfbook-server`, `turfbook-client`.

```bash
cd turfbook/server
git remote add origin https://github.com/YOUR_USERNAME/turfbook-server.git
git push -u origin main

cd ../client
git remote add origin https://github.com/YOUR_USERNAME/turfbook-client.git
git push -u origin main
```

Check on GitHub that no `.env` file was uploaded.

## 2. MongoDB Atlas
1. Sign up at mongodb.com/atlas and create a free (M0) cluster, region Singapore or Mumbai.
2. **Database Access** > add a user with a password (letters and numbers only avoids URL encoding).
3. **Network Access** > Add IP Address > `0.0.0.0/0` (Render free has no fixed IP).
4. **Connect** > Drivers > copy the string and add the database name `turfbook` before the `?`:
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/turfbook?retryWrites=true&w=majority`

## 3. Seed Atlas from your computer
This **deletes** everything in that database first.

Updating from a version without slot holds? The booking indexes changed, so run this step again.
The server stops with "Could not build database indexes" until you do.

PowerShell:
```powershell
cd turfbook/server
copy .env.example .env      # then put any JWT_SECRET value in .env
$env:MONGODB_URI="mongodb+srv://...../turfbook?retryWrites=true&w=majority"
npm run seed
Remove-Item Env:MONGODB_URI
```

macOS / Linux / Git Bash:
```bash
MONGODB_URI="mongodb+srv://...../turfbook?retryWrites=true&w=majority" npm run seed
```

## 4. Render (API)
1. render.com > **New** > **Web Service** > connect `turfbook-server`.
2. Settings:
   - Runtime: **Node**, Branch: `main`, Instance type: **Free**, Region: Singapore
   - Build command: `npm ci --omit=dev`
   - Start command: `npm start`
   - Health check path: `/api/health`
3. Generate a secret on your computer:
   `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
4. Environment variables:

| Name | Value |
|---|---|
| NODE_VERSION | `22` |
| NODE_ENV | `production` |
| MONGODB_URI | your Atlas string |
| JWT_SECRET | the generated secret |
| CLIENT_URL | `WEB` (put `http://localhost:3000` for now, fix in step 6) |
| SERVER_URL | `API`, e.g. `https://turfbook-server.onrender.com` |
| HOLD_MINUTES | `10` (optional) |
| GOOGLE_CLIENT_ID | from step 7 (may stay empty) |
| SSLCZ_STORE_ID | `testbox` or your sandbox store id |
| SSLCZ_STORE_PASSWORD | `qwerty` or your sandbox password |
| SSLCZ_BASE_URL | `https://sandbox.sslcommerz.com` |

Do not set `PORT`; Render does. Deploy, then open `API/api/health`. You should see `{"status":"ok"}`.
If Render gave a different URL than you typed in `SERVER_URL`, correct it.

### Alternative to Render: Vercel
Import `turfbook-server` on Vercel (framework preset: **Other**). `vercel.json` and `api/index.js` are
ready. Set `MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL`, `HOLD_MINUTES`, `GOOGLE_CLIENT_ID` and the three
`SSLCZ_*` variables from the table above. `NODE_ENV` and `SERVER_URL` are not needed there.

## 5. Vercel (client)
1. vercel.com > **Add New** > **Project** > import `turfbook-client` (framework: Next.js).
2. Environment variables:

| Name | Value |
|---|---|
| API_URL | `API` (the Render URL) |
| NEXT_PUBLIC_GOOGLE_CLIENT_ID | the same Google client ID, or leave it out |

3. Deploy and copy the production URL (`WEB`).

`next.config.mjs` reads `API_URL` **at build time**. After changing either variable, use
**Deployments > Redeploy**.

## 6. Connect them
In Render set `CLIENT_URL` to `WEB` (exact, no trailing slash) and save; Render redeploys.

## 7. Google sign-in
1. console.cloud.google.com > create a project.
2. **Google Auth Platform** (OAuth consent screen): External, fill the app name and email,
   then publish the app (or add your test users).
3. **Clients** (Credentials) > Create OAuth client ID > **Web application**.
4. **Authorized JavaScript origins**: add `http://localhost:3000` and `WEB`. No redirect URI is needed.
5. Put the client ID in Render (`GOOGLE_CLIENT_ID`) and Vercel (`NEXT_PUBLIC_GOOGLE_CLIENT_ID`),
   then redeploy both. The client secret is not used.

## 8. SSLCommerz sandbox
- The public test store `testbox` / `qwerty` works out of the box.
- For your own store, register at https://developer.sslcommerz.com/registration/ and use the store id
  and password from the email.
- The app sends `success_url`, `fail_url`, `cancel_url` and `ipn_url` with every payment.
  With your own store, also set the IPN URL in the sandbox merchant panel (IPN Settings):
  `API/api/payments/ipn`
- Test card: `4111 1111 1111 1111`, any future expiry, CVV `111`, OTP `111111` or `123456`.
  The gateway's test page also offers its own success and fail buttons.
- IPN cannot reach `localhost`; locally only the browser redirect confirms the payment.

## 9. Check after deploy
- [ ] `API/api/health` returns ok
- [ ] `WEB` lists 8 turfs; search, filter, sort and page work
- [ ] Log in as player, owner and admin (see README); each lands on its own dashboard
- [ ] Reload a dashboard page: you stay logged in
- [ ] Open a dashboard link while logged out: login, then back to that page
- [ ] Press Next on a slot: checkout shows a countdown; another player sees "On hold"
- [ ] Cancel: the slot is free again
- [ ] Hold again, pay with the test card, see it as `paid`
- [ ] Owner approves and completes it; player rates it
- [ ] Admin blocks a player: that player is locked out
- [ ] Google sign-in works (if configured)
- [ ] Test once on a phone
- [ ] Put the live links in both READMEs, commit and push

## Render free tier: cold start
After about 15 minutes without traffic the free service sleeps, and the next request can take
30 to 60 seconds. **Open `API/api/health` a few minutes before your demo or interview.**
