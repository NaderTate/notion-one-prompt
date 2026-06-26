// Shared types — the contract between backend and frontend.
// A mirror copy lives at frontend/src/lib/types.ts; keep them in sync.

// ---------------------------------------------------------------------------
// Rich text: marks are DATA, not just styling. Each leaf carries its marks,
// and a link mark carries its URL in `value`. This round-trips through save
// and reload (R5).
// ---------------------------------------------------------------------------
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
  value?: string; // link URL, or color token for color/highlight
}

export interface RichLeaf {
  text: string;
  marks?: Mark[];
}

export type RichText = RichLeaf[];

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------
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
  checked?: boolean; // todo
  language?: string; // code
  url?: string; // image src
  emoji?: string; // callout
  color?: string; // callout tint / block color
  collapsed?: boolean; // toggle
  caption?: string; // image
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

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// Databases
// ---------------------------------------------------------------------------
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
  value: unknown; // string | number | boolean | string[] | { optionIds } | userId ...
}

// ---------------------------------------------------------------------------
// People / workspace
// ---------------------------------------------------------------------------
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

export interface FavoriteDTO {
  pageId: string;
}

// ---------------------------------------------------------------------------
// Version history
// ---------------------------------------------------------------------------
export interface PageSnapshot {
  title: string;
  icon: string | null;
  cover: string | null;
  blocks: Array<{
    type: BlockType;
    content: RichText;
    props: BlockProps;
    position: number;
    parentId: string | null;
    id: string;
  }>;
}

export interface VersionDTO {
  id: string;
  pageId: string;
  authorId: string;
  authorName: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// WebSocket protocol
// ---------------------------------------------------------------------------
// Every server-side mutation broadcasts an Op to the workspace room so all
// connected clients converge (R8). Last-write-wins by server order.
export type OpType =
  | "page.upsert"
  | "page.delete" // hard remove from client state (trash or permanent)
  | "block.upsert"
  | "block.delete"
  | "blocks.bulk" // full replacement of a page's blocks (e.g. version restore, duplicate)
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
  // The payload shape depends on type; clients narrow by `type`.
  payload: any;
  // userId of the actor (so clients can ignore their own optimistic echoes if desired)
  actorId?: string;
}

export type ClientMessage =
  | { type: "subscribe"; workspaceId: string }
  | { type: "presence"; pageId: string | null };

export type ServerMessage =
  | { type: "op"; op: Op }
  | {
      type: "presence";
      pageId: string;
      members: Array<{ userId: string; name: string; color: string }>;
    }
  | { type: "hello"; userId: string };
