# ChatWave

A multi-tenant web app for running WhatsApp campaigns on Meta's WhatsApp Cloud API: connect a number, build and submit templates, import contacts, launch broadcasts and scheduled series, and answer replies. This repository holds the MVP described in [docs/ChatWave_Technical_PRD.md](docs/ChatWave_Technical_PRD.md).

## What is in the MVP

| Area | What works |
| --- | --- |
| Accounts | Email and password sign-in (Better Auth), workspaces with a switcher, five roles, invitations by email, emergency stop for all sending |
| WhatsApp numbers | Manual connection, encrypted secrets, per-number webhook URL and verify token, connection tests, token rotation, daily messaging limit |
| Media | Image upload with type sniffing, optimisation and thumbnails; usage counts; Meta handles cached per number |
| Templates | Builder with live phone preview, shared validation rules, submission to Meta, status sync by webhook, import from Meta |
| Contacts | CSV and Excel import with column mapping, consent record, number cleaning, de-duplication, tags, rule-based segments, contact profile, suppression list |
| Campaigns | Six-step wizard, frequency phases expanded into dated sends, template rotation, review with cost estimate, test send, pause, resume, cancel, editing or cancelling future sends |
| Sending | Queue with a rate limit, exactly-once claim per message, send-time checks, Meta error handling, daily cap per contact (capped sends move to the next day), sends over the number's daily limit spread across days, quick send |
| Inbox | Conversations, 24-hour window, text and image replies, templates outside the window, assignment, internal notes, STOP opt-outs |
| Alerts | In-app notices (template verdicts, finished campaigns, stopped sends, imports) and alert rules on replies, keywords, button taps or one campaign |
| Reports | Dashboard, per-send campaign results, CSV export |
| Admin console | For AIRIZZ staff: all workspaces, create a workspace and invite its owner, suspend sending, replay failed webhooks, edit Meta rates |

Not built yet: email of any kind (invitations, alerts, daily summary), WhatsApp alerts to team phones, two-factor and Google sign-in, video and document media, admin impersonation, Embedded Signup and billing. See "Known gaps" below.

## Stack

TypeScript throughout, in a pnpm workspace:

- `apps/web`: Next.js (App Router), React, Tailwind CSS, TanStack Query
- `apps/server`: NestJS on Fastify; one API runtime handles REST requests, direct Meta sends, webhook ingress/processing, and manual template sync
- `packages/contracts`: Zod schemas and pure rules shared by web and server (roles, template validation, schedule expansion)
- PostgreSQL with Drizzle ORM (no Redis/BullMQ required for the MVP)

```
apps/server/src
  kernel/     config, db, crypto, queue, storage, meta-graph (live and mock clients), http
  modules/    identity, connections, media, templates, contacts, campaigns, sending,
              inbox, webhooks, analytics, notifications, rates, admin
              (each: schema, service, controller, module, and a processor where it has queue work)
apps/web/src
  app/        routes
  components/ ui kit and the app shell
  features/   one folder per product area: hooks plus components
  lib/        API client, formatting, response types
```

Each server module owns its tables in its own `schema.ts`. Meta, storage and encryption sit behind interfaces in the kernel.

## Run it locally

You need Node.js 24, pnpm and PostgreSQL.

```bash
docker compose -f infra/docker/compose.dev.yml up -d   # only if you have no local Postgres
pnpm install
cp apps/server/.env.example apps/server/.env           # then set BETTER_AUTH_SECRET and ENCRYPTION_KEY
pnpm db:migrate
pnpm dev
```

Open http://localhost:3000, create an account, and follow the checklist on the dashboard. The API listens on port 4000 (`/health` checks PostgreSQL); the web app proxies `/api` to it.

To open the admin console, put your sign-in email in `PLATFORM_ADMIN_EMAILS` in `apps/server/.env` and restart. An "AIRIZZ admin" link then appears in the sidebar.

With the compose file, set `DATABASE_URL=postgres://chatwave:chatwave@localhost:5432/chatwave`.

