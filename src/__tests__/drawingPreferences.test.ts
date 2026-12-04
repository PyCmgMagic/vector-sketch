import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultDocument, createElement } from '../core/model/factory';
import type { CanvasElement, RectElement, TextElement } from '../core/model/types';
import { validateDocument } from '../core/model/validator';
import { applyDrawingPreset, captureDrawingPreset, parsePrefs, sanitizeDrawingPreset, type DrawingPreset, type DrawingTool } from '../core/styles/drawingPreferences';
import { DRAWING_PREFERENCES_KEY, loadDrawingPreferences, useDrawingPreferencesStore } from '../store/useDrawingPreferencesStore';
import { useEditorStore } from '../store/useEditorStore';

const label = { text: '支付网关', fontFamily: 'mono' as const, fontSize: 24, color: '#542A81', padding: 8, maxWidth: 280 };
const source = () => createElement('rect', { id: 'source', name: '敏感名称', x: 40, y: 60, width: 240, height: 80,
  rotation: 30, groupId: 'group-a', frameId: 'frame-a', label, cornerRadius: 12,
  style: { stroke: '#C2185B', fill: '#FCE4EC', strokeWidth: 3, strokeDash: 'dashed', opacity: 0.8, shadow: true },
}) as RectElement;

describe('工具绘制样式白名单', () => {
  it('捕获样式而非内容和关系，未知扩展不进入预设', () => {
    const element = { ...source(), extensionProbe: { secret: '仅属于作品' }, url: 'https://example.com/private' };
    const preset = captureDrawingPreset(element, 'rect');
    expect(preset).toEqual({ appearance: source().style, cornerRadius: 12,
      typography: { fontFamily: 'mono', fontSize: 24, color: '#542A81', padding: 8 } });
    for (const text of ['敏感名称', '支付网关', 'source', 'group-a', 'frame-a', '仅属于作品', 'example.com']) {
      expect(JSON.stringify(preset)).not.toContain(text);
    }
    element.style.fill = '#000000'; element.label!.fontSize = 99;
    expect(preset.appearance.fill).toBe('#FCE4EC');
    expect(preset.typography?.fontSize).toBe(24);
  });

  it('新节点继承空标签字体，几何、ID、分组和已有文字只取目标对象', () => {
    const preset = captureDrawingPreset(source(), 'rect');
    const base = createElement('rect', { id: 'new', x: 17.5, y: -2.25, width: 110, height: 72,
      rotation: 19, groupId: 'new-group', frameId: 'new-frame' });
    const next = applyDrawingPreset(base, preset);
    expect(next).toMatchObject({ id: 'new', x: 17.5, y: -2.25, width: 110, height: 72, rotation: 19,
      groupId: 'new-group', frameId: 'new-frame', label: { ...preset.typography, text: '' } });
    expect(base).not.toHaveProperty('label');
    const withText = createElement('rect', { id: 'labelled', x: 1, y: 2, label: { ...label, text: '目标文字' } });
    expect(applyDrawingPreset(withText, preset)).toHaveProperty('label.text', '目标文字');
  });

  it('空标签已有字体同样可捕获，转换到独立文本时不带内边距或旧文字', () => {
    const node = { ...source(), label: { ...label, text: '' } };
    const preset = captureDrawingPreset(node, 'text');
    const text = createElement('text', { id: 'text', x: 0, y: 0, text: '新文本' }) as TextElement;
    const next = applyDrawingPreset(text, preset) as TextElement;
    expect(preset.appearance).toEqual({ opacity: 0.8, shadow: true });
    expect(preset.typography).toEqual({ fontFamily: 'mono', fontSize: 24, color: '#542A81' });
    expect(next).toMatchObject({ text: '新文本', fontFamily: 'mono', fontSize: 24, color: '#542A81' });
    expect(next.style.stroke).toBe(text.style.stroke);
    expect(next.style.fill).toBe(text.style.fill);
  });

  it('文字保留字体粗细与对齐，源文字不成为新对象的内容', () => {
    const original = createElement('text', { x: 5, y: 6, text: '禁止复制', fontFamily: 'serif',
      fontSize: 30, color: 'rebeccapurple', fontWeight: 'bold', textAlign: 'right' });
    const next = applyDrawingPreset(createElement('text', { id: 'next', x: 0, y: 0 }), captureDrawingPreset(original, 'text'));
    expect(next).toMatchObject({ id: 'next', text: '文本', fontFamily: 'serif', fontSize: 30,
      color: 'rebeccapurple', fontWeight: 'bold', textAlign: 'right' });
  });

  it('只修改字号时沿用当前纸色的墨水与字体，连线仍有可读的空标签', () => {
    const preset: DrawingPreset = { appearance: {}, typography: { fontSize: 32 } };
    const darkText = createElement('text', { x: 20, y: 30, text: '深色纸张', color: '#FFFFFF',
      fontFamily: 'serif', fontWeight: 'bold', textAlign: 'right' });
    expect(applyDrawingPreset(darkText, preset)).toMatchObject({ text: '深色纸张', fontSize: 32,
      color: '#FFFFFF', fontFamily: 'serif', fontWeight: 'bold', textAlign: 'right' });
    const darkLine = createElement('arrow', { x: 0, y: 0, style: { stroke: '#FFFFFF', fill: 'none',
      strokeWidth: 2, strokeDash: 'solid', opacity: 1 } });
    const line = applyDrawingPreset(darkLine, { ...preset, appearance: { strokeWidth: 5 } });
    expect(line).toMatchObject({ style: { stroke: '#FFFFFF', strokeWidth: 5 },
      label: { text: '', color: '#FFFFFF', fontFamily: 'sans', fontSize: 32 } });
    expect(validateDocument({ ...createDefaultDocument(), elements: [applyDrawingPreset(darkText, preset), line] }).ok).toBe(true);
    expect(preset).toEqual({ appearance: {}, typography: { fontSize: 32 } });
  });

  it('局部字体预设保留空标签的内容、兼容字段和已有布局参数', () => {
    const emptyLabel = { ...label, text: '', customTextMeta: { direction: 'ltr' } };
    const base = createElement('arrow', { x: 10, y: 20, label: emptyLabel });
    const result = applyDrawingPreset(base, { appearance: {}, typography: { color: '#FFFFFF' } });
    expect(result).toHaveProperty('label', { ...emptyLabel, color: '#FFFFFF' });
    expect(base).toHaveProperty('label', emptyLabel);
    expect(applyDrawingPreset(base, { appearance: {}, typography: { fontSize: label.fontSize } })).toBe(base);
    expect(applyDrawingPreset(base, { appearance: {}, typography: {} })).toBe(base);
    const unlabeled = createElement('rect', { x: 0, y: 0 });
    expect(applyDrawingPreset(unlabeled, { appearance: { stroke: '#D946EF' }, typography: { fontSize: 28 } }))
      .toHaveProperty('label', { text: '', fontFamily: 'sans', fontSize: 28, color: '#D946EF' });
  });

  it('图形样式不会覆盖箭头类型默认的箭头头部或路由模式', () => {
    const preset = captureDrawingPreset(source(), 'arrow');
    const base = createElement('arrow', { id: 'new-arrow', x: 100, y: 100 });
    const next = applyDrawingPreset(base, preset);
    expect(preset.connector).toBeUndefined();
    expect(next).toMatchObject({ type: 'arrow', style: { fill: 'none', stroke: '#C2185B' },
      startHead: 'none', endHead: 'arrow', routeMode: 'straight', startBinding: null, endBinding: null });
  });

  it('连线可复用路由与箭头端点样式，绑定、端点、标签偏移不复制', () => {
    const arrow = createElement('arrow', { id: 'source-wire', x: 20, y: 30, label,
      startBinding: { elementId: 'bound-node', side: 'right' }, labelOffset: { x: 30, y: 40 },
      startHead: 'dot', endHead: 'arrow', routeMode: 'curved' });
    const preset = captureDrawingPreset(arrow, 'line');
    const next = applyDrawingPreset(createElement('line', { id: 'line', x: 0, y: 0 }), preset);
    expect(preset.connector).toEqual({ routeMode: 'curved', startHead: 'dot', endHead: 'arrow' });
    expect(next).toMatchObject({ id: 'line', startBinding: null, endBinding: null,
      startPoint: { x: 0, y: 0 }, endPoint: { x: 120, y: 0 }, label: { text: '', maxWidth: 280 } });
    expect(next).not.toHaveProperty('labelOffset');
    expect(JSON.stringify(preset)).not.toContain('bound-node');
  });

  it('画笔与所有连线强制无填充；圆角和连线参数不串到其他工具', () => {
    const preset = captureDrawingPreset(source(), 'freehand');
    expect(preset).toEqual({ appearance: { ...source().style, fill: 'none' } });
    for (const target of ['ellipse', 'diamond', 'cylinder', 'document', 'parallelogram'] as const) {
      expect(captureDrawingPreset(source(), target)).not.toHaveProperty('cornerRadius');
      expect(captureDrawingPreset(createElement('arrow', { x: 0, y: 0 }), target)).not.toHaveProperty('connector');
    }
    expect(captureDrawingPreset(source(), 'frame').cornerRadius).toBe(12);
  });

  it('预设始终经过运行时白名单，不改变图片且无变化时保留原引用', () => {
    const base = createElement('rect', { x: 0, y: 0 });
    expect(applyDrawingPreset(base)).toBe(base);
    expect(applyDrawingPreset(base, { appearance: {} })).toBe(base);
    expect(applyDrawingPreset(base, { appearance: { strokeWidth: -10 } })).toBe(base);
    const stored = { appearance: { fill: '#123456', unsafe: 'no' }, id: 'bad', label: { text: 'bad' },
      typography: { fontFamily: 'sans', fontSize: 16, color: '#000000', text: 'bad' }, cornerRadius: 4 };
    expect(sanitizeDrawingPreset('rect', stored)).toEqual({ appearance: { fill: '#123456' },
      typography: { fontFamily: 'sans', fontSize: 16, color: '#000000' }, cornerRadius: 4 });
    const image = { ...base, type: 'image', src: 'not-read' } as unknown as CanvasElement;
    expect(applyDrawingPreset(image, { appearance: { opacity: 0.4 } })).toBe(image);
  });

  it('新建结果仍满足既有文档校验，无需更改文档schema', () => {
    const elements = ['rect', 'ellipse', 'line', 'arrow', 'freehand', 'text', 'frame'].map(type => {
      const tool = type as DrawingTool;
      return applyDrawingPreset(createElement(tool, { x: 0, y: 0 }), captureDrawingPreset(source(), tool));
    });
    const result = validateDocument({ ...createDefaultDocument(), elements });
    expect(result.ok).toBe(true);
  });
});

