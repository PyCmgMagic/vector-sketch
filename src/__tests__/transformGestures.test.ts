import { describe, expect, it } from 'vitest';
import { getElementCenter, getUnionBounds, rotatePoint } from '../core/geometry/bounds';
import { createRotationGesture, updateRotationGesture } from '../core/geometry/rotationGesture';
import { resizeSelection, transformSelection, type SelectionCorner } from '../core/geometry/selectionTransform';
import { computeResizedElement } from '../core/geometry/transform';
import type { Bounds, Point, RectElement, ResizeHandle } from '../core/model/types';

const directions: [ResizeHandle, number, number][] = [
  ['nw', -1, -1], ['n', 0, -1], ['ne', 1, -1], ['e', 1, 0],
  ['se', 1, 1], ['s', 0, 1], ['sw', -1, 1], ['w', -1, 0],
];
const corners: SelectionCorner[] = ['nw', 'ne', 'se', 'sw'];
const zero = { x: 0, y: 0 };

function nearPoint(actual: Point, expected: Point) {
  expect(actual.x).toBeCloseTo(expected.x, 9);
  expect(actual.y).toBeCloseTo(expected.y, 9);
}

function handlePoint(bounds: Bounds, hx: number, hy: number, rotation: number) {
  const center = getElementCenter(bounds);
  return rotatePoint({ x: center.x + hx * bounds.width / 2, y: center.y + hy * bounds.height / 2 }, center, rotation);
}

describe.each([0, 30, 90, 135, 277])('中心缩放，原始旋转 %s°', rotation => {
  const origin = { x: -35, y: 28, width: 120, height: 72, rotation };

  it.each(directions)('%s 手柄沿局部轴改变两侧尺寸，中心与旋转不漂移', (handle, hx, hy) => {
    const delta = rotatePoint({ x: hx ? hx * 17 : 9, y: hy ? hy * 13 : -11 }, zero, rotation);
    const result = computeResizedElement(origin, handle, delta, { fromCenter: true });
    nearPoint(getElementCenter(result), getElementCenter(origin));
    expect(result.width).toBeCloseTo(origin.width + Math.abs(hx) * 34, 9);
    expect(result.height).toBeCloseTo(origin.height + Math.abs(hy) * 26, 9);
    const beforeHandle = handlePoint(origin, hx, hy, rotation);
    const visibleMovement = rotatePoint({ x: hx * 17, y: hy * 13 }, zero, rotation);
    nearPoint(handlePoint(result, hx, hy, rotation), {
      x: beforeHandle.x + visibleMovement.x, y: beforeHandle.y + visibleMovement.y,
    });
  });

  it.each(directions)('%s 中心等比缩放跟随手柄，越过中心时仍保留最小比例', (handle, hx, hy) => {
    const quarterHandle = { x: hx * origin.width / 8, y: hy * origin.height / 8 };
    const grown = computeResizedElement(origin, handle, rotatePoint(quarterHandle, zero, rotation),
      { fromCenter: true, keepAspect: true });
    expect(grown.width).toBeCloseTo(150, 9);
    expect(grown.height).toBeCloseTo(90, 9);
    nearPoint(getElementCenter(grown), getElementCenter(origin));

    const minimum = computeResizedElement(origin, handle, rotatePoint({ x: -hx * 1000, y: -hy * 1000 }, zero, rotation),
      { fromCenter: true, keepAspect: true, minSize: 18 });
    expect(minimum.width).toBeCloseTo(30, 9);
    expect(minimum.height).toBeCloseTo(18, 9);
    nearPoint(getElementCenter(minimum), getElementCenter(origin));
  });
});

describe('固定边缩放兼容性', () => {
  it.each(directions)('%s 未启用中心模式仍固定旋转后的对侧锚点', (handle, hx, hy) => {
    const origin = { x: 12, y: -17, width: 90, height: 50, rotation: 53 };
    const delta = rotatePoint({ x: hx * 20, y: hy * 10 }, zero, origin.rotation);
    const result = computeResizedElement(origin, handle, delta);
    expect(result).toEqual(computeResizedElement(origin, handle, delta, { fromCenter: false }));
    expect(result.width).toBeCloseTo(90 + Math.abs(hx) * 20, 9);
    expect(result.height).toBeCloseTo(50 + Math.abs(hy) * 10, 9);
    nearPoint(handlePoint(result, -hx, -hy, origin.rotation), handlePoint(origin, -hx, -hy, origin.rotation));
  });

  it('中心缩放的最小值只约束正在改变的轴', () => {
    const origin = { x: 10, y: 20, width: 100, height: 60, rotation: 0 };
    const result = computeResizedElement(origin, 'e', { x: -1000, y: 400 }, { fromCenter: true, minSize: 8 });
    expect(result).toEqual({ x: 56, y: 20, width: 8, height: 60 });
    nearPoint(getElementCenter(result), getElementCenter(origin));
  });
});

