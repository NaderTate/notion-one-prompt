# Build task: A real-time collaborative Notion-style workspace

Build a real-time collaborative document-and-database workspace in the style of Notion, with nested pages, a block-based editor, databases with multiple views, public shareable pages, page export, version history, and live multi-user collaboration, in this directory. This brief is the complete specification: work autonomously from it alone, and treat the numbered requirements as the contract your build will be judged against, literally as written.

## Stack (non-negotiable)

- **Backend:** Bun runtime + Express + TypeScript, in `backend/`. WebSockets for realtime (the `ws` package or Bun's native WebSocket support).
- **Database:** **Neon Postgres** (real SQL, not a local file), accessed with **Prisma using the Neon serverless driver adapter** (`@prisma/adapter-neon` + `@neondatabase/serverless`). The connection string is `DATABASE_URL` in `.env`. The Prisma schema is the source of truth for the data model; generate the client and run migrations against Neon. Do not use SQLite.
- **Frontend:** React + Vite + TypeScript + Tailwind CSS, in `frontend/`.
- **Email:** SMTP, using the credentials in `.env` (nodemailer or any SMTP client), for invitation emails only.
- **Package manager:** Bun. (If Prisma client generation is more reliable invoked through node for a step, that is acceptable; note it in the README. Otherwise prefer bun.)
- **Libraries:** beyond the pinned stack, any open-source package installable with bun is allowed (drag-and-drop, a rich-text/editor primitive, an HTML-to-PDF library, date pickers, toasts, etc.). Prefer a well-wired library over a fragile hand-rolled version of the same thing, but the editor behavior in R2-R6 must match this spec, not whatever an off-the-shelf editor does by default.

## Environment

A `.env` file exists at the repo root with:

- `DATABASE_URL` — the Neon Postgres connection string (pooled). Use it for Prisma.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` — SMTP server credentials for sending email
- `EMAIL_FROM` — sender address to send from
- `APP_URL` — base URL of the frontend; use it to build invitation accept links and public-share links

Bun auto-loads `.env`. Use these values; never print them to the console or commit them, because this repository may be published later. Serve the frontend on Vite's default port so `APP_URL` works as-is; choose any free port for the backend and document it in the README.

## Build label (browser tab title)

Set the HTML document `<title>` to the currently open page's title followed by the workspace name, for example `Getting started · My Workspace`. On routes with no open page (login, accept-invite, trash, a public shared page) use a sensible title (the workspace name, or the public page's own title for a shared page). It must be present from first paint and never fall back to a generic "Vite + React" or "React App" title.

## Requirements

1. **Pages and the sidebar tree.** A workspace is a tree of pages. A page can be created, renamed, deleted (to Trash, R13), and nested under another page. The left sidebar renders the tree with expand/collapse arrows; pages can be dragged in the sidebar to reorder among siblings and to re-parent under a different page. Each page has an emoji icon (from a small picker) and an optional cover image (by URL). Clicking a page opens it in the main editor. A page's context menu (right-click or a "..." button) offers at least: Duplicate (R21), Move to Trash (R13), Copy public link (R18), and Export to PDF (R19).

2. **Block-based editor.** A page body is an ordered list of blocks. Support these block types, each editable inline: paragraph, heading 1, heading 2, heading 3, bulleted-list item, numbered-list item, to-do (a checkbox plus text; toggling strikes the text), toggle (a collapsible block that hides or shows its child blocks), quote, callout (an emoji plus text in a tinted box), divider, code (monospace, with a selectable language label), and image (by URL or paste/upload). Pressing Enter splits the current block and creates a new paragraph after it; Backspace at the start of an empty block deletes it and moves the cursor to the end of the previous block; Tab and Shift+Tab indent and outdent list items and to-dos.

3. **Slash command menu.** Typing `/` at the start of an empty block, or via the block handle, opens a filterable menu listing every block type from R2. Continuing to type filters the menu; Enter or click inserts that block type at the cursor. It must be keyboard-drivable (arrow keys, Enter, Escape).

4. **Markdown shortcuts.** Converting as the user types at the start of a block: `# ` to heading 1, `## ` to heading 2, `### ` to heading 3, `- ` or `* ` to a bulleted item, `1. ` to a numbered item, `[] ` or `[ ] ` to a to-do, `> ` to a quote, and triple-backtick to a code block. The shortcut consumes the trigger characters and changes the block type in place.

5. **Inline rich text.** Within any text block, support bold, italic, underline, strikethrough, inline code, links, and a text color plus highlight color. Provide both a selection toolbar that appears when text is selected and keyboard shortcuts (Ctrl/Cmd+B, +I, +U, +E for inline code, +K for link). Formatting persists and renders on reload. **Marks are data, not just styling:** every mark — including each link's URL — is stored in the block's rich-text model and round-trips through save and reload; restyling the text (blue + underline) without persisting the underlying mark is a failure, not a pass. **Links specifically:** Ctrl/Cmd+K (or the toolbar link button) opens an input to set or edit the URL; on confirm, the URL is written into the model, the linked span renders as a real clickable anchor that opens its destination, and reopening the link editor on that span shows the existing URL pre-filled (never an empty field) so it can be edited or removed. A link that looks linked but stores no URL — so reopening the editor shows blank — is the exact bug to avoid.

6. **Drag to reorder and move blocks.** Every block has a drag handle on hover. Dragging reorders blocks within a page and can move a block to a different page (via the sidebar as a drop target, or a move action). The drag shows a clear drop indicator and feels smooth. Order persists.

7. **Databases with multiple views.** Support a database: a collection of rows with typed properties. Property types: text, number, select (single choice from a colored option set), multi-select, date, checkbox, and person (a workspace member). A database is created as its own page (or an inline block on a page) and offers at least three views over the same rows: a **Table** view (editable cells), a **Board** view (kanban columns grouped by a chosen select property; cards draggable between groups to change that property), and a **List** view. The user can add, rename, reorder, and delete properties; add, edit, and delete rows; switch views without losing data; and choose which property the Board groups by. Every database row is itself a page: opening a row shows its property values at the top and a normal block editor body below.

8. **Real-time collaboration.** Multiple browser windows viewing the same workspace stay in sync within 1 second, with no manual refresh, via WebSocket. Every mutation (block create/edit/delete/move/reorder, page create/rename/delete/move/icon/cover, database row create/edit/delete, property add/rename/delete, view change, favorite toggle, share/unshare, duplicate, restore-version, membership change) is reflected in all other connected windows. This app's whole purpose is simultaneous multi-user editing, so a mutation type that does not sync is a core failure, not an edge case. Local actions render immediately (optimistic UI), then reconcile with the server; if the server rejects an action or the connection is down, roll it back in the UI and show an error toast. When two clients act on the same entity at the same time, every connected client must converge to the same final state (last-write-wins is acceptable); two users permanently seeing different content is the worst failure this app can have.

9. **Offline handling and presence.** Detect a lost WebSocket connection, show a visible offline indicator, auto-reconnect when the server is reachable again, and fully resync workspace state on reconnect (including changes other clients made during the outage). Show an avatar or initials for every member currently viewing the open page, and remove it when they disconnect; make it visibly clear when two people are on the same page at once (a per-block presence dot or a colored caret).

10. **Accounts, sharing, and access.** Users sign up and log in with email and password; passwords are hashed (never stored in plain text); sessions survive a page refresh. A member can invite a person by email address: the app sends a real email via SMTP containing an accept link built from `APP_URL` with a single-use, cryptographically random token. A new recipient creates an account (name + password) on the accept page; a logged-in recipient joins directly. A used, expired, invalid, or tampered token shows a clear error page, never a crash. Inviting an address that is already a member is handled gracefully. Authorization lives on the server, including the WebSocket path: only workspace members can read or mutate private data, and direct API or WebSocket calls without a valid member session are rejected with 401/403. Hiding buttons in the UI is not access control.

11. **Search (quick find).** Ctrl/Cmd+K opens a quick-find overlay that searches page titles and block text across the workspace and, on selecting a result, navigates to that page. Typing filters results live.

12. **Favorites.** A member can star a page to pin it under a Favorites section at the top of the sidebar, and unstar to remove it. Favorites are per-member and sync in real time.

13. **Trash (soft delete and restore).** Deleting a page moves it and its sub-pages to a Trash area rather than destroying them. Trash lists deleted pages with a restore action (returns the page to its previous place in the tree) and a permanent-delete action (cascades the page, its sub-pages, and their blocks/rows). **Every Trash action updates the actor's own UI immediately, with no manual refresh** (optimistic, per R8): a deleted page disappears from the sidebar tree at once — and closes/redirects the editor if it was open — and shows up in Trash; restoring removes it from Trash and returns it to the tree at once; permanent-delete removes it from Trash at once. Having to reload the page to see a delete take effect is a failure. Restoring or permanently deleting also reflects in real time for other members.

14. **Persistence.** All state (workspace, members, invitations, pages, blocks and block order, page-tree order, databases, properties, rows, views, favorites, trash, share settings, version history) persists to Neon Postgres and survives a full server restart. Ordering specifically (block order, sibling page order, board card order) must survive restart, since ordering is where naive implementations break.

15. **Per-user undo.** Ctrl/Cmd+Z undoes at least the last 10 of the member's own actions (block edits, moves, deletes, property changes). Undo applies the inverse as a new mutation through the normal pipeline, so it persists, syncs to other windows, and converges like any other change. Undo never reverts another member's actions; if the target no longer exists, the undo skips gracefully with a toast, never a crash. Redo is not required.

16. **Seed script.** Provide a script that creates: the owner account (`nadertate@gmail.com` / password `july161969`, documented in the README) and one starter workspace owned by that account, with a small amount of demo content so the app renders richly on first load: a "Getting started" page using each block type from R2 once, and one example database (for instance a simple task tracker) with a handful of rows, a select property with a few colored options, and all three views available. The app must also render a brand-new empty page and an empty database gracefully and let the user build from nothing. The seed runs against Neon; running it twice must not crash; document whether it resets or skips.

17. **Quality gates.** `tsc --noEmit` passes cleanly in both `backend/` and `frontend/`. The README documents the exact commands to install dependencies, set `DATABASE_URL` and the SMTP variables, run the Prisma migration + seed, and run both servers, plus the owner login and the backend port.

18. **Public shared pages (read-only links).** A member can publish a page: a "Share" dialog offers a publish toggle that generates a public, unguessable URL (for example `APP_URL/p/<random-id>`) which anyone can open WITHOUT logging in, showing a clean read-only rendered view of that page and its sub-pages. The dialog shows the link with a copy button. Unpublishing revokes the link (it then returns a clear "not shared / not found" page, never private data). The public view is enforced server-side: it returns only published pages, is strictly read-only (no mutation reachable), and leaks no member-only data (no other pages, no member list, no emails); the public id must not expose the internal page id or workspace. This is the only path by which non-members can see any content.

19. **Export to PDF.** A page can be exported to a PDF file from its context menu. The PDF is a clean, print-styled rendering of the page (title, icon, and all blocks in order, with correct formatting for headings, lists, to-dos, quotes, callouts, code, and images), not a raw text dump; sub-pages may be appended or linked. **Render it server-side with a headless browser** — Puppeteer or Playwright driving headless Chromium over a print-styled HTML render of the page — the way Notion does it; an endpoint returns the finished PDF bytes and the client downloads them. Do NOT rely on client-side canvas-snapshot libraries (html2canvas, jsPDF, and the like): on a real content-rich page they routinely emit a blank or broken file, which is the exact failure to avoid. The result is a real, openable, multi-page `.pdf` of clearly non-trivial size whose content matches what is on screen.

20. **Version history.** The app keeps a history of past versions of each page. On meaningful edits (debounced, not every keystroke) it snapshots the page's content. A "Version history" panel lists prior versions with timestamps and the member who made them; selecting one shows a read-only preview, and a "Restore" action reverts the page to that version as a new change (so it persists, syncs in real time to other members, and is itself undoable). Restoring never destroys later history; it appends a new current version.

21. **Duplicate.** A page can be duplicated from its context menu. The copy includes the page's blocks, its properties (if it is a database row), its icon, and all of its sub-pages, is named "<title> (copy)", and is placed as a sibling of the original. The duplicate is fully independent: editing the copy never changes the original, and vice versa. Duplicating syncs to other members in real time.

22. **Editor input stability (typing must feel solid).** Typing, deleting, and formatting in any block must be smooth and lossless: characters never drop, the caret never jumps, and text the user just typed never flickers, reverts, or gets silently re-written a beat later. This is the classic controlled-`contentEditable` trap — do not round-trip every keystroke through React state and back into the DOM, and do not re-render the block the user is actively editing from incoming state, whether that state is the local save response or an echoed WebSocket broadcast. Keep the focused block uncontrolled (or use a real editor primitive that owns its own document model), debounce persistence instead of saving per keystroke, and merge remote changes into the block being edited without clobbering in-flight input or moving the caret. Fast typing, holding a key to repeat a character, and rapid formatting must all stay rock-solid; visibly re-writing just-typed text, dropping characters, or jumping the caret is a failure. The overall feel of the editor — not just its feature checklist — is part of the contract.

## Out of scope (build none of this)

The requirements above are the entire feature surface. Time spent beyond them is wasted, so do not build:

- AI features of any kind (no AI writing, autofill, or Q&A)
- Connections to external apps or platforms (no Notion/Slack/Gmail/Calendar integrations, no Composio, no OAuth to third-party services)
- Comments, @-mentions, or notifications
- A templates gallery, duplicating templates, or a template marketplace
- Public editing or public commenting on a shared page (R18 public pages are strictly read-only)
- Database formulas, relations between databases, rollups, or filters/sorts beyond choosing the Board group-by property
- Permission tiers beyond member vs non-member (no admin/guest/viewer roles)
- Password reset, email change, or any email beyond the invitation flow
- File or attachment uploads other than images
- A native mobile app, a public REST/GraphQL API, analytics, telemetry, or CI config
- Actually deploying the app (build production-quality and deployable, but run and test it locally; do not deploy now)
- Redo, or undo of other members' actions

Depth over breadth: a flawless implementation of these requirements beats a sprawling half-working superset. If you are running low on time, ship fewer block types or one fewer database view fully working rather than all of them half-working.

## Design quality

The UI must look like a polished, shippable product in the clean, calm, content-first spirit of Notion, not a default-styled prototype.

- Use the `frontend-design` skill if it is available to you.
- Generous whitespace, a clear typographic hierarchy, a restrained neutral palette with one accent, consistent spacing. No browser-default buttons, no unstyled forms.
- The signature interactions must feel good: the slash menu, the selection toolbar, drag-to-reorder with a clear drop indicator, the sidebar tree, the page context menu, hover affordances on blocks and rows.
- Design the secondary states, not just the happy path: the empty page, an empty database, loading, the offline indicator, error toasts, the locked-out screen, the Trash view, the version-history panel, the quick-find overlay, the public shared-page view, the invite-accept page, and the invitation email itself (clean HTML email with a clear button).
- Presence avatars and member colors styled deliberately (initials with distinct per-user colors are fine).

## Working style

- Initialize a git repository and commit at meaningful checkpoints with clear messages; the history is the record of how the build progressed.
- Work incrementally: get a vertical slice running (login, one page, one block, one synced second window) before broadening out to databases, views, public sharing, export, version history, and the rest.
- Build it production-quality: drive all config from env, with no hardcoded hosts or ports baked into stored data, so share links and invite links survive a port change or a later deploy. Keep a clean separation of routes / WS hub / data / UI.

## Self-testing (required before claiming done)

Do not declare completion on the first build that compiles. Test every numbered requirement end to end and fix what you find. Keep a per-requirement checklist (R1 through R22) as you go and do not claim done until every requirement has an explicit passing test; if you run low on context, do NOT fake completion, finish testing and fixing what you have built and report plainly which requirements are complete and which are not. Re-run the relevant browser tests after every fix.

- Drive a real browser with Playwright (install it yourself if it is not available). Verify the core flows: sign up a brand-new account, log in, log out and back in, and confirm the session survives a refresh; create, rename, and nest pages; set a page's emoji icon and a cover image; and exercise the page context menu (Duplicate, Move to Trash, Copy public link, Export to PDF).
- Sidebar tree: drag a page to reorder it among its siblings, and drag a page under a DIFFERENT parent to re-parent it; confirm the moved page's whole subtree comes with it, and that both the reorder and the re-parent survive a full reload.
- Block editor keyboard behavior: insert every block type; confirm a to-do checkbox strikes its text and a toggle hides and shows its child blocks; press Enter to split a block into a new one, press Backspace at the start of an empty block to delete it and merge the cursor up into the previous block, and press Tab / Shift+Tab to indent and outdent a list item; drive the slash menu entirely by keyboard (arrow keys, Enter, Escape); and trigger each markdown shortcut (`# `, `## `, `### `, `- `, `1. `, `[] `, `> `, triple-backtick) and confirm it consumes the trigger characters and converts the block in place.
- Inline formatting: on selected text apply bold, italic, underline, strikethrough, inline code, a link, a text color, and a highlight, using BOTH the selection toolbar and the keyboard shortcuts (Ctrl/Cmd+B/I/U/E/K); then reload the page and confirm every mark and color persisted. For the link specifically: confirm the linked text is a clickable anchor that actually navigates to the URL; reopen the link editor on that text and confirm the existing URL is pre-filled (NOT an empty field); edit the URL and confirm the change survives a reload; then remove the link and confirm the anchor and stored URL are both gone.
- Editor input stability: type a long sentence quickly into a block, hold a key to repeat one character, and rapidly apply then remove formatting mid-word; confirm not a single character is dropped, the caret never jumps, and text you just typed is never momentarily blanked and re-rendered. Then open a SECOND window on the SAME page and, while it syncs, keep typing in the first window; confirm the incoming broadcast never clobbers the block you are actively editing or moves your caret. The editor must feel smooth throughout.
- Block drag: reorder a block within a page with a visible drop indicator, and move a block onto a different page; confirm both orderings survive a reload.
- Databases: create a database, add a property of each of the 7 types, add rows, edit a cell of each type, and delete a row; switch Table / Board / List and confirm no data is lost; drag a card between Board groups and confirm the group-by property changes; rename, reorder, and delete a property without losing rows, including deleting the property the Board is currently grouped by and confirming the app does not crash and the Board recovers; open a row as a page and edit its body.
- Real-time: open TWO browser contexts side by side and verify edits in one appear in the other within a second, including a block edit, a page move, a database row change, and presence. Then act on the same block from both contexts near-simultaneously and verify both converge. Also confirm the less-obvious mutations broadcast to the other window: a favorite toggle, a publish/unpublish, a database property change, a duplicate, and a version restore.
- Offline/reconnect: kill the backend while a client is open, verify the offline indicator and that a failed action rolls back, restart it, verify auto-reconnect and full resync.
- Public share: publish a page, open its `/p/<id>` link in a context with NO session (fresh incognito), confirm it renders read-only and exposes no private data or mutation; unpublish and confirm the link stops working.
- Export to PDF: export a content-rich page (one using several block types), capture the download, and open the file to confirm it is a real, non-trivial PDF (clearly non-zero size, more than one page where the content warrants it) whose rendered headings, lists, to-dos, quotes, callouts, code, and images match the page — NOT a blank or near-empty file. Confirm the bytes come from the server-side headless render, not a client-side canvas snapshot.
- Version history: edit a page across a few snapshots, open the history panel, restore an earlier version, and confirm the page reverts AND later history is preserved AND other windows see the restore.
- Duplicate: duplicate a page with a sub-page; confirm a "<title> (copy)" appears with the same content and sub-page, and that editing the copy does not change the original.
- Invitations: exercise the full flow with a REAL email send. Use ONLY `nadertate+selftest@gmail.com` as the test recipient (this inbox is monitored; invented addresses cause real bounces that damage the sender's reputation). Verify the accept link joins the workspace and that a reused or tampered token is rejected.
- Search, Favorites, Trash: find a page by title and by a word inside a block; star a page and confirm it pins to Favorites and shows up in the other window in real time, then unstar it; delete a page that has a sub-page, confirm both vanish from the sidebar IMMEDIATELY (no manual refresh) and appear in Trash, restore it and confirm it returns to its prior place at once, then permanently delete a page and confirm it disappears from Trash at once and that it, its sub-pages, and their blocks and rows are all gone.
- Access control: verify a logged-out request and a non-member account get 401/403 from the API and the WebSocket directly (not just a hidden button), and that the public-page endpoint never returns an unpublished page.
- Input safety: enter `<img src=x onerror=alert(1)>` as a block's text and as a member's display name; confirm it is shown as inert text and never executes, everywhere it appears (the editor, presence avatars, and a public shared page).
- Undo: make several edits, undo them, confirm the inverses persist and sync; undo an action whose target was deleted from another context and confirm the graceful skip.
- Persistence: kill and restart the backend, then confirm full state (pages, blocks, order, database rows, version history, share settings) is intact from Neon. Run `tsc --noEmit` in both folders, run the seed twice, and check the browser console throughout: it must be free of errors.

## Completion

Only when everything above passes: both servers running, print the URLs and the owner login, and stop.

Do not ask me questions at any point. Make reasonable decisions yourself.
