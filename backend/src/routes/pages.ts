// Page routes: create / fetch / update / move / trash / restore / permanent
// delete / duplicate / favorite / publish. Every mutation is persisted then
// broadcast so all connected clients converge (R8). Authorization is enforced
// on every route (R10).
import { Router } from "express";
import { prisma } from "../db.ts";
import { authMiddleware, isMember, type AuthedRequest } from "../auth.ts";
import {
  blockDTO,
  pageDTO,
  propertyDTO,
  rowValueDTO,
  viewDTO,
} from "../serialize.ts";
import { positionAfter, randomPublicId } from "../util.ts";
import { broadcastOp, broadcastToUser } from "../ws/hub.ts";
import { duplicatePage } from "../services/duplicate.ts";
import type { Page } from "@prisma/client";

export const pagesRouter = Router();

// --- helpers ---------------------------------------------------------------

async function loadMemberPage(
  userId: string,
  pageId: string,
): Promise<Page | null> {
  const page = await prisma.page.findUnique({ where: { id: pageId } });
  if (!page) return null;
  if (!(await isMember(userId, page.workspaceId))) return null;
  return page;
}

async function nextSiblingPosition(
  workspaceId: string,
  parentId: string | null,
): Promise<number> {
  const max = await prisma.page.findFirst({
    where: { workspaceId, parentId },
    orderBy: { position: "desc" },
    select: { position: true },
  });
  return positionAfter(max?.position ?? null);
}

async function gatherSubtree(rootId: string): Promise<string[]> {
  const all = [rootId];
  let frontier = [rootId];
  while (frontier.length) {
    const children = await prisma.page.findMany({
      where: { parentId: { in: frontier } },
      select: { id: true },
    });
    const ids = children.map((c) => c.id);
    all.push(...ids);
    frontier = ids;
  }
  return all;
}

const SELECT_COLORS = ["#EB5757", "#F2994A", "#F2C94C", "#27AE60", "#2F80ED", "#9B51E0"];

// --- create ----------------------------------------------------------------

pagesRouter.post("/", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const { id, parentId = null, kind = "doc", title = "", icon = null } = req.body ?? {};

  // Determine the workspace from the parent, or the user's primary workspace.
  let workspaceId: string;
  if (parentId) {
    const parent = await loadMemberPage(userId, parentId);
    if (!parent) return res.status(403).json({ error: "Forbidden" });
    workspaceId = parent.workspaceId;
  } else {
    const m = await prisma.membership.findFirst({
      where: { userId },
      orderBy: { createdAt: "asc" },
    });
    if (!m) return res.status(404).json({ error: "No workspace" });
    workspaceId = m.workspaceId;
  }

  const position = await nextSiblingPosition(workspaceId, parentId);
  const page = await prisma.page.create({
    data: { id: id || undefined, workspaceId, parentId, kind, title, icon, position },
  });

  // Default body block for docs and rows.
  if (kind !== "database") {
    await prisma.block.create({
      data: { pageId: page.id, type: "paragraph", content: [], props: {}, position: 1 },
    });
  }

  // A new database gets a Status select + Table/Board/List views so it is
  // immediately useful, while still rendering gracefully when empty.
  if (kind === "database") {
    const status = await prisma.dbProperty.create({
      data: {
        pageId: page.id,
        name: "Status",
        type: "select",
        position: 1,
        options: [
          { id: "o1", name: "To do", color: SELECT_COLORS[0] },
          { id: "o2", name: "In progress", color: SELECT_COLORS[2] },
          { id: "o3", name: "Done", color: SELECT_COLORS[3] },
        ],
      },
    });
    await prisma.dbProperty.create({
      data: { pageId: page.id, name: "Text", type: "text", position: 2, options: [] },
    });
    await prisma.dbView.createMany({
      data: [
        { pageId: page.id, name: "Table", type: "table", position: 1 },
        { pageId: page.id, name: "Board", type: "board", position: 2, groupByPropertyId: status.id },
        { pageId: page.id, name: "List", type: "list", position: 3 },
      ],
    });
  }

  broadcastOp(workspaceId, { type: "page.upsert", payload: pageDTO(page), actorId: userId });
  res.json({ page: pageDTO(page) });
});

// --- fetch one page (with blocks and, if applicable, db/row data) ----------

