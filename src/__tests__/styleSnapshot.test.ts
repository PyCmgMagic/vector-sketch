import { describe, expect, it } from 'vitest';
import { createElement } from '../core/model/factory';
import type { CanvasElement, ConnectorElement, RectElement, TextElement } from '../core/model/types';
import { applyStyle, captureStyle } from '../core/styles/styleSnapshot';

const label = (text: string) => ({ text, fontFamily: 'sans' as const, fontSize: 16, color: '#111111' });
const source = (): RectElement => createElement('rect', {
  id: 'source', name: '参考模块', x: 10, y: 20, width: 100, height: 80, cornerRadius: 18,
  style: { stroke: '#008844', fill: '#DDFEEE', strokeWidth: 5, strokeDash: 'dashed', opacity: 0.7, shadow: true },
  label: { ...label('参考内容'), fontFamily: 'mono', fontSize: 24, color: '#004422', padding: 30, maxWidth: 250 },
}) as RectElement;

describe('样式白名单快照', () => {
  it('捕获值独立于源对象，排除内容、几何与关系字段', () => {
    const original = source();
    const snapshot = captureStyle(original);
    original.style.stroke = '#FF0000';
    original.label!.fontSize = 50;
    expect(snapshot.appearance.stroke).toBe('#008844');
    expect(snapshot.typography?.fontSize).toBe(24);
    expect(Object.keys(snapshot).sort()).toEqual(['appearance', 'cornerRadius', 'sourceName', 'sourceType', 'typography']);
    expect(snapshot.typography).toEqual({ fontFamily: 'mono', fontSize: 24, color: '#004422' });
  });

  it('应用到连线只改视觉属性，保留端点绑定、标签正文和布局约束', () => {
    const target = createElement('arrow', {
      id: 'edge', name: '请求', x: 150, y: 100, width: 200, height: 50, frameId: 'module', groupId: 'group',
      startBinding: { elementId: 'a', side: 'right' }, endBinding: { elementId: 'b', side: 'left' },
      routeMode: 'orthogonal', label: { ...label('目标内容'), padding: 8, maxWidth: 90 }, labelOffset: { x: 15, y: -20 },
    }) as ConnectorElement;
    const before = structuredClone(target);
    const result = applyStyle(target, captureStyle(source())) as ConnectorElement;
    expect(result).toEqual({ ...target, style: source().style,
      label: { ...target.label, fontFamily: 'mono', fontSize: 24, color: '#004422' } });
    expect(result.startBinding).toBe(target.startBinding);
    expect(result.endPoint).toBe(target.endPoint);
    expect(result.labelOffset).toBe(target.labelOffset);
    expect(result.label?.text).toBe('目标内容');
    expect(result.label?.padding).toBe(8);
    expect(result.label?.maxWidth).toBe(90);
    expect(target).toEqual(before);
  });

  it('图形与文本之间仅传递兼容字体，粗细与对齐只在文本之间传递', () => {
    const text = createElement('text', { x: 0, y: 0, text: '保留文字', fontWeight: 'bold', textAlign: 'right' }) as TextElement;
    const fromShape = applyStyle(text, captureStyle(source())) as TextElement;
    expect(fromShape).toMatchObject({ text: '保留文字', fontFamily: 'mono', fontSize: 24, color: '#004422', fontWeight: 'bold', textAlign: 'right' });
    expect(fromShape.style.stroke).toBe(text.style.stroke);
    expect(fromShape.style.fill).toBe(text.style.fill);
    const reference = createElement('text', { x: 40, y: 40, text: '参考', fontWeight: 'normal', textAlign: 'center' });
    expect(applyStyle(fromShape, captureStyle(reference))).toMatchObject({ text: '保留文字', fontWeight: 'normal', textAlign: 'center' });
    const shape = source();
    const fromText = applyStyle(shape, captureStyle(reference));
    expect(fromText.style.stroke).toBe(shape.style.stroke);
    expect(fromText.style.fill).toBe(shape.style.fill);
    expect(fromText).not.toHaveProperty('fontWeight');
  });

  it('没有标签或空标签不制造字体数据，圆角仅在矩形与Frame之间传递', () => {
    const snapshot = captureStyle(source());
    const rect = createElement('rect', { x: 0, y: 0 });
    const empty = createElement('ellipse', { x: 0, y: 0, label: { ...label('  '), maxWidth: 90 } });
    const result = applyStyle(rect, snapshot);
    expect(result).not.toHaveProperty('label');
    expect(result).toHaveProperty('cornerRadius', 18);
    const emptyResult = applyStyle(empty, snapshot);
    expect('label' in emptyResult && emptyResult.label).toBe('label' in empty && empty.label);
    expect(emptyResult).not.toHaveProperty('cornerRadius');
    expect(applyStyle(createElement('frame', { x: 0, y: 0 }), snapshot)).toHaveProperty('cornerRadius', 18);
  });

  it('图片只收发透明度和阴影，保留图片数据、比例、尺寸和图形的画笔设置', () => {
    const picture: CanvasElement = {
      ...createElement('rect', { x: 30, y: 50, width: 320, height: 180 }), type: 'image',
      src: 'data:image/png;base64,AA==', originalWidth: 640, originalHeight: 360, aspectLocked: true,
    };
    const result = applyStyle(picture, captureStyle(source()));
    expect(result).toEqual({ ...picture, style: { ...picture.style, opacity: 0.7, shadow: true } });
    expect(captureStyle(result).appearance).toEqual({ opacity: 0.7, shadow: true });
    const plain = createElement('rect', { x: 0, y: 0 });
    const fromPicture = applyStyle(plain, captureStyle(result));
    expect(fromPicture).toEqual({ ...plain, style: { ...plain.style, opacity: 0.7, shadow: true } });
  });

  it('重复应用与默认阴影无变化保持原引用，不生成多余编辑', () => {
    const initial = source();
    expect(applyStyle(initial, captureStyle(initial))).toBe(initial);
    const plain = createElement('ellipse', { x: 100, y: 100 });
    expect(applyStyle(plain, captureStyle(plain))).toBe(plain);
    const changed = applyStyle(plain, captureStyle(initial));
    expect(applyStyle(changed, captureStyle(initial))).toBe(changed);
    const withoutShadow = captureStyle(createElement('ellipse', { x: 0, y: 0 }));
    expect(applyStyle(changed, withoutShadow).style.shadow).toBe(false);
  });
});
