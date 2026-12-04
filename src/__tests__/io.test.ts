import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  CanvasElement, ConnectorElement, DocumentSchema, ElementStyle, RectElement, TextElement,
} from '../core/model/types';
import {
  clearDraftFromStorage, deserializeDocument, loadDraftFromStorage, saveDraftToStorage,
  serializeDocument,
} from '../core/io/serializer';
import { grayscalePaint, toGrayscaleDocument } from '../core/io/grayscale';
import { FONT_FAMILY_STACKS, generateCleanSvg } from '../core/io/exportSvg';
import { copyPngToClipboard, copySvgToClipboard, svgStringToPngBlob } from '../core/io/exportPng';
import { COLOR_PALETTES } from '../presets/palettes';
import { DIAGRAM_TEMPLATES } from '../presets/templates';
import { isConnectableShape } from '../core/connectors/anchors';
import { boundsIntersect } from '../core/geometry/bounds';
import { validateDocument } from '../core/model/validator';

const style: ElementStyle = {
  stroke: '#112233', fill: '#ffffff', strokeWidth: 2, strokeDash: 'solid', opacity: 1,
};
const rect: RectElement = {
  id: 'panel', name: '面板', type: 'rect', groupId: null, visible: true, locked: false,
  x: 10, y: 20, width: 100, height: 40, rotation: 0, style, cornerRadius: 6,
};
const arrow: ConnectorElement = {
  ...rect, id: 'edge', type: 'arrow', startPoint: { x: 0, y: 0 }, endPoint: { x: 80, y: 60 },
  startBinding: null, endBinding: null, routeMode: 'orthogonal', startHead: 'dot', endHead: 'arrow',
};
const caption: TextElement = {
  ...rect, id: 'caption', type: 'text', text: 'A < B & C\n第二行', fontFamily: 'mono',
  fontSize: 16, fontWeight: 'bold', textAlign: 'right', color: '#224466',
};
const page = (...elements: CanvasElement[]): DocumentSchema => ({
  schemaVersion: 1, name: '示意图', updatedAt: '2026-01-01T00:00:00Z',
  canvas: { background: '#abcabc', gridEnabled: true, gridSize: 20, snapEnabled: true, theme: 'light' },
  groups: {}, elements,
});
const options = { scope: 'all', background: 'transparent', padding: 0 } as const;
const viewBox = (svg: string) => /<svg\b[^>]*\bviewBox="([^"]+)"/.exec(svg)?.[1]
  .trim().split(/[ ,]+/).map(Number);
const exportedText = (svg: string) => [...svg.matchAll(/<text\b[^>]*>(.*?)<\/text>/g)]
  .map(match => match[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ''));

afterEach(() => vi.unstubAllGlobals());

