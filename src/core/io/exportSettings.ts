import type { ExportOptions } from '../model/types';
import { MAX_EXPORT_EDGE } from './exportDimensions';

const SETTINGS_KEY = 'vectordraft:export-settings:v1';
export type ExportSettings = Pick<ExportOptions, 'format' | 'background' | 'scale' | 'padding' | 'targetWidth'>;
export const DEFAULT_EXPORT_SETTINGS: ExportSettings = { format: 'svg', background: 'transparent', scale: 2, padding: 24 };

export function readExportSettings(): ExportSettings {
  try {
    const raw: unknown = JSON.parse(globalThis.localStorage?.getItem(SETTINGS_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object' || !('version' in raw) || raw.version !== 1) return { ...DEFAULT_EXPORT_SETTINGS };
    const data = raw as Record<string, unknown>;
    const format = data.format === 'png' ? 'png' : 'svg';
    const background = data.background === 'white' || data.background === 'canvas' ? data.background : 'transparent';
    const scale = data.scale === 1 || data.scale === 3 ? data.scale : 2;
    const padding = typeof data.padding === 'number' && [0, 16, 24, 48].includes(data.padding) ? data.padding : 24;
    const targetWidth = typeof data.targetWidth === 'number' && Number.isInteger(data.targetWidth)
      && data.targetWidth >= 1 && data.targetWidth <= MAX_EXPORT_EDGE ? data.targetWidth : undefined;
    return { format, background, scale, padding, ...(targetWidth === undefined ? {} : { targetWidth }) };
  } catch { return { ...DEFAULT_EXPORT_SETTINGS }; }
}

export function saveExportSettings(settings: ExportSettings): boolean {
  try {
    const { format, background, scale, padding, targetWidth } = settings;
    if (!globalThis.localStorage) return false;
    globalThis.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ version: 1, format, background, scale, padding,
      ...(targetWidth === undefined ? {} : { targetWidth }) }));
    return true;
  } catch { return false; }
}
