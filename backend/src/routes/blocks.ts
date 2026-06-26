// Block routes: create / update / delete / move. Clients generate block ids so
// optimistic creates need no id swap (helps editor input stability, R22).
// Every change is persisted then broadcast (R8).
import { Router } from "express";
import { prisma } from "../db.ts";
import { authMiddleware, isMember, type AuthedRequest } from "../auth.ts";
import { blockDTO } from "../serialize.ts";
import { positionAfter } from "../util.ts";
import { broadcastOp } from "../ws/hub.ts";

export const blocksRouter = Router();

async function memberWorkspaceForPage(
  userId: string,
  pageId: string,
): Promise<{ workspaceId: string } | null> {
  const page = await prisma.page.findUnique({
    where: { id: pageId },
    select: { workspaceId: true },
  });
  if (!page) return null;
  if (!(await isMember(userId, page.workspaceId))) return null;
  return { workspaceId: page.workspaceId };
}

// --- create ----------------------------------------------------------------

blocksRouter.post("/", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const {
    id,
    pageId,
    type = "paragraph",
    content = [],
    props = {},
    parentId = null,
    position,
  } = req.body ?? {};
  if (!pageId) return res.status(400).json({ error: "pageId required" });

  const access = await memberWorkspaceForPage(userId, pageId);
  if (!access) return res.status(403).json({ error: "Forbidden" });

  let pos = position;
  if (typeof pos !== "number") {
    const max = await prisma.block.findFirst({
      where: { pageId, parentId },
      orderBy: { position: "desc" },
      select: { position: true },
    });
    pos = positionAfter(max?.position ?? null);
  }

  const block = await prisma.block.create({
    data: { id: id || undefined, pageId, type, content, props, parentId, position: pos },
  });
  broadcastOp(access.workspaceId, { type: "block.upsert", payload: blockDTO(block), actorId: userId });
  res.json({ block: blockDTO(block) });
});

// --- update (debounced save path) ------------------------------------------

blocksRouter.patch("/:id", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const existing = await prisma.block.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: "Not found" });
  const access = await memberWorkspaceForPage(userId, existing.pageId);
  if (!access) return res.status(403).json({ error: "Forbidden" });

  const data: any = {};
  const { type, content, props, position, parentId } = req.body ?? {};
  if (type !== undefined) data.type = type;
  if (content !== undefined) data.content = content;
  if (props !== undefined) data.props = props;
  if (position !== undefined) data.position = position;
  if (parentId !== undefined) data.parentId = parentId;

  const block = await prisma.block.update({ where: { id: existing.id }, data });
  broadcastOp(access.workspaceId, { type: "block.upsert", payload: blockDTO(block), actorId: userId });
  res.json({ block: blockDTO(block) });
});

// --- delete ----------------------------------------------------------------

blocksRouter.delete("/:id", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const existing = await prisma.block.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: "Not found" });
  const access = await memberWorkspaceForPage(userId, existing.pageId);
  if (!access) return res.status(403).json({ error: "Forbidden" });

  await prisma.block.delete({ where: { id: existing.id } });
  broadcastOp(access.workspaceId, {
    type: "block.delete",
    payload: { id: existing.id, pageId: existing.pageId },
    actorId: userId,
  });
  res.json({ ok: true });
});

// --- move (reorder within page or across pages) ----------------------------

blocksRouter.post("/:id/move", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const existing = await prisma.block.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: "Not found" });
  const access = await memberWorkspaceForPage(userId, existing.pageId);
  if (!access) return res.status(403).json({ error: "Forbidden" });

  const { pageId = existing.pageId, parentId = null, position } = req.body ?? {};
  // If moving to a different page, verify membership there too.
  if (pageId !== existing.pageId) {
    const destAccess = await memberWorkspaceForPage(userId, pageId);
    if (!destAccess) return res.status(403).json({ error: "Forbidden" });
  }

  let pos = position;
  if (typeof pos !== "number") {
    const max = await prisma.block.findFirst({
      where: { pageId, parentId },
      orderBy: { position: "desc" },
      select: { position: true },
    });
    pos = positionAfter(max?.position ?? null);
  }

  const oldPageId = existing.pageId;
  const block = await prisma.block.update({
    where: { id: existing.id },
    data: { pageId, parentId, position: pos },
  });

  if (pageId !== oldPageId) {
    // Remove from the old page's clients, add to the new page's clients.
    broadcastOp(access.workspaceId, {
      type: "block.delete",
      payload: { id: existing.id, pageId: oldPageId },
      actorId: userId,
    });
  }
  broadcastOp(access.workspaceId, { type: "block.upsert", payload: blockDTO(block), actorId: userId });
  res.json({ block: blockDTO(block) });
});