describe('预设读取和坏数据隔离', () => {
  it('局部字体预设只持久化用户指定字段，旧完整预设继续兼容', () => {
    const parsed = parsePrefs(JSON.stringify({ version: 1, presets: {
      text: { appearance: {}, typography: { fontSize: 32, unknown: 'drop' } },
      arrow: { appearance: {}, typography: { color: ' #FFFFFF ', maxWidth: 320 } },
      rect: { appearance: {}, typography: { fontFamily: 'mono', fontSize: 24, color: '#542A81' } },
    } }));
    expect(parsed.presets.text).toEqual({ appearance: {}, typography: { fontSize: 32 } });
    expect(parsed.presets.arrow).toEqual({ appearance: { fill: 'none' }, typography: { color: '#FFFFFF', maxWidth: 320 } });
    expect(parsed.presets.rect?.typography).toEqual({ fontFamily: 'mono', fontSize: 24, color: '#542A81' });
    expect(sanitizeDrawingPreset('rect', { appearance: {}, typography: { textAlign: 'right', unknown: 1 } }))
      .toEqual({ appearance: {} });
    for (const typography of [{ fontSize: null }, { color: 42 }, { fontFamily: 'invalid' }, { fontWeight: 'invalid' }]) {
      expect(sanitizeDrawingPreset('text', { appearance: {}, typography })).toBeNull();
    }
  });

  it('只移除不合法工具的预设，保留其它合法工具与连续绘制设置', () => {
    const parsed = parsePrefs(JSON.stringify({ version: 1, continuousDrawing: false, presets: {
      rect: { appearance: { fill: 'rgba(12, 40, 70, .5)' } },
      ellipse: { appearance: { strokeWidth: 17 } }, arrow: { appearance: { stroke: '#789ABC' } },
      select: { appearance: { fill: '#000000' } }, unknown: { appearance: {} },
    } }));
    expect(parsed).toEqual({ continuousDrawing: false, presets: {
      rect: { appearance: { fill: 'rgba(12, 40, 70, .5)' } },
      arrow: { appearance: { stroke: '#789ABC', fill: 'none' } },
    } });
  });

  it.each([null, '{', 'null', '[]', '42', '{"version":2,"presets":{}}'])('损坏包 %s 使用原连续绘制行为', raw => {
    expect(parsePrefs(raw)).toEqual({ presets: {}, continuousDrawing: true });
  });

  it.each([
    { appearance: { opacity: 2 } }, { appearance: { fill: 'url(https://example.com/image.svg)' } },
    { appearance: { strokeDash: 'unknown' } }, { appearance: { shadow: 'true' } },
    { appearance: {}, typography: { fontFamily: 'comic', fontSize: 18, color: '#000000' } },
    { appearance: {}, typography: { fontFamily: 'sans', fontSize: 0, color: '#000000' } },
    { appearance: {}, cornerRadius: -1 },
  ])('拒绝非法预设 %j', value => expect(sanitizeDrawingPreset('rect', value)).toBeNull());

  it('合法颜色写法与透明度保留，不容许元素引用或连线数据混入', () => {
    for (const fill of ['none', 'transparent', '#1234', '#AABBCCDD', 'rgb(1 2 3 / 40%)', 'oklch(60% .2 100)']) {
      expect(sanitizeDrawingPreset('rect', { appearance: { fill } })?.appearance.fill).toBe(fill);
    }
    expect(sanitizeDrawingPreset('arrow', { appearance: {}, connector: { routeMode: 'orthogonal', startHead: 'none', endHead: 'invalid' } })).toBeNull();
    expect(sanitizeDrawingPreset('line', { appearance: {}, connector: { routeMode: 'straight', startHead: 'dot', endHead: 'none', startBinding: 'bad' } }))
      .toEqual({ appearance: { fill: 'none' }, connector: { routeMode: 'straight', startHead: 'dot', endHead: 'none' } });
  });
});

