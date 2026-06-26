// Version history routes (R20).
import { Router } from "express";
import { prisma } from "../db.ts";
import { authMiddleware, isMember, memberWorkspaceForPage, type AuthedRequest } from "../auth.ts";
import { blockDTO, pageDTO } from "../serialize.ts";
import { snapshotPage, restoreVersion } from "../services/version.ts";
import { broadcastOp } from "../ws/hub.ts";

export const versionsRouter = Router();

// List versions for a page.
versionsRouter.get("/pages/:id/versions", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const ws = await memberWorkspaceForPage(userId, req.params.id);
  if (!ws) return res.status(404).json({ error: "Not found" });

  const versions = await prisma.pageVersion.findMany({
    where: { pageId: req.params.id },
    orderBy: { createdAt: "desc" },
    include: { author: { select: { name: true } } },
    take: 100,
  });
  res.json({
    versions: versions.map((v) => ({
      id: v.id,
      pageId: v.pageId,
      authorId: v.authorId,
      authorName: v.author.name,
      createdAt: v.createdAt.toISOString(),
    })),
  });
});

// Read a single version's snapshot (read-only preview).
versionsRouter.get("/versions/:id", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const version = await prisma.pageVersion.findUnique({ where: { id: req.params.id } });
  if (!version) return res.status(404).json({ error: "Not found" });
  const ws = await memberWorkspaceForPage(userId, version.pageId);
  if (!ws) return res.status(403).json({ error: "Forbidden" });
  res.json({
    id: version.id,
    pageId: version.pageId,
    createdAt: version.createdAt.toISOString(),
    snapshot: version.snapshot,
  });
});

// Create a snapshot (called debounced by the client on meaningful edits).
versionsRouter.post("/pages/:id/snapshot", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const ws = await memberWorkspaceForPage(userId, req.params.id);
  if (!ws) return res.status(404).json({ error: "Not found" });
  const created = await snapshotPage(req.params.id, userId);
  res.json({ created });
});

// Restore a version as a new change.
versionsRouter.post("/versions/:id/restore", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const version = await prisma.pageVersion.findUnique({ where: { id: req.params.id } });
  if (!version) return res.status(404).json({ error: "Not found" });
  const ws = await memberWorkspaceForPage(userId, version.pageId);
  if (!ws) return res.status(403).json({ error: "Forbidden" });

  const result = await restoreVersion(req.params.id, userId);
  if (!result) return res.status(404).json({ error: "Not found" });

  broadcastOp(ws, { type: "page.upsert", payload: pageDTO(result.page), actorId: userId });
  broadcastOp(ws, {
    type: "blocks.bulk",
    payload: { pageId: version.pageId, blocks: result.blocks.map(blockDTO) },
    actorId: userId,
  });
  res.json({ page: pageDTO(result.page), blocks: result.blocks.map(blockDTO) });
});
