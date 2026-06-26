// Authentication & authorization. Passwords are bcrypt-hashed (never stored
// in plain text). Sessions are stateless JWTs carried in the Authorization
// header (and in the WS connect query). Authorization is enforced on every
// REST route and on the WebSocket path (R10).
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";
import { env } from "./env.ts";
import { prisma } from "./db.ts";

export interface AuthedRequest extends Request {
  userId?: string;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signToken(userId: string): string {
  return jwt.sign({ userId }, env.JWT_SECRET, { expiresIn: "30d" });
}

export function verifyToken(token: string): { userId: string } | null {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as { userId: string };
    if (!decoded?.userId) return null;
    return { userId: decoded.userId };
  } catch {
    return null;
  }
}

/** Express middleware: rejects with 401 unless a valid session token is present. */
export function authMiddleware(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): void {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }
  const decoded = verifyToken(token);
  if (!decoded) {
    res.status(401).json({ error: "Invalid or expired session" });
    return;
  }
  req.userId = decoded.userId;
  next();
}

/** Throws-free membership check used by routes and the WS hub. */
export async function isMember(
  userId: string,
  workspaceId: string,
): Promise<boolean> {
  const m = await prisma.membership.findUnique({
    where: { userId_workspaceId: { userId, workspaceId } },
  });
  return !!m;
}

/**
 * Resolves the workspace that owns a page and verifies the user is a member.
 * Returns the workspaceId on success, or null if not found / not a member.
 */
export async function memberWorkspaceForPage(
  userId: string,
  pageId: string,
): Promise<string | null> {
  const page = await prisma.page.findUnique({
    where: { id: pageId },
    select: { workspaceId: true },
  });
  if (!page) return null;
  const ok = await isMember(userId, page.workspaceId);
  return ok ? page.workspaceId : null;
}
