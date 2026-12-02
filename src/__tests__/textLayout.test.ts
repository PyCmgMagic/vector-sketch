import { createElement as reactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ElementRenderer } from '../components/Canvas/ElementRenderer';
import { getElementCenter } from '../core/geometry/bounds';
import { generateCleanSvg } from '../core/io/exportSvg';
import { createDefaultDocument, createElement } from '../core/model/factory';
import type { ConnectableShapeElement, ConnectorElement, ShapeLabel, TextElement } from '../core/model/types';
import { fitShapeToText, layoutElementText, measureTextWidth, shapeTextBounds, wrapText } from '../core/text/layout';

const label: ShapeLabel = { text: '这是需要自动换行的图形说明文字，保留全部内容', fontFamily: 'sans', fontSize: 16, color: '#0F172A' };
const shapes = ['rect', 'ellipse', 'diamond', 'cylinder', 'parallelogram', 'document'] as const;
function shape(type: typeof shapes[number] = 'rect', patch: Partial<ConnectableShapeElement> = {}) {
  return createElement(type, { id: type, x: 20, y: 30, width: 120, height: 50, label, ...patch }) as ConnectableShapeElement;
}
function textSpans(svg: string): string[] {
  return [...svg.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map(match => match[1]);
}

describe('shared text wrapping', () => {
  it('wraps Chinese by grapheme and preserves explicit empty lines', () => {
    expect(wrapText('自动换行\r\n\r\n保留空行\n', label, 32)).toEqual(['自动', '换行', '', '保留', '空行', '']);
    expect(wrapText('接口 API 接收数据', label, 64)).toEqual(['接口', 'API 接', '收数据']);
  });

  it('keeps words intact when possible and splits oversized words without losing text', () => {
    expect(wrapText('hello world', label, 60)).toEqual(['hello', 'world']);
    const source = 'supercalifragilisticexpialidocious';
    const lines = wrapText(source, label, 60);
    expect(lines.join('')).toBe(source);
    expect(lines.every(line => measureTextWidth(line, label) <= 60)).toBe(true);
    expect(wrapText('hello ', label, 42)).toEqual(['hello']);
  });

  it('never cuts emoji sequences or combining accents', () => {
    expect(wrapText('👩‍💻👨‍👩‍👧‍👦🇨🇳', label, 16)).toEqual(['👩‍💻', '👨‍👩‍👧‍👦', '🇨🇳']);
    expect(wrapText('e\u0301e\u0301', label, 11)).toEqual(['e\u0301', 'e\u0301']);
    expect(wrapText('字', label, 0)).toEqual(['字']);
  });

  it('leaves standalone text on its explicit lines with the original alignment', () => {
    const text = createElement('text', { id: 'text', x: 10, y: 20, width: 10, text: '自然换行\n\n下一段',
      textAlign: 'right', fontSize: 20 }) as TextElement;
    const layout = layoutElementText(text);
    expect(layout.lines).toEqual(['自然换行', '', '下一段']);
    expect(layout.x).toBe(20);
    expect(layout.firstY).toBe(30);
    expect(layout.maxWidth).toBeUndefined();
  });
});

describe('shape interior and fit to text', () => {
  it.each(shapes)('fits %s without clipping, changing its center, or mutating its source', type => {
    const source = shape(type, { rotation: 33, label: { ...label, text: label.text.repeat(3), padding: 18 } });
    const before = structuredClone(source);
    const fitted = fitShapeToText(source);
    expect(layoutElementText(source).overflow).toBe(true);
    expect(layoutElementText(fitted).overflow).toBe(false);
    expect(getElementCenter(fitted)).toEqual(getElementCenter(source));
    expect(fitted.rotation).toBe(33);
    expect(fitted.width).toBeGreaterThanOrEqual(source.width);
    expect(fitted.height).toBeGreaterThan(source.height);
    expect(fitted.label).toEqual(source.label);
    expect(fitShapeToText(fitted)).toBe(fitted);
    expect(source).toEqual(before);
  });

  it('uses inscribed regions for curved/sloping sides and respects padding', () => {
    expect(shapeTextBounds(shape('rect'), 12)).toEqual({ x: 32, y: 42, width: 96, height: 26 });
    expect(shapeTextBounds(shape('diamond'), 0)).toEqual({ x: 50, y: 42.5, width: 60, height: 25 });
    expect(shapeTextBounds(shape('ellipse'), 0).width).toBeCloseTo(120 * Math.SQRT1_2);
    expect(shapeTextBounds(shape('parallelogram'), 0).width).toBeCloseTo(120 * 0.68);
    expect(shapeTextBounds(shape('cylinder'), 0).y).toBeGreaterThan(30);
    expect(shapeTextBounds(shape('document'), 0).height).toBeLessThan(50);
    const tiny = shape('rect', { width: 8, height: 6 });
    expect(getElementCenter(shapeTextBounds(tiny))).toEqual(getElementCenter(tiny));
  });

  it('keeps empty labels, fitting shapes and frame titles unchanged', () => {
    const empty = shape('rect', { label: { ...label, text: '' } });
    const fitting = shape('rect', { height: 80, label: { ...label, text: '短标签' } });
    const frame = createElement('frame', { id: 'frame', x: 0, y: 0, label }) as ConnectableShapeElement;
    for (const element of [empty, fitting, frame]) expect(fitShapeToText(element)).toBe(element);
  });

  it('uses a wider central strip for a short diamond label without crossing its sides', () => {
    const element = shape('diamond', { width: 192, height: 112, label: { ...label, text: '误差达标？' } });
    const layout = layoutElementText(element);
    expect(layout.lines).toEqual(['误差达标？']);
    expect(layout.overflow).toBe(false);
    const paddedWidth = Math.max(...layout.lineWidths) + 24;
    expect(paddedWidth / element.width + (layout.textHeight + 24) / element.height).toBeLessThanOrEqual(1);
  });
});

describe('render and export consistency', () => {
  it.each(shapes)('renders the exact shared lines and positions for %s on canvas and in SVG', type => {
    const element = fitShapeToText(shape(type));
    const layout = layoutElementText(element);
    const doc = createDefaultDocument();
    doc.elements = [element];
    const exported = generateCleanSvg(doc, [], { scope: 'all', background: 'transparent', padding: 0 });
    const canvas = renderToStaticMarkup(reactElement(ElementRenderer, { element, elements: [element], markerPrefix: 'test',
      zoom: 1, background: '#FFFFFF' }));
    expect(textSpans(exported)).toEqual(layout.lines);
    expect(textSpans(canvas)).toEqual(layout.lines);
    expect(exported).toContain(`<text x="${Number(layout.x.toFixed(6))}" y="${Number(layout.firstY.toFixed(6))}"`);
  });

  it('wraps connector capsules at their width limit, centered on the route', () => {
    const connector = createElement('arrow', { id: 'arrow', x: 0, y: 0,
      startPoint: { x: 0, y: 0 }, endPoint: { x: 200, y: 0 }, label: { ...label, maxWidth: 64 } }) as ConnectorElement;
    const layout = layoutElementText(connector, { x: 100, y: 0 });
    expect(layout.lines.length).toBeGreaterThan(1);
    expect(layout.lineWidths.every(width => width <= 64)).toBe(true);
    expect(getElementCenter(layout.box)).toEqual({ x: 100, y: 0 });
    expect(layout.box.width).toBe(80);
    const doc = createDefaultDocument();
    doc.elements = [connector];
    expect(textSpans(generateCleanSvg(doc, [], { scope: 'all', background: 'transparent', padding: 0 }))).toEqual(layout.lines);
  });
});
