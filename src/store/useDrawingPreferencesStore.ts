import { create } from 'zustand';
import { isDrawingTool, parsePrefs, sanitizeDrawingPreset, type DrawingPreferences, type DrawingPreset, type DrawingTool } from '../core/styles/drawingPreferences';

export const DRAWING_PREFERENCES_KEY = 'vectordraft:drawing-preferences:v1';
const storageMessage = '绘图设置仅在本次会话生效，浏览器无法保存偏好';

export function loadDrawingPreferences(): DrawingPreferences {
  try { return parsePrefs(globalThis.localStorage?.getItem(DRAWING_PREFERENCES_KEY) ?? null); }
  catch { return parsePrefs(null); }
}

interface DrawingPreferencesState extends DrawingPreferences {
  error: string | null;
  setPreset: (tool: DrawingTool, preset: DrawingPreset) => boolean;
  resetPreset: (tool: DrawingTool) => void;
  setContinuousDrawing: (enabled: boolean) => void;
}

/** Creation defaults belong to the local workbench, never document history. */
export const useDrawingPreferencesStore = create<DrawingPreferencesState>((set, get) => {
  function save(next: DrawingPreferences) {
    let error: string | null = null;
    try {
      if (!globalThis.localStorage) throw new Error('storage unavailable');
      globalThis.localStorage.setItem(DRAWING_PREFERENCES_KEY, JSON.stringify({ version: 1, ...next }));
    } catch { error = storageMessage; }
    set({ ...next, error });
  }
  return {
    ...loadDrawingPreferences(), error: null,
    setPreset(tool, preset) {
      const checked = sanitizeDrawingPreset(tool, preset);
      if (!checked) return false;
      save({ presets: { ...get().presets, [tool]: checked }, continuousDrawing: get().continuousDrawing });
      return true;
    },
    resetPreset(tool) {
      if (!isDrawingTool(tool)) return;
      const presets = { ...get().presets }; delete presets[tool];
      save({ presets, continuousDrawing: get().continuousDrawing });
    },
    setContinuousDrawing(enabled) {
      if (typeof enabled !== 'boolean') return;
      save({ presets: get().presets, continuousDrawing: enabled });
    },
  };
});
