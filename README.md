# Notion-style Collaborative Workspace

A real-time, collaborative document-and-database workspace in the spirit of Notion:
nested pages, a block-based editor, databases with Table/Board/List views, public
shareable pages, server-side PDF export, version history, presence, and live
multi-user editing over WebSockets.

## Stack

- **Backend:** Bun + Express + TypeScript (`backend/`), WebSockets via the `ws` package.
- **Database:** Neon Postgres via Prisma using the Neon serverless driver adapter
  (`@prisma/adapter-neon` + `@neondatabase/serverless`). The Prisma schema
  (`backend/prisma/schema.prisma`) is the source of truth.
- **Frontend:** React + Vite + TypeScript + Tailwind CSS (`frontend/`).
- **Email:** SMTP via nodemailer (invitation emails only).
- **PDF:** server-side headless Chromium via Puppeteer.
- **Package manager:** Bun.

## Ports

- **Frontend (Vite):** `http://localhost:5173` — this is `APP_URL`. Invite and public-share
  links are built from `APP_URL` / the browser origin, so they survive a port change.
- **Backend (API + WS):** `http://localhost:4000`. The Vite dev server proxies `/api` and
  `/ws` to the backend, so the app is single-origin (no CORS, no hardcoded backend host).

## Environment

Copy [`.env.example`](.env.example) to `.env` at the repo root and fill in your own
values (the real `.env` is gitignored and never committed):

```bash
cp .env.example .env
```

- `DATABASE_URL` — Neon Postgres **pooled** connection (used at runtime via the adapter).
- `DIRECT_URL` — Neon **direct** connection (used by `prisma db push` for schema changes).
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` — SMTP credentials (invitations).
- `EMAIL_FROM` — sender address.
- `APP_URL` — frontend base URL (`http://localhost:5173`).

The backend reads the repo-root `.env` automatically (whether launched from the repo root
or from `backend/`). Secrets are never printed or committed (`.env` is gitignored).

## Setup

From the repo root:

```bash
# 0. Configure environment (fill in real values in .env)
cp .env.example .env

# 1. Install dependencies
cd backend && bun install
cd ../frontend && bun install

# 2. Generate the Prisma client and push the schema to Neon
#    (run from backend/; --env-file loads the repo-root .env)
cd ../backend
bun --env-file=../.env x prisma generate
bun --env-file=../.env x prisma db push

# 3. Seed the owner account + demo workspace
bun --env-file=../.env run src/seed.ts
```

> **Prisma + Bun note:** Bun does not run package postinstall scripts by default, so the
> Prisma client is generated explicitly with `prisma generate` (step 2). Puppeteer's
> Chromium is installed with `bun x puppeteer browsers install chrome` if it was not
> already downloaded.

> **Seed behavior:** the seed **resets** its demo workspace (`Acme HQ`) on each run —
> it deletes and recreates that workspace's content so the demo is always clean. Running
> it twice is safe and never crashes.

## Run

Two terminals:

```bash
# Terminal 1 — backend (http://localhost:4000)
cd backend
bun run src/index.ts

# Terminal 2 — frontend (http://localhost:5173)
cd frontend
bun run dev
```

Then open **http://localhost:5173**.

## Owner login

- **Email:** `nadertate@gmail.com`
- **Password:** `july161969`

The seed creates this account, a workspace **Acme HQ**, a rich "Getting started" page
(one of every block type), and a "Task tracker" database with colored select options and
Table / Board / List views. A brand-new sign-up gets its own workspace with an empty
starter page.

## Quality gates

```bash
cd backend  && bun x tsc --noEmit   # passes clean
cd frontend && bun x tsc --noEmit   # passes clean
```

## Feature map (R1–R22)

| # | Feature |
|---|---------|
| R1 | Pages + sidebar tree (create/rename/delete/nest, DnD reorder + reparent, emoji, cover, context menu) |
| R2 | Block editor (13 block types, Enter/Backspace/Tab behavior) |
| R3 | Slash command menu (filterable, keyboard-driven) |
| R4 | Markdown shortcuts (`#`, `-`, `1.`, `[]`, `>`, ```` ``` ````, …) |
| R5 | Inline rich text — marks as data, links round-trip with prefilled URL |
| R6 | Drag to reorder blocks + move to another page |
| R7 | Databases: 7 property types, Table/Board/List, board group-by drag, row-as-page |
| R8 | Real-time collaboration (every mutation broadcasts, optimistic + rollback, converges) |
| R9 | Offline indicator + auto-reconnect + full resync, presence avatars |
| R10 | Accounts (bcrypt), sessions, SMTP invitations, single-use tokens, server-side authz incl. WS |
| R11 | Quick find (Ctrl/Cmd+K) across titles and block text |
| R12 | Favorites (per-member, real-time) |
| R13 | Trash (soft delete + restore, optimistic, real-time) |
| R14 | Persistence to Neon (survives restart, ordering included) |
| R15 | Per-user undo (≥10 actions, inverse through the pipeline) |
| R16 | Seed script |
| R17 | Quality gates + this README |
| R18 | Public shared pages (read-only, server-enforced, no private leak) |
| R19 | Server-side PDF export (Puppeteer) |
| R20 | Version history (snapshots, restore as new change) |
| R21 | Duplicate (deep, independent, real-time) |
| R22 | Editor input stability (uncontrolled contentEditable, debounced persistence) |

## Architecture notes

- **One mutation pipeline.** Every REST mutation persists to Postgres and then
  `broadcastOp(workspaceId, op)` pushes the change to all connected clients in that
  workspace. Clients apply optimistically and reconcile on the echoed broadcast; on error
  they roll back and show a toast. Last-write-wins by server order.
- **Editor stability (R22).** Each text block is an **uncontrolled** `contentEditable`
  rendered from the model once on mount. Typing never round-trips through React;
  persistence is debounced. Remote changes merge into a block only while it is **not**
  focused, so in-flight input is never clobbered and the caret never jumps. Marks live in
  a `leaf[]` model (`{ text, marks }`) so bold/italic/link/color round-trip through save.
- **Ordering** uses fractional `position` doubles, so reorders are O(1) and survive restart.
- **WebSocket auth** verifies the JWT at connect and re-checks workspace membership on
  subscribe; message listeners are attached synchronously and buffered until auth resolves
  so the first `subscribe` is never dropped.
