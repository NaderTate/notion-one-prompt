import { useEffect } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { useStore } from "../store/store.ts";
import { useUI } from "../store/ui.ts";
import { Sidebar } from "./Sidebar.tsx";
import { Editor } from "./editor/Editor.tsx";
import { QuickFind } from "./overlays/QuickFind.tsx";
import { TrashPanel } from "./overlays/TrashPanel.tsx";
import { ShareDialog } from "./overlays/ShareDialog.tsx";
import { VersionHistory } from "./overlays/VersionHistory.tsx";
import { InviteDialog } from "./overlays/InviteDialog.tsx";
import { useDocumentTitle } from "../lib/useTitle.ts";

export function AppShell() {
  const wsStatus = useStore((s) => s.wsStatus);
  const undo = useStore((s) => s.undo);
  const openQuickFind = useUI((s) => s.openQuickFind);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        openQuickFind();
      } else if (mod && (e.key === "z" || e.key === "Z") && !e.shiftKey) {
        // Commit any in-progress edit (blur records its undo entry), then undo.
        const active = document.activeElement as HTMLElement | null;
        if (active && active.getAttribute("contenteditable") === "true") {
          e.preventDefault();
          active.blur();
          setTimeout(() => undo(), 0);
        } else {
          e.preventDefault();
          undo();
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, openQuickFind]);

  return (
    <div className="h-full flex bg-paper text-ink">
      <Sidebar />
      <main className="flex-1 min-w-0 relative">
        {wsStatus === "offline" && <OfflineBanner />}
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/page/:id" element={<Editor />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      {/* overlays */}
      <QuickFind />
      <TrashPanel />
      <ShareDialog />
      <VersionHistory />
      <InviteDialog />
    </div>
  );
}

function OfflineBanner() {
  return (
    <div className="absolute top-0 inset-x-0 z-30 bg-[#fbf3db] text-[#9a6700] text-sm text-center py-1.5 border-b border-[#f0e3b8] flex items-center justify-center gap-2">
      <span className="w-2 h-2 rounded-full bg-[#d9a40d] animate-pulse" />
      You're offline — reconnecting…
    </div>
  );
}

function Home() {
  const workspace = useStore((s) => s.workspace);
  const pages = useStore((s) => s.pages);
  const createPage = useStore((s) => s.createPage);
  const navigate = useNavigate();
  useDocumentTitle(workspace ? workspace.name : "Workspace");

  const topPages = Object.values(pages)
    .filter((p) => !p.parentId && !p.trashed && p.kind !== "row")
    .sort((a, b) => a.position - b.position);

  useEffect(() => {
    if (topPages.length > 0) {
      navigate(`/page/${topPages[0].id}`, { replace: true });
    }
  }, [topPages.length]); // eslint-disable-line

  if (topPages.length > 0) return null;

  return (
    <div className="h-full grid place-items-center">
      <div className="text-center">
        <div className="text-5xl mb-4">🗒️</div>
        <h2 className="text-xl font-semibold">Your workspace is empty</h2>
        <p className="text-subtle mt-1.5 mb-6">Create your first page to get started.</p>
        <button
          className="btn-primary"
          onClick={async () => {
            const id = await createPage({ title: "" });
            if (id) navigate(`/page/${id}`);
          }}
        >
          Create a page
        </button>
      </div>
    </div>
  );
}
