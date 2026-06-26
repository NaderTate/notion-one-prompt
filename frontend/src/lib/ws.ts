// WebSocket client with auto-reconnect. On every (re)connect it re-subscribes
// and triggers a full resync so changes made during an outage are picked up
// (R9). Status changes drive the offline indicator.
import type { ServerMessage } from "./types.ts";

export type WsStatus = "connecting" | "online" | "offline";

interface WsCallbacks {
  onMessage: (msg: ServerMessage) => void;
  onStatus: (status: WsStatus) => void;
  onReconnect: () => void; // fired after a reconnection so the store can resync
}

export class WsClient {
  private ws: WebSocket | null = null;
  private token: string;
  private cb: WsCallbacks;
  private workspaceId: string | null = null;
  private pageId: string | null = null;
  private reconnectDelay = 500;
  private closedByUser = false;
  private hadConnection = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(token: string, cb: WsCallbacks) {
    this.token = token;
    this.cb = cb;
  }

  connect(): void {
    this.closedByUser = false;
    this.cb.onStatus("connecting");
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws?token=${encodeURIComponent(this.token)}`);
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectDelay = 500;
      this.cb.onStatus("online");
      // Re-establish subscription + presence on every connect.
      if (this.workspaceId) this.send({ type: "subscribe", workspaceId: this.workspaceId });
      if (this.pageId !== undefined) this.send({ type: "presence", pageId: this.pageId });
      if (this.hadConnection) this.cb.onReconnect();
      this.hadConnection = true;
    };

    ws.onmessage = (ev) => {
      try {
        this.cb.onMessage(JSON.parse(ev.data));
      } catch {
        /* ignore malformed */
      }
    };

    ws.onclose = () => {
      this.ws = null;
      if (this.closedByUser) return;
      this.cb.onStatus("offline");
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      // onclose will follow and handle reconnect.
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    };
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.reconnectDelay = Math.min(this.reconnectDelay * 1.6, 5000);
      this.connect();
    }, this.reconnectDelay);
  }

  subscribe(workspaceId: string): void {
    this.workspaceId = workspaceId;
    this.send({ type: "subscribe", workspaceId });
  }

  setPresence(pageId: string | null): void {
    this.pageId = pageId;
    this.send({ type: "presence", pageId });
  }

  private send(obj: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }

  close(): void {
    this.closedByUser = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.ws?.close();
  }
}
