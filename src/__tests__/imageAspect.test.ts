import { beforeEach, describe, expect, it } from 'vitest';
import { getElementCenter } from '../core/geometry/bounds';
import { resizeImageDimension, restoreImageAspect, setImageAspectLocked } from '../core/geometry/imageAspect';
import { computeResizedElement } from '../core/geometry/transform';
import { createDefaultDocument, createElement } from '../core/model/factory';
import type { ImageElement } from '../core/model/types';
import { useEditorStore } from '../store/useEditorStore';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jA1cAAAAASUVORK5CYII=';
const image = (options: Partial<ImageElement> = {}) => createElement('image', {
  src: png, x: 10, y: 20, width: 160, height: 90, ...options,
}) as ImageElement;
const state = useEditorStore.getState;
beforeEach(() => useEditorStore.setState(useEditorStore.getInitialState()));

describe('图片比例', () => {
  it('旧图片缺省锁定当前比例，数值宽高联动且保留锚点', () => {
    const original = image();
    expect(resizeImageDimension(original, 'width', 320)).toMatchObject({ x: 10, y: 20, width: 320, height: 180 });
    expect(resizeImageDimension(original, 'height', 45)).toMatchObject({ x: 10, y: 20, width: 80, height: 45 });
    expect(original).toMatchObject({ width: 160, height: 90 });
    expect(resizeImageDimension(original, 'width', 0)).toBe(original);
    expect(resizeImageDimension(original, 'height', Infinity)).toBe(original);
    expect(resizeImageDimension(original, 'width', 160)).toBe(original);
  });

  it('显式关闭比例后可独立修改尺寸，再锁定不会改变当前形状', () => {
    const original = image();
    const unlocked = setImageAspectLocked(original, false);
    const stretched = resizeImageDimension(unlocked, 'width', 320);
    expect(stretched).toMatchObject({ width: 320, height: 90, aspectLocked: false });
    expect(setImageAspectLocked(stretched, true)).toMatchObject({ width: 320, height: 90, aspectLocked: true });
    expect(setImageAspectLocked(original, true)).toBe(original);
  });

  it('恢复图片本身比例并保留中心、宽度、旋转，缺少原始大小时保持不变', () => {
    const stretched = image({ width: 320, height: 80, rotation: 25, originalWidth: 1920, originalHeight: 1080, aspectLocked: false });
    const restored = restoreImageAspect(stretched);
    expect(restored).toMatchObject({ width: 320, height: 180, rotation: 25, aspectLocked: true });
    expect(getElementCenter(restored)).toEqual(getElementCenter(stretched));
    const legacy = image();
    expect(restoreImageAspect(legacy)).toBe(legacy);
  });

  it('侧边和四角拖动旋转图片均保留比例，浮点尺寸无需取整', () => {
    const original = image({ rotation: 37 });
    for (const handle of ['e', 's', 'nw', 'se'] as const) {
      const resized = computeResizedElement(original, handle, { x: 43, y: 17 }, { keepAspect: original.aspectLocked !== false });
      expect(resized.width / resized.height).toBeCloseTo(16 / 9, 10);
    }
  });

  it('比例开关、数值联动和恢复各自一笔撤销，恢复同时保存旧图片元数据', () => {
    const original = image();
    state().loadDocument({ ...createDefaultDocument(), elements: [original] }, { silent: true });
    state().updateElements([original.id], el => el.type === 'image' ? setImageAspectLocked(el, false) : el);
    state().updateElements([original.id], el => el.type === 'image' ? resizeImageDimension(el, 'width', 320) : el);
    const stretched = state().document.elements[0];
    state().updateElements([original.id], el => el.type === 'image'
      ? restoreImageAspect({ ...el, originalWidth: 1920, originalHeight: 1080 }) : el);
    expect(state().history.past).toHaveLength(3);
    expect(state().document.elements[0]).toMatchObject({ width: 320, height: 180, originalWidth: 1920, aspectLocked: true });
    state().undo();
    expect(state().document.elements[0]).toEqual(stretched);
    state().undo();
    state().undo();
    expect(state().document.elements).toEqual([original]);
  });
});
