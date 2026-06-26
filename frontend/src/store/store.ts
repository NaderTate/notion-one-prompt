// Central client store. Local actions render immediately (optimistic), then
// reconcile with the server; on rejection or offline they roll back and toast
// (R8). Every server broadcast Op is applied so all windows converge. A
// per-user undo stack records inverse actions applied through the normal
// pipeline (R15).
import { create } from "zustand";
import { api, ApiError, clearToken, getToken, setToken } from "../lib/api.ts";
import { WsClient, type WsStatus } from "../lib/ws.ts";
import { newId } from "../lib/id.ts";
import type {
  BlockDTO,
  BlockProps,
  BlockType,
  DbPropertyDTO,
  DbViewDTO,
  MemberDTO,
  Op,
  PageDTO,
  PropertyType,
  RichText,
  RowValueDTO,
  SelectOption,
  ServerMessage,
} from "../lib/types.ts";

export interface Toast {
  id: string;
  message: string;
  kind: "error" | "info" | "success";
}
interface PresenceUser {
  userId: string;
  name: string;
  color: string;
}
interface UndoEntry {
  label: string;
  inverse: () => Promise<boolean>; // false => target gone, skip gracefully
}
interface OpenState {
  pageId: string | null;
  loading: boolean;
  notFound: boolean;
  blocks: Record<string, BlockDTO>;
  activeViewId: string | null;
}

interface StoreState {
  user: MemberDTO | null;
  workspace: { id: string; name: string; ownerId: string } | null;
  members: MemberDTO[];
  ready: boolean;
  authError: string | null;

  pages: Record<string, PageDTO>;
  favorites: string[];
  properties: Record<string, DbPropertyDTO>;
  views: Record<string, DbViewDTO>;
  rowValues: Record<string, Record<string, unknown>>;

  open: OpenState;

  wsStatus: WsStatus;
  presence: Record<string, PresenceUser[]>;
  toasts: Toast[];
  undoStack: UndoEntry[];

  // lifecycle
  init: () => Promise<void>;
  login: (email: string, password: string) => Promise<boolean>;
  signup: (email: string, name: string, password: string) => Promise<boolean>;
  logout: () => void;

  // ui
  toast: (message: string, kind?: Toast["kind"]) => void;
  dismissToast: (id: string) => void;

  // navigation
  openPage: (id: string) => Promise<void>;
  setActiveView: (viewId: string) => void;

  // ops + undo
  applyOp: (op: Op) => void;
  pushUndo: (entry: UndoEntry) => void;
  undo: () => Promise<void>;

  // page mutations
  createPage: (opts: { parentId?: string | null; kind?: string; title?: string; icon?: string | null }) => Promise<string | null>;
  renamePage: (id: string, title: string) => void;
  setPageIcon: (id: string, icon: string | null) => void;
  setPageCover: (id: string, cover: string | null) => void;
  movePage: (id: string, parentId: string | null, position: number, recordUndo?: boolean) => Promise<void>;
  trashPage: (id: string) => Promise<void>;
  restorePage: (id: string) => Promise<void>;
  deletePagePermanently: (id: string) => Promise<void>;
  duplicatePage: (id: string) => Promise<string | null>;
  toggleFavorite: (id: string) => Promise<void>;
  publishPage: (id: string) => Promise<string | null>;
  unpublishPage: (id: string) => Promise<void>;

  // block mutations
  createBlock: (block: Partial<BlockDTO> & { pageId: string }, recordUndo?: boolean) => BlockDTO;
  commitBlock: (id: string, patch: { content?: RichText; type?: BlockType; props?: BlockProps }) => void;
  recordBlockEditUndo: (id: string, prev: { content: RichText; type: BlockType; props: BlockProps }) => void;
  deleteBlock: (id: string, recordUndo?: boolean) => Promise<boolean>;
  moveBlock: (id: string, opts: { pageId?: string; parentId?: string | null; position: number }, recordUndo?: boolean) => Promise<void>;

