// REST client. The session token lives in localStorage so the session
// survives a refresh (R10). All requests are same-origin (Vite proxies /api).
import type {
  BlockDTO,
  DbPropertyDTO,
  DbViewDTO,
  MemberDTO,
  PageDTO,
  PropertyType,
  RowValueDTO,
  SelectOption,
  VersionDTO,
} from "./types.ts";

const TOKEN_KEY = "notion_token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}
export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(opts.headers as Record<string, string>),
  };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`/api${path}`, { ...opts, headers });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      message = body.error || message;
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, message);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

// --- auth ---
export interface AuthResult {
  token: string;
  user: MemberDTO;
}
export const api = {
  signup: (email: string, name: string, password: string) =>
    request<AuthResult>("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, name, password }),
    }),
  login: (email: string, password: string) =>
    request<AuthResult>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  me: () => request<{ user: MemberDTO }>("/auth/me"),

  bootstrap: () =>
    request<{
      user: MemberDTO;
      workspace: { id: string; name: string; ownerId: string };
      members: MemberDTO[];
      pages: PageDTO[];
      favorites: string[];
    }>("/bootstrap"),

  // --- invitations ---
  invite: (email: string) =>
    request<{ ok?: boolean; alreadyMember?: boolean; message?: string }>("/invite", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  getInvite: (token: string) =>
    request<{ valid: boolean; email: string; workspaceName: string; hasAccount: boolean }>(
      `/invite/${token}`,
    ),
  acceptInvite: (token: string, body: { name?: string; password?: string }) =>
    request<{ ok: boolean; token: string }>(`/invite/${token}/accept`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // --- pages ---
  createPage: (body: { id?: string; parentId?: string | null; kind?: string; title?: string; icon?: string | null }) =>
    request<{ page: PageDTO }>("/pages", { method: "POST", body: JSON.stringify(body) }),
  getPage: (id: string) =>
    request<{
      page: PageDTO;
      blocks: BlockDTO[];
      database?: { properties: DbPropertyDTO[]; views: DbViewDTO[]; rows: { page: PageDTO; values: RowValueDTO[] }[] };
      row?: { properties: DbPropertyDTO[]; values: RowValueDTO[] };
    }>(`/pages/${id}`),
  updatePage: (id: string, body: { title?: string; icon?: string | null; cover?: string | null }) =>
    request<{ page: PageDTO }>(`/pages/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  movePage: (id: string, body: { parentId: string | null; position?: number }) =>
    request<{ page: PageDTO }>(`/pages/${id}/move`, { method: "POST", body: JSON.stringify(body) }),
  trashPage: (id: string) =>
    request<{ ok: boolean; ids: string[] }>(`/pages/${id}/trash`, { method: "POST" }),
  restorePage: (id: string) =>
    request<{ ok: boolean; ids: string[] }>(`/pages/${id}/restore`, { method: "POST" }),
  deletePage: (id: string) =>
    request<{ ok: boolean; ids: string[] }>(`/pages/${id}`, { method: "DELETE" }),
  duplicatePage: (id: string) =>
    request<{ page: PageDTO | null }>(`/pages/${id}/duplicate`, { method: "POST" }),
  favoritePage: (id: string) =>
    request<{ favorited: boolean }>(`/pages/${id}/favorite`, { method: "POST" }),
  publishPage: (id: string) =>
    request<{ page: PageDTO; publicId: string }>(`/pages/${id}/publish`, { method: "POST" }),
  unpublishPage: (id: string) =>
    request<{ page: PageDTO }>(`/pages/${id}/unpublish`, { method: "POST" }),

  // --- blocks ---
  createBlock: (body: Partial<BlockDTO> & { pageId: string }) =>
    request<{ block: BlockDTO }>("/blocks", { method: "POST", body: JSON.stringify(body) }),
  updateBlock: (id: string, body: Partial<BlockDTO>) =>
    request<{ block: BlockDTO }>(`/blocks/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteBlock: (id: string) => request<{ ok: boolean }>(`/blocks/${id}`, { method: "DELETE" }),
  moveBlock: (id: string, body: { pageId?: string; parentId?: string | null; position?: number }) =>
    request<{ block: BlockDTO }>(`/blocks/${id}/move`, { method: "POST", body: JSON.stringify(body) }),

  // --- database ---
  addProperty: (pageId: string, body: { name?: string; type?: PropertyType; options?: SelectOption[] }) =>
    request<{ property: DbPropertyDTO }>(`/databases/${pageId}/properties`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateProperty: (id: string, body: Partial<DbPropertyDTO>) =>
    request<{ property: DbPropertyDTO }>(`/properties/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteProperty: (id: string) => request<{ ok: boolean }>(`/properties/${id}`, { method: "DELETE" }),
  addView: (pageId: string, body: { name?: string; type?: string; groupByPropertyId?: string | null }) =>
    request<{ view: DbViewDTO }>(`/databases/${pageId}/views`, { method: "POST", body: JSON.stringify(body) }),
  updateView: (id: string, body: Partial<DbViewDTO>) =>
    request<{ view: DbViewDTO }>(`/views/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteView: (id: string) => request<{ ok: boolean }>(`/views/${id}`, { method: "DELETE" }),
  addRow: (pageId: string, body: { id?: string; title?: string; values?: Record<string, unknown> }) =>
    request<{ page: PageDTO; values: RowValueDTO[] }>(`/databases/${pageId}/rows`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  setRowValue: (rowPageId: string, propertyId: string, value: unknown) =>
    request<{ value: RowValueDTO }>(`/rows/${rowPageId}/values/${propertyId}`, {
      method: "PUT",
      body: JSON.stringify({ value }),
    }),

  // --- versions ---
  listVersions: (pageId: string) =>
    request<{ versions: VersionDTO[] }>(`/pages/${pageId}/versions`),
  getVersion: (id: string) =>
    request<{ id: string; pageId: string; createdAt: string; snapshot: any }>(`/versions/${id}`),
  snapshotPage: (pageId: string) =>
    request<{ created: boolean }>(`/pages/${pageId}/snapshot`, { method: "POST" }),
  restoreVersion: (id: string) =>
    request<{ page: PageDTO; blocks: BlockDTO[] }>(`/versions/${id}/restore`, { method: "POST" }),

  // --- pdf ---
  async exportPdf(pageId: string): Promise<Blob> {
    const token = getToken();
    const res = await fetch(`/api/pages/${pageId}/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new ApiError(res.status, "PDF export failed");
    return res.blob();
  },

  // --- search ---
  search: (q: string) =>
    request<{ results: { pageId: string; title: string; icon: string | null; snippet: string }[] }>(
      `/search?q=${encodeURIComponent(q)}`,
    ),

  // --- public (no auth) ---
  getPublic: (publicId: string) => request<{ page: any }>(`/public/${publicId}`),
};
