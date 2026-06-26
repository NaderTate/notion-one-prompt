// Shared types — mirror of backend/src/shared/types.ts. Keep in sync.

export type MarkType =
  | "bold"
  | "italic"
  | "underline"
  | "strike"
  | "code"
  | "link"
  | "color"
  | "highlight";

export interface Mark {
  type: MarkType;
  value?: string;
}

export interface RichLeaf {
  text: string;
  marks?: Mark[];
}

export type RichText = RichLeaf[];

export type BlockType =
  | "paragraph"
  | "heading1"
  | "heading2"
  | "heading3"
  | "bulleted_list"
  | "numbered_list"
  | "todo"
  | "toggle"
  | "quote"
  | "callout"
  | "divider"
  | "code"
  | "image";

export interface BlockProps {
  checked?: boolean;
  language?: string;
  url?: string;
  emoji?: string;
  color?: string;
  collapsed?: boolean;
  caption?: string;
}

export interface BlockDTO {
  id: string;
  pageId: string;
  parentId: string | null;
  type: BlockType;
  content: RichText;
  props: BlockProps;
  position: number;
}

export type PageKind = "doc" | "database" | "row";

export interface PageDTO {
  id: string;
  workspaceId: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  cover: string | null;
  kind: PageKind;
  position: number;
  publicId: string | null;
  published: boolean;
  trashed: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PropertyType =
  | "text"
  | "number"
  | "select"
  | "multi_select"
  | "date"
  | "checkbox"
  | "person";

export interface SelectOption {
  id: string;
  name: string;
  color: string;
}

export interface DbPropertyDTO {
  id: string;
  pageId: string;
  name: string;
  type: PropertyType;
  options: SelectOption[];
  position: number;
}

export type ViewType = "table" | "board" | "list";

export interface DbViewDTO {
  id: string;
  pageId: string;
  name: string;
  type: ViewType;
  groupByPropertyId: string | null;
  position: number;
}

export interface RowValueDTO {
  rowPageId: string;
  propertyId: string;
  value: unknown;
}

export interface MemberDTO {
  id: string;
  name: string;
  email: string;
  color: string;
}

export interface WorkspaceDTO {
  id: string;
  name: string;
  ownerId: string;
}

export interface VersionDTO {
  id: string;
  pageId: string;
  authorId: string;
  authorName: string;
  createdAt: string;
}

export type OpType =
  | "page.upsert"
  | "page.delete"
  | "block.upsert"
  | "block.delete"
  | "blocks.bulk"
  | "property.upsert"
  | "property.delete"
  | "view.upsert"
  | "view.delete"
  | "rowvalue.upsert"
  | "favorite.add"
  | "favorite.remove"
  | "member.join";

export interface Op {
  type: OpType;
  payload: any;
  actorId?: string;
}

export type ServerMessage =
  | { type: "op"; op: Op }
  | {
      type: "presence";
      pageId: string;
      members: Array<{ userId: string; name: string; color: string }>;
    }
  | { type: "hello"; userId: string };
