// Lightweight UI store for global overlays.
import { create } from "zustand";

interface UIState {
  quickFind: boolean;
  trash: boolean;
  sharePageId: string | null;
  versionsPageId: string | null;
  inviteOpen: boolean;

  openQuickFind: () => void;
  closeQuickFind: () => void;
  openTrash: () => void;
  closeTrash: () => void;
  openShare: (pageId: string) => void;
  closeShare: () => void;
  openVersions: (pageId: string) => void;
  closeVersions: () => void;
  openInvite: () => void;
  closeInvite: () => void;
}

export const useUI = create<UIState>((set) => ({
  quickFind: false,
  trash: false,
  sharePageId: null,
  versionsPageId: null,
  inviteOpen: false,

  openQuickFind: () => set({ quickFind: true }),
  closeQuickFind: () => set({ quickFind: false }),
  openTrash: () => set({ trash: true }),
  closeTrash: () => set({ trash: false }),
  openShare: (pageId) => set({ sharePageId: pageId }),
  closeShare: () => set({ sharePageId: null }),
  openVersions: (pageId) => set({ versionsPageId: pageId }),
  closeVersions: () => set({ versionsPageId: null }),
  openInvite: () => set({ inviteOpen: true }),
  closeInvite: () => set({ inviteOpen: false }),
}));
