# Deploying TWENDE GREEN to Vercel

## 1. Push the code to GitHub
The repository is `https://github.com/Jrjunior-mk/now_or_never` (branch `main`):

    git remote set-url origin https://github.com/Jrjunior-mk/now_or_never.git
    git add -A
    git commit -m "Add customer and agency recycling requests"
    git push -u origin main

## 2. Project settings in Vercel (Settings > ...)
- General > Node.js Version: **22.x** (the app uses the built-in `node:sqlite`)
- Environment Variables (Production):
  - `TWENDE_SESSION_SECRET` = a long random string (e.g. `openssl rand -hex 32`).
    Without it the app falls back to a secret that is written in the source code, so anyone could forge a login cookie.

## 3. Know the limits of this setup
The database is SQLite stored in the serverless function's temporary folder. On Vercel that means:
- Data resets when the function restarts, and different instances can hold different data.
  Sample accounts always work (they are re-seeded), but newly registered users and new requests can disappear.
- Fine for a demo. For real use, move the data layer to a hosted database (Vercel Postgres / Supabase / Neon).

Do not commit `data/` (it is already in `.gitignore`).