describe('文档与草稿', () => {
  it('以两个空格缩进，无损往返全部基本元素', () => {
    const doc = page(rect, caption, arrow, { ...arrow, type: 'line', id: 'line' },
      { ...rect, type: 'ellipse', id: 'ellipse' }, { ...rect, type: 'diamond', id: 'diamond' },
      { ...rect, type: 'freehand', id: 'pen', points: [{ x: 0, y: 0 }, { x: 4, y: 2 }] });
    const json = serializeDocument(doc);
    expect(json).toBe(JSON.stringify(doc, null, 2));
    expect(deserializeDocument(json)).toEqual({ ok: true, data: doc });
  });

  it('兼容由文本编辑器保存的 UTF-8 BOM 项目文件', () => {
    const doc = page(caption);
    expect(deserializeDocument('\uFEFF' + serializeDocument(doc))).toEqual({ ok: true, data: doc });
  });

  it.each([
    ['截断文件', '{"schemaVersion"'],
    ['空文档', 'null'],
    ['未来版本', JSON.stringify({ ...page(), schemaVersion: 2 })],
    ['无效更新时间', JSON.stringify({ ...page(), updatedAt: 'unknown' })],
    ['空白元素名称', JSON.stringify(page({ ...rect, name: '  ' }))],
    ['画布设置', JSON.stringify({ ...page(), canvas: { theme: 'dark' } })],
    ['分组表', JSON.stringify({ ...page(), groups: [] })],
    ['重复 ID', JSON.stringify(page(rect, rect))],
    ['缺失分组', JSON.stringify(page({ ...rect, groupId: 'missing' }))],
    ['悬空锚点', JSON.stringify(page({ ...arrow, endBinding: { elementId: 'missing', side: 'left' } }))],
    ['元素类型', JSON.stringify({ ...page(), elements: [{ ...rect, type: 'circle' }] })],
    ['缺失圆角', JSON.stringify({ ...page(), elements: [{ ...rect, cornerRadius: undefined }] })],
    ['错误标签', JSON.stringify({ ...page(), elements: [{ ...rect, label: { text: 'label' } }] })],
    ['非法线型', JSON.stringify({ ...page(), elements: [{ ...rect, style: { ...style, strokeDash: 'x' } }] })],
    ['非有限坐标', JSON.stringify(page(rect)).replace('"x":10', '"x":1e999')],
    ['画笔点列', JSON.stringify({ ...page(), elements: [{ ...rect, type: 'freehand', points: [{}] }] })],
    ['空画笔点列', JSON.stringify(page({ ...rect, type: 'freehand', points: [] }))],
    ['文本对齐', JSON.stringify({ ...page(), elements: [{ ...caption, textAlign: 'top' }] })],
    ['箭头端点', JSON.stringify({ ...page(), elements: [{ ...arrow, startHead: 'triangle' }] })],
  ])('拒绝%s并给出中文错误', (_name, json) => {
    const result = deserializeDocument(json);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/[\u4e00-\u9fff]/);
  });

  it('按指定键保存、恢复和清除，忽略损坏的草稿', () => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      setItem: (k: string, v: string) => values.set(k, v),
      getItem: (k: string) => values.get(k) ?? null,
      removeItem: (k: string) => values.delete(k),
    });
    const doc = page(caption);
    saveDraftToStorage(doc);
    const stored = values.get('vectordraft:autosave:v1')!;
    expect(stored).toBe(JSON.stringify(doc));
    expect(stored.length).toBeLessThan(serializeDocument(doc).length);
    expect(loadDraftFromStorage()).toEqual(doc);
    clearDraftFromStorage();
    expect(values.size).toBe(0);
    values.set('vectordraft:autosave:v1', '{');
    expect(loadDraftFromStorage()).toBeNull();
  });

  it('在无存储、配额不足及存储访问被禁时安全返回', () => {
    const denied = () => { throw new Error('storage unavailable'); };
    for (const storage of [undefined, { getItem: denied, setItem: denied, removeItem: denied }]) {
      vi.stubGlobal('localStorage', storage);
      expect(() => saveDraftToStorage(page())).not.toThrow();
      expect(loadDraftFromStorage()).toBeNull();
      expect(() => clearDraftFromStorage()).not.toThrow();
    }
  });
});

