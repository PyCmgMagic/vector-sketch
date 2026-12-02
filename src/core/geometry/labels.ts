import type { ShapeLabel } from '../model/types';

export const LINE_HEIGHT = 1.35;

// Shared by the editor and DOM-independent SVG export.
export function labelTextAdvance(line: string, label: ShapeLabel): number {
  let em = 0;
  for (const char of line) {
    if (/[\p{M}\p{Cf}]/u.test(char)) continue;
    if (char.codePointAt(0)! >= 0x2e80) em += 1;
    else if (label.fontFamily === 'mono') em += 0.64;
    else if (/[ilIj.,:;!'|\s]/.test(char)) em += 0.33;
    else if (/[MW@%]/.test(char)) em += 1;
    else if (/[A-Z]/.test(char)) em += 0.76;
    else em += 0.64;
  }
  return em * label.fontSize;
}

export function labelCapsuleSize(label: ShapeLabel) {
  const lines = label.text.split(/\r\n?|\n/);
  return {
    width: lines.reduce((max, line) => Math.max(max, labelTextAdvance(line, label)), 0) + 16,
    height: label.fontSize + (lines.length - 1) * LINE_HEIGHT * label.fontSize + 8,
  };
}
