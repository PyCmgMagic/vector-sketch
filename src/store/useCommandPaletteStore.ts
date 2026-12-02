import { create } from 'zustand';

interface CommandPaletteState {
  mounted: boolean;
  closing: boolean;
  anchor: HTMLButtonElement | null;
  restoreFocus: boolean;
  open: (anchor: HTMLButtonElement) => void;
  toggle: (anchor: HTMLButtonElement) => void;
  requestClose: (restoreFocus?: boolean) => void;
  finishClose: () => void;
  completeClose: () => void;
}

export const useCommandPaletteStore = create<CommandPaletteState>((set, get) => ({
  mounted: false, closing: false, anchor: null, restoreFocus: true,
  open: anchor => set({ mounted: true, closing: false, anchor, restoreFocus: true }),
  toggle(anchor) {
    if (get().mounted && !get().closing) get().requestClose();
    else get().open(anchor);
  },
  requestClose(restoreFocus = true) {
    if (get().mounted) set({ closing: true, restoreFocus });
  },
  finishClose() {
    if (get().closing) set({ mounted: false, closing: false, anchor: null });
  },
  completeClose: () => set({ mounted: false, closing: false, anchor: null, restoreFocus: false }),
}));