pagesRouter.get("/:id", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const page = await loadMemberPage(userId, req.params.id);
  if (!page) return res.status(404).json({ error: "Not found" });

  const blocks = await prisma.block.findMany({
    where: { pageId: page.id },
    orderBy: { position: "asc" },
  });

  const result: any = { page: pageDTO(page), blocks: blocks.map(blockDTO) };

  if (page.kind === "database") {
    const [properties, views, rowPages] = await Promise.all([
      prisma.dbProperty.findMany({ where: { pageId: page.id }, orderBy: { position: "asc" } }),
      prisma.dbView.findMany({ where: { pageId: page.id }, orderBy: { position: "asc" } }),
      prisma.page.findMany({
        where: { parentId: page.id, kind: "row", trashedAt: null },
        orderBy: { position: "asc" },
      }),
    ]);
    const rowIds = rowPages.map((r) => r.id);
    const values = await prisma.rowValue.findMany({
      where: { rowPageId: { in: rowIds } },
    });
    const valuesByRow = new Map<string, typeof values>();
    for (const v of values) {
      const arr = valuesByRow.get(v.rowPageId) ?? [];
      arr.push(v);
      valuesByRow.set(v.rowPageId, arr);
    }
    result.database = {
      properties: properties.map(propertyDTO),
      views: views.map(viewDTO),
      rows: rowPages.map((r) => ({
        page: pageDTO(r),
        values: (valuesByRow.get(r.id) ?? []).map(rowValueDTO),
      })),
    };
  }

  if (page.kind === "row" && page.parentId) {
    const [properties, values] = await Promise.all([
      prisma.dbProperty.findMany({ where: { pageId: page.parentId }, orderBy: { position: "asc" } }),
      prisma.rowValue.findMany({ where: { rowPageId: page.id } }),
    ]);
    result.row = {
      properties: properties.map(propertyDTO),
      values: values.map(rowValueDTO),
    };
  }

  res.json(result);
});

// --- update fields (title, icon, cover) ------------------------------------

pagesRouter.patch("/:id", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const page = await loadMemberPage(userId, req.params.id);
  if (!page) return res.status(404).json({ error: "Not found" });

  const data: any = {};
  const { title, icon, cover } = req.body ?? {};
  if (title !== undefined) data.title = String(title);
  if (icon !== undefined) data.icon = icon;
  if (cover !== undefined) data.cover = cover;

  const updated = await prisma.page.update({ where: { id: page.id }, data });
  broadcastOp(page.workspaceId, { type: "page.upsert", payload: pageDTO(updated), actorId: userId });
  res.json({ page: pageDTO(updated) });
});

// --- move (reorder + reparent) ---------------------------------------------

pagesRouter.post("/:id/move", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const page = await loadMemberPage(userId, req.params.id);
  if (!page) return res.status(404).json({ error: "Not found" });

  const { parentId = null, position } = req.body ?? {};
  // Guard against cycles: a page cannot be moved under its own descendant.
  if (parentId) {
    const subtree = await gatherSubtree(page.id);
    if (subtree.includes(parentId)) {
      return res.status(400).json({ error: "Cannot move a page under itself" });
    }
    const parent = await loadMemberPage(userId, parentId);
    if (!parent) return res.status(403).json({ error: "Forbidden" });
  }
  const pos =
    typeof position === "number"
      ? position
      : await nextSiblingPosition(page.workspaceId, parentId);

  const updated = await prisma.page.update({
    where: { id: page.id },
    data: { parentId, position: pos },
  });
  broadcastOp(page.workspaceId, { type: "page.upsert", payload: pageDTO(updated), actorId: userId });
  res.json({ page: pageDTO(updated) });
});

// --- trash (soft delete subtree) -------------------------------------------

pagesRouter.post("/:id/trash", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const page = await loadMemberPage(userId, req.params.id);
  if (!page) return res.status(404).json({ error: "Not found" });

  const subtree = await gatherSubtree(page.id);
  const now = new Date();
  await prisma.page.update({
    where: { id: page.id },
    data: { trashedAt: now, trashedParentId: page.parentId },
  });
  await prisma.page.updateMany({
    where: { id: { in: subtree.filter((id) => id !== page.id) } },
    data: { trashedAt: now },
  });

  const updatedPages = await prisma.page.findMany({ where: { id: { in: subtree } } });
  for (const p of updatedPages) {
    broadcastOp(page.workspaceId, { type: "page.upsert", payload: pageDTO(p), actorId: userId });
  }
  res.json({ ok: true, ids: subtree });
});

