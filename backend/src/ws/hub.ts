// WebSocket hub: authenticates connections, tracks workspace "rooms" and
// per-page presence, and broadcasts mutation Ops so every connected client
// converges (R8). Presence avatars appear/disappear as members open/leave a
// page (R9).
import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "node:http";
import { verifyToken, isMember } from "../auth.ts";
import { prisma } from "../db.ts";
import type { ClientMessage, Op, ServerMessage } from "../shared/types.ts";

interface Conn {
  id: number;
  ws: WebSocket;
  userId: string;
  name: string;
  color: string;
  workspaceId: string | null;
  pageId: string | null;
}

let nextConnId = 1;
const conns = new Map<number, Conn>();

function send(conn: Conn, msg: ServerMessage): void {
  if (conn.ws.readyState === WebSocket.OPEN) {
    conn.ws.send(JSON.stringify(msg));
  }
}

/** Broadcast an Op to every connection subscribed to a workspace. */
export function broadcastOp(workspaceId: string, op: Op): void {
  const msg: ServerMessage = { type: "op", op };
  const data = JSON.stringify(msg);
  for (const conn of conns.values()) {
    if (conn.workspaceId === workspaceId && conn.ws.readyState === WebSocket.OPEN) {
      conn.ws.send(data);
    }
  }
}

/** Broadcast an Op only to a single user's connections (per-member state like favorites). */
export function broadcastToUser(userId: string, op: Op): void {
  const msg: ServerMessage = { type: "op", op };
  const data = JSON.stringify(msg);
  for (const conn of conns.values()) {
    if (conn.userId === userId && conn.ws.readyState === WebSocket.OPEN) {
      conn.ws.send(data);
    }
  }
}

/** Broadcast the viewers of a page (one entry per open window) to the workspace. */
function broadcastPresence(workspaceId: string, pageId: string): void {
  const members: { userId: string; name: string; color: string }[] = [];
  for (const conn of conns.values()) {
    if (conn.workspaceId === workspaceId && conn.pageId === pageId) {
      members.push({ userId: conn.userId, name: conn.name, color: conn.color });
    }
  }
  const msg: ServerMessage = { type: "presence", pageId, members };
  const data = JSON.stringify(msg);
  for (const conn of conns.values()) {
    if (conn.workspaceId === workspaceId && conn.ws.readyState === WebSocket.OPEN) {
      conn.ws.send(data);
    }
  }
}

function handleMessage(conn: Conn, raw: string): void {
  let msg: ClientMessage;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  if (msg.type === "subscribe") {
    // Re-verify membership before joining a workspace room (authz on WS path).
    isMember(conn.userId, msg.workspaceId).then((ok) => {
      if (ok) conn.workspaceId = msg.workspaceId;
      else conn.ws.close(4403, "Not a member");
    });
  } else if (msg.type === "presence") {
    const prevPage = conn.pageId;
    conn.pageId = msg.pageId;
    if (conn.workspaceId) {
      if (prevPage && prevPage !== msg.pageId) {
        broadcastPresence(conn.workspaceId, prevPage);
      }
      if (msg.pageId) broadcastPresence(conn.workspaceId, msg.pageId);
    }
  }
}

export function attachWebSocket(server: Server): void {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (ws, req) => {
    // Authenticate via token in the query string. Reject otherwise (4401).
    const url = new URL(req.url || "", "http://localhost");
    const token = url.searchParams.get("token") || "";
    const decoded = verifyToken(token);
    if (!decoded) {
      ws.close(4401, "Unauthorized");
      return;
    }

    // Attach listeners SYNCHRONOUSLY so the client's first messages (sent
    // immediately on open) are never dropped during the async auth lookup.
    let conn: Conn | null = null;
    const queue: string[] = [];

    ws.on("message", (data) => {
      const raw = data.toString();
      if (conn) handleMessage(conn, raw);
      else queue.push(raw); // buffer until authenticated
    });

    ws.on("close", () => {
      if (conn) {
        conns.delete(conn.id);
        if (conn.workspaceId && conn.pageId) broadcastPresence(conn.workspaceId, conn.pageId);
      }
    });

    ws.on("error", () => {
      // swallow; close handler cleans up
    });

    prisma.user
      .findUnique({ where: { id: decoded.userId }, select: { id: true, name: true, color: true } })
      .then((user) => {
        if (!user) {
          ws.close(4401, "Unauthorized");
          return;
        }
        conn = { id: nextConnId++, ws, userId: user.id, name: user.name, color: user.color, workspaceId: null, pageId: null };
        conns.set(conn.id, conn);
        send(conn, { type: "hello", userId: user.id });
        // Flush any messages buffered during authentication.
        for (const raw of queue) handleMessage(conn, raw);
        queue.length = 0;
      })
      .catch(() => ws.close(4401, "Unauthorized"));
  });
}
