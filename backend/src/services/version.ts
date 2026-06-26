// Version history (R20): snapshot a page's content on meaningful edits
// (debounced by the client) and restore a prior snapshot as a NEW change
// that preserves later history.
import { prisma } from "../db.ts";
import type { PageSnapshot } from "../shared/types.ts";

export async function buildSnapshot(pageId: string): Promise<PageSnapshot | null> {
  const page = await prisma.page.findUnique({ where: { id: pageId } });
  if (!page) return null;
  const blocks = await prisma.block.findMany({
    where: { pageId },
    orderBy: { position: "asc" },
  });
  return {
    title: page.title,
    icon: page.icon,
    cover: page.cover,
    blocks: blocks.map((b) => ({
      id: b.id,
      type: b.type as any,
      content: b.content as any,
      props: b.props as any,
      position: b.position,
      parentId: b.parentId,
    })),
  };
}

/** Create a snapshot, skipping if identical to the most recent one. */
export async function snapshotPage(
  pageId: string,
  authorId: string,
): Promise<boolean> {
  const snap = await buildSnapshot(pageId);
  if (!snap) return false;
  const last = await prisma.pageVersion.findFirst({
    where: { pageId },
    orderBy: { createdAt: "desc" },
  });
  if (last && JSON.stringify(last.snapshot) === JSON.stringify(snap)) {
    return false; // nothing meaningful changed
  }
  await prisma.pageVersion.create({
    data: { pageId, authorId, snapshot: snap as any },
  });
  return true;
}

/**
 * Restore a version: snapshot the current state first (so nothing is lost),
 * then overwrite the page's blocks and metadata with the chosen snapshot.
 * Returns the new block rows for broadcast.
 */
export async function restoreVersion(versionId: string, authorId: string) {
  const version = await prisma.pageVersion.findUnique({ where: { id: versionId } });
  if (!version) return null;
  const pageId = version.pageId;

  // Preserve current state as a version before overwriting.
  await snapshotPage(pageId, authorId);

  const snap = version.snapshot as unknown as PageSnapshot;

  // Replace blocks: delete current, recreate from snapshot with fresh ids.
  await prisma.block.deleteMany({ where: { pageId } });
  const idMap = new Map<string, string>();
  for (const b of snap.blocks) {
    const created = await prisma.block.create({
      data: {
        pageId,
        parentId: null,
        type: b.type,
        content: b.content as any,
        props: b.props as any,
        position: b.position,
      },
    });
    idMap.set(b.id, created.id);
  }
  for (const b of snap.blocks) {
    if (b.parentId && idMap.has(b.parentId)) {
      await prisma.block.update({
        where: { id: idMap.get(b.id)! },
        data: { parentId: idMap.get(b.parentId)! },
      });
    }
  }

  const page = await prisma.page.update({
    where: { id: pageId },
    data: { title: snap.title, icon: snap.icon, cover: snap.cover },
  });

  // Append a new current version representing the restored state.
  await snapshotPage(pageId, authorId);

  const blocks = await prisma.block.findMany({
    where: { pageId },
    orderBy: { position: "asc" },
  });
  return { page, blocks };
}
