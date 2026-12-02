import type { CanvasElement } from '../model/types';

export const MAX_EXPORT_EDGE = 8192;
export const MAX_EXPORT_PIXELS = 32_000_000;
export interface ExportSize { width: number; height: number }

function validSize({ width, height }: ExportSize) {
  if (![width, height].every(value => Number.isFinite(value) && value > 0)) {
    throw new Error('导出宽高必须为有限正数。');
  }
}

export function svgOutputSize(natural: ExportSize, targetWidth?: number): ExportSize {
  validSize(natural);
  if (targetWidth === undefined) return natural;
  if (!Number.isInteger(targetWidth) || targetWidth < 1 || targetWidth > MAX_EXPORT_EDGE) {
    throw new Error(`目标宽度应为 1 至 ${MAX_EXPORT_EDGE} 的整数。`);
  }
  // Divide first so a large but proportionate source (e.g. 1e308²) does not
  // overflow before it is reduced to a normal report width.
  let height = natural.height / natural.width * targetWidth;
  // A subnormal ratio can underflow before multiplying by a valid width.
  if (height === 0) height = natural.height * targetWidth / natural.width;
  if (height === 0) throw new Error('目标高度过小，无法表示；请增大宽度或调整图形比例。');
  if (!Number.isFinite(height) || height > MAX_EXPORT_EDGE || targetWidth * height > MAX_EXPORT_PIXELS) {
    throw new Error('目标尺寸过大，请减小宽度；最长边上限 8192 px，总像素上限 32 MP。');
  }
  return { width: targetWidth, height };
}

export function rasterOutputSize(natural: ExportSize, scale: 1 | 2 | 3) {
  validSize(natural);
  if (![1, 2, 3].includes(scale)) throw new Error('PNG 倍率应为 1、2 或 3。');
  // Apply the edge bound before measuring area. Computing width*height or
  // dividing by both unbounded input dimensions can overflow or underflow.
  const factor = Math.min(scale, MAX_EXPORT_EDGE / Math.max(natural.width, natural.height));
  const boundedWidth = natural.width * factor;
  const boundedHeight = natural.height * factor;
  const areaFactor = Math.min(1, Math.sqrt(MAX_EXPORT_PIXELS / (boundedWidth * boundedHeight)));
  let width = Math.max(1, Math.round(boundedWidth * areaFactor));
  let height = Math.max(1, Math.round(boundedHeight * areaFactor));
  // Independent rounding can exceed the area limit by a row of pixels.
  if (width * height > MAX_EXPORT_PIXELS) {
    if (height >= width) height = Math.max(1, Math.floor(MAX_EXPORT_PIXELS / width));
    else width = Math.max(1, Math.floor(MAX_EXPORT_PIXELS / height));
  }
  return { width, height, limited: factor < scale || areaFactor < 1 };
}

export function inspectExportReadability(elements: readonly CanvasElement[], factor: number) {
  const smallText: string[] = [];
  const thinStroke: string[] = [];
  for (const element of elements) {
    if (!element.visible || element.style.opacity === 0) continue;
    const fontSize = element.type === 'text' && element.text.trim() ? element.fontSize
      : 'label' in element && element.label?.text.trim() ? element.label.fontSize
        : element.type === 'frame' ? element.label?.fontSize ?? 14 : undefined;
    if (fontSize !== undefined && fontSize * factor < 10) smallText.push(element.name);
    if (element.type !== 'image' && element.type !== 'text' && element.style.stroke !== 'none' && element.style.strokeWidth * factor < 1) {
      thinStroke.push(element.name);
    }
  }
  return { smallText, thinStroke };
}
