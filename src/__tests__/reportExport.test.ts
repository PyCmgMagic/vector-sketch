import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultDocument, createElement } from '../core/model/factory';
import { generateCleanSvg } from '../core/io/exportSvg';
import { inspectExportReadability, MAX_EXPORT_EDGE, MAX_EXPORT_PIXELS, rasterOutputSize, svgOutputSize } from '../core/io/exportDimensions';
import { DEFAULT_EXPORT_SETTINGS, readExportSettings, saveExportSettings } from '../core/io/exportSettings';

const options = { scope: 'all', background: 'transparent', padding: 0 } as const;
const dimensions = (svg: string) => {
  const root = svg.slice(0, svg.indexOf('>'));
  return {
    width: Number(/\bwidth="([^"]+)"/.exec(root)?.[1]),
    height: Number(/\bheight="([^"]+)"/.exec(root)?.[1]),
    viewBox: /\bviewBox="([^"]+)"/.exec(root)?.[1],
  };
};
afterEach(() => vi.unstubAllGlobals());

describe('报告图尺寸与像素预算', () => {
  it('SVG 改变输出宽高但保留全部世界坐标、文字和 viewBox', () => {
    const rect = createElement('rect', { x: 20, y: 30, width: 200, height: 100,
      label: { text: '报告插图', fontFamily: 'sans', fontSize: 18, color: '#000000' } });
    const doc = { ...createDefaultDocument(), elements: [rect] };
    const original = generateCleanSvg(doc, [], options);
    const scaled = generateCleanSvg(doc, [], { ...options, targetWidth: 1200 });
    const before = dimensions(original), after = dimensions(scaled);
    expect(after.width).toBe(1200);
    expect(after.height / after.width).toBeCloseTo(before.height / before.width);
    expect(after.viewBox).toBe(before.viewBox);
    expect(scaled.slice(scaled.indexOf('>'))).toBe(original.slice(original.indexOf('>')));
    expect(doc.elements[0]).toBe(rect);
  });

  it.each([0, -1, 1200.5, Infinity, NaN, 8193])('拒绝无效目标宽度 %s', targetWidth => {
    expect(() => svgOutputSize({ width: 200, height: 100 }, targetWidth)).toThrow(/目标宽度/);
  });

  it('目标宽度明确失败而非暗中缩小；原始 PNG 使用相同比例限幅', () => {
    expect(() => svgOutputSize({ width: 10, height: 1000 }, 1200)).toThrow(/目标尺寸过大/);
    expect(() => svgOutputSize({ width: 100, height: 100 }, 8192)).toThrow(/总像素/);
    const capped = rasterOutputSize({ width: 8192, height: 8192 }, 3);
    expect(capped.limited).toBe(true);
    expect(capped.width * capped.height).toBeLessThanOrEqual(MAX_EXPORT_PIXELS);
    expect(Math.max(capped.width, capped.height)).toBeLessThanOrEqual(MAX_EXPORT_EDGE);
    expect(capped.width / capped.height).toBeCloseTo(1, 3);
    const panorama = rasterOutputSize({ width: 20000, height: 1000 }, 3);
    expect(panorama.width).toBe(MAX_EXPORT_EDGE);
    expect(panorama.width / panorama.height).toBeCloseTo(20, 1);
  });

  it('目标尺寸应用后 1× 位图与 SVG 对齐；原始尺寸保留 1/2/3 倍', () => {
    const natural = { width: 200, height: 100 };
    expect(rasterOutputSize(svgOutputSize(natural, 1200), 1)).toEqual({ width: 1200, height: 600, limited: false });
    for (const scale of [1, 2, 3] as const) {
      expect(rasterOutputSize(natural, scale)).toEqual({ width: 200 * scale, height: 100 * scale, limited: false });
    }
    expect(rasterOutputSize({ width: 0.2, height: 0.1 }, 1)).toMatchObject({ width: 1, height: 1 });
    for (const size of [{ width: 0, height: 1 }, { width: Infinity, height: 1 }, { width: 1, height: NaN }]) {
      expect(() => rasterOutputSize(size, 1)).toThrow();
    }
  });

  it('极大有限尺寸先归一化，目标高度和位图预算不发生中间溢出', () => {
    expect(svgOutputSize({ width: 1e308, height: 1e308 }, 1200)).toEqual({ width: 1200, height: 1200 });
    const raster = rasterOutputSize({ width: 1e308, height: 1e308 }, 3);
    expect(raster.width).toBeGreaterThan(5000);
    expect(raster.height).toBeGreaterThan(5000);
    expect(raster.width * raster.height).toBeLessThanOrEqual(MAX_EXPORT_PIXELS);
    expect(raster.limited).toBe(true);
    expect(svgOutputSize({ width: 1000, height: Number.MIN_VALUE }, 8192).height).toBeGreaterThan(0);
    expect(() => svgOutputSize({ width: 1e308, height: Number.MIN_VALUE }, 1)).toThrow(/目标高度过小/);
  });

  it('极宽图形的正目标高度不会被 SVG 六位格式化截成零', () => {
    const rect = createElement('rect', { x: 0, y: 0, width: 1e9, height: 1,
      style: { stroke: 'none', fill: '#000000', strokeWidth: 1, strokeDash: 'solid', opacity: 1 } });
    const doc = { ...createDefaultDocument(), elements: [rect] };
    const svg = generateCleanSvg(doc, [], { ...options, targetWidth: 1 });
    const output = dimensions(svg);
    expect(output.width).toBe(1);
    expect(output.height).toBe(1e-9);
    expect(output.viewBox).toBe('0 0 1000000000 1');
    expect(rasterOutputSize(output, 1)).toMatchObject({ width: 1, height: 1 });
  });

  it('根据最终缩放检查实际可见的小字与细线，图片不被当成描边', () => {
    const text = createElement('text', { x: 0, y: 0, name: '说明', text: '说明', fontSize: 16 });
    const rect = createElement('rect', { x: 30, y: 0, name: '步骤', label: { text: '处理', fontSize: 12, fontFamily: 'sans', color: '#000000' } });
    const hidden = { ...text, id: 'hidden', name: '隐藏', visible: false };
    const transparent = { ...rect, id: 'transparent', style: { ...rect.style, opacity: 0 } };
    expect(inspectExportReadability([text, rect, hidden, transparent], 0.4)).toEqual({
      smallText: ['说明', '步骤'], thinStroke: ['步骤'],
    });
    expect(inspectExportReadability([text, rect], 1)).toEqual({ smallText: [], thinStroke: [] });
  });
});

