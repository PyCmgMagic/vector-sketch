import { shareConnectorGeometry } from '../connectors/router';
import { COLOR_PALETTES } from '../../presets/palettes';
import type { CanvasElement, DocumentSchema } from '../model/types';

type PaintRole = 'background' | 'fill' | 'stroke' | 'text';
type Swatch = (typeof COLOR_PALETTES)[number]['swatches'][number];

// The original pastel fills are almost equally light. Space their print tones
// by swatch position, keeping all four text/background pairs legible on paper.
const printTones = [
  { fill: '#f7f7f7', stroke: '#242424', text: '#484848' },
  { fill: '#dadada', stroke: '#393939', text: '#363636' },
  { fill: '#bdbdbd', stroke: '#525252', text: '#272727' },
  { fill: '#a0a0a0', stroke: '#686868', text: '#171717' },
];

const palettePaint = {
  fill: new Map<string, string>(),
  stroke: new Map<string, string>(),
  text: new Map<string, string>(),
};
const stylePairs = new Map<string, { swatch: Swatch; tones: typeof printTones[number] }>();

for (const palette of COLOR_PALETTES) {
  palette.swatches.forEach((swatch, index) => {
    const tones = printTones[index];
    const fill = swatch.fill.toLowerCase(), stroke = swatch.stroke.toLowerCase();
    stylePairs.set(`${stroke}/${fill}`, { swatch, tones });
    for (const [role, color] of [['fill', fill], ['stroke', stroke], ['text', swatch.textColor.toLowerCase()]] as const) {
      if (!palettePaint[role].has(color)) palettePaint[role].set(color, tones[role]);
    }
  });
}

function expandedPaint(value: string) {
  const color = value.trim().toLowerCase();
  if (/^#[\da-f]{3,4}$/.test(color)) {
    return '#' + Array.from(color.slice(1), digit => digit + digit).join('');
  }
  // Opaque rgb() aliases of a palette swatch should get the same print tone.
  const match = /^rgb\(\s*([\d.]+%?)[,\s]+([\d.]+%?)[,\s]+([\d.]+%?)\s*\)$/.exec(color);
  if (!match) return color;
  const channels = match.slice(1).map(channel => {
    const n = parseFloat(channel) * (channel.endsWith('%') ? 255 / 100 : 1);
    return Math.round(Math.min(255, n)).toString(16).padStart(2, '0');
  });
  return '#' + channels.join('');
}

const grayChannel = (red: number, green: number, blue: number) =>
  Math.round(red * 0.2126 + green * 0.7152 + blue * 0.0722);

function projectPaint(value: string, role: PaintRole, swatchTone?: string) {
  const color = expandedPaint(value);
  if (/^#[\da-f]{6}([\da-f]{2})?$/.test(color)) {
    const rgb = color.slice(0, 7);
    const red = parseInt(color.slice(1, 3), 16), green = parseInt(color.slice(3, 5), 16), blue = parseInt(color.slice(5, 7), 16);
    if (red === green && green === blue) return value; // White, black and existing gray inks.
    const preset = swatchTone ?? (role === 'background' ? undefined : palettePaint[role].get(rgb));
    const gray = grayChannel(red, green, blue).toString(16).padStart(2, '0');
    return (preset ?? '#' + gray.repeat(3)) + color.slice(7);
  }
  // Keep native CSS color syntax and alpha intact. Both the editor artwork
  // and the standalone SVG apply a final grayscale filter, also covering images.
  return value;
}

export function grayscalePaint(value: string, role: PaintRole = 'background'): string {
  return projectPaint(value, role);
}

function colorKey(value: string) {
  const color = expandedPaint(value);
  return color.startsWith('#') ? color.slice(0, 7) : color;
}

function projectElement(element: CanvasElement): CanvasElement {
  const { style } = element;
  const pair = stylePairs.get(`${colorKey(style.stroke)}/${colorKey(style.fill)}`);
  const printStyle = { ...style,
    stroke: projectPaint(style.stroke, 'stroke', pair?.tones.stroke),
    fill: projectPaint(style.fill, 'fill', pair?.tones.fill),
  };
  const projectText = (color: string) => projectPaint(color, 'text',
    pair && colorKey(color) === pair.swatch.textColor.toLowerCase() ? pair.tones.text : undefined);
  if (element.type === 'text') return { ...element, style: printStyle, color: projectText(element.color) };
  if ('label' in element && element.label) {
    return { ...element, style: printStyle, label: { ...element.label, color: projectText(element.label.color) } };
  }
  return { ...element, style: printStyle };
}

const projections = new WeakMap<CanvasElement, CanvasElement>();

export function toGrayscaleElement(element: CanvasElement): CanvasElement {
  let projected = projections.get(element);
  if (!projected) {
    projected = projectElement(element);
    projections.set(element, projected);
  }
  return projected;
}

export function toGrayscaleDocument(doc: DocumentSchema): DocumentSchema {
  const elements = doc.elements.map(toGrayscaleElement);
  shareConnectorGeometry(doc.elements, elements);
  return { ...doc, canvas: { ...doc.canvas, background: grayscalePaint(doc.canvas.background) }, elements };
}
