# Notion-style Collaborative Workspace — Implementation Plan

> **For agentic workers:** This plan is an architecture + phase map. The authoritative
> feature contract is `prompt.md` (R1–R22). Acceptance = the browser end-to-end self-tests
> in `prompt.md` "Self-testing", driven with Playwright/Chrome. Track progress against the
> R1–R22 checklist at the bottom.

**Goal:** A real-time collaborative Notion-style workspace: nested pages, block editor,
databases with Table/Board/List views, public share links, PDF export, version history,
live multi-user collaboration, presence, offline handling.

**Architecture:** Bun + Express + TypeScript backend with a `ws` WebSocket hub; Prisma
(Neon serverless adapter) over Neon Postgres; React + Vite + Tailwind frontend. Every
mutation goes through a single server "apply mutation" pipeline that persists to Postgres
and broadcasts to all workspace members over WS. Clients apply optimistically, reconcile
on ack, roll back + toast on reject. Blocks are individual rows with a rich-text leaf model
(marks as data). The focused block is an **uncontrolled contentEditable** that owns its DOM
and serializes to the model on debounced input — never re-rendered from incoming state.

**Tech Stack:** Bun, Express, ws, Prisma + @prisma/adapter-neon + @neondatabase/serverless,
bcryptjs, jsonwebtoken, nodemailer, puppeteer, React, Vite, TailwindCSS, @dnd-kit (drag),
zustand (client store), react-router-dom.

## Global Constraints (verbatim from spec)

- Backend: Bun + Express + TypeScript in `backend/`. WebSockets via `ws`.
- DB: Neon Postgres via Prisma + `@prisma/adapter-neon` + `@neondatabase/serverless`. NOT SQLite.
  Prisma schema is source of truth. `DATABASE_URL` (pooled) for runtime; `DIRECT_URL` for `prisma db push`.
- Frontend: React + Vite + TS + Tailwind in `frontend/`, on Vite's default port 5173 (= APP_URL).
- Email: SMTP via nodemailer, invitation emails ONLY.
- Package manager: Bun (node allowed for prisma generate; note in README).
- Never print or commit secrets. `.env` is gitignored.
- `<title>` = open page title + " · " + workspace name, present from first paint; sensible titles
  on login/accept/trash/public routes; never "Vite + React".
- PDF export MUST be server-side headless Chromium (puppeteer). No html2canvas/jsPDF.
- Owner login: `nadertate@gmail.com` / `july161969`.
- Invitation self-test recipient: ONLY `nadertate+selftest@gmail.com`.
- `tsc --noEmit` passes clean in both folders. Console free of errors.
- Out of scope: AI, 3rd-party integrations, comments/mentions/notifications, templates,
  public editing, db formulas/relations/rollups/filters beyond board group-by, role tiers,
  password reset, non-image uploads, mobile/REST-API/analytics, deploy, redo.

## Data Model (Prisma) — source of truth

- **User**: id, email (unique), name, passwordHash, color, createdAt.
- **Workspace**: id, name, ownerId, createdAt.
- **Membership**: id, userId, workspaceId, createdAt. (member vs non-member only)
- **Invitation**: id, workspaceId, email, token (unique, random), invitedById, acceptedAt?, expiresAt, createdAt.
- **Page**: id, workspaceId, parentId?, title, icon?, cover?, type ('doc'|'database'|'row'),
  position (float/fractional for ordering), isDatabase, databaseId? (for rows: parent db page),
  publicId? (unique, nullable), publishedAt?, trashedAt?, trashedFromParentId?, createdAt, updatedAt.
- **Block**: id, pageId, parentBlockId? (for toggle children / indented list), type, content (Json: leaf[]),
  props (Json: {checked, language, url, emoji, color, listStart...}), position (fractional), createdAt, updatedAt.
- **DbProperty**: id, pageId (database page), name, type (text|number|select|multi_select|date|checkbox|person),
  options (Json: [{id,name,color}]), position.
