// PDF export (R19): server-side headless Chromium (Puppeteer) renders a
// print-styled HTML version of the page and returns the finished PDF bytes.
import { Router } from "express";
import puppeteer, { type Browser } from "puppeteer";
import { authMiddleware, memberWorkspaceForPage, type AuthedRequest } from "../auth.ts";
import { prisma } from "../db.ts";
import { renderPageHtml } from "../services/render.ts";

export const pdfRouter = Router();

let browserPromise: Promise<Browser> | null = null;

function launchBrowser(): Promise<Browser> {
  const p = puppeteer
    .launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] })
    .then((browser) => {
      // If the browser dies (crash, OOM, or host sleep/resume) the cached handle
      // becomes a dead connection. Drop the cache so the next export relaunches
      // instead of reusing it and failing with "Protocol error: Connection closed".
      browser.on("disconnected", () => {
        if (browserPromise === p) browserPromise = null;
      });
      return browser;
    });
  // A failed launch must not be cached forever either.
  p.catch(() => {
    if (browserPromise === p) browserPromise = null;
  });
  return p;
}

async function getBrowser(): Promise<Browser> {
  if (browserPromise) {
    try {
      const existing = await browserPromise;
      if (existing.connected) return existing;
    } catch {
      // previous launch rejected — fall through and relaunch
    }
  }
  browserPromise = launchBrowser();
  return browserPromise;
}

pdfRouter.get("/pages/:id/pdf", authMiddleware, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const ws = await memberWorkspaceForPage(userId, req.params.id);
  if (!ws) return res.status(404).json({ error: "Not found" });

  const page = await prisma.page.findUnique({ where: { id: req.params.id } });
  if (!page) return res.status(404).json({ error: "Not found" });

  const html = await renderPageHtml(req.params.id);
  if (!html) return res.status(404).json({ error: "Not found" });

  let pdfPage;
  try {
    const browser = await getBrowser();
    pdfPage = await browser.newPage();
    await pdfPage.setContent(html, { waitUntil: "networkidle0", timeout: 30000 });
    const pdf = await pdfPage.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "0", bottom: "0", left: "0", right: "0" },
    });
    const filename = (page.title || "page").replace(/[^a-z0-9-_ ]/gi, "").trim() || "page";
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}.pdf"`);
    res.send(Buffer.from(pdf));
  } catch (err) {
    console.error("PDF export failed:", (err as Error).message);
    res.status(500).json({ error: "PDF export failed" });
  } finally {
    if (pdfPage) await pdfPage.close().catch(() => {});
  }
});