describe('Frame 选区导出', () => {
  it('包含成员及绑定连线，隐藏成员和无关对象不输出；单选成员不包含边框', () => {
    const frame = createElement('frame', { id: 'frame', name: '服务容器', x: 0, y: 0, width: 400, height: 240 });
    const member = createElement('rect', { id: 'member', name: '成员', x: 40, y: 50, frameId: 'frame',
      label: { text: '容器成员', fontSize: 18, fontFamily: 'sans', color: '#000000' } });
    const outside = createElement('rect', { id: 'outside', name: '外部对象', x: 500, y: 0,
      label: { text: '外部对象', fontSize: 18, fontFamily: 'sans', color: '#000000' } });
    const hidden = createElement('rect', { id: 'hidden', x: 40, y: 50, frameId: 'frame', visible: false,
      label: { text: '隐藏成员', fontSize: 18, fontFamily: 'sans', color: '#000000' } });
    const edge = createElement('arrow', { id: 'edge', x: 160, y: 90, width: 100, height: 0, frameId: 'frame',
      startBinding: { elementId: 'member', side: 'right' }, endPoint: { x: 260, y: 90 } });
    const doc = { ...createDefaultDocument(), elements: [frame, member, outside, hidden, edge] };
    const svg = generateCleanSvg(doc, ['frame'], { ...options, scope: 'selection', targetWidth: 800 });
    expect(svg).toContain('服务容器'); expect(svg).toContain('容器成员'); expect(svg).toContain('marker-end');
    expect(svg).not.toContain('外部对象'); expect(svg).not.toContain('隐藏成员');
    expect(dimensions(svg).width).toBe(800);
    const memberOnly = generateCleanSvg(doc, ['member'], { ...options, scope: 'selection' });
    expect(memberOnly).not.toContain('服务容器'); expect(memberOnly).not.toContain('marker-end');
  });
});

describe('安全的导出偏好', () => {
  it('只存输出选项，恢复宽度，忽略文件名和选区', () => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', { setItem: (key: string, value: string) => values.set(key, value), getItem: (key: string) => values.get(key) ?? null });
    const settings = { format: 'png', background: 'white', scale: 3, padding: 16, targetWidth: 1200,
      filename: '不应保存', scope: 'selection' } as const;
    expect(saveExportSettings(settings)).toBe(true);
    expect(readExportSettings()).toEqual({ format: 'png', background: 'white', scale: 3, padding: 16, targetWidth: 1200 });
    expect([...values.values()][0]).not.toMatch(/filename|scope|不应保存/);
  });

  it('损坏、错误版本及不可用的存储均回退默认设置', () => {
    for (const raw of ['{', 'null', '{"version":2}', '{"version":1,"format":"exe","background":"invalid","scale":500,"padding":-1,"targetWidth":99999}']) {
      vi.stubGlobal('localStorage', { getItem: () => raw });
      expect(readExportSettings()).toEqual(DEFAULT_EXPORT_SETTINGS);
    }
    vi.stubGlobal('localStorage', { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } });
    expect(readExportSettings()).toEqual(DEFAULT_EXPORT_SETTINGS);
    expect(saveExportSettings(DEFAULT_EXPORT_SETTINGS)).toBe(false);
    vi.stubGlobal('localStorage', undefined);
    expect(saveExportSettings(DEFAULT_EXPORT_SETTINGS)).toBe(false);
  });
});