describe('内置预设', () => {
  it('保留原有四套十六组配色及极简墨线的透明填充', () => {
    expect(COLOR_PALETTES.slice(0, 4).map(p => p.swatches.map(s => [s.stroke, s.fill]))).toEqual([
      [['#1E3A8A', '#DBEAFE'], ['#334155', '#F1F5F9'], ['#0F766E', '#CCFBF1'], ['#B45309', '#FEF3C7']],
      [['#2563EB', '#EFF6FF'], ['#DC2626', '#FEF2F2'], ['#059669', '#ECFDF5'], ['#7C3AED', '#F5F3FF']],
      [['#0F172A', '#FFFFFF'], ['#334155', '#F8FAFC'], ['#475569', '#E2E8F0'], ['#0F172A', 'none']],
      [['#4F46E5', '#EEF2FF'], ['#DB2777', '#FDF2F8'], ['#D97706', '#FFFBEB'], ['#0891B2', '#ECFEFF']],
    ]);
  });

  it.each(COLOR_PALETTES)('$name 的文字在对应填充上满足小字号对比度', palette => {
    function luminance(hex: string) {
      expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
      const channels = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255)
        .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    }
    for (const swatch of palette.swatches) {
      expect(swatch.stroke).toMatch(/^#[0-9a-f]{6}$/i);
      const background = luminance(swatch.fill === 'none' ? '#FFFFFF' : swatch.fill);
      const foreground = luminance(swatch.textColor);
      const ratio = (Math.max(background, foreground) + 0.05) / (Math.min(background, foreground) + 0.05);
      expect(ratio, `${palette.name} / ${swatch.name}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('提供六套指定模板及筛选分类', () => {
    expect(DIAGRAM_TEMPLATES.map(t => [t.id, t.name, t.category])).toEqual([
      ['microservices-arch', '云原生微服务架构图', '系统架构'],
      ['transformer-arch', 'Transformer 核心结构原理图', '科研学术'],
      ['algorithm-flow', '算法执行流程图', '算法流程'],
      ['experiment-pipeline', '实验数据处理与评估管线', '科研学术'],
      ['order-state-machine', '订单支付状态流转图', '工程建模'],
      ['course-er-diagram', '教务选课系统 E-R 关系图', '工程建模'],
    ]);
  });

  it.each(DIAGRAM_TEMPLATES)('$name 可往返，连线端点落在对应图形的边缘锚点', template => {
    const doc = template.document;
    expect(deserializeDocument(serializeDocument(doc))).toEqual({ ok: true, data: doc });
    const ids = new Set(doc.elements.map(el => el.id));
    expect(ids.size).toBe(doc.elements.length);
    expect(Object.keys(doc.groups).length).toBeGreaterThan(0);
    for (const group of Object.values(doc.groups)) {
      expect(doc.elements.some(el => el.groupId === group.id)).toBe(true);
    }
    const links = doc.elements.filter((el): el is ConnectorElement => el.type === 'arrow' || el.type === 'line');
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      for (const [binding, endpoint] of [
        [link.startBinding, link.startPoint], [link.endBinding, link.endPoint],
      ] as const) {
        expect(binding).toBeTruthy();
        const target = doc.elements.find(el => el.id === binding?.elementId);
        if (!target || !binding) throw new Error('找不到锚点图形');
        expect(isConnectableShape(target)).toBe(true);
        const side = binding.side;
        let dx = side === 'left' ? -target.width / 2 : side === 'right' ? target.width / 2 : 0;
        let dy = side === 'top' ? -target.height / 2 : side === 'bottom' ? target.height / 2 : 0;
        if (target.type === 'parallelogram') {
          const skew = target.width * Math.min(target.skewRatio ?? 0.16, 0.3);
          dx += (side === 'top' || side === 'left' ? skew : -skew) / 2;
        }
        if (target.type === 'document' && side === 'bottom') dy -= Math.min(14, 0.16 * target.height);
        const rad = target.rotation * Math.PI / 180;
        expect(endpoint.x).toBeCloseTo(target.x + target.width / 2 + dx * Math.cos(rad) - dy * Math.sin(rad));
        expect(endpoint.y).toBeCloseTo(target.y + target.height / 2 + dx * Math.sin(rad) + dy * Math.cos(rad));
      }
    }
  });

  it.each(DIAGRAM_TEMPLATES)('$name 通过模型校验，节点互不重叠且完整导出标签', ({ document: doc }) => {
    expect(validateDocument(doc)).toEqual({ ok: true, data: doc });
    const svg = generateCleanSvg(doc, [], options);
    expect(svg).not.toMatch(/NaN|Infinity|undefined/);
    const shapes = doc.elements.filter(isConnectableShape);
    const nodes = shapes.filter(el => el.type !== 'frame');
    for (const [i, a] of nodes.entries()) {
      for (const b of nodes.slice(i + 1)) expect(boundsIntersect(a, b), a.name + ' / ' + b.name).toBe(false);
    }
    for (const frame of shapes.filter(el => el.type === 'frame')) {
      const children = nodes.filter(el => el.groupId === frame.groupId);
      expect(children.length).toBeGreaterThan(0);
      for (const child of children) {
        expect(doc.elements.indexOf(frame)).toBeLessThan(doc.elements.indexOf(child));
        expect(frame.x).toBeLessThan(child.x);
        expect(frame.y).toBeLessThan(child.y);
        expect(frame.x + frame.width).toBeGreaterThan(child.x + child.width);
        expect(frame.y + frame.height).toBeGreaterThan(child.y + child.height);
      }
    }
    for (const el of doc.elements) {
      if ('label' in el && el.label) {
        expect(exportedText(svg)).toContain(el.label.text.replaceAll('&', '&amp;').replace(/\s+/g, ''));
      }
    }
  });
});

describe('纯净 SVG', () => {
  it('渲染图形、标签和平滑画笔，保留文字内容与排版', () => {
    const label = { text: '标记 <&>', fontFamily: 'serif', fontSize: 14, color: '#123456' } as const;
    const svg = generateCleanSvg(page(
      { ...rect, label }, { ...rect, type: 'ellipse', id: 'el', label },
      { ...rect, type: 'diamond', id: 'dia', label }, caption,
      { ...rect, type: 'freehand', id: 'pen', points: [{ x: 0, y: 0 }, { x: 10, y: 30 }, { x: 50, y: 10 }] },
    ), [], options);
    expect(svg).toMatch(/<rect\b[^>]*\brx="6"/);
    expect(svg).toContain('<ellipse');
    expect(svg).toMatch(/<polygon\b[^>]*points="/);
    expect(svg).toMatch(/<path\b[^>]*d="[^"]*Q/);
    expect(exportedText(svg).filter(text => text === '标记&lt;&amp;&gt;')).toHaveLength(3);
    expect(svg).toContain('A &lt; B &amp; C');
    expect(svg).toMatch(/<tspan\b[^>]*dy="1\.35em"[^>]*>第二行<\/tspan>/);
    expect(svg).toContain('text-anchor="end"');
    expect(Object.keys(FONT_FAMILY_STACKS).sort()).toEqual(['mono', 'sans', 'serif']);
    expect(svg).not.toMatch(/<script\b|<pattern\b|selection-handle|snap-guide|gridEnabled/i);
  });

  it('仅为使用中的端点类型与颜色生成唯一 marker，并解析所有引用', () => {
    const svg = generateCleanSvg(page(arrow, { ...arrow, id: 'repeat' }, {
      ...arrow, id: 'other', style: { ...style, stroke: '#cc1100' }, startHead: 'none',
    }, {
      ...arrow, id: 'hidden', style: { ...style, stroke: '#0000ff' }, visible: false,
    }), [], options);
    const ids = Array.from(svg.matchAll(/<marker\b[^>]*\bid="([^"]+)"/g), m => m[1]);
    expect(new Set(ids).size).toBe(3);
    expect(ids.filter(id => id.startsWith('vd-arrow-'))).toHaveLength(2);
    expect(ids.filter(id => id.startsWith('vd-dot-'))).toHaveLength(1);
    const refs = Array.from(svg.matchAll(/marker-(?:start|end)="url\(#([^)]+)\)"/g), m => m[1]);
    expect(refs).toHaveLength(5);
    expect(new Set(refs)).toEqual(new Set(ids));
    expect(svg).not.toContain('#0000ff');
  });

  it.each(['straight', 'orthogonal'] as const)('%s 路由连接旋转图形的世界锚点，导出选中连线时保持端点', mode => {
    const left = { ...rect, rotation: 90 };
    const right = { ...rect, id: 'target', x: 180, y: 120 };
    const edge: ConnectorElement = {
      ...arrow, routeMode: mode, startHead: 'none', endHead: 'none',
      startBinding: { elementId: left.id, side: 'right' },
      endBinding: { elementId: right.id, side: 'left' },
    };
    const svg = generateCleanSvg(page(left, right, edge), [edge.id], { ...options, scope: 'selection' });
    const path = /<path\b[^>]*\sd="([^"]+)"/.exec(svg)?.[1];
    expect(path).toBeDefined();
    const coords = (path?.match(/[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);
    expect(coords.slice(0, 2)).toEqual([60, 90]);
    expect(coords.slice(-2)).toEqual([180, 140]);
    if (mode === 'straight') expect(coords).toHaveLength(4);
    else {
      expect(coords.length).toBeGreaterThan(4);
      for (let i = 2; i < coords.length; i += 2) {
        expect(coords[i] === coords[i - 2] || coords[i + 1] === coords[i - 1]).toBe(true);
      }
    }
  });

  it('按旋转后的可见选区裁剪并保留 padding', () => {
    const selected = { ...rect, rotation: 90, style: { ...style, stroke: 'none' } };
    const svg = generateCleanSvg(page(caption, selected, { ...rect, id: 'hidden', visible: false, x: -999 }),
      ['panel', 'hidden'], { ...options, scope: 'selection', padding: 5 });
    const bounds = viewBox(svg);
    expect(bounds).toHaveLength(4);
    [35, -15, 50, 110].forEach((n, i) => expect(bounds?.[i]).toBeCloseTo(n));
    expect(svg).not.toContain('第二行');
  });

  it.each(['ellipse', 'diamond'] as const)('%s 在 45° 时按轮廓和描边外沿裁剪', type => {
    const svg = generateCleanSvg(page({ ...rect, type, rotation: 45 }), [], options);
    const extent = (type === 'ellipse' ? Math.hypot(50, 20) : 50) / Math.SQRT2 + style.strokeWidth / 2;
    const bounds = viewBox(svg);
    [60 - extent, 40 - extent, 2 * extent, 2 * extent].forEach((v, i) => {
      expect(bounds?.[i]).toBeCloseTo(v, 5);
    });
  });

  it('零留白时保留直线端点圆点及箭头的完整宽度', () => {
    const doc = page({ ...arrow, startPoint: { x: 0, y: 0 }, endPoint: { x: 60, y: 0 }, routeMode: 'straight' });
    const bounds = viewBox(generateCleanSvg(doc, [], options));
    expect(bounds).toBeDefined();
    const [x, y, width, height] = bounds!;
    expect(x).toBeLessThanOrEqual(-4);
    expect(x + width).toBeGreaterThanOrEqual(60);
    expect(y).toBeLessThanOrEqual(-6);
    expect(y + height).toBeGreaterThanOrEqual(6);
  });

  it.each(['transparent', 'white', 'canvas'] as const)('空选区与空文档均导出 400×300，背景 %s', background => {
    for (const [doc, scope] of [
      [page(), 'all'], [page({ ...rect, visible: false }), 'all'], [page(rect), 'selection'],
    ] as const) {
      const svg = generateCleanSvg(doc, [], { scope, background, padding: 30 });
      expect(viewBox(svg)).toEqual([0, 0, 400, 300]);
      if (background === 'transparent') expect(svg).not.toContain('<rect');
      if (background === 'white') expect(svg).toMatch(/fill="(?:white|#fff(?:fff)?)"/i);
      if (background === 'canvas') expect(svg).toContain(doc.canvas.background);
    }
  });
});

describe('浏览器导出接口', () => {
  it('已取消的 PNG 任务会在接触 SVG 和浏览器资源前终止', async () => {
    const signal = AbortSignal.abort();
    await expect(svgStringToPngBlob('not SVG', 2, signal)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('浏览器能力缺失时返回可处理的错误', async () => {
    vi.stubGlobal('navigator', undefined);
    await expect(svgStringToPngBlob('<svg/>', 1)).rejects.toThrow();
    await expect(copySvgToClipboard('<svg/>')).rejects.toThrow();
    await expect(copyPngToClipboard(new Blob())).rejects.toThrow();
  });

  it('SVG 以文本写入，PNG 以 image/png 剪贴板项写入', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const write = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText, write } });
    class MockItem {
      constructor(readonly data: Record<string, Blob>) {}
    }
    vi.stubGlobal('ClipboardItem', MockItem);
    const png = new Blob(['test'], { type: 'image/png' });
    await copySvgToClipboard('<svg/>');
    await copyPngToClipboard(png);
    expect(writeText).toHaveBeenCalledWith('<svg/>');
    expect(write).toHaveBeenCalledWith([new MockItem({ 'image/png': png })]);
  });
});

describe('灰度打印', () => {
  it.each(COLOR_PALETTES)('$name 的四个色块可在纸上区分，保留原始配色', palette => {
    const doc = page(...palette.swatches.map((swatch, n) => ({
      ...rect, id: String(n), x: n * 160,
      style: { ...style, stroke: swatch.stroke, fill: swatch.fill },
      label: { text: swatch.name, fontFamily: 'sans' as const, fontSize: 16, color: swatch.textColor },
    })));
    const before = structuredClone(doc);
    const print = toGrayscaleDocument(doc);
    expect(new Set(print.elements.map(el => el.style.stroke)).size).toBe(4);
    expect(new Set(print.elements.map(el => el.style.fill)).size).toBe(4);
    for (const el of print.elements) {
      for (const value of [el.style.stroke, el.style.fill, (el as RectElement).label!.color]) {
        expect(value.toLowerCase()).toMatch(/^(?:none|#([0-9a-f]{2})\1\1)$/);
      }
    }
    expect(doc).toEqual(before);
  });

  it('保留黑白、空心、透明背景及半透明色的 alpha', () => {
    for (const value of ['#fff', '#000000', 'black', 'white', 'none', 'transparent']) {
      expect(grayscalePaint(value, 'fill')).toBe(value);
    }
    expect(grayscalePaint('#f008')).toBe('#36363688');
    expect(grayscalePaint('rgb(255 0 0)')).toBe('#363636');
    const { stroke, fill } = COLOR_PALETTES[0].swatches[0];
    const frame = { ...rect, type: 'frame' as const, style: { ...style, stroke, fill: fill + '66' } };
    expect(toGrayscaleDocument(page(frame)).elements[0].style.fill).toBe(grayscalePaint(fill, 'fill') + '66');
  });

  it('按相同坐标灰度导出文字、箭头、阴影和自定义画笔；原彩色仍可导出', () => {
    const scene = page(caption, { ...arrow, style: { ...style, shadow: true, stroke: 'hsl(120 100% 50%)' } });
    const color = generateCleanSvg(scene, [], options);
    const print = generateCleanSvg(scene, [], { ...options, colorMode: 'grayscale' });
    expect(viewBox(print)).toEqual(viewBox(color));
    expect(print).toContain('filterUnits="userSpaceOnUse"');
    expect(print).toContain('<feColorMatrix type="saturate" values="0"/>');
    expect(print).toContain('<g filter="url(#vd-grayscale)">');
    expect(print).not.toContain('#224466');
    expect(print).not.toContain('flood-color="#0F172A"');
    expect(print).toContain('marker-end=');
    expect(generateCleanSvg(scene, [], options)).toBe(color);
    expect(color).not.toContain('vd-grayscale');
  });
});


describe('嵌入图片导出', () => {
  it('在图片上保留缩放、旋转及透明度，SVG 和灰度 SVG 都内嵌同一图像', () => {
    const src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
    const image = { ...rect, type: 'image' as const, x: 0, y: 0, width: 80, height: 40, rotation: 90,
      style: { ...style, opacity: 0.5 }, src };
    const doc = page(image);
    for (const colorMode of ['color', 'grayscale'] as const) {
      const svg = generateCleanSvg(doc, [], { ...options, colorMode });
      expect(svg).toContain(`preserveAspectRatio="none" href="${src}"`);
      expect(svg).toContain('opacity="0.5" transform="rotate(90 40 20)"');
      expect(viewBox(svg)).toEqual([20, -20, 40, 80]);
    }
    expect(generateCleanSvg(doc, [], { ...options, scope: 'selection' })).not.toContain('<image ');
  });
});
