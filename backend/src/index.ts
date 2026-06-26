// Backend entry point: Express REST API + WebSocket hub over one HTTP server.
import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { env } from "./env.ts";
import { attachWebSocket } from "./ws/hub.ts";
import { authRouter } from "./routes/auth.ts";
import { workspaceRouter } from "./routes/workspace.ts";
import { pagesRouter } from "./routes/pages.ts";
import { blocksRouter } from "./routes/blocks.ts";
import { databaseRouter } from "./routes/database.ts";
import { versionsRouter } from "./routes/versions.ts";
import { pdfRouter } from "./routes/pdf.ts";
import { publicRouter } from "./routes/public.ts";

const app = express();
app.use(cors({ origin: true }));
// Larger limit: pasted/uploaded images are stored as data URLs.
app.use(express.json({ limit: "20mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.use("/api/auth", authRouter);
app.use("/api", workspaceRouter);
app.use("/api/pages", pagesRouter);
app.use("/api/blocks", blocksRouter);
app.use("/api", databaseRouter);
app.use("/api", versionsRouter);
app.use("/api", pdfRouter);
app.use("/api/public", publicRouter);

// Fallthrough 404 for unknown API routes.
app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

// Global error handler so a thrown route never crashes the process.
app.use(
  (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error("Unhandled error:", err?.message || err);
    if (res.headersSent) return;
    res.status(500).json({ error: "Internal server error" });
  },
);

const server = createServer(app);
attachWebSocket(server);

server.listen(env.PORT, () => {
  console.log(`Backend listening on http://localhost:${env.PORT}`);
});
