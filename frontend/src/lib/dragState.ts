// Shared drag state so a block dragged in the editor can be dropped onto a
// page in the sidebar (cross-page move, R6), and pages can be reordered.
export const dragState: { type: "block" | "page" | null; id: string | null } = {
  type: null,
  id: null,
};

export function setDrag(type: "block" | "page", id: string): void {
  dragState.type = type;
  dragState.id = id;
}
export function clearDrag(): void {
  dragState.type = null;
  dragState.id = null;
}
