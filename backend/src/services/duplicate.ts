// Deep page duplication (R21): copies a page's blocks, its database
// properties/views/rows (with values), its icon, and ALL sub-pages,
// remapping internal ids so the copy is fully independent.
import { prisma } from "../db.ts";
import type { Page } from "@prisma/client";

async function copyBlocks(srcPageId: string, destPageId: string): Promise<void> {
  const blocks = await prisma.block.findMany({
    where: { pageId: srcPageId },
    orderBy: { position: "asc" },
  });
  const idMap = new Map<string, string>();
  // First pass: create blocks with null parent, capture id mapping.
  for (const b of blocks) {
    const created = await prisma.block.create({
      data: {
        pageId: destPageId,
        parentId: null,
        type: b.type,
        content: b.content as any,
        props: b.props as any,
        position: b.position,
      },
    });
    idMap.set(b.id, created.id);
  }
  // Second pass: fix parent links (toggle children / nested list items).
  for (const b of blocks) {
    if (b.parentId && idMap.has(b.parentId)) {
      await prisma.block.update({
        where: { id: idMap.get(b.id)! },
        data: { parentId: idMap.get(b.parentId)! },
      });
    }
  }
}

/**
 * Duplicates a page subtree. Returns every newly-created page (for broadcast).
 * `rename` appends " (copy)" to the root title only.
 */
export async function duplicatePage(
  srcId: string,
  destParentId: string | null,
  position: number,
  rename: boolean,
): Promise<Page[]> {
  const src = await prisma.page.findUnique({ where: { id: srcId } });
  if (!src) return [];
  const created: Page[] = [];

  const dest = await prisma.page.create({
    data: {
      workspaceId: src.workspaceId,
      parentId: destParentId,
      title: rename ? `${src.title || "Untitled"} (copy)` : src.title,
      icon: src.icon,
      cover: src.cover,
      kind: src.kind,
      position,
    },
  });
  created.push(dest);

  await copyBlocks(src.id, dest.id);

  if (src.kind === "database") {
    // Copy properties, building an old->new id map.
    const propMap = new Map<string, string>();
    const props = await prisma.dbProperty.findMany({ where: { pageId: src.id } });
    for (const p of props) {
      const np = await prisma.dbProperty.create({
        data: {
          pageId: dest.id,
          name: p.name,
          type: p.type,
          options: p.options as any,
          position: p.position,
        },
      });
      propMap.set(p.id, np.id);
    }
    // Copy views, remapping groupBy.
    const views = await prisma.dbView.findMany({ where: { pageId: src.id } });
    for (const v of views) {
      await prisma.dbView.create({
        data: {
          pageId: dest.id,
          name: v.name,
          type: v.type,
          groupByPropertyId: v.groupByPropertyId
            ? propMap.get(v.groupByPropertyId) ?? null
            : null,
          position: v.position,
        },
      });
    }
    // Duplicate each row page, copying its values with remapped property ids.
    const rows = await prisma.page.findMany({
      where: { parentId: src.id, kind: "row" },
      orderBy: { position: "asc" },
    });
    for (const row of rows) {
      const childPages = await duplicatePage(row.id, dest.id, row.position, false);
      const newRow = childPages[0];
      created.push(...childPages);
      const values = await prisma.rowValue.findMany({ where: { rowPageId: row.id } });
      for (const val of values) {
        const newPropId = propMap.get(val.propertyId);
        if (!newPropId) continue;
        await prisma.rowValue.create({
          data: {
            rowPageId: newRow.id,
            propertyId: newPropId,
            value: val.value as any,
          },
        });
      }
    }
  } else {
    // Recurse into normal sub-pages (skip db rows, which are handled above).
    const children = await prisma.page.findMany({
      where: { parentId: src.id, kind: { not: "row" } },
      orderBy: { position: "asc" },
    });
    for (const child of children) {
      const childPages = await duplicatePage(child.id, dest.id, child.position, false);
      created.push(...childPages);
    }
  }

  return created;
}