  // database mutations
  addProperty: (pageId: string, body: { name?: string; type?: PropertyType; options?: SelectOption[] }) => Promise<string | null>;
  patchProperty: (id: string, body: Partial<DbPropertyDTO>, recordUndo?: boolean) => Promise<void>;
  deleteProperty: (id: string) => Promise<void>;
  addView: (pageId: string, body: { name?: string; type?: string; groupByPropertyId?: string | null }) => Promise<void>;
  patchView: (id: string, body: Partial<DbViewDTO>) => Promise<void>;
  deleteView: (id: string) => Promise<void>;
  addRow: (pageId: string, values?: Record<string, unknown>) => Promise<string | null>;
  setRowValue: (rowPageId: string, propertyId: string, value: unknown, recordUndo?: boolean) => Promise<void>;

  // versions
  snapshotOpenPage: (id: string) => void;
  restoreVersion: (versionId: string) => Promise<void>;
}

let wsClient: WsClient | null = null;

// Per-block create promises: updates/deletes/moves await the create so a
// debounced PATCH never races ahead of the POST that creates the block.
const pendingCreates = new Map<string, Promise<unknown>>();

function valuesToMap(values: RowValueDTO[]): Record<string, unknown> {
  const m: Record<string, unknown> = {};
  for (const v of values) m[v.propertyId] = v.value;
  return m;
}

