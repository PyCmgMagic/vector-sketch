import { describe, expect, it } from 'vitest';
import { screenToWorld, worldToScreen } from '../core/geometry/bounds';
import { createPinchAnchor, normalizedWheelDelta, viewportAfterPinch, viewportAfterWheel, type WheelInput } from '../core/geometry/viewportNavigation';

const wheel: WheelInput = { deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, shiftKey: false };
const viewport = { zoom: 1.25, panX: -80, panY: 37 };
const focus = { x: 315, y: 204 };
function expectPoint(actual: { x: number; y: number }, expected: { x: number; y: number }) {
  expect(actual.x).toBeCloseTo(expected.x, 9); expect(actual.y).toBeCloseTo(expected.y, 9);
}

describe('wheel navigation', () => {
  it.each([0.1, 1, 5])('pans in screen pixels at zoom %s', zoom => {
    const next = viewportAfterWheel({ ...viewport, zoom }, { ...wheel, deltaX: 24, deltaY: -50 }, focus, 800);
    expect(next).toEqual({ zoom, panX: -104, panY: 87 });
  });

  it('normalizes line and page units without treating horizontal wheel as zoom', () => {
    expect(normalizedWheelDelta({ ...wheel, deltaX: 2, deltaY: -3, deltaMode: 1 }, 800)).toEqual({ x: 32, y: -48 });
    expect(normalizedWheelDelta({ ...wheel, deltaX: 0.5, deltaY: 1, deltaMode: 2 }, 800)).toEqual({ x: 400, y: 800 });
    expect(viewportAfterWheel(viewport, { ...wheel, deltaX: 20 }, focus, 800).zoom).toBe(viewport.zoom);
  });

  it('maps Shift vertical or horizontal-only wheel to horizontal pan', () => {
    for (const input of [{ deltaX: 0, deltaY: 30 }, { deltaX: 30, deltaY: 0 }]) {
      expect(viewportAfterWheel(viewport, { ...wheel, ...input, shiftKey: true }, focus, 800))
        .toEqual({ ...viewport, panX: viewport.panX - 30 });
    }
  });

  it.each(['ctrlKey', 'metaKey'] as const)('%s zoom preserves the world point under the cursor', modifier => {
    const world = screenToWorld(focus, viewport);
    const next = viewportAfterWheel(viewport, { ...wheel, [modifier]: true, deltaY: -120 }, focus, 800);
    expect(next.zoom).toBeGreaterThan(viewport.zoom);
    expectPoint(worldToScreen(world, next), focus);
  });

  it('keeps zoom bounded without repeated pan drift at the limit', () => {
    for (const [zoom, deltaY] of [[5, -100000], [0.1, 100000]]) {
      const atLimit = { ...viewport, zoom };
      expect(viewportAfterWheel(atLimit, { ...wheel, ctrlKey: true, deltaY }, focus, 800)).toBe(atLimit);
    }
  });

  it('ignores empty/non-finite input and horizontal-only modified wheel', () => {
    for (const input of [wheel, { ...wheel, deltaY: NaN }, { ...wheel, deltaX: Infinity }, { ...wheel, ctrlKey: true, deltaX: 30 }]) {
      expect(viewportAfterWheel(viewport, input, focus, 800)).toBe(viewport);
    }
  });
});

describe('two-finger navigation', () => {
  const start = [{ x: 100, y: 200 }, { x: 300, y: 200 }] as const;
  it('keeps the same world anchor under a moving midpoint while scaling', () => {
    const anchor = createPinchAnchor(viewport, ...start)!;
    const next = viewportAfterPinch(anchor, { x: 80, y: 240 }, { x: 380, y: 240 });
    expect(next.zoom).toBeCloseTo(viewport.zoom * 1.5, 10);
    expectPoint(worldToScreen(anchor.world, next), { x: 230, y: 240 });
  });

  it('pans one-to-one without zoom when both fingers move equally', () => {
    const anchor = createPinchAnchor(viewport, ...start)!;
    const next = viewportAfterPinch(anchor, { x: 135, y: 170 }, { x: 335, y: 170 });
    expect(next).toEqual({ zoom: viewport.zoom, panX: viewport.panX + 35, panY: viewport.panY - 30 });
  });

  it('clamps pinch scale while continuing to track the midpoint', () => {
    const anchor = createPinchAnchor(viewport, ...start)!;
    const next = viewportAfterPinch(anchor, { x: -900, y: 250 }, { x: 1300, y: 250 });
    expect(next.zoom).toBe(5);
    expectPoint(worldToScreen(anchor.world, next), { x: 200, y: 250 });
    const collapsed = viewportAfterPinch(anchor, { x: 200, y: 250 }, { x: 200, y: 250 });
    expect(collapsed.zoom).toBe(0.1);
    expectPoint(worldToScreen(anchor.world, collapsed), { x: 200, y: 250 });
  });

  it('avoids a singular initial distance and never mutates the baseline', () => {
    expect(createPinchAnchor(viewport, start[0], start[0])).toBeNull();
    expect(createPinchAnchor(viewport, start[0], { x: NaN, y: 0 })).toBeNull();
    const anchor = createPinchAnchor(viewport, ...start)!;
    const saved = structuredClone(anchor);
    viewportAfterPinch(anchor, { x: 80, y: 240 }, { x: 380, y: 240 });
    expect(anchor).toEqual(saved);
    expect(viewportAfterPinch(anchor, ...start)).toEqual(viewport);
  });
});
