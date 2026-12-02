import { createElement } from '../model/factory';
import type { Point } from '../model/types';
import { LINE_HEIGHT, measureTextWidth } from '../text/layout';
import { FRAGMENT_TYPE, MAX_PASTED_TEXT, type VectorFragment } from './vectorFragment';

export function plainTextFragment(text: string, background: string, center: Point): VectorFragment | null {
  if (!text.trim() || text.length > MAX_PASTED_TEXT) return null;
  const normalized = text.replace(/\r\n?/g, '\n');
  const font = { fontFamily: 'sans' as const, fontSize: 18 };
  const lines = normalized.split('\n');
  const width = lines.reduce((maximum, line) => Math.max(maximum, measureTextWidth(line, font)), 32) + 8;
  const height = Math.max(32, lines.length * font.fontSize * LINE_HEIGHT);
  const rgb = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(background);
  const channels = rgb?.slice(1).map(channel => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = channels ? 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2] : 1;
  const element = createElement('text', {
    x: center.x - width / 2, y: center.y - height / 2, width, height,
    name: normalized.split('\n')[0].slice(0, 40) || '文本', text: normalized, ...font,
    color: luminance < 0.179 ? '#FFFFFF' : luminance < 0.255 ? '#000000' : '#0F172A',
  });
  return { type: FRAGMENT_TYPE, version: 1, elements: [element], groups: {} };
}
