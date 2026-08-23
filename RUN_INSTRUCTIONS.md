# Running the AKU Programme Review System — locally

Tested and working end to end (login, dashboard, workflow timeline, stage
advance, email logging). Follow these exactly.

## 1. One-time setup

```bash
cd aku-review
npm install
cp .env.example .env.local
```

Open `.env.local` and fill in:
- `DATABASE_URL` — your Neon connection string (from neon.tech dashboard → Connect)
- `AUTH_SECRET` — run `openssl rand -base64 32` and paste the output
- `RESEND_API_KEY` — from resend.com/api-keys (leave blank for now if you don't have one yet — emails will be logged as "not sent" instead of silently failing)

## 2. Create the database tables

```bash
npx drizzle-kit push
```

## 3. Load the real seed data (3 users, 4 real programmes, 20-step workflow, 11 email templates)

```bash
npx tsx scripts/seed.ts
```

This prints a default password — **save it**, you'll need it to log in.

## 4. Run it

```bash
npm run dev
```

Open **http://localhost:3000**. Log in with:
- `admin@aku.edu` — QTL Director (full access)
- `farah.naz@aku.edu` — Pakistan region
- `angelus@aku.edu` — East Africa region

All three use the password printed in step 3.

---

## What to check first

- Dashboard shows programme counts and current stage per programme
- Click into a programme → full 20-step Policy 030 timeline, Completed/Current/Upcoming
- As admin, "Mark complete & advance" moves the cycle to the next stage
- "Send [Tx] email" attempts a real send — if `RESEND_API_KEY` is blank, it will
  honestly show "not sent" with the reason, logged in the Communications log
  at the bottom of the programme page — it will never claim success falsely
- Log in as Farah Naz — she only sees Pakistan programmes; `/admin/users` redirects her away

## If something doesn't start

- `npx drizzle-kit push` failing → check `DATABASE_URL` is correct and Neon project is awake
- Login fails immediately → check `AUTH_SECRET` is set in `.env.local`
- Emails always "fail" → expected until `RESEND_API_KEY` is set; this is by design, not a bug
