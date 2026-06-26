// Public shared pages (R18): no auth, read-only, returns ONLY the published
// page and its sub-pages. Leaks no member-only data (no member list, no
// emails, no other pages) and never exposes the workspace id. Internal page
// ids are remapped to opaque keys.
import { Router } from "express";
import { prisma } from "../db.ts";
import { blockDTO, propertyDTO, rowValueDTO } from "../serialize.ts";

export const publicRouter = Router();

interface PublicNode {
  key: string;
  title: string;
  icon: string | null;
  cover: string | null;
  kind: string;
  blocks: ReturnType<typeof blockDTO>[];
  database?: {
    properties: ReturnType<typeof propertyDTO>[];
    rows: { key: string; title: string; icon: string | null; values: ReturnType<typeof rowValueDTO>[] }[];
  };
  children: PublicNode[];
}

const MAX_NODES = 250;

publicRouter.get("/:publicId", async (req, res) => {
  const root = await prisma.page.findUnique({
    where: { publicId: req.params.publicId },
  });
  // Only published, non-trashed pages are reachable.
  if (!root || !root.publishedAt || root.trashedAt) {
    return res.status(404).json({ error: "This page is not shared." });
  }

  let counter = 0;
  let budget = MAX_NODES;

  async function build(pageId: string): Promise<PublicNode | null> {
    if (budget-- <= 0) return null;
    const page = await prisma.page.findUnique({ where: { id: pageId } });
    if (!page || page.trashedAt) return null;

    const blocks = await prisma.block.findMany({
      where: { pageId: page.id },
      orderBy: { position: "asc" },
    });

    const node: PublicNode = {
      key: `n${counter++}`,
      title: page.title,
      icon: page.icon,
      cover: page.cover,
      kind: page.kind,
      blocks: blocks.map(blockDTO),
      children: [],
    };

    if (page.kind === "database") {
      const [properties, rowPages] = await Promise.all([
        prisma.dbProperty.findMany({ where: { pageId: page.id }, orderBy: { position: "asc" } }),
        prisma.page.findMany({
          where: { parentId: page.id, kind: "row", trashedAt: null },
          orderBy: { position: "asc" },
        }),
      ]);
      const rowIds = rowPages.map((r) => r.id);
      const values = await prisma.rowValue.findMany({ where: { rowPageId: { in: rowIds } } });
      const byRow = new Map<string, typeof values>();
      for (const v of values) {
        const arr = byRow.get(v.rowPageId) ?? [];
        arr.push(v);
        byRow.set(v.rowPageId, arr);
      }
      node.database = {
        properties: properties.map(propertyDTO),
        rows: rowPages.map((r) => ({
          key: `n${counter++}`,
          title: r.title,
          icon: r.icon,
          values: (byRow.get(r.id) ?? []).map(rowValueDTO),
        })),
      };
    } else {
      // Append normal sub-pages (skip db rows, handled above).
      const children = await prisma.page.findMany({
        where: { parentId: page.id, kind: { not: "row" }, trashedAt: null },
        orderBy: { position: "asc" },
      });
      for (const child of children) {
        const childNode = await build(child.id);
        if (childNode) node.children.push(childNode);
      }
    }
    return node;
  }

  const tree = await build(root.id);
  if (!tree) return res.status(404).json({ error: "This page is not shared." });
  res.json({ page: tree });
});