describe('多选中心等比缩放', () => {
  const shape: RectElement = {
    id: 'a', type: 'rect', name: '节点', x: -10, y: 15, width: 80, height: 40, rotation: 30,
    groupId: null, visible: true, locked: false, cornerRadius: 6,
    style: { stroke: '#202020', fill: 'none', strokeWidth: 2, strokeDash: 'solid', opacity: 1 },
  };
  const elements: RectElement[] = [shape, { ...shape, id: 'b', x: 140, y: 90, width: 60, height: 70, rotation: 75 }];
  const bounds = getUnionBounds(elements)!;
  const center = getElementCenter(bounds);

  it.each(corners)('%s 围绕整体中心均匀缩放已经旋转的成员', handle => {
    const delta = {
      x: bounds.width * (handle.includes('w') ? -1 : 1) * 0.2,
      y: bounds.height * (handle.includes('n') ? -1 : 1) * 0.2,
    };
    const resized = resizeSelection(bounds, handle, delta, { fromCenter: true });
    expect(resized.transform.scale).toBeCloseTo(1.4, 9);
    nearPoint(resized.transform.pivot, center);
    nearPoint(getElementCenter(resized.bounds), center);
    expect(resized.bounds.width / resized.bounds.height).toBeCloseTo(bounds.width / bounds.height, 9);

    const moved = transformSelection(elements, ['a', 'b'], resized.transform);
    nearPoint(getElementCenter(getUnionBounds(moved)!), center);
    moved.forEach((element, index) => {
      const before = elements[index];
      const originalCenter = getElementCenter(before);
      nearPoint(getElementCenter(element), {
        x: center.x + (originalCenter.x - center.x) * 1.4,
        y: center.y + (originalCenter.y - center.y) * 1.4,
      });
      expect(element.width).toBeCloseTo(before.width * 1.4, 9);
      expect(element.height).toBeCloseTo(before.height * 1.4, 9);
      expect(element.rotation).toBe(before.rotation);
    });
  });

  it.each(corners)('%s 普通多选缩放继续固定对角而非中心', handle => {
    const expectedPivot = {
      x: bounds.x + (handle.includes('w') ? bounds.width : 0),
      y: bounds.y + (handle.includes('n') ? bounds.height : 0),
    };
    const resized = resizeSelection(bounds, handle, { x: 10, y: 10 });
    nearPoint(resized.transform.pivot, expectedPivot);
    nearPoint({
      x: resized.bounds.x + (handle.includes('w') ? resized.bounds.width : 0),
      y: resized.bounds.y + (handle.includes('n') ? resized.bounds.height : 0),
    }, expectedPivot);
  });

  it('中心模式在越过中心时保持最小尺寸，零尺寸输入不会产生非有限值', () => {
    const result = resizeSelection({ x: 10, y: 20, width: 100, height: 50 }, 'se', { x: -1000, y: -1000 }, { fromCenter: true });
    expect(result.bounds).toEqual({ x: 54, y: 42, width: 12, height: 6 });
    expect(resizeSelection({ x: 10, y: 20, width: 0, height: 0 }, 'nw', { x: 20, y: 30 }, { fromCenter: true }))
      .toEqual({ transform: { pivot: { x: 10, y: 20 }, scale: 1 }, bounds: { x: 10, y: 20, width: 0, height: 0 } });
  });
});