- **DbView**: id, pageId (database page), name, type (table|board|list), groupByPropertyId?, position.
- **RowValue**: id, rowPageId, propertyId, value (Json). (a database row's property values)
- **Favorite**: id, userId, pageId. (per-member)
- **PageVersion**: id, pageId, snapshot (Json: {title, icon, cover, blocks}), authorId, createdAt.

Ordering uses fractional `position` (number, double precision) so reorders are O(1) and survive restart.

## WS Protocol

- Connect: `ws://<backend>/ws?token=<jwt>`. Server authenticates token → user + memberships.
  Reject (close 4401) if invalid.
- Client→Server: `{type:'subscribe', workspaceId}`, `{type:'presence', pageId}`,
  `{type:'mutation', op, payload, mutationId}` (most mutations go via REST; WS used for presence
  + receiving broadcasts; mutations are REST POSTs that the server broadcasts).
- Server→Client: `{type:'mutation', op, payload}` (broadcast of any change),
  `{type:'presence', pageId, members:[{userId,name,color}]}`, `{type:'ack', mutationId}`,
  `{type:'error', mutationId, message}`.
- Design: REST endpoints perform the write + return data AND publish a broadcast to the workspace
  room (excluding origin socket optionally, but origin already applied optimistically). Single
  `broadcast(workspaceId, message, exceptUserConn?)` in the hub. Last-write-wins via updatedAt.

## File Structure

### backend/
- `package.json`, `tsconfig.json`, `.env` (root, shared)
- `prisma/schema.prisma`
- `src/db.ts` — Prisma client w/ Neon adapter
- `src/env.ts` — typed env loader
- `src/index.ts` — Express app + HTTP server + WS attach + route mounting
- `src/auth.ts` — hashing, JWT sign/verify, auth middleware, requireMember
- `src/ws/hub.ts` — connection registry, rooms, broadcast, presence
- `src/routes/auth.ts` — signup, login, me
- `src/routes/workspace.ts` — get workspace tree, members, invite, accept
- `src/routes/pages.ts` — page CRUD, move, icon/cover, duplicate, trash, restore, favorite, share
- `src/routes/blocks.ts` — block CRUD, move, reorder
- `src/routes/database.ts` — properties, views, rows, row values
- `src/routes/versions.ts` — list, get, restore
- `src/routes/public.ts` — public page by publicId (no auth)
- `src/routes/pdf.ts` — server-side puppeteer PDF
- `src/routes/upload.ts` — image upload (to backend/uploads, served static)
- `src/services/email.ts` — nodemailer invite email
- `src/services/duplicate.ts` — deep page duplicate
- `src/services/render.ts` — page → print HTML for PDF
- `src/services/version.ts` — snapshot logic
- `src/seed.ts` — seed owner + workspace + demo content
- `src/shared/` — shared types (also imported by frontend via relative or copy)

### frontend/
- `package.json`, `tsconfig.json`, `vite.config.ts`, `tailwind.config.js`, `postcss.config.js`, `index.html`
- `src/main.tsx`, `src/App.tsx`, `src/index.css`
- `src/lib/api.ts` — REST client (token header)
- `src/lib/ws.ts` — WS client w/ reconnect + resync
- `src/lib/types.ts` — shared types (mirror of backend/src/shared)
- `src/store/store.ts` — zustand store: workspace, pages, blocks, optimistic + reconcile, undo stack
- `src/store/undo.ts` — per-user undo stack (inverse mutations)
- `src/lib/richtext.ts` — leaf[] <-> HTML serialize/parse (R5/R22 core)
- `src/components/auth/` — Login, Signup, AcceptInvite
- `src/components/layout/` — Sidebar (tree + DnD + favorites + trash entry), Topbar (presence, share, title)
- `src/components/editor/` — Editor, Block, BlockText (uncontrolled CE), SlashMenu, SelectionToolbar, LinkEditor
- `src/components/database/` — DatabaseView, TableView, BoardView, ListView, PropertyEditor, RowModal
- `src/components/overlays/` — QuickFind, ShareDialog, VersionHistory, Trash, EmojiPicker, Toasts
- `src/components/public/` — PublicPage (read-only)
- `src/pages routes` via react-router: `/`, `/login`, `/signup`, `/accept`, `/p/:publicId`, `/trash`

## Phases (build order — vertical slice first)

- **P0 Scaffold:** dirs, package.json x2, tsconfig x2, tailwind/vite, prisma schema, db push, generate.
- **P1 Vertical slice:** auth (signup/login/me, hashed, JWT), workspace+1 page, sidebar list, open page,
  one paragraph block editable + persisted, WS broadcast → second window sees edit. Commit.
- **P2 Editor depth:** all block types (R2), slash menu (R3), markdown shortcuts (R4), inline rich text +
  marks + links (R5), Enter/Backspace/Tab behavior, block drag reorder + cross-page move (R6),
  input stability (R22). Commit.
- **P3 Pages/tree:** nesting, sidebar DnD reorder + reparent, emoji/cover, context menu, duplicate (R21),
  trash + restore (R13), favorites (R12), search (R11). Commit.
- **P4 Databases:** properties (7 types), Table/Board/List views, board group-by + card drag, row-as-page (R7). Commit.
- **P5 Collab/infra:** presence + offline/reconnect/resync (R8/R9), undo (R15), version history (R20). Commit.
- **P6 Sharing/export:** public pages (R18), PDF export (R19), invitations + email (R10). Commit.
- **P7 Seed + polish:** seed script (R16), design pass, titles, empty/loading/error states, XSS safety. Commit.
- **P8 Self-test:** run every spec self-test in a real browser; fix; `tsc --noEmit`; seed twice; console clean.

## Key risk mitigations

- **R22 input stability:** Each text block = one `contentEditable` div rendered ONCE from model
  (`dangerouslySetInnerHTML` on mount only, via a keyed uncontrolled component). On input: debounce
  300ms → serialize DOM → model → PATCH. Incoming WS edits to the *focused* block are ignored
  (skip if `document.activeElement` is inside it); applied to unfocused blocks by re-rendering.
- **R5 marks as data:** leaf model `{text, marks:[{type,value?}]}`. Link mark carries `value`=URL.
  Serializer builds nested `<strong><em>...<a href>` spans; parser walks DOM Text nodes accumulating
  active marks. Link editor reads mark.value to prefill.
- **Ordering survives restart:** fractional `position` doubles; new item between a,b = (a+b)/2; append = max+1.
- **Convergence:** last-write-wins by server `updatedAt`; broadcast authoritative payload; clients replace.
- **Auth on WS:** token in query; verified at upgrade; per-message membership re-check.

## R1–R22 Checklist (mark as verified via browser)

- [ ] R1 Pages + sidebar tree (create/rename/delete/nest, DnD reorder+reparent, emoji, cover, context menu)
- [ ] R2 Block editor (all types, Enter/Backspace/Tab)
- [ ] R3 Slash menu (filter, keyboard)
- [ ] R4 Markdown shortcuts
- [ ] R5 Inline rich text (marks as data, links round-trip + prefill)
- [ ] R6 Block drag reorder + cross-page move (persists)
- [ ] R7 Databases (7 prop types, Table/Board/List, board group-by drag, row-as-page)
- [ ] R8 Real-time collab (every mutation syncs, optimistic + rollback, converge)
- [ ] R9 Offline indicator + reconnect + resync + presence
- [ ] R10 Accounts/auth/invite (hashed pw, sessions, SMTP invite, token single-use, server authz incl WS)
- [ ] R11 Search (Ctrl/Cmd+K quick find)
- [ ] R12 Favorites (per-member, real-time)
- [ ] R13 Trash (soft delete + restore, optimistic, real-time)
- [ ] R14 Persistence (survives restart incl ordering)
- [ ] R15 Per-user undo (>=10, inverse via pipeline, skips missing)
- [ ] R16 Seed script (owner + workspace + demo, idempotent-safe)
- [ ] R17 Quality gates (tsc clean, README)
- [ ] R18 Public shared pages (server-enforced read-only, no private leak, unguessable id)
- [ ] R19 PDF export (server-side puppeteer, real multi-page pdf)
- [ ] R20 Version history (snapshots, restore as new change, real-time)
- [ ] R21 Duplicate (deep incl sub-pages, independent, real-time)
- [ ] R22 Editor input stability