### Test mode

`META_MODE=mock` (the default in `.env.example`) replaces Meta with a simulator. Any connection values are accepted, templates are approved after a few seconds, and sends produce delivery, read and reply webhooks that are signed and posted to the app's own webhook endpoint, so the whole path runs as it does in production. Nothing reaches a real phone.

- A template whose name contains `reject` is rejected.
- Numbers ending in `0000` fail as "not on WhatsApp"; numbers ending in `0001` fail as opted out of marketing.
- The inbox has a "Simulate reply" button.

### Live mode

Set `META_MODE=live` and make `API_PUBLIC_URL` an HTTPS address Meta can reach (a tunnel works for development). Then add a number in Settings → WhatsApp numbers and paste the callback URL and verify token into your Meta app.

### Everything in Docker

`infra/docker/compose.local.yml` runs PostgreSQL, migrations, the API and web app together, as an alternative to `pnpm dev`. It reads `apps/server/.env` and has its own database (reachable on localhost:5433).

```bash
docker compose -f infra/docker/compose.local.yml up -d --build
```

After that, stop and start the `chatwave-local` stack from Docker Desktop. Run the command again after changing code or `.env`.

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Builds contracts, then runs the web app and API with reload |
| `pnpm build` | Builds every package |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm smoke` | End-to-end check through the API against a running stack in test mode; creates and removes its own workspace |
| `pnpm typecheck` | Type-checks every package |
| `pnpm db:generate` | Generates a migration from the Drizzle schemas |
| `pnpm db:migrate` | Applies migrations |

## Deploying

`infra/docker` holds a queue-free MVP deployment: `server.Dockerfile`, `web.Dockerfile`, `compose.prod.yml` (Postgres, migrations, API, web and Caddy with automatic TLS) and `prod.env.example`. See [`docs/MVP_QUEUELESS.md`](docs/MVP_QUEUELESS.md) for the request flows and tradeoffs (synchronous sends/imports, in-process API scheduler, and when to reintroduce a queue).

```bash
cp infra/docker/prod.env.example infra/docker/prod.env   # then fill it in
docker compose -f infra/docker/compose.prod.yml --env-file infra/docker/prod.env up -d --build
```

Point two DNS names at the server: one for the app, one for the API (Meta's webhooks and uploaded media use the API name). `.github/workflows/ci.yml` type-checks, tests, builds and runs the smoke test on every push. Both images build and start locally. The compose stack as a whole (with domains and TLS) and the CI workflow have not been run yet.

## Known gaps against the PRD

- **Abuse protection** is a per-address rate limit on the API (tighter on sign-in) and standard security headers. There is no web application firewall, and two-factor sign-in is not built.
- **Tenant isolation** is enforced in the guard and in every query; Postgres row-level security is not set up yet.
- **Encryption** uses AES-256-GCM with a master key from the environment, not KMS envelope encryption.
- **Storage** is local disk behind a `StorageService` interface; the Cloudflare R2 driver is not written. Uploads go through the API, not a pre-signed URL.
- **Send rate limit** is one queue at 20 messages a second for all numbers, not a queue per number.
- **Launched campaigns**: the time and template of a future send can be changed, and a send can be cancelled; audience, messages and rules are fixed at launch.
- **Meta rates** start from illustrative India prices built into the code. Enter Meta's current prices in the admin console before relying on cost estimates.
- **Alerts** are in-app only. Email and WhatsApp alerts to team phones are not built.
- **Messaging limit** is read from Meta's tier for the number; sends over it are split into daily batches, most recently engaged contacts first. Contacts already messaged by another campaign that day are not counted against the limit.
- **Admin console** has no impersonation or per-workspace feature flags. Admins are named in `PLATFORM_ADMIN_EMAILS`.
- **Inbound images** are recorded as "Sent an image"; the file is not downloaded.
- **Live mode** has not been run against a real Meta account yet; only the simulator has been exercised.
