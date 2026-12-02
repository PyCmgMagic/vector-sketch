import type { DocumentSchema, ExportOptions } from '../model/types';
import { generateCleanSvg } from './exportSvg';

const MAX_EDGE = 8192;

function rasterSource(svgString: string, scale: 1 | 2 | 3) {
  const parsed = new DOMParser().parseFromString(svgString, 'image/svg+xml');
  const root = parsed.documentElement;
  if (!(root instanceof SVGSVGElement) || parsed.getElementsByTagName('parsererror').length) {
    throw new Error('SVG 内容无效，无法生成 PNG。');
  }

  // Relative root dimensions need an explicit viewport when loaded as an image.
  const absoluteLength = (name: 'width' | 'height') => {
    const length = root[name].baseVal;
    if (!root.hasAttribute(name) || length.unitType === SVGLength.SVG_LENGTHTYPE_PERCENTAGE) {
      return undefined;
    }
    return length.value;
  };
  const box = root.viewBox.baseVal;
  const ratio = box.width > 0 && box.height > 0 ? box.width / box.height : undefined;
  const w = absoluteLength('width');
  const h = absoluteLength('height');
  const width = w ?? (h !== undefined && ratio ? h * ratio : ratio ? box.width : 300);
  const height = h ?? (ratio ? width / ratio : 150);
  if (![width, height].every(value => Number.isFinite(value) && value > 0)) {
    throw new Error('SVG 宽高必须为有限正数。');
  }
  const factor = Math.min(scale, MAX_EDGE / Math.max(width, height));
  const pixelWidth = Math.max(1, Math.round(width * factor));
  const pixelHeight = Math.max(1, Math.round(height * factor));

  // Give the decoder the final bitmap size, preserving vector detail at 2x/3x.
  if (!root.hasAttribute('viewBox')) root.setAttribute('viewBox', `0 0 ${width} ${height}`);
  root.setAttribute('width', String(pixelWidth));
  root.setAttribute('height', String(pixelHeight));
  const source = new Blob([new XMLSerializer().serializeToString(root)], {
    type: 'image/svg+xml;charset=utf-8',
  });
  return { source, pixelWidth, pixelHeight };
}

export async function svgStringToPngBlob(svgString: string, scale: 1 | 2 | 3): Promise<Blob> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('当前环境不支持 PNG 导出。');
  }
  const { source, pixelWidth, pixelHeight } = rasterSource(svgString, scale);
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('SVG 图像加载失败。'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法初始化 PNG 绘图画布。');
    context.drawImage(image, 0, 0, pixelWidth, pixelHeight);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error('PNG 图像编码失败。'));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function exportDocumentToPng(
  doc: DocumentSchema, selectedIds: string[], options: ExportOptions,
): Promise<Blob> {
  return svgStringToPngBlob(generateCleanSvg(doc, selectedIds, options), options.scale);
}

export async function copySvgToClipboard(svgString: string): Promise<void> {
  if (!globalThis.navigator?.clipboard?.writeText) throw new Error('当前环境不支持复制 SVG 代码。');
  await navigator.clipboard.writeText(svgString);
}

export async function copyPngToClipboard(pngBlob: Blob): Promise<void> {
  if (!globalThis.navigator?.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('当前环境不支持复制 PNG 图像。');
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
}
