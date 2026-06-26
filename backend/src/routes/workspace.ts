// Workspace bootstrap (initial state load), members, and the invitation flow.
import { Router } from "express";
import { prisma } from "../db.ts";
import {
  authMiddleware,
  hashPassword,
  isMember,
  signToken,
  verifyToken,
  type AuthedRequest,
} from "../auth.ts";
import { env } from "../env.ts";
import { pageDTO } from "../serialize.ts";
import { randomToken } from "../util.ts";
import { sendInviteEmail } from "../services/email.ts";
import { broadcastOp } from "../ws/hub.ts";
import type { MemberDTO } from "../shared/types.ts";

export const workspaceRouter = Router();

const MEMBER_COLORS = [
  "#E03E3E", "#D9730D", "#DFAB01", "#0F7B6C", "#0B6E99",
  "#6940A5", "#AD1A72", "#E255A1", "#6E7CE6", "#448361",
];
function pickColor(): string {
  return MEMBER_COLORS[Math.floor(Math.random() * MEMBER_COLORS.length)];
}

/** The user's primary workspace (first membership). */
async function primaryWorkspaceId(userId: string): Promise<string | null> {
  const m = await prisma.membership.findFirst({
    where: { userId },
    orderBy: { createdAt: "asc" },
  });
  return m?.workspaceId ?? null;
}

async function membersOf(workspaceId: string): Promise<MemberDTO[]> {
  const memberships = await prisma.membership.findMany({
    where: { workspaceId },
    include: { user: true },
    orderBy: { createdAt: "asc" },
  });
  return memberships.map((m) => ({
    id: m.user.id,
    name: m.user.name,
    email: m.user.email,
    color: m.user.color,
  }));
}

// Full initial state for the app shell.
workspaceRouter.get("/bootstrap", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const workspaceId = await primaryWorkspaceId(userId);
  if (!workspaceId) return res.status(404).json({ error: "No workspace" });

  const [workspace, user, pages, favorites] = await Promise.all([
    prisma.workspace.findUnique({ where: { id: workspaceId } }),
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.page.findMany({ where: { workspaceId }, orderBy: { position: "asc" } }),
    prisma.favorite.findMany({ where: { userId } }),
  ]);
  if (!workspace || !user) return res.status(404).json({ error: "No workspace" });

  res.json({
    user: { id: user.id, name: user.name, email: user.email, color: user.color },
    workspace: { id: workspace.id, name: workspace.name, ownerId: workspace.ownerId },
    members: await membersOf(workspaceId),
    pages: pages.map(pageDTO),
    favorites: favorites.map((f) => f.pageId),
  });
});

// Quick-find search across page titles and block text (R11).
workspaceRouter.get("/search", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const q = String(req.query.q ?? "").trim().toLowerCase();
  const workspaceId = await primaryWorkspaceId(userId);
  if (!workspaceId) return res.json({ results: [] });
  if (!q) return res.json({ results: [] });

  const pages = await prisma.page.findMany({
    where: { workspaceId, trashedAt: null, kind: { not: "row" } },
    orderBy: { updatedAt: "desc" },
  });
  const rowPages = await prisma.page.findMany({
    where: { workspaceId, trashedAt: null, kind: "row" },
    orderBy: { updatedAt: "desc" },
  });
  const allPages = [...pages, ...rowPages];
  const pageById = new Map(allPages.map((p) => [p.id, p]));

  const results: { pageId: string; title: string; icon: string | null; snippet: string }[] = [];
  const seen = new Set<string>();

  // Title matches first.
  for (const p of allPages) {
    if ((p.title || "").toLowerCase().includes(q)) {
      results.push({ pageId: p.id, title: p.title || "Untitled", icon: p.icon, snippet: "" });
      seen.add(p.id);
    }
  }

  // Block text matches.
  const blocks = await prisma.block.findMany({
    where: { page: { workspaceId, trashedAt: null } },
    take: 5000,
  });
  for (const b of blocks) {
    if (seen.has(b.pageId)) continue;
    const leaves = (b.content as unknown as { text: string }[]) ?? [];
    const text = Array.isArray(leaves) ? leaves.map((l) => l.text ?? "").join("") : "";
    if (text.toLowerCase().includes(q)) {
      const p = pageById.get(b.pageId);
      if (!p) continue;
      const idx = text.toLowerCase().indexOf(q);
      const snippet = text.slice(Math.max(0, idx - 20), idx + 40);
      results.push({ pageId: b.pageId, title: p.title || "Untitled", icon: p.icon, snippet });
      seen.add(b.pageId);
    }
    if (results.length >= 30) break;
  }

  res.json({ results: results.slice(0, 30) });
});