describe('独立绘图偏好Store', () => {
  let storage: Map<string, string>;
  beforeEach(() => {
    storage = new Map();
    vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); } });
    useDrawingPreferencesStore.setState({ presets: {}, continuousDrawing: true, error: null });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('各工具独立持久化，重置一种预设不影响其它工具或连续绘制选项', () => {
    const store = useDrawingPreferencesStore.getState;
    store().setPreset('rect', { appearance: { fill: '#AABBCC' } });
    store().setPreset('ellipse', { appearance: { fill: '#DDEEFF' } });
    store().setContinuousDrawing(false);
    expect(loadDrawingPreferences()).toEqual({ presets: { rect: { appearance: { fill: '#AABBCC' } },
      ellipse: { appearance: { fill: '#DDEEFF' } } }, continuousDrawing: false });
    store().resetPreset('rect');
    expect(loadDrawingPreferences()).toEqual({ presets: { ellipse: { appearance: { fill: '#DDEEFF' } } }, continuousDrawing: false });
    expect(JSON.parse(storage.get(DRAWING_PREFERENCES_KEY)!).version).toBe(1);
  });

  it('外部对象后续修改不影响已经应用的会话预设和持久化数据', () => {
    const preset = captureDrawingPreset(source(), 'rect');
    useDrawingPreferencesStore.getState().setPreset('rect', preset);
    preset.appearance.fill = '#000000'; preset.typography!.fontSize = 200;
    expect(useDrawingPreferencesStore.getState().presets.rect?.appearance.fill).toBe('#FCE4EC');
    expect(loadDrawingPreferences().presets.rect?.typography?.fontSize).toBe(24);
  });

  it('存储拒绝时保留当前会话设置并明确告知，下次成功写入可恢复', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('quota'); } });
    expect(useDrawingPreferencesStore.getState().setPreset('rect', { appearance: { fill: '#AABBCC' } })).toBe(true);
    expect(useDrawingPreferencesStore.getState().presets.rect?.appearance.fill).toBe('#AABBCC');
    expect(useDrawingPreferencesStore.getState().error).toMatch(/仅在本次会话生效/);
    expect(loadDrawingPreferences().presets).toEqual({});
    vi.stubGlobal('localStorage', { setItem: (key: string, value: string) => storage.set(key, value) });
    useDrawingPreferencesStore.getState().setContinuousDrawing(false);
    expect(useDrawingPreferencesStore.getState().error).toBeNull();
    expect(JSON.parse(storage.get(DRAWING_PREFERENCES_KEY)!).presets.rect.appearance.fill).toBe('#AABBCC');
  });

  it('存储不可访问及损坏内容安全回退，非法动作不触碰已有值', () => {
    const throwRead = () => { throw new Error('blocked'); };
    vi.stubGlobal('localStorage', { getItem: throwRead });
    expect(loadDrawingPreferences()).toEqual({ presets: {}, continuousDrawing: true });
    vi.stubGlobal('localStorage', undefined);
    expect(loadDrawingPreferences()).toEqual({ presets: {}, continuousDrawing: true });
    const before = useDrawingPreferencesStore.getState();
    expect(before.setPreset('select' as DrawingTool, { appearance: {} })).toBe(false);
    expect(before.setPreset('rect', { appearance: { fill: null } } as unknown as DrawingPreset)).toBe(false);
    expect(useDrawingPreferencesStore.getState().presets).toBe(before.presets);
  });

  it('设置、重置和连续模式切换均不改动作品及撤销历史', () => {
    const before = useEditorStore.getState();
    const actions = useDrawingPreferencesStore.getState();
    actions.setPreset('rect', captureDrawingPreset(source(), 'rect'));
    actions.setContinuousDrawing(false); actions.resetPreset('rect');
    const after = useEditorStore.getState();
    expect(after.document).toBe(before.document); expect(after.history).toBe(before.history);
    expect(after.selectedIds).toBe(before.selectedIds); expect(after.activeTool).toBe(before.activeTool);
  });
});
