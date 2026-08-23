# Deploying the AKU Programme Review System — for later

Don't run this yet. This is here for when you're ready to deploy. Keep it
until then.

## What you'll need (all free tiers)

1. A **GitHub** account (to hold the code Render deploys from)
2. A **Neon** account — neon.tech (database)
3. A **Render** account — render.com (hosting)
4. A **Resend** account — resend.com (email sending) — optional at first

---

## Step 1 — Put the code on GitHub

```bash
cd aku-review
git init
git add .
git commit -m "Initial AKU programme review system"
```

Create a new empty repository on github.com, then:

```bash
git remote add origin https://github.com/YOUR_USERNAME/aku-review.git
git branch -M main
git push -u origin main
```

## Step 2 — Create the database (Neon)

1. Go to neon.tech → New Project
2. Once created, go to **Connect** and copy the connection string
   (starts with `postgresql://...`)
3. Save it somewhere — you'll need it in Step 4

## Step 3 — Create the email sender (Resend) — optional, can skip for now

1. Go to resend.com/api-keys → Create API Key
2. Save the key — you'll need it in Step 4
3. If you skip this step, the app still works — it just won't actually send
   emails, and will log that clearly instead of pretending to

## Step 4 — Deploy on Render

1. Go to render.com → New → Web Service
2. Connect your GitHub account, select the `aku-review` repo
3. Fill in:
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm run start`
4. Under **Environment Variables**, add:
   - `DATABASE_URL` — the Neon connection string from Step 2
   - `AUTH_SECRET` — generate with `openssl rand -base64 32` on your machine
   - `AUTH_TRUST_HOST` — `true`
   - `RESEND_API_KEY` — the key from Step 3 (or leave blank)
   - `EMAIL_FROM` — e.g. `AKU Quality Assurance <onboarding@resend.dev>`
5. Choose the **Free** instance type
6. Click **Create Web Service**

Render will build and start the app. First load after idle periods may take
30-50 seconds (free tier spins down when unused) — that's expected, not a bug.

## Step 5 — Set up the database tables and real data

Once deployed, run these **from your own computer**, pointing at the live
Neon database (put the same `DATABASE_URL` in a local `.env.local` temporarily):

```bash
npx drizzle-kit push
npx tsx scripts/seed.ts
```

This creates the tables and loads the 3 real users + 4 real programmes.
**Save the password it prints** — that's your live admin login.

## Step 6 — Log in

Go to your Render URL (something like `aku-review.onrender.com`), choose
**Administrator**, and sign in with `admin@aku.edu` and the password from
Step 5.

---

## After that

- Add more users through the in-app Users page (admin only) — no need to
  touch the seed script again
- To move to a paid, always-on instance later (no cold-start delay), it's a
  one-click upgrade in Render's dashboard — no code changes needed
- If AKU IT later wants to move this to an institutional Azure/AWS/Google
  Cloud account, or add real SSO, that's a config change, not a rebuild
