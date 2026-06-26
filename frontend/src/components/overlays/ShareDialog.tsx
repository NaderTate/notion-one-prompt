// Share dialog (R18): publish toggle generates an unguessable public link
// anyone can open without logging in; unpublish revokes it.
import { useState } from "react";
import { useUI } from "../../store/ui.ts";
import { useStore } from "../../store/store.ts";
import { Modal } from "../ui/Modal.tsx";
import { Copy, Check } from "../ui/icons.tsx";

export function ShareDialog() {
  const pageId = useUI((s) => s.sharePageId);
  const close = useUI((s) => s.closeShare);
  const page = useStore((s) => (pageId ? s.pages[pageId] : null));
  const publishPage = useStore((s) => s.publishPage);
  const unpublishPage = useStore((s) => s.unpublishPage);
  const toast = useStore((s) => s.toast);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!pageId || !page) return null;

  const link = page.publicId ? `${window.location.origin}/p/${page.publicId}` : "";

  async function toggle() {
    setBusy(true);
    if (page!.published) await unpublishPage(pageId!);
    else await publishPage(pageId!);
    setBusy(false);
  }

  function copy() {
    navigator.clipboard.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <Modal onClose={close} width={460}>
      <div className="p-5">
        <h2 className="text-base font-semibold mb-1">Share to web</h2>
        <p className="text-sm text-subtle mb-4">
          {page.published
            ? "Anyone with the link can view this page and its sub-pages."
            : "Publish to create a public, read-only link."}
        </p>

        <div className="flex items-center justify-between bg-sidebar rounded-lg px-4 py-3">
          <div>
            <div className="text-sm font-medium">Publish to web</div>
            <div className="text-xs text-faint">Read-only · no login required</div>
          </div>
          <button
            onClick={toggle}
            disabled={busy}
            className={`relative w-10 h-6 rounded-full transition ${page.published ? "bg-accent" : "bg-line"}`}
          >
            <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition ${page.published ? "left-[18px]" : "left-0.5"}`} />
          </button>
        </div>

        {page.published && (
          <div className="mt-4 flex items-center gap-2">
            <input readOnly value={link} className="flex-1 h-9 px-3 rounded-md border border-line bg-paper text-sm text-subtle" />
            <button className="btn-primary !h-9 flex items-center gap-1.5" onClick={copy}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        )}
        {page.published && (
          <button
            className="text-xs text-[#e03e3e] mt-3 hover:underline"
            onClick={async () => { await unpublishPage(pageId); toast("Link revoked"); }}
          >
            Unpublish
          </button>
        )}
      </div>
    </Modal>
  );
}