// --- restore (un-trash subtree) --------------------------------------------

pagesRouter.post("/:id/restore", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const page = await loadMemberPage(userId, req.params.id);
  if (!page) return res.status(404).json({ error: "Not found" });

  // If the original parent is gone or still trashed, restore to top level.
  let restoreParentId = page.trashedParentId;
  if (restoreParentId) {
    const parent = await prisma.page.findUnique({ where: { id: restoreParentId } });
    if (!parent || parent.trashedAt) restoreParentId = null;
  }

  const subtree = await gatherSubtree(page.id);
  await prisma.page.update({
    where: { id: page.id },
    data: { trashedAt: null, parentId: restoreParentId, trashedParentId: null },
  });
  await prisma.page.updateMany({
    where: { id: { in: subtree.filter((id) => id !== page.id) } },
    data: { trashedAt: null },
  });

  const updatedPages = await prisma.page.findMany({ where: { id: { in: subtree } } });
  for (const p of updatedPages) {
    broadcastOp(page.workspaceId, { type: "page.upsert", payload: pageDTO(p), actorId: userId });
  }
  res.json({ ok: true, ids: subtree });
});

// --- permanent delete (cascade) --------------------------------------------

pagesRouter.delete("/:id", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const page = await loadMemberPage(userId, req.params.id);
  if (!page) return res.status(404).json({ error: "Not found" });

  const subtree = await gatherSubtree(page.id);
  // Deleting the root cascades to children/blocks/values/versions via schema.
  await prisma.page.delete({ where: { id: page.id } });
  for (const id of subtree) {
    broadcastOp(page.workspaceId, { type: "page.delete", payload: { id }, actorId: userId });
  }
  res.json({ ok: true, ids: subtree });
});

// --- duplicate -------------------------------------------------------------

pagesRouter.post("/:id/duplicate", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const page = await loadMemberPage(userId, req.params.id);
  if (!page) return res.status(404).json({ error: "Not found" });

  const position = await nextSiblingPosition(page.workspaceId, page.parentId);
  const created = await duplicatePage(page.id, page.parentId, position, true);
  for (const p of created) {
    broadcastOp(page.workspaceId, { type: "page.upsert", payload: pageDTO(p), actorId: userId });
  }
  res.json({ page: created[0] ? pageDTO(created[0]) : null });
});

// --- favorite toggle (per-member) ------------------------------------------

pagesRouter.post("/:id/favorite", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const page = await loadMemberPage(userId, req.params.id);
  if (!page) return res.status(404).json({ error: "Not found" });

  const existing = await prisma.favorite.findUnique({
    where: { userId_pageId: { userId, pageId: page.id } },
  });
  if (existing) {
    await prisma.favorite.delete({ where: { id: existing.id } });
    broadcastToUser(userId, { type: "favorite.remove", payload: { pageId: page.id } });
    res.json({ favorited: false });
  } else {
    await prisma.favorite.create({ data: { userId, pageId: page.id } });
    broadcastToUser(userId, { type: "favorite.add", payload: { pageId: page.id } });
    res.json({ favorited: true });
  }
});

// --- publish / unpublish ---------------------------------------------------

pagesRouter.post("/:id/publish", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const page = await loadMemberPage(userId, req.params.id);
  if (!page) return res.status(404).json({ error: "Not found" });

  const publicId = page.publicId ?? randomPublicId();
  const updated = await prisma.page.update({
    where: { id: page.id },
    data: { publicId, publishedAt: new Date() },
  });
  broadcastOp(page.workspaceId, { type: "page.upsert", payload: pageDTO(updated), actorId: userId });
  res.json({ page: pageDTO(updated), publicId });
});

pagesRouter.post("/:id/unpublish", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const page = await loadMemberPage(userId, req.params.id);
  if (!page) return res.status(404).json({ error: "Not found" });

  const updated = await prisma.page.update({
    where: { id: page.id },
    data: { publicId: null, publishedAt: null },
  });
  broadcastOp(page.workspaceId, { type: "page.upsert", payload: pageDTO(updated), actorId: userId });
  res.json({ page: pageDTO(updated) });
});
