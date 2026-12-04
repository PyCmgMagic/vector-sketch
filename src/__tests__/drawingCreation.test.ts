import { describe, expect, it } from 'vitest';
import { createDrawingElement } from '../components/Canvas/createDrawingElement';
import { getCanvasCreationInk } from '../components/Canvas/canvasOverlayColors';

describe('预览与绘制共用纸色默认值', () => {
  const bounds = { id: 'sample', x: 10, y: 20, width: 120, height: 80 };
  it('空缺的颜色随纸张调整，字号和线宽预设不会固定墨水色', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (const [background, color] of [['#111111', '#FFFFFF'], ['#FFFFFF', '#0F172A']]) {
        const text = createDrawingElement('text', bounds, { background, theme }, { appearance: {}, typography: { fontSize: 24 } });
        expect(text).toMatchObject({ type: 'text', color, fontSize: 24, id: 'sample', x: 10, y: 20 });
        for (const tool of ['arrow', 'line', 'freehand'] as const) {
          const line = createDrawingElement(tool, bounds, { background, theme }, { appearance: { strokeWidth: 5 } });
          expect(line.style).toMatchObject({ stroke: background === '#111111' ? '#FFFFFF' : '#1E3A8A', strokeWidth: 5, fill: 'none' });
        }
      }
    }
  });
  it('显式选择的颜色优先于默认对比色，形状原始配色不随主题变动', () => {
    const canvas = { background: '#111111', theme: 'dark' as const };
    const text = createDrawingElement('text', bounds, canvas, { appearance: {}, typography: { color: '#E11D48' } });
    expect(text).toMatchObject({ color: '#E11D48' });
    const arrow = createDrawingElement('arrow', bounds, canvas, { appearance: { stroke: '#E11D48' } });
    expect(arrow).toMatchObject({ style: { stroke: '#E11D48' }, endHead: 'arrow' });
    const rect = createDrawingElement('rect', bounds, canvas);
    expect(rect.style).toMatchObject({ stroke: '#1E3A8A', fill: '#DBEAFE' });
  });
  it('透明纸使用工作台底色，常见CSS与中灰色正确解析', () => {
    expect(getCanvasCreationInk('transparent', 'dark')).toBe('#FFFFFF');
    expect(getCanvasCreationInk('transparent', 'light')).toBeUndefined();
    expect(getCanvasCreationInk('rgb(17, 17, 17)', 'light')).toBe('#FFFFFF');
    expect(getCanvasCreationInk('#808080', 'light')).toBe('#000000');
    expect(getCanvasCreationInk('black', 'light')).toBe('#FFFFFF');
  });
});
