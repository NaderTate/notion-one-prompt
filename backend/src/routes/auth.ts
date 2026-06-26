// Auth routes: signup, login, me. Passwords are bcrypt-hashed. A brand-new
// signup gets its own workspace with one empty starter page so the app never
// renders an empty void (R10, R16 graceful-empty).
import { Router } from "express";
import { prisma } from "../db.ts";
import {
  authMiddleware,
  hashPassword,
  signToken,
  verifyPassword,
  type AuthedRequest,
} from "../auth.ts";

export const authRouter = Router();

const MEMBER_COLORS = [
  "#E03E3E", "#D9730D", "#DFAB01", "#0F7B6C", "#0B6E99",
  "#6940A5", "#AD1A72", "#E255A1", "#6E7CE6", "#448361",
];

function pickColor(): string {
  return MEMBER_COLORS[Math.floor(Math.random() * MEMBER_COLORS.length)];
}

function userDTO(u: { id: string; name: string; email: string; color: string }) {
  return { id: u.id, name: u.name, email: u.email, color: u.color };
}

authRouter.post("/signup", async (req, res) => {
  const { email, name, password } = req.body ?? {};
  if (!email || !name || !password) {
    return res.status(400).json({ error: "email, name and password are required" });
  }
  const normEmail = String(email).trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email: normEmail } });
  if (existing) {
    return res.status(409).json({ error: "An account with that email already exists" });
  }
  const user = await prisma.user.create({
    data: {
      email: normEmail,
      name: String(name).trim() || normEmail,
      passwordHash: await hashPassword(String(password)),
      color: pickColor(),
    },
  });
  const workspace = await prisma.workspace.create({
    data: { name: `${user.name}'s Workspace`, ownerId: user.id },
  });
  await prisma.membership.create({
    data: { userId: user.id, workspaceId: workspace.id },
  });
  // One empty starter page.
  await prisma.page.create({
    data: {
      workspaceId: workspace.id,
      title: "Getting started",
      icon: "👋",
      kind: "doc",
      position: 1,
      blocks: {
        create: { type: "paragraph", content: [], props: {}, position: 1 },
      },
    },
  });

  res.json({ token: signToken(user.id), user: userDTO(user) });
});

authRouter.post("/login", async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) {
    return res.status(400).json({ error: "email and password are required" });
  }
  const normEmail = String(email).trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email: normEmail } });
  if (!user || !(await verifyPassword(String(password), user.passwordHash))) {
    return res.status(401).json({ error: "Invalid email or password" });
  }
  res.json({ token: signToken(user.id), user: userDTO(user) });
});

authRouter.get("/me", authMiddleware, async (req: AuthedRequest, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.userId! } });
  if (!user) return res.status(401).json({ error: "Not authenticated" });
  res.json({ user: userDTO(user) });
});
