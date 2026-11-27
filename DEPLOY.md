# Putting Kyra online

**Netlify:** see the next section. **Other hosts** (Render, Railway, Fly.io, a VPS): see "What you need" and "Steps" further down.

Nothing here has been done for you — these steps need your own accounts and may cost money. Do them when you're ready; Kyra works on one computer without them.

## Netlify (step by step)

Kyra is ready for Netlify: `netlify.toml` and Netlify's Next.js runtime are included, and the database tables are created automatically on the first visit. Netlify has no disk to keep a database on, so Kyra uses a PostgreSQL database there.

1. **Put the code on GitHub.** Unzip Kyra, then upload the `kyra` folder to a new GitHub repository (private is fine). Don't upload `node_modules`, `.next`, `data` or `.env.local` — the included `.gitignore` already leaves them out.
2. **Create the site.** On app.netlify.com: *Add new project → Import an existing project → GitHub* → pick the repository. Netlify reads `netlify.toml`; leave the build settings as they are (build command `npm run build`, publish directory `.next`). Don't deploy yet if it asks — or let it, the first deploy just won't have a database.
3. **Add a database** — one of:
   - **Netlify Database** (simplest): in the project, *Data & Storage → Database → Create a database*. Netlify gives the running site its connection string (`NETLIFY_DB_URL`); Kyra uses it automatically and creates its own tables — you don't need to write migrations or install anything. (An older Netlify DB from the Neon extension works too: it sets `NETLIFY_DATABASE_URL`, which Kyra also reads.)
   - **Supabase or Neon yourself**: copy the connection string (Supabase: *Connect → Session pooler*; Neon: the *pooled* connection string) and add it as `DATABASE_URL` in step 4.
4. **Environment variables**: *Project configuration → Environment variables → Add a variable*. Set them for **Functions** (runtime) — variables written in `netlify.toml` are *not* passed to the running app.

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | only if you didn't use Netlify DB |
   | `KYRA_ALLOW_SIGNUP` | `true` until your family/team have accounts, then `false` (invites still work) |
   | `KYRA_DEFAULT_LANGUAGE` | optional: `fr` (default) or `en` |
   | `GEMINI_API_KEY` | optional, for the assistant and photo check |

   Cookies are marked HTTPS-only automatically on Netlify; you don't need `KYRA_SECURE_COOKIES`.
5. **Deploy**: *Deploys → Trigger deploy → Deploy project*. When it's done, open `https://<your-site>.netlify.app/api/health` — it should show `{"status":"ok","database":"postgres"}`. If it says Kyra needs a PostgreSQL database, step 3 or 4 is missing — add the database or `DATABASE_URL`, then deploy again. Then open the site, create your account and your farm (or restore a backup, step 4 of "Steps" below).
6. **Your own domain** (optional): *Domain management → Add a domain*. Netlify adds HTTPS by itself.

Good to know on Netlify:
- Each request may start a fresh copy of Kyra; the first one after a quiet spell takes a second or two longer.
- Kyra keeps 2 database connections per copy. With many users at once, use your database's *pooled* connection string (Netlify DB and the Supabase session pooler already are), or set `KYRA_DB_POOL_SIZE`.
- Netlify stops a request after a time limit (10 seconds on many accounts). Ordinary pages take far less; a very large Excel import or a slow Gemini answer could hit it.
- Deploy previews of pull requests may get their own copy of a Netlify Database; your real records live on the production site.
- Photos are saved in the database, so nothing is lost between deploys.
- The demo (`Start Kyra Demo.bat`) is for your own computer only.

## What you need

1. **A database online** — PostgreSQL 15+, e.g. a free or paid **Supabase** project.
2. **Somewhere to run Kyra** that supports Node.js or Docker and gives you **HTTPS** — e.g. Render, Railway, Fly.io, or a small VPS with Caddy/Nginx.
3. Optional: a **Gemini API key** for the assistant and photo check.

## Steps

1. **Database:** in Supabase → Project Settings → Database → Connection string, copy the *Session pooler* URI (port 5432). Kyra creates its tables on first start and turns on row-level security so Supabase's public API can't read them.
2. **Environment variables** on your host:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | the connection string from step 1 |
   | `KYRA_SECURE_COOKIES` | `true` (you're on HTTPS) |
   | `KYRA_ALLOW_SIGNUP` | `true` until your family/team have accounts, then `false` (invites still work) |
   | `GEMINI_API_KEY` | optional |

   Never put these in the code or the ZIP.
3. **Run Kyra:** either `npm ci && npm run build && npm start` (Node host), or build the included `Dockerfile` (Docker host). Health check: `GET /api/health` returns `{"status":"ok"}`.
4. **Move your farm:** on the Kyra on your computer, Team & settings → **Download full backup (.json)**. On the online Kyra, create your account, then Your farms → **Restore a farm from a backup**. Everything comes across: crops, stages, feeding plans, batches, tasks, harvests, field log, sales and costs. Invite your team again (they need new accounts there).
5. **Phones:** open the online address on each phone and use "Add to Home screen". Field mode now also opens without signal.

## Backups once online

Use your database provider's backups (Supabase: Database → Backups), and download a full farm backup from Kyra now and then as a second copy.
