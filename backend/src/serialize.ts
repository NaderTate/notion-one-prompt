// Maps Prisma rows to the wire DTOs the frontend consumes.
import type {
  Block,
  DbProperty,
  DbView,
  Page,
  RowValue,
} from "@prisma/client";
import type {
  BlockDTO,
  BlockProps,
  BlockType,
  DbPropertyDTO,
  DbViewDTO,
  PageDTO,
  PageKind,
  PropertyType,
  RichText,
  RowValueDTO,
  SelectOption,
  ViewType,
} from "./shared/types.ts";

export function pageDTO(p: Page): PageDTO {
  return {
    id: p.id,
    workspaceId: p.workspaceId,
    parentId: p.parentId,
    title: p.title,
    icon: p.icon,
    cover: p.cover,
    kind: p.kind as PageKind,
    position: p.position,
    publicId: p.publicId,
    published: !!p.publishedAt,
    trashed: !!p.trashedAt,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export function blockDTO(b: Block): BlockDTO {
  return {
    id: b.id,
    pageId: b.pageId,
    parentId: b.parentId,
    type: b.type as BlockType,
    content: (b.content as unknown as RichText) ?? [],
    props: (b.props as unknown as BlockProps) ?? {},
    position: b.position,
  };
}

export function propertyDTO(p: DbProperty): DbPropertyDTO {
  return {
    id: p.id,
    pageId: p.pageId,
    name: p.name,
    type: p.type as PropertyType,
    options: (p.options as unknown as SelectOption[]) ?? [],
    position: p.position,
  };
}

export function viewDTO(v: DbView): DbViewDTO {
  return {
    id: v.id,
    pageId: v.pageId,
    name: v.name,
    type: v.type as ViewType,
    groupByPropertyId: v.groupByPropertyId,
    position: v.position,
  };
}

export function rowValueDTO(rv: RowValue): RowValueDTO {
  return {
    rowPageId: rv.rowPageId,
    propertyId: rv.propertyId,
    value: rv.value,
  };
}
