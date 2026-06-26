// Seed script (R16): creates the owner account and a starter workspace with
// rich demo content — a "Getting started" page using each block type once, and
// an example task database with colored select options and Table/Board/List
// views. Idempotent: it RESETS its demo workspace on each run (documented in
// the README) and never crashes when run twice.
import { prisma } from "./db.ts";
import { hashPassword } from "./auth.ts";

const OWNER_EMAIL = "nadertate@gmail.com";
const OWNER_PASSWORD = "july161969";
const OWNER_NAME = "Nader Tate";
const WS_NAME = "Acme HQ";

async function main() {
  console.log("Seeding…");

  // Upsert the owner user.
  const passwordHash = await hashPassword(OWNER_PASSWORD);
  const owner = await prisma.user.upsert({
    where: { email: OWNER_EMAIL },
    update: { passwordHash, name: OWNER_NAME },
    create: { email: OWNER_EMAIL, name: OWNER_NAME, passwordHash, color: "#0B6E99" },
  });

  // Reset: remove any existing seed workspace owned by the owner (cascades).
  await prisma.workspace.deleteMany({ where: { ownerId: owner.id, name: WS_NAME } });

  const workspace = await prisma.workspace.create({
    data: { name: WS_NAME, ownerId: owner.id, memberships: { create: { userId: owner.id } } },
  });

  // ---- "Getting started" page with each block type once ----
  const page = await prisma.page.create({
    data: { workspaceId: workspace.id, title: "Getting started", icon: "👋", position: 1 },
  });

  const blocks: any[] = [
    { type: "heading1", content: [{ text: "Welcome to your workspace" }], props: {} },
    {
      type: "paragraph",
      content: [
        { text: "This is a " },
        { text: "block-based", marks: [{ type: "bold" }] },
        { text: " editor with " },
        { text: "rich", marks: [{ type: "italic" }] },
        { text: " ", marks: [] },
        { text: "text", marks: [{ type: "underline" }] },
        { text: ", " },
        { text: "color", marks: [{ type: "color", value: "blue" }] },
        { text: ", " },
        { text: "highlights", marks: [{ type: "highlight", value: "yellow" }] },
        { text: ", " },
        { text: "code", marks: [{ type: "code" }] },
        { text: ", and " },
        { text: "links", marks: [{ type: "link", value: "https://www.notion.so" }] },
        { text: "." },
      ],
      props: {},
    },
    { type: "heading2", content: [{ text: "Headings keep things organized" }], props: {} },
    { type: "heading3", content: [{ text: "Down to the third level" }], props: {} },
    { type: "bulleted_list", content: [{ text: "A bulleted list item" }], props: {} },
    { type: "bulleted_list", content: [{ text: "Another bullet" }], props: {} },
    { type: "numbered_list", content: [{ text: "First numbered item" }], props: {} },
    { type: "numbered_list", content: [{ text: "Second numbered item" }], props: {} },
    { type: "todo", content: [{ text: "A finished task" }], props: { checked: true } },
    { type: "todo", content: [{ text: "A task still to do" }], props: { checked: false } },
    { type: "quote", content: [{ text: "Simplicity is the ultimate sophistication." }], props: {} },
    { type: "callout", content: [{ text: "Callouts make important notes stand out." }], props: { emoji: "💡" } },
    { type: "divider", content: [], props: {} },
    {
      type: "code",
      content: [{ text: 'function greet(name) {\n  return `Hello, ${name}!`;\n}' }],
      props: { language: "javascript" },
    },
    {
      type: "image",
      content: [],
      props: { url: "https://images.unsplash.com/photo-1499951360447-b19be8fe80f5?w=1200&q=80", caption: "An inspiring workspace" },
    },
  ];

  let pos = 1;
  let toggleId: string | null = null;
  for (const b of blocks) {
    await prisma.block.create({
      data: { pageId: page.id, type: b.type, content: b.content, props: b.props, position: pos++ },
    });
  }
  // A toggle with a hidden child block.
  const toggle = await prisma.block.create({
    data: { pageId: page.id, type: "toggle", content: [{ text: "Toggle to reveal more" }], props: { collapsed: false }, position: pos++ },
  });
  toggleId = toggle.id;
  await prisma.block.create({
    data: { pageId: page.id, parentId: toggleId, type: "paragraph", content: [{ text: "Hidden inside the toggle until you expand it." }], props: {}, position: 1 },
  });

  // A nested sub-page so the tree has depth.
  await prisma.page.create({
    data: {
      workspaceId: workspace.id,
      parentId: page.id,
      title: "Meeting notes",
      icon: "🗒️",
      position: 1,
      blocks: { create: { type: "paragraph", content: [{ text: "Notes from our kickoff meeting." }], props: {}, position: 1 } },
    },
  });

  // ---- Example task database ----
  const db = await prisma.page.create({
    data: { workspaceId: workspace.id, title: "Task tracker", icon: "✅", kind: "database", position: 2 },
  });

  const statusOpts = [
    { id: "st_todo", name: "To do", color: "#EB5757" },
    { id: "st_doing", name: "In progress", color: "#F2C94C" },
    { id: "st_done", name: "Done", color: "#27AE60" },
  ];
  const tagOpts = [
    { id: "tg_design", name: "Design", color: "#9B51E0" },
    { id: "tg_eng", name: "Engineering", color: "#2F80ED" },
    { id: "tg_research", name: "Research", color: "#F2994A" },
  ];

  const status = await prisma.dbProperty.create({ data: { pageId: db.id, name: "Status", type: "select", options: statusOpts, position: 1 } });
  const tags = await prisma.dbProperty.create({ data: { pageId: db.id, name: "Tags", type: "multi_select", options: tagOpts, position: 2 } });
  const assignee = await prisma.dbProperty.create({ data: { pageId: db.id, name: "Assignee", type: "person", options: [], position: 3 } });
  const due = await prisma.dbProperty.create({ data: { pageId: db.id, name: "Due", type: "date", options: [], position: 4 } });
  const estimate = await prisma.dbProperty.create({ data: { pageId: db.id, name: "Estimate (h)", type: "number", options: [], position: 5 } });
  const done = await prisma.dbProperty.create({ data: { pageId: db.id, name: "Done", type: "checkbox", options: [], position: 6 } });
  const notes = await prisma.dbProperty.create({ data: { pageId: db.id, name: "Notes", type: "text", options: [], position: 7 } });

  await prisma.dbView.createMany({
    data: [
      { pageId: db.id, name: "Table", type: "table", position: 1 },
      { pageId: db.id, name: "Board", type: "board", groupByPropertyId: status.id, position: 2 },
      { pageId: db.id, name: "List", type: "list", position: 3 },
    ],
  });

  const rows = [
    { title: "Design the landing page", status: "st_doing", tags: ["tg_design"], est: 6, done: false, notes: "Hero + pricing" },
    { title: "Set up the database schema", status: "st_done", tags: ["tg_eng"], est: 4, done: true, notes: "Prisma + Neon" },
    { title: "User research interviews", status: "st_todo", tags: ["tg_research", "tg_design"], est: 8, done: false, notes: "5 participants" },
    { title: "Implement real-time sync", status: "st_doing", tags: ["tg_eng"], est: 10, done: false, notes: "WebSocket hub" },
    { title: "Write the launch post", status: "st_todo", tags: [], est: 2, done: false, notes: "" },
  ];
  let rpos = 1;
  for (const r of rows) {
    const rowPage = await prisma.page.create({
      data: {
        workspaceId: workspace.id, parentId: db.id, kind: "row", title: r.title, position: rpos++,
        blocks: { create: { type: "paragraph", content: [{ text: r.notes || "" }], props: {}, position: 1 } },
      },
    });
    await prisma.rowValue.createMany({
      data: [
        { rowPageId: rowPage.id, propertyId: status.id, value: r.status },
        { rowPageId: rowPage.id, propertyId: tags.id, value: r.tags },
        { rowPageId: rowPage.id, propertyId: assignee.id, value: owner.id },
        { rowPageId: rowPage.id, propertyId: due.id, value: "2026-07-15" },
        { rowPageId: rowPage.id, propertyId: estimate.id, value: r.est },
        { rowPageId: rowPage.id, propertyId: done.id, value: r.done },
        { rowPageId: rowPage.id, propertyId: notes.id, value: r.notes },
      ],
    });
  }

  console.log(`Seed complete.`);
  console.log(`  Owner: ${OWNER_EMAIL} / ${OWNER_PASSWORD}`);
  console.log(`  Workspace: ${WS_NAME} (${workspace.id})`);
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error("Seed failed:", e);
  await prisma.$disconnect();
  process.exit(1);
});