describe('连续旋转手势', () => {
  const center = { x: 30, y: -20 };
  function pointer(angle: number, radius = 100): Point {
    const radians = angle * Math.PI / 180;
    return { x: center.x + Math.sin(radians) * radius, y: center.y - Math.cos(radians) * radius };
  }

  it('以初始指针与对象原角为基准，避免拾取旋转手柄时跳角', () => {
    const gesture = createRotationGesture(center, pointer(17), 73);
    expect(gesture.angle).toBe(73);
    expect(gesture.delta).toBe(0);
    const moved = updateRotationGesture(gesture, pointer(42));
    expect(moved.angle).toBeCloseTo(98, 9);
    expect(moved.delta).toBeCloseTo(25, 9);
    expect(gesture.rawDelta).toBe(0);
  });

  it.each([
    { start: 350, samples: [355, 2, 8], expected: 18 },
    { start: 8, samples: [2, 355, 350], expected: -18 },
  ])('跨零边界累计有符号位移 $expected°，不跳转整圈', ({ start, samples, expected }) => {
    let gesture = createRotationGesture(center, pointer(start), 343);
    for (const angle of samples) gesture = updateRotationGesture(gesture, pointer(angle));
    expect(gesture.rawDelta).toBeCloseTo(expected, 9);
    expect(gesture.angle).toBeCloseTo(343 + expected, 9);
  });

  it('允许连续转过两圈，并保留用于整体旋转的未归一化位移', () => {
    let gesture = createRotationGesture(center, pointer(0), 37);
    for (const angle of [90, 180, 270, 0, 90, 180, 270, 0]) gesture = updateRotationGesture(gesture, pointer(angle));
    expect(gesture.rawDelta).toBeCloseTo(720, 9);
    expect(gesture.delta).toBeCloseTo(720, 9);
    expect(gesture.angle).toBeCloseTo(757, 9);
  });

  it.each([0.1, 0.5, 1, 2, 5])('缩放 %s 下使用 4 屏幕像素死区，不累计中心抖动', zoom => {
    let gesture = createRotationGesture(center, pointer(0), 12, zoom);
    gesture = updateRotationGesture(gesture, pointer(45), { zoom });
    for (const angle of [90, 180, 270, 350]) {
      const frozen = updateRotationGesture(gesture, pointer(angle, 3.9 / zoom), { zoom });
      expect(frozen).toBe(gesture);
    }
    gesture = updateRotationGesture(gesture, pointer(60, 10 / zoom), { zoom });
    expect(gesture.angle).toBeCloseTo(72, 9);
    expect(gesture.rawDelta).toBeCloseTo(60, 9);
  });

  it('初始指针在死区时用第一个有效样本建立方向，保留原角', () => {
    const initial = createRotationGesture(center, center, 17);
    expect(initial.lastPointerAngle).toBeNull();
    const first = updateRotationGesture(initial, pointer(100));
    expect(first.angle).toBe(17);
    const second = updateRotationGesture(first, pointer(110));
    expect(second.angle).toBeCloseTo(27, 9);
  });

  it('恰好 4 屏幕像素仍在死区，非法指针样本也不会污染角度', () => {
    const initial = createRotationGesture(center, pointer(90), 25, 2);
    expect(updateRotationGesture(initial, pointer(0, 2), { zoom: 2 })).toBe(initial);
    expect(updateRotationGesture(initial, { x: Infinity, y: 0 })).toBe(initial);
    expect(updateRotationGesture(initial, { x: 0, y: NaN })).toBe(initial);
  });

  it('Shift 对最终角按 15° 吸附，反复切换及继续拖动不积累舍入误差', () => {
    let gesture = createRotationGesture(center, pointer(40), 13);
    gesture = updateRotationGesture(gesture, pointer(50), { snap: true });
    expect(gesture.angle).toBe(30);
    expect(gesture.rawDelta).toBeCloseTo(10, 9);
    for (let i = 0; i < 20; i++) {
      gesture = updateRotationGesture(gesture, pointer(50), { snap: false });
      expect(gesture.angle).toBeCloseTo(23, 9);
      gesture = updateRotationGesture(gesture, pointer(50), { snap: true });
      expect(gesture.angle).toBe(30);
    }
    gesture = updateRotationGesture(gesture, pointer(75), { snap: true });
    expect(gesture.angle).toBe(45);
    gesture = updateRotationGesture(gesture, pointer(76));
    expect(gesture.angle).toBeCloseTo(49, 9);
    expect(gesture.rawDelta).toBeCloseTo(36, 9);
  });

  it('死区内可解除吸附，但保持上一个有效指针与原始位移', () => {
    const initial = createRotationGesture(center, pointer(40), 13);
    const snapped = updateRotationGesture(initial, pointer(50), { snap: true });
    const released = updateRotationGesture(snapped, center, { snap: false });
    expect(released.angle).toBeCloseTo(23, 9);
    expect(released.rawDelta).toBe(snapped.rawDelta);
    expect(released.lastPointerAngle).toBe(snapped.lastPointerAngle);
  });
});
