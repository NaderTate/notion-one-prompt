// Database routes (R7): properties (7 types), views (table/board/list), rows
// (each a page), and row values. Deleting the property a board groups by
// resets that view's groupBy so the board recovers instead of crashing.
import { Router } from "express";
import { prisma } from "../db.ts";
import {
  authMiddleware,
  isMember,
  memberWorkspaceForPage,
  type AuthedRequest,
} from "../auth.ts";
import { pageDTO, propertyDTO, viewDTO, rowValueDTO } from "../serialize.ts";
import { positionAfter } from "../util.ts";
import { broadcastOp } from "../ws/hub.ts";

export const databaseRouter = Router();

// --- properties ------------------------------------------------------------

databaseRouter.post(
  "/databases/:pageId/properties",
  authMiddleware,
  async (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const ws = await memberWorkspaceForPage(userId, req.params.pageId);
    if (!ws) return res.status(403).json({ error: "Forbidden" });

    const { name = "Property", type = "text", options = [] } = req.body ?? {};
    const max = await prisma.dbProperty.findFirst({
      where: { pageId: req.params.pageId },
      orderBy: { position: "desc" },
      select: { position: true },
    });
    const prop = await prisma.dbProperty.create({
      data: {
        pageId: req.params.pageId,
        name,
        type,
        options,
        position: positionAfter(max?.position ?? null),
      },
    });
    broadcastOp(ws, { type: "property.upsert", payload: propertyDTO(prop), actorId: userId });
    res.json({ property: propertyDTO(prop) });
  },
);

databaseRouter.patch(
  "/properties/:id",
  authMiddleware,
  async (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const existing = await prisma.dbProperty.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: "Not found" });
    const ws = await memberWorkspaceForPage(userId, existing.pageId);
    if (!ws) return res.status(403).json({ error: "Forbidden" });

    const data: any = {};
    const { name, type, options, position } = req.body ?? {};
    if (name !== undefined) data.name = name;
    if (type !== undefined) data.type = type;
    if (options !== undefined) data.options = options;
    if (position !== undefined) data.position = position;

    const prop = await prisma.dbProperty.update({ where: { id: existing.id }, data });
    broadcastOp(ws, { type: "property.upsert", payload: propertyDTO(prop), actorId: userId });
    res.json({ property: propertyDTO(prop) });
  },
);

databaseRouter.delete(
  "/properties/:id",
  authMiddleware,
  async (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const existing = await prisma.dbProperty.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: "Not found" });
    const ws = await memberWorkspaceForPage(userId, existing.pageId);
    if (!ws) return res.status(403).json({ error: "Forbidden" });

    // Any board view grouped by this property must reset, or it would crash.
    const affectedViews = await prisma.dbView.findMany({
      where: { pageId: existing.pageId, groupByPropertyId: existing.id },
    });
    await prisma.dbProperty.delete({ where: { id: existing.id } });
    broadcastOp(ws, { type: "property.delete", payload: { id: existing.id, pageId: existing.pageId }, actorId: userId });

    for (const v of affectedViews) {
      const updated = await prisma.dbView.update({
        where: { id: v.id },
        data: { groupByPropertyId: null },
      });
      broadcastOp(ws, { type: "view.upsert", payload: viewDTO(updated), actorId: userId });
    }
    res.json({ ok: true });
  },
);

// --- views -----------------------------------------------------------------

databaseRouter.post(
  "/databases/:pageId/views",
  authMiddleware,
  async (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const ws = await memberWorkspaceForPage(userId, req.params.pageId);
    if (!ws) return res.status(403).json({ error: "Forbidden" });

    const { name = "View", type = "table", groupByPropertyId = null } = req.body ?? {};
    const max = await prisma.dbView.findFirst({
      where: { pageId: req.params.pageId },
      orderBy: { position: "desc" },
      select: { position: true },
    });
    const view = await prisma.dbView.create({
      data: {
        pageId: req.params.pageId,
        name,
        type,
        groupByPropertyId,
        position: positionAfter(max?.position ?? null),
      },
    });
    broadcastOp(ws, { type: "view.upsert", payload: viewDTO(view), actorId: userId });
    res.json({ view: viewDTO(view) });
  },
);