export const useStore = create<StoreState>((set, get) => {
  // --- bootstrap + ws ------------------------------------------------------
  async function loadBootstrap(): Promise<void> {
    const data = await api.bootstrap();
    const pages: Record<string, PageDTO> = {};
    for (const p of data.pages) pages[p.id] = p;
    set({ user: data.user, workspace: data.workspace, members: data.members, pages, favorites: data.favorites });
  }

  function connectWs(): void {
    const token = getToken();
    const ws = get().workspace;
    if (!token || !ws) return;
    wsClient?.close();
    wsClient = new WsClient(token, {
      onStatus: (status) => set({ wsStatus: status }),
      onMessage: (msg: ServerMessage) => {
        if (msg.type === "presence") {
          set((s) => ({ presence: { ...s.presence, [msg.pageId]: msg.members } }));
        } else if (msg.type === "op") {
          get().applyOp(msg.op);
        }
      },
      onReconnect: async () => {
        try {
          await loadBootstrap();
          const openId = get().open.pageId;
          if (openId) await get().openPage(openId);
          get().toast("Reconnected — workspace resynced", "success");
        } catch {
          /* retry on next reconnect */
        }
      },
    });
    wsClient.connect();
    wsClient.subscribe(ws.id);
  }

  // --- rollback-aware api wrapper ------------------------------------------
  async function withRollback<T>(
    apiCall: () => Promise<T>,
    rollback: () => void,
    errMsg: string,
  ): Promise<T | null> {
    try {
      return await apiCall();
    } catch (err) {
      rollback();
      get().toast(err instanceof Error ? err.message : errMsg, "error");
      return null;
    }
  }

  return {
    user: null,
    workspace: null,
    members: [],
    ready: false,
    authError: null,

    pages: {},
    favorites: [],
    properties: {},
    views: {},
    rowValues: {},

    open: { pageId: null, loading: false, notFound: false, blocks: {}, activeViewId: null },

    wsStatus: "connecting",
    presence: {},
    toasts: [],
    undoStack: [],

    async init() {
      const token = getToken();
      if (!token) {
        set({ ready: true });
        return;
      }
      try {
        await loadBootstrap();
        connectWs();
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) clearToken();
      } finally {
        set({ ready: true });
      }
    },

    async login(email, password) {
      set({ authError: null });
      try {
        const res = await api.login(email, password);
        setToken(res.token);
        await loadBootstrap();
        connectWs();
        return true;
      } catch (err) {
        set({ authError: err instanceof Error ? err.message : "Login failed" });
        return false;
      }
    },

    async signup(email, name, password) {
      set({ authError: null });
      try {
        const res = await api.signup(email, name, password);
        setToken(res.token);
        await loadBootstrap();
        connectWs();
        return true;
      } catch (err) {
        set({ authError: err instanceof Error ? err.message : "Sign up failed" });
        return false;
      }
    },

    logout() {
      wsClient?.close();
      wsClient = null;
      clearToken();
      set({
        user: null, workspace: null, members: [], pages: {}, favorites: [],
        properties: {}, views: {}, rowValues: {},
        open: { pageId: null, loading: false, notFound: false, blocks: {}, activeViewId: null },
        presence: {}, undoStack: [],
      });
    },

    toast(message, kind = "info") {
      const id = newId();
      set((s) => ({ toasts: [...s.toasts, { id, message, kind }] }));
      setTimeout(() => get().dismissToast(id), 4000);
    },
    dismissToast(id) {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },

    setActiveView(viewId) {
      set((s) => ({ open: { ...s.open, activeViewId: viewId } }));
    },

    async openPage(id) {
      set((s) => ({ open: { ...s.open, pageId: id, loading: true, notFound: false } }));
      wsClient?.setPresence(id);
      try {
        const data = await api.getPage(id);
        const blocks: Record<string, BlockDTO> = {};
        for (const b of data.blocks) blocks[b.id] = b;
        set((s) => {
          const pages = { ...s.pages, [data.page.id]: data.page };
          const properties = { ...s.properties };
          const views = { ...s.views };
          const rowValues = { ...s.rowValues };
          let activeViewId = s.open.activeViewId;
          if (data.database) {
            for (const p of data.database.properties) properties[p.id] = p;
            for (const v of data.database.views) views[v.id] = v;
            for (const r of data.database.rows) {
              pages[r.page.id] = r.page;
              rowValues[r.page.id] = valuesToMap(r.values);
            }
            const viewIds = data.database.views.map((v) => v.id);
            if (!activeViewId || !viewIds.includes(activeViewId)) activeViewId = viewIds[0] ?? null;
          } else {
            activeViewId = null;
          }
          if (data.row) {
            for (const p of data.row.properties) properties[p.id] = p;
            rowValues[data.page.id] = valuesToMap(data.row.values);
          }
          return {
            pages, properties, views, rowValues,
            open: { pageId: id, loading: false, notFound: false, blocks, activeViewId },
          };
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          set((s) => ({ open: { ...s.open, loading: false, notFound: true } }));
        } else {
          set((s) => ({ open: { ...s.open, loading: false } }));
        }
      }
    },

    // --- op application (single reducer for all broadcasts) ----------------
    applyOp(op) {
      const me = get().user?.id;
      switch (op.type) {
        case "page.upsert": {
          const p = op.payload as PageDTO;
          set((s) => ({ pages: { ...s.pages, [p.id]: p } }));
          break;
        }
        case "page.delete": {
          const id = op.payload.id as string;
          set((s) => {
            const pages = { ...s.pages };
            delete pages[id];
            return { pages };
          });
          break;
        }
        case "block.upsert": {
          const b = op.payload as BlockDTO;
          if (b.pageId === get().open.pageId) {
            set((s) => ({ open: { ...s.open, blocks: { ...s.open.blocks, [b.id]: b } } }));
          }
          break;
        }
        case "block.delete": {
          const { id, pageId } = op.payload as { id: string; pageId: string };
          if (pageId === get().open.pageId) {
            set((s) => {
              const blocks = { ...s.open.blocks };
              delete blocks[id];
              return { open: { ...s.open, blocks } };
            });
          }
          break;
        }
        case "blocks.bulk": {
          const { pageId, blocks } = op.payload as { pageId: string; blocks: BlockDTO[] };
          if (pageId === get().open.pageId) {
            const rec: Record<string, BlockDTO> = {};
            for (const b of blocks) rec[b.id] = b;
            set((s) => ({ open: { ...s.open, blocks: rec } }));
          }
          break;
        }
        case "property.upsert": {
          const p = op.payload as DbPropertyDTO;
          set((s) => ({ properties: { ...s.properties, [p.id]: p } }));
          break;
        }
        case "property.delete": {
          const id = op.payload.id as string;
          set((s) => {
            const properties = { ...s.properties };
            delete properties[id];
            return { properties };
          });
          break;
        }
        case "view.upsert": {
          const v = op.payload as DbViewDTO;
          set((s) => ({ views: { ...s.views, [v.id]: v } }));
          break;
        }
        case "view.delete": {
          const id = op.payload.id as string;
          set((s) => {
            const views = { ...s.views };
            delete views[id];
            let activeViewId = s.open.activeViewId;
            if (activeViewId === id) {
              const remaining = Object.values(views).filter((vv) => vv.pageId === s.open.pageId);
              activeViewId = remaining[0]?.id ?? null;
            }
            return { views, open: { ...s.open, activeViewId } };
          });
          break;
        }
        case "rowvalue.upsert": {
          const rv = op.payload as RowValueDTO;
          set((s) => ({
            rowValues: {
              ...s.rowValues,
              [rv.rowPageId]: { ...(s.rowValues[rv.rowPageId] ?? {}), [rv.propertyId]: rv.value },
            },
          }));
          break;
        }
        case "favorite.add": {
          const pageId = op.payload.pageId as string;
          set((s) => (s.favorites.includes(pageId) ? {} : { favorites: [...s.favorites, pageId] }));
          break;
        }
        case "favorite.remove": {
          const pageId = op.payload.pageId as string;
          set((s) => ({ favorites: s.favorites.filter((f) => f !== pageId) }));
          break;
        }
        case "member.join": {
          const m = op.payload as MemberDTO;
          set((s) => (s.members.some((x) => x.id === m.id) ? {} : { members: [...s.members, m] }));
          break;
        }
      }
      void me;
    },

    pushUndo(entry) {
      set((s) => ({ undoStack: [...s.undoStack, entry].slice(-50) }));
    },
    async undo() {
      const stack = get().undoStack;
      if (stack.length === 0) {
        get().toast("Nothing to undo");
        return;
      }
      const entry = stack[stack.length - 1];
      set({ undoStack: stack.slice(0, -1) });
      try {
        const ok = await entry.inverse();
        if (!ok) get().toast("Can't undo — the item no longer exists");
      } catch {
        get().toast("Undo failed", "error");
      }
    },

    // --- page mutations ----------------------------------------------------
    async createPage(opts) {
      const ws = get().workspace;
      if (!ws) return null;
      const parentId = opts.parentId ?? null;
      const kind = opts.kind ?? "doc";
      const siblings = Object.values(get().pages).filter((p) => p.parentId === parentId && !p.trashed);
      const position = Math.max(0, ...siblings.map((p) => p.position)) + 1;
      const id = newId();
      const now = new Date().toISOString();
      const page: PageDTO = {
        id, workspaceId: ws.id, parentId, title: opts.title ?? "", icon: opts.icon ?? null,
        cover: null, kind: kind as PageDTO["kind"], position, publicId: null, published: false,
        trashed: false, createdAt: now, updatedAt: now,
      };
      set((s) => ({ pages: { ...s.pages, [id]: page } }));
      const res = await withRollback(
        () => api.createPage({ id, parentId, kind, title: page.title, icon: page.icon }),
        () => set((s) => { const pages = { ...s.pages }; delete pages[id]; return { pages }; }),
        "Could not create page",
      );
      if (!res) return null;
      set((s) => ({ pages: { ...s.pages, [id]: res.page } }));
      get().pushUndo({
        label: "Create page",
        inverse: async () => {
          if (!get().pages[id]) return false;
          await get().deletePagePermanently(id);
          return true;
        },
      });
      return id;
    },

    renamePage(id, title) {
      const prev = get().pages[id];
      if (!prev) return;
      set((s) => ({ pages: { ...s.pages, [id]: { ...prev, title } } }));
      void withRollback(
        () => api.updatePage(id, { title }),
        () => set((s) => ({ pages: { ...s.pages, [id]: prev } })),
        "Could not rename page",
      );
    },

    setPageIcon(id, icon) {
      const prev = get().pages[id];
      if (!prev) return;
      set((s) => ({ pages: { ...s.pages, [id]: { ...prev, icon } } }));
      get().pushUndo({
        label: "Change icon",
        inverse: async () => {
          if (!get().pages[id]) return false;
          get().setPageIcon(id, prev.icon);
          return true;
        },
      });
      void withRollback(
        () => api.updatePage(id, { icon }),
        () => set((s) => ({ pages: { ...s.pages, [id]: prev } })),
        "Could not update icon",
      );
    },

    setPageCover(id, cover) {
      const prev = get().pages[id];
      if (!prev) return;
      set((s) => ({ pages: { ...s.pages, [id]: { ...prev, cover } } }));
      void withRollback(
        () => api.updatePage(id, { cover }),
        () => set((s) => ({ pages: { ...s.pages, [id]: prev } })),
        "Could not update cover",
      );
    },

    async movePage(id, parentId, position, recordUndo = true) {
      const prev = get().pages[id];
      if (!prev) return;
      set((s) => ({ pages: { ...s.pages, [id]: { ...prev, parentId, position } } }));
      if (recordUndo) {
        get().pushUndo({
          label: "Move page",
          inverse: async () => {
            if (!get().pages[id]) return false;
            await get().movePage(id, prev.parentId, prev.position, false);
            return true;
          },
        });
      }
      await withRollback(
        () => api.movePage(id, { parentId, position }),
        () => set((s) => ({ pages: { ...s.pages, [id]: prev } })),
        "Could not move page",
      );
    },

    async trashPage(id) {
      const subtreeBefore = Object.values(get().pages).filter((p) => p.id === id || isDescendant(get().pages, p.id, id));
      // optimistic: mark subtree trashed
      set((s) => {
        const pages = { ...s.pages };
        for (const p of subtreeBefore) pages[p.id] = { ...pages[p.id], trashed: true };
        return { pages };
      });
      get().pushUndo({
        label: "Delete page",
        inverse: async () => {
          if (!get().pages[id]) return false;
          await get().restorePage(id);
          return true;
        },
      });
      await withRollback(
        () => api.trashPage(id),
        () => set((s) => {
          const pages = { ...s.pages };
          for (const p of subtreeBefore) if (pages[p.id]) pages[p.id] = { ...pages[p.id], trashed: false };
          return { pages };
        }),
        "Could not delete page",
      );
    },

    async restorePage(id) {
      const prev = get().pages[id];
      if (!prev) return;
      const subtree = Object.values(get().pages).filter((p) => p.id === id || isDescendant(get().pages, p.id, id));
      set((s) => {
        const pages = { ...s.pages };
        for (const p of subtree) pages[p.id] = { ...pages[p.id], trashed: false };
        return { pages };
      });
      await withRollback(
        () => api.restorePage(id),
        () => set((s) => {
          const pages = { ...s.pages };
          for (const p of subtree) if (pages[p.id]) pages[p.id] = { ...pages[p.id], trashed: true };
          return { pages };
        }),
        "Could not restore page",
      );
    },

    async deletePagePermanently(id) {
      const subtree = Object.values(get().pages).filter((p) => p.id === id || isDescendant(get().pages, p.id, id));
      const backup = subtree.map((p) => ({ ...p }));
      set((s) => {
        const pages = { ...s.pages };
        for (const p of subtree) delete pages[p.id];
        return { pages };
      });
      await withRollback(
        () => api.deletePage(id),
        () => set((s) => {
          const pages = { ...s.pages };
          for (const p of backup) pages[p.id] = p;
          return { pages };
        }),
        "Could not delete page",
      );
    },

    async duplicatePage(id) {
      const res = await withRollback(() => api.duplicatePage(id), () => {}, "Could not duplicate page");
      if (!res || !res.page) return null;
      // The new pages arrive via broadcast (page.upsert); ensure local has root.
      set((s) => ({ pages: { ...s.pages, [res.page!.id]: res.page! } }));
      return res.page.id;
    },

    async toggleFavorite(id) {
      const isFav = get().favorites.includes(id);
      set((s) => ({ favorites: isFav ? s.favorites.filter((f) => f !== id) : [...s.favorites, id] }));
      await withRollback(
        () => api.favoritePage(id),
        () => set((s) => ({ favorites: isFav ? [...s.favorites, id] : s.favorites.filter((f) => f !== id) })),
        "Could not update favorite",
      );
    },

    async publishPage(id) {
      const res = await withRollback(() => api.publishPage(id), () => {}, "Could not publish page");
      if (!res) return null;
      set((s) => ({ pages: { ...s.pages, [id]: res.page } }));
      return res.publicId;
    },

    async unpublishPage(id) {
      const prev = get().pages[id];
      const res = await withRollback(() => api.unpublishPage(id), () => {}, "Could not unpublish page");
      if (res) set((s) => ({ pages: { ...s.pages, [id]: res.page } }));
      void prev;
    },

    // --- block mutations ---------------------------------------------------
    createBlock(block, recordUndo = true) {
      const id = block.id ?? newId();
      const pageId = block.pageId;
      const full: BlockDTO = {
        id, pageId, parentId: block.parentId ?? null, type: (block.type as BlockType) ?? "paragraph",
        content: block.content ?? [], props: block.props ?? {},
        position: block.position ?? nextBlockPosition(get().open.blocks, block.parentId ?? null),
      };
      set((s) => ({ open: { ...s.open, blocks: { ...s.open.blocks, [id]: full } } }));
      if (recordUndo) {
        get().pushUndo({
          label: "Insert block",
          inverse: async () => {
            if (!get().open.blocks[id]) return false;
            return get().deleteBlock(id, false);
          },
        });
      }
      // Gate later updates/deletes/moves on this create landing first.
      const createPromise = withRollback(
        () => api.createBlock(full),
        () => set((s) => { const blocks = { ...s.open.blocks }; delete blocks[id]; return { open: { ...s.open, blocks } }; }),
        "Could not create block",
      ).finally(() => pendingCreates.delete(id));
      pendingCreates.set(id, createPromise);
      return full;
    },

    commitBlock(id, patch) {
      const prev = get().open.blocks[id];
      if (!prev) return;
      const next: BlockDTO = {
        ...prev,
        content: patch.content ?? prev.content,
        type: patch.type ?? prev.type,
        props: patch.props ?? prev.props,
      };
      set((s) => ({ open: { ...s.open, blocks: { ...s.open.blocks, [id]: next } } }));
      // PATCH only the fields explicitly changed, so e.g. a debounced content
      // save never resets the block's type/props (which a transient broadcast
      // echo may have momentarily clobbered locally).
      const body: Partial<BlockDTO> = {};
      if (patch.content !== undefined) body.content = patch.content;
      if (patch.type !== undefined) body.type = patch.type;
      if (patch.props !== undefined) body.props = patch.props;
      void withRollback(
        async () => { await pendingCreates.get(id); return api.updateBlock(id, body); },
        () => set((s) => ({ open: { ...s.open, blocks: { ...s.open.blocks, [id]: prev } } })),
        "Could not save",
      );
    },

    recordBlockEditUndo(id, prev) {
      get().pushUndo({
        label: "Edit block",
        inverse: async () => {
          if (!get().open.blocks[id]) return false;
          get().commitBlock(id, prev);
          return true;
        },
      });
    },

    async deleteBlock(id, recordUndo = true) {
      const prev = get().open.blocks[id];
      if (!prev) return false;
      set((s) => { const blocks = { ...s.open.blocks }; delete blocks[id]; return { open: { ...s.open, blocks } }; });
      if (recordUndo) {
        get().pushUndo({
          label: "Delete block",
          inverse: async () => {
            get().createBlock(prev, false);
            return true;
          },
        });
      }
      await withRollback(
        async () => { await pendingCreates.get(id); return api.deleteBlock(id); },
        () => set((s) => ({ open: { ...s.open, blocks: { ...s.open.blocks, [id]: prev } } })),
        "Could not delete block",
      );
      return true;
    },

    async moveBlock(id, opts, recordUndo = true) {
      const prev = get().open.blocks[id];
      if (!prev) return;
      const next: BlockDTO = {
        ...prev,
        pageId: opts.pageId ?? prev.pageId,
        parentId: "parentId" in opts ? (opts.parentId ?? null) : prev.parentId,
        position: opts.position,
      };
      // If moving to another page, drop it from the open page's blocks.
      if (next.pageId !== get().open.pageId) {
        set((s) => { const blocks = { ...s.open.blocks }; delete blocks[id]; return { open: { ...s.open, blocks } }; });
      } else {
        set((s) => ({ open: { ...s.open, blocks: { ...s.open.blocks, [id]: next } } }));
      }
      if (recordUndo) {
        get().pushUndo({
          label: "Move block",
          inverse: async () => {
            await get().moveBlock(id, { pageId: prev.pageId, parentId: prev.parentId, position: prev.position }, false);
            return true;
          },
        });
      }
      await withRollback(
        async () => { await pendingCreates.get(id); return api.moveBlock(id, { pageId: next.pageId, parentId: next.parentId, position: next.position }); },
        () => set((s) => ({ open: { ...s.open, blocks: { ...s.open.blocks, [id]: prev } } })),
        "Could not move block",
      );
    },

    // --- database mutations ------------------------------------------------
    async addProperty(pageId, body) {
      const res = await withRollback(() => api.addProperty(pageId, body), () => {}, "Could not add property");
      if (!res) return null;
      set((s) => ({ properties: { ...s.properties, [res.property.id]: res.property } }));
      return res.property.id;
    },

    async patchProperty(id, body, recordUndo = false) {
      const prev = get().properties[id];
      if (!prev) return;
      set((s) => ({ properties: { ...s.properties, [id]: { ...prev, ...body } as DbPropertyDTO } }));
      if (recordUndo) {
        get().pushUndo({
          label: "Edit property",
          inverse: async () => {
            if (!get().properties[id]) return false;
            await get().patchProperty(id, prev, false);
            return true;
          },
        });
      }
      await withRollback(
        () => api.updateProperty(id, body),
        () => set((s) => ({ properties: { ...s.properties, [id]: prev } })),
        "Could not update property",
      );
    },

    async deleteProperty(id) {
      const prev = get().properties[id];
      if (!prev) return;
      set((s) => { const properties = { ...s.properties }; delete properties[id]; return { properties }; });
      await withRollback(
        () => api.deleteProperty(id),
        () => set((s) => ({ properties: { ...s.properties, [id]: prev } })),
        "Could not delete property",
      );
    },

    async addView(pageId, body) {
      const res = await withRollback(() => api.addView(pageId, body), () => {}, "Could not add view");
      if (res) set((s) => ({ views: { ...s.views, [res.view.id]: res.view }, open: { ...s.open, activeViewId: res.view.id } }));
    },

    async patchView(id, body) {
      const prev = get().views[id];
      if (!prev) return;
      set((s) => ({ views: { ...s.views, [id]: { ...prev, ...body } as DbViewDTO } }));
      await withRollback(
        () => api.updateView(id, body),
        () => set((s) => ({ views: { ...s.views, [id]: prev } })),
        "Could not update view",
      );
    },

    async deleteView(id) {
      const prev = get().views[id];
      if (!prev) return;
      set((s) => {
        const views = { ...s.views };
        delete views[id];
        let activeViewId = s.open.activeViewId;
        if (activeViewId === id) {
          const remaining = Object.values(views).filter((v) => v.pageId === prev.pageId);
          activeViewId = remaining[0]?.id ?? null;
        }
        return { views, open: { ...s.open, activeViewId } };
      });
      await withRollback(
        () => api.deleteView(id),
        () => set((s) => ({ views: { ...s.views, [id]: prev } })),
        "Could not delete view",
      );
    },

    async addRow(pageId, values = {}) {
      const id = newId();
      const ws = get().workspace;
      if (!ws) return null;
      const siblings = Object.values(get().pages).filter((p) => p.parentId === pageId && p.kind === "row" && !p.trashed);
      const position = Math.max(0, ...siblings.map((p) => p.position)) + 1;
      const now = new Date().toISOString();
      const row: PageDTO = {
        id, workspaceId: ws.id, parentId: pageId, title: "", icon: null, cover: null,
        kind: "row", position, publicId: null, published: false, trashed: false, createdAt: now, updatedAt: now,
      };
      set((s) => ({ pages: { ...s.pages, [id]: row }, rowValues: { ...s.rowValues, [id]: { ...values } } }));
      const res = await withRollback(
        () => api.addRow(pageId, { id, values }),
        () => set((s) => { const pages = { ...s.pages }; delete pages[id]; return { pages }; }),
        "Could not add row",
      );
      if (!res) return null;
      get().pushUndo({
        label: "Add row",
        inverse: async () => {
          if (!get().pages[id]) return false;
          await get().deletePagePermanently(id);
          return true;
        },
      });
      return id;
    },

    async setRowValue(rowPageId, propertyId, value, recordUndo = true) {
      const prevMap = get().rowValues[rowPageId] ?? {};
      const prevValue = prevMap[propertyId];
      set((s) => ({
        rowValues: { ...s.rowValues, [rowPageId]: { ...(s.rowValues[rowPageId] ?? {}), [propertyId]: value } },
      }));
      if (recordUndo) {
        get().pushUndo({
          label: "Edit cell",
          inverse: async () => {
            if (!get().pages[rowPageId]) return false;
            await get().setRowValue(rowPageId, propertyId, prevValue, false);
            return true;
          },
        });
      }
      await withRollback(
        () => api.setRowValue(rowPageId, propertyId, value),
        () => set((s) => ({ rowValues: { ...s.rowValues, [rowPageId]: { ...(s.rowValues[rowPageId] ?? {}), [propertyId]: prevValue } } })),
        "Could not save value",
      );
    },

    // --- versions ----------------------------------------------------------
    snapshotOpenPage(id) {
      void api.snapshotPage(id).catch(() => {});
    },

    async restoreVersion(versionId) {
      const res = await withRollback(() => api.restoreVersion(versionId), () => {}, "Could not restore version");
      if (!res) return;
      // The page + blocks arrive via broadcast too; apply directly for the actor.
      if (res.page.id === get().open.pageId) {
        const blocks: Record<string, BlockDTO> = {};
        for (const b of res.blocks) blocks[b.id] = b;
        set((s) => ({ pages: { ...s.pages, [res.page.id]: res.page }, open: { ...s.open, blocks } }));
      } else {
        set((s) => ({ pages: { ...s.pages, [res.page.id]: res.page } }));
      }
      get().toast("Version restored", "success");
    },
  };
});

// --- pure helpers ----------------------------------------------------------

function isDescendant(pages: Record<string, PageDTO>, id: string, ancestorId: string): boolean {
  let cur = pages[id];
  let guard = 0;
  while (cur && cur.parentId && guard++ < 1000) {
    if (cur.parentId === ancestorId) return true;
    cur = pages[cur.parentId];
  }
  return false;
}

function nextBlockPosition(blocks: Record<string, BlockDTO>, parentId: string | null): number {
  const siblings = Object.values(blocks).filter((b) => b.parentId === parentId);
  return Math.max(0, ...siblings.map((b) => b.position)) + 1;
}

export function getWsClient(): WsClient | null {
  return wsClient;
}
