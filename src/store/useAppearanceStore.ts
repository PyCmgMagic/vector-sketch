import { create } from 'zustand';
import { DEFAULT_INTERFACE_ACCENT, isInterfaceAccent, type InterfaceAccent } from '../presets/interfacePalettes';

export const APPEARANCE_STORAGE_KEY = 'vectordraft:appearance:v1';

export function loadAppearanceAccent(): InterfaceAccent {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (value && typeof value === 'object' && 'accent' in value && isInterfaceAccent(value.accent)) return value.accent;
  } catch { /* A blocked or corrupt preference must not prevent opening the editor. */ }
  return DEFAULT_INTERFACE_ACCENT;
}

interface AppearanceState {
  accent: InterfaceAccent;
  setAccent: (accent: InterfaceAccent) => void;
}

// UI preference only: never participates in document history, serialization or sharing.
export const useAppearanceStore = create<AppearanceState>(set => ({
  accent: loadAppearanceAccent(),
  setAccent(accent) {
    if (!isInterfaceAccent(accent)) return;
    set({ accent });
    try { localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ accent })); }
    catch { /* Keep the current session usable even when persistence is unavailable. */ }
  },
}));