// Invite a person by email.
workspaceRouter.post("/invite", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const { email } = req.body ?? {};
  if (!email) return res.status(400).json({ error: "email is required" });
  const normEmail = String(email).trim().toLowerCase();

  const workspaceId = await primaryWorkspaceId(userId);
  if (!workspaceId) return res.status(404).json({ error: "No workspace" });

  const [workspace, inviter] = await Promise.all([
    prisma.workspace.findUnique({ where: { id: workspaceId } }),
    prisma.user.findUnique({ where: { id: userId } }),
  ]);
  if (!workspace || !inviter) return res.status(404).json({ error: "No workspace" });

  // Already a member? Handle gracefully (R10).
  const existingUser = await prisma.user.findUnique({ where: { email: normEmail } });
  if (existingUser && (await isMember(existingUser.id, workspaceId))) {
    return res.json({ alreadyMember: true, message: "That person is already a member." });
  }

  const token = randomToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await prisma.invitation.create({
    data: {
      workspaceId,
      email: normEmail,
      token,
      invitedById: userId,
      expiresAt,
    },
  });

  const acceptUrl = `${env.APP_URL}/accept/${token}`;
  try {
    await sendInviteEmail({
      to: normEmail,
      inviterName: inviter.name,
      workspaceName: workspace.name,
      acceptUrl,
    });
  } catch (err) {
    return res.status(502).json({ error: "Could not send invitation email. Check SMTP settings." });
  }
  res.json({ ok: true, email: normEmail });
});

// Inspect an invitation token (for the accept page to render).
workspaceRouter.get("/invite/:token", async (req, res) => {
  const inv = await prisma.invitation.findUnique({
    where: { token: req.params.token },
    include: { workspace: true },
  });
  if (!inv) return res.status(404).json({ error: "This invitation link is not valid." });
  if (inv.acceptedAt) return res.status(410).json({ error: "This invitation has already been used." });
  if (inv.expiresAt < new Date()) return res.status(410).json({ error: "This invitation has expired." });
  const existingUser = await prisma.user.findUnique({ where: { email: inv.email } });
  res.json({
    valid: true,
    email: inv.email,
    workspaceName: inv.workspace.name,
    hasAccount: !!existingUser,
  });
});

// Accept an invitation. New recipient supplies name+password; a logged-in
// recipient (Authorization header) joins directly.
workspaceRouter.post("/invite/:token/accept", async (req, res) => {
  const inv = await prisma.invitation.findUnique({ where: { token: req.params.token } });
  if (!inv) return res.status(404).json({ error: "This invitation link is not valid." });
  if (inv.acceptedAt) return res.status(410).json({ error: "This invitation has already been used." });
  if (inv.expiresAt < new Date()) return res.status(410).json({ error: "This invitation has expired." });

  // Logged-in path.
  const header = req.headers.authorization;
  const sessionToken = header?.startsWith("Bearer ") ? header.slice(7) : null;
  const session = sessionToken ? verifyToken(sessionToken) : null;

  let userId: string;
  let issuedToken: string | null = null;

  if (session) {
    userId = session.userId;
  } else {
    // New-account path.
    const { name, password } = req.body ?? {};
    const existing = await prisma.user.findUnique({ where: { email: inv.email } });
    if (existing) {
      return res.status(409).json({ error: "An account already exists for this email. Please log in, then accept." });
    }
    if (!name || !password) {
      return res.status(400).json({ error: "name and password are required" });
    }
    const user = await prisma.user.create({
      data: {
        email: inv.email,
        name: String(name).trim() || inv.email,
        passwordHash: await hashPassword(String(password)),
        color: pickColor(),
      },
    });
    userId = user.id;
    issuedToken = signToken(user.id);
  }

  // Add membership (idempotent) and mark invitation used.
  const already = await isMember(userId, inv.workspaceId);
  if (!already) {
    await prisma.membership.create({ data: { userId, workspaceId: inv.workspaceId } });
  }
  await prisma.invitation.update({
    where: { id: inv.id },
    data: { acceptedAt: new Date() },
  });

  // Tell other members a new person joined (R8 membership change).
  const joined = await prisma.user.findUnique({ where: { id: userId } });
  if (joined) {
    broadcastOp(inv.workspaceId, {
      type: "member.join",
      payload: { id: joined.id, name: joined.name, email: joined.email, color: joined.color },
    });
  }

  res.json({ ok: true, token: issuedToken ?? sessionToken, joined: true });
});
