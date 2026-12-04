import { INTERFACE_PALETTES, type InterfaceAccent } from '../../presets/interfacePalettes';

type RGB = readonly [number, number, number];
type RGBA = readonly [number, number, number, number];
const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));

// A small portable fallback keeps SSR, blocked canvas contexts and Node tests safe.
// The browser path below handles the full CSS color grammar, including wide gamut.
function portableColor(value: string): RGBA | null {
  const color = value.trim().toLowerCase();
  if (color === 'transparent') return [0, 0, 0, 0];
  if (color === 'white') return [255, 255, 255, 1];
  if (color === 'black') return [0, 0, 0, 1];
  const hex = color.match(/^#([a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/)?.[1];
  if (hex) {
    const digits = hex.length <= 4 ? [...hex].map(digit => digit + digit).join('') : hex;
    return [parseInt(digits.slice(0, 2), 16), parseInt(digits.slice(2, 4), 16),
      parseInt(digits.slice(4, 6), 16), digits.length === 8 ? parseInt(digits.slice(6, 8), 16) / 255 : 1];
  }
  const rgb = color.match(/^rgba?\(([^)]+)\)$/)?.[1].trim().split(/[\s,/]+/);
  if (!rgb || rgb.length < 3 || rgb.length > 4 || rgb.some(channel => !/^[+-]?(?:\d*\.)?\d+%?$/.test(channel))) return null;
  const channels = rgb.slice(0, 3).map(channel => clamp(parseFloat(channel) * (channel.endsWith('%') ? 2.55 : 1), 255));
  const alpha = rgb[3] ? clamp(parseFloat(rgb[3]) / (rgb[3].endsWith('%') ? 100 : 1), 1) : 1;
  return [channels[0], channels[1], channels[2], alpha];
}

function readCssColor(value: string): RGBA | null {
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (context) {
        // Invalid assignments retain fillStyle. Two sentinels also allow colors
        // that happen to equal the first sentinel without accepting bad input.
        context.fillStyle = '#010203';
        context.fillStyle = value;
        if (context.fillStyle === '#010203') {
          context.fillStyle = '#040506';
          context.fillStyle = value;
          if (context.fillStyle === '#040506') return portableColor(value);
        }
        context.fillRect(0, 0, 1, 1);
        const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
        return [red, green, blue, alpha / 255];
      }
    } catch { /* A denied/unavailable canvas must not prevent editing a document. */ }
  }
  return portableColor(value);
}

function luminance(color: RGB) {
  const channels = color.map(channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrast(left: RGB, right: RGB) {
  const a = luminance(left), b = luminance(right);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function mostVisible(candidates: readonly string[], paper: RGB) {
  const ranked = candidates.map(color => {
    const rgb = portableColor(color)!;
    return { color, ratio: contrast([rgb[0], rgb[1], rgb[2]], paper) };
  })
    .sort((a, b) => b.ratio - a.ratio);
  if (ranked[0].ratio >= 3) return ranked[0].color;
  // Mid-tone paper can fall between both shades of a palette. Black or white
  // always supplies at least 4.5:1 without changing the user's chosen UI accent.
  return contrast([0, 0, 0], paper) >= contrast([255, 255, 255], paper) ? '#000000' : '#FFFFFF';
}

function paperColor(background: string, theme: 'light' | 'dark', grayscale = false): RGB {
  const base: RGB = theme === 'dark' ? [17, 17, 17] : [255, 255, 255];
  // A detached Canvas has no inherited text color; resolve this CSS keyword
  // against the editor's actual light/dark ink before asking it to parse.
  const source = background.trim().toLowerCase() === 'currentcolor' ? (theme === 'dark' ? '#EEEEEE' : '#202020') : background;
  const rgba: RGBA = readCssColor(source) ?? [base[0], base[1], base[2], 1];
  const gray = rgba[0] * 0.2126 + rgba[1] * 0.7152 + rgba[2] * 0.0722;
  const composite = (index: number) => Math.round((grayscale ? gray : rgba[index]) * rgba[3] + base[index] * (1 - rgba[3]));
  return [composite(0), composite(1), composite(2)];
}

/** Default line/text ink; an explicit drawing preference can override it. */
export function getCanvasCreationInk(background: string, theme: 'light' | 'dark'): string | undefined {
  const light = luminance(paperColor(background, theme));
  return light >= 0.255 ? undefined : light < 0.179 ? '#FFFFFF' : '#000000';
}

/** Display-only colors: paper alpha is composited over the actual themed canvas. */
export function getCanvasOverlayColors(background: string, theme: 'light' | 'dark', accent: InterfaceAccent, grayscale = false) {
  const paper = paperColor(background, theme, grayscale);
  const palette = INTERFACE_PALETTES.find(candidate => candidate.id === accent) ?? INTERFACE_PALETTES[0];
  return {
    accent: mostVisible([palette.light.primary, palette.dark.primary], paper),
    guide: mostVisible(['#9D174D', '#F9A8D4'], paper),
    ink: mostVisible(['#000000', '#FFFFFF'], paper),
    surface: '#' + paper.map(channel => channel.toString(16).padStart(2, '0')).join('').toUpperCase(),
  };
}
