import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { createPinchAnchor, viewportAfterPinch, viewportAfterWheel, type PinchAnchor } from '../core/geometry/viewportNavigation';
import type { Point, ViewportState } from '../core/model/types';
import { useEditorStore } from '../store/useEditorStore';

export type CanvasNavigationMode = 'idle' | 'pinching';
type SvgPointer = ReactPointerEvent<SVGSVGElement>;
interface NavigationOptions {
  cancelObjectGesture: () => void;
  isObjectGestureActive: () => boolean;
  onModeChange: (mode: CanvasNavigationMode) => void;
  onPointerChange: (point: Point | null) => void;
}

function localPoint(svg: SVGSVGElement, event: { clientX: number; clientY: number }): Point {
  const bounds = svg.getBoundingClientRect();
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
}

/** Owns wheel and multi-touch navigation; single-pointer editing remains in the controller. */
export function useCanvasNavigation(svgRef: RefObject<SVGSVGElement | null>, options: NavigationOptions) {
  const callbacks = useRef(options); callbacks.current = options;
  const pointers = useRef(new Map<number, Point>());
  const navigating = useRef(false);
  const suppressed = useRef(false);
  const anchor = useRef<PinchAnchor | null>(null);
  const previousSelection = useRef<string[]>([]);
  const queuedViewport = useRef<ViewportState | null>(null);
  const isWritingViewport = useRef(false);
  const frame = useRef<number | null>(null);
  const ownerWindow = useRef<Window | null>(null);
  const isActive = useCallback(() => navigating.current, []);

  const flushViewport = useCallback(() => {
    if (frame.current !== null) ownerWindow.current?.cancelAnimationFrame(frame.current);
    frame.current = null;
    const next = queuedViewport.current; queuedViewport.current = null;
    if (next) {
      isWritingViewport.current = true;
      try { useEditorStore.getState().setViewport(next); }
      finally { isWritingViewport.current = false; }
    }
  }, []);

  const scheduleViewport = useCallback((next: ViewportState) => {
    queuedViewport.current = next;
    if (frame.current === null && ownerWindow.current) frame.current = ownerWindow.current.requestAnimationFrame(flushViewport);
  }, [flushViewport]);

  // No document undo or viewport rollback here: replacement/blur must never
  // replay a pending old viewport over the newly loaded document.
  const cancel = useCallback(() => {
    if (frame.current !== null) ownerWindow.current?.cancelAnimationFrame(frame.current);
    frame.current = null; queuedViewport.current = null;
    const captured = [...pointers.current.keys()];
    pointers.current.clear(); anchor.current = null; suppressed.current = false;
    const wasNavigating = navigating.current; navigating.current = false;
    previousSelection.current = [];
    if (wasNavigating) {
      callbacks.current.onModeChange('idle');
      callbacks.current.onPointerChange(null);
      const svg = svgRef.current;
      for (const id of captured) if (svg?.hasPointerCapture(id)) svg.releasePointerCapture(id);
    }
  }, [svgRef]);

  useEffect(() => {
    const svg = svgRef.current;
    const host = svg?.ownerDocument.defaultView;
    if (!svg || !host) return;
    ownerWindow.current = host;
    function wheel(event: WheelEvent) {
      event.preventDefault();
      if (!svg || navigating.current || callbacks.current.isObjectGestureActive()) return;
      const point = localPoint(svg, event);
      const current = queuedViewport.current ?? useEditorStore.getState().viewport;
      const next = viewportAfterWheel(current, event, point, svg.clientHeight);
      if (next !== current) scheduleViewport(next);
      callbacks.current.onPointerChange(point);
    }
    function touchMove(event: TouchEvent) {
      // Chromium otherwise suppresses the next toolbar tap after a handled drag.
      if (navigating.current && event.cancelable) event.preventDefault();
    }
    svg.addEventListener('wheel', wheel, { passive: false });
    svg.addEventListener('touchmove', touchMove, { passive: false });
    const unsubscribe = useEditorStore.subscribe((next, previous) => {
      if (next.viewport === previous.viewport || isWritingViewport.current) return;
      if (!navigating.current && queuedViewport.current === null) return;
      // Explicit navigation wins even between pinch frames, when no viewport
      // is queued. The old world anchor must not undo that action on the next
      // finger move. Ordinary single-pointer pan writes remain unaffected.
      if (frame.current !== null) host.cancelAnimationFrame(frame.current);
      frame.current = null; queuedViewport.current = null;
      if (navigating.current) { suppressed.current = true; anchor.current = null; }
    });
    return () => {
      unsubscribe();
      svg.removeEventListener('wheel', wheel);
      svg.removeEventListener('touchmove', touchMove);
      cancel(); ownerWindow.current = null;
    };
  }, [svgRef, cancel, scheduleViewport]);

  function onPointerDown(event: SvgPointer): boolean {
    // Flush wheel movement before the controller takes a world-space origin.
    flushViewport();
    if (event.pointerType !== 'touch') return navigating.current;
    if (!pointers.current.size) previousSelection.current = [...useEditorStore.getState().selectedIds];
    pointers.current.set(event.pointerId, localPoint(event.currentTarget, event));
    if (pointers.current.size === 1 && !navigating.current) return false;
    event.preventDefault();
    if (!navigating.current) {
      // Mark ownership before releasing the object's capture; lost-capture
      // events from that release must not re-enter or commit the old gesture.
      navigating.current = true;
      callbacks.current.cancelObjectGesture();
      useEditorStore.getState().setSelectedIds(previousSelection.current);
      const [first, second] = [...pointers.current.values()];
      anchor.current = createPinchAnchor(useEditorStore.getState().viewport, first, second);
      callbacks.current.onModeChange('pinching');
    } else if (pointers.current.size > 2) {
      suppressed.current = true; anchor.current = null;
    }
    for (const id of pointers.current.keys()) event.currentTarget.setPointerCapture(id);
    return true;
  }

  function onPointerMove(event: SvgPointer): boolean {
    if (!pointers.current.has(event.pointerId)) return navigating.current;
    pointers.current.set(event.pointerId, localPoint(event.currentTarget, event));
    if (!navigating.current) return false;
    event.preventDefault();
    if (suppressed.current || pointers.current.size !== 2) return true;
    const [first, second] = [...pointers.current.values()];
    if (!anchor.current) anchor.current = createPinchAnchor(useEditorStore.getState().viewport, first, second);
    if (anchor.current) scheduleViewport(viewportAfterPinch(anchor.current, first, second));
    callbacks.current.onPointerChange({ x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 });
    return true;
  }

  function onPointerUp(event: SvgPointer): boolean {
    if (!pointers.current.has(event.pointerId)) return navigating.current;
    if (!navigating.current) { pointers.current.delete(event.pointerId); return false; }
    onPointerMove(event); flushViewport();
    pointers.current.delete(event.pointerId);
    suppressed.current = true; anchor.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!pointers.current.size) cancel();
    return true;
  }

  function onPointerCancel(event: SvgPointer): boolean {
    if (!navigating.current) { pointers.current.delete(event.pointerId); return false; }
    // Losing one finger's capture ends updates. Keep consuming this touch
    // sequence until every finger is up so it cannot resume object editing.
    if (frame.current !== null) ownerWindow.current?.cancelAnimationFrame(frame.current);
    frame.current = null; queuedViewport.current = null;
    pointers.current.delete(event.pointerId); suppressed.current = true; anchor.current = null;
    if (!pointers.current.size) cancel();
    return true;
  }

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, cancel, isActive };
}
