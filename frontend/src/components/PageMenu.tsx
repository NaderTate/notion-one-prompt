// Page context menu (R1): Duplicate, Move to Trash, Copy public link, Export
// to PDF — plus favorite toggle and copy in-app link.
import { useNavigate } from "react-router-dom";
import { useStore } from "../store/store.ts";
import { useUI } from "../store/ui.ts";
import { api } from "../lib/api.ts";
import { Popover } from "./ui/Popover.tsx";
import { Copy, Trash, Share, Download, Star, Clock, LinkIcon } from "./ui/icons.tsx";

export function PageMenu({
  pageId,
  x,
  y,
  onClose,
}: {
  pageId: string;
  x: number;
  y: number;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const page = useStore((s) => s.pages[pageId]);
  const favorites = useStore((s) => s.favorites);
  const duplicatePage = useStore((s) => s.duplicatePage);
  const trashPage = useStore((s) => s.trashPage);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const publishPage = useStore((s) => s.publishPage);
  const toast = useStore((s) => s.toast);
  const openPageId = useStore((s) => s.open.pageId);
  const openShare = useUI((s) => s.openShare);
  const openVersions = useUI((s) => s.openVersions);

  if (!page) return null;
  const isFav = favorites.includes(pageId);

  async function copyPublicLink() {
    onClose();
    let publicId = page!.publicId;
    if (!publicId) publicId = await publishPage(pageId);
    if (publicId) {
      await navigator.clipboard.writeText(`${window.location.origin}/p/${publicId}`);
      toast("Public link copied", "success");
    }
  }

  async function exportPdf() {
    onClose();
    toast("Preparing PDF…");
    try {
      const blob = await api.exportPdf(pageId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${page!.title || "page"}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast("PDF export failed", "error");
    }
  }

  return (
    <Popover x={x} y={y} onClose={onClose}>
      <Item icon={<Star size={15} filled={isFav} />} label={isFav ? "Remove from Favorites" : "Add to Favorites"} onClick={() => { toggleFavorite(pageId); onClose(); }} />
      <Item icon={<Copy size={15} />} label="Duplicate" onClick={async () => { onClose(); const id = await duplicatePage(pageId); if (id) toast("Page duplicated", "success"); }} />
      <Item icon={<LinkIcon size={15} />} label="Copy link" onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/page/${pageId}`); toast("Link copied"); onClose(); }} />
      <Divider />
      <Item icon={<Share size={15} />} label="Copy public link" onClick={copyPublicLink} />
      <Item icon={<Share size={15} />} label="Share…" onClick={() => { onClose(); openShare(pageId); }} />
      <Item icon={<Clock size={15} />} label="Version history" onClick={() => { onClose(); openVersions(pageId); }} />
      <Item icon={<Download size={15} />} label="Export to PDF" onClick={exportPdf} />
      <Divider />
      <Item
        icon={<Trash size={15} />}
        label="Move to Trash"
        danger
        onClick={() => {
          onClose();
          trashPage(pageId);
          if (openPageId === pageId) navigate("/", { replace: true });
        }}
      />
    </Popover>
  );
}

function Item({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-sm text-left hover:bg-hover ${danger ? "text-[#e03e3e]" : "text-ink"}`}
    >
      <span className={danger ? "text-[#e03e3e]" : "text-faint"}>{icon}</span>
      {label}
    </button>
  );
}
function Divider() {
  return <div className="my-1 border-t border-line" />;
}