databaseRouter.patch("/views/:id", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const existing = await prisma.dbView.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: "Not found" });
  const ws = await memberWorkspaceForPage(userId, existing.pageId);
  if (!ws) return res.status(403).json({ error: "Forbidden" });

  const data: any = {};
  const { name, type, groupByPropertyId, position } = req.body ?? {};
  if (name !== undefined) data.name = name;
  if (type !== undefined) data.type = type;
  if (groupByPropertyId !== undefined) data.groupByPropertyId = groupByPropertyId;
  if (position !== undefined) data.position = position;

  const view = await prisma.dbView.update({ where: { id: existing.id }, data });
  broadcastOp(ws, { type: "view.upsert", payload: viewDTO(view), actorId: userId });
  res.json({ view: viewDTO(view) });
});

databaseRouter.delete("/views/:id", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const existing = await prisma.dbView.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: "Not found" });
  const ws = await memberWorkspaceForPage(userId, existing.pageId);
  if (!ws) return res.status(403).json({ error: "Forbidden" });

  await prisma.dbView.delete({ where: { id: existing.id } });
  broadcastOp(ws, { type: "view.delete", payload: { id: existing.id, pageId: existing.pageId }, actorId: userId });
  res.json({ ok: true });
});

// --- rows ------------------------------------------------------------------

databaseRouter.post(
  "/databases/:pageId/rows",
  authMiddleware,
  async (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const db = await prisma.page.findUnique({ where: { id: req.params.pageId } });
    if (!db || db.kind !== "database") return res.status(404).json({ error: "Not found" });
    if (!(await isMember(userId, db.workspaceId))) return res.status(403).json({ error: "Forbidden" });

    const { id, title = "", values = {} } = req.body ?? {};
    const max = await prisma.page.findFirst({
      where: { parentId: db.id, kind: "row" },
      orderBy: { position: "desc" },
      select: { position: true },
    });
    const row = await prisma.page.create({
      data: {
        id: id || undefined,
        workspaceId: db.workspaceId,
        parentId: db.id,
        kind: "row",
        title,
        position: positionAfter(max?.position ?? null),
        blocks: { create: { type: "paragraph", content: [], props: {}, position: 1 } },
      },
    });
    // Optional initial values (e.g. when a board card is created inside a group).
    const createdValues = [];
    for (const [propertyId, value] of Object.entries(values)) {
      const rv = await prisma.rowValue.create({
        data: { rowPageId: row.id, propertyId, value: value as any },
      });
      createdValues.push(rowValueDTO(rv));
    }

    broadcastOp(db.workspaceId, { type: "page.upsert", payload: pageDTO(row), actorId: userId });
    for (const rv of createdValues) {
      broadcastOp(db.workspaceId, { type: "rowvalue.upsert", payload: rv, actorId: userId });
    }
    res.json({ page: pageDTO(row), values: createdValues });
  },
);

// --- row values ------------------------------------------------------------

databaseRouter.put(
  "/rows/:rowPageId/values/:propertyId",
  authMiddleware,
  async (req: AuthedRequest, res) => {
    const userId = req.userId!;
    const row = await prisma.page.findUnique({ where: { id: req.params.rowPageId } });
    if (!row) return res.status(404).json({ error: "Not found" });
    if (!(await isMember(userId, row.workspaceId))) return res.status(403).json({ error: "Forbidden" });

    const { value } = req.body ?? {};
    const rv = await prisma.rowValue.upsert({
      where: {
        rowPageId_propertyId: {
          rowPageId: req.params.rowPageId,
          propertyId: req.params.propertyId,
        },
      },
      create: {
        rowPageId: req.params.rowPageId,
        propertyId: req.params.propertyId,
        value: value ?? null,
      },
      update: { value: value ?? null },
    });
    broadcastOp(row.workspaceId, { type: "rowvalue.upsert", payload: rowValueDTO(rv), actorId: userId });
    res.json({ value: rowValueDTO(rv) });
  },
);
