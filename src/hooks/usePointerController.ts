import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { findNearestAnchor, isConnectableShape } from '../core/connectors/anchors';
import { computeConnectorLabelBase, computeConnectorSvgPath } from '../core/connectors/router';
import { getEditableSelection } from '../core/frames/membership';
import { transformLabelOffset } from '../core/geometry/labelOffset';
import {
  boundsIntersect, getElementAABB, getElementCenter, getUnionBounds, normalizeRectBounds,
  rotatePoint, roundCoord, screenToWorld,
} from '../core/geometry/bounds';
import { normalizeFreehandPoints } from '../core/geometry/path';
import { resizeSelection, transformSelection } from '../core/geometry/selectionTransform';
import type { SelectionCorner, SelectionTransform, SelectionTransformOverlay } from '../core/geometry/selectionTransform';
import { createRotationGesture, updateRotationGesture, type RotationGesture } from '../core/geometry/rotationGesture';
import { computeResizedElement, scaleFreehandPoints } from '../core/geometry/transform';
import { createElement } from '../core/model/factory';
import type {
  AnchorPoint, Bounds, CanvasElement, ConnectableShapeElement, ConnectorElement, FreehandElement,
  ElementType, Point, ResizeHandle, ViewportState,
} from '../core/model/types';
import { computeDragSnap } from '../core/snap/snapEngine';
import type { DragSnapMemory } from '../core/snap/snapEngine';
import { useEditorStore } from '../store/useEditorStore';
import { useCanvasNavigation } from './useCanvasNavigation';

type SvgPointer = ReactPointerEvent<SVGSVGElement>;
type SvgMouse = ReactMouseEvent<SVGSVGElement>;
type PointerSample = Pick<SvgPointer, 'currentTarget' | 'pointerId' | 'clientX' | 'clientY' | 'shiftKey' | 'altKey'>;
type Modifiers = Pick<SvgPointer, 'shiftKey' | 'altKey'>;
type Endpoint = 'start' | 'end';
type GestureData =
  | { mode: 'panning'; viewport: ViewportState }
  | { mode: 'placing-text'; target?: CanvasElement }
  | { mode: 'drawing'; origin: ConnectableShapeElement | FreehandElement; points: Point[] }
  | { mode: 'connecting'; origin: ConnectorElement; endpoint: Endpoint; existing: boolean }
  | { mode: 'marquee'; previousIds: string[]; additive: boolean }
  | { mode: 'dragging'; bounds: Bounds; others: CanvasElement[]; applied: Point; clickTarget: string | null;
      axis: 'x' | 'y' | null; snapMemory?: DragSnapMemory }
  | { mode: 'resizing-selection'; origins: CanvasElement[]; ids: string[]; bounds: Bounds; handle: SelectionCorner }
  | { mode: 'rotating-selection'; origins: CanvasElement[]; ids: string[]; bounds: Bounds; rotation: RotationGesture }
  | { mode: 'moving-label'; origin: ConnectorElement; startOffset: Point }
  | { mode: 'resizing'; origin: CanvasElement; handle: ResizeHandle }
  | { mode: 'rotating'; origin: CanvasElement; rotation: RotationGesture };

type Gesture = GestureData & {
  pointerId: number;
  startScreen: Point;
  start: Point;
  moved: boolean;
  ownsTransaction: boolean;
  threshold: number;
};
type PointerMode = Gesture['mode'] | 'idle' | 'editing-text' | 'pinching';

const state = useEditorStore.getState;
const duringGesture = { recordHistory: false };
const duringTransform = { recordHistory: false, carryFrameMembers: false };
const handles: readonly string[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
const isHandle = (name: string | null): name is ResizeHandle => name !== null && handles.includes(name);
const isConnector = (el: CanvasElement): el is ConnectorElement => el.type === 'line' || el.type === 'arrow';
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const binding = (p: AnchorPoint | null) => p && { elementId: p.elementId, side: p.side };
const coordinates = ({ x, y }: Point) => ({ x, y });
const roundPoint = ({ x, y }: Point): Point => ({ x: roundCoord(x), y: roundCoord(y) });

// Bound endpoints and routed bounds are derived again by the store, so ports
// on a rotated shape remain exactly attached after the authored geometry snaps.
function roundConnectorEndpoints(el: ConnectorElement) {
  return {
    startPoint: el.startBinding ? el.startPoint : roundPoint(el.startPoint),
    endPoint: el.endBinding ? el.endPoint : roundPoint(el.endPoint),
  };
}

function roundElementGeometry(el: CanvasElement): CanvasElement {
  const box = {
    ...roundPoint(el), width: roundCoord(el.width), height: roundCoord(el.height), rotation: roundCoord(el.rotation),
  };
  if (isConnector(el)) return { ...el, ...box, ...roundConnectorEndpoints(el) };
  return { ...el, ...box };
}

function screenPoint(svg: SVGSVGElement, event: Pick<MouseEvent, 'clientX' | 'clientY'>): Point {
  const rect = svg.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function targetElement(target: EventTarget | null) {
  const id = target instanceof Element ? target.closest('[data-element-id]')?.getAttribute('data-element-id') : null;
  return state().document.elements.find(el => el.id === id && el.visible);
}

function createCanvasElement(tool: ElementType, bounds: Point & Partial<Bounds>, svg: SVGSVGElement) {
  const element = createElement(tool, bounds);
  if (isConnectableShape(element)) return element;

  // The color picker stores sRGB paper colors. Sample the resolved paper so
  // a dark custom background works with either workbench theme.
  const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(getComputedStyle(svg).backgroundColor);
  if (!rgb) return element;
  const [r, g, b] = rgb.slice(1).map(channel => {
    const v = Number(channel) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Default navy text and blue linework reach 4.5:1 and 3:1 respectively on light paper.
  if (luminance >= 0.255) return element;
  const ink = luminance < 0.179 ? '#FFFFFF' : '#000000';
  return element.type === 'text' ? { ...element, color: ink }
    : { ...element, style: { ...element.style, stroke: ink } };
}

function nearestAnchor(point: Point, suppress: boolean) {
  const { document, viewport } = state();
  return suppress || !document.canvas.snapEnabled
    ? null : findNearestAnchor(point, document.elements, 10 / viewport.zoom);
}

function showAnchor(anchor: AnchorPoint | null) {
  const { hoveredAnchor, setHoveredAnchor } = state();
  if (hoveredAnchor?.elementId !== anchor?.elementId || hoveredAnchor?.side !== anchor?.side
    || hoveredAnchor?.x !== anchor?.x || hoveredAnchor?.y !== anchor?.y) {
    setHoveredAnchor(anchor);
  }
}

function snapDirection(fixed: Point, pointer: Point): Point {
  const angle = Math.round(Math.atan2(pointer.y - fixed.y, pointer.x - fixed.x) / (Math.PI / 4)) * Math.PI / 4;
  const length = distance(fixed, pointer);
  return { x: fixed.x + length * Math.cos(angle), y: fixed.y + length * Math.sin(angle) };
}

function drawElement(
  gesture: Gesture & { mode: 'drawing' }, world: Point, modifiers: Modifiers, final: boolean,
): CanvasElement {
  const { origin, points, start } = gesture;
  if (origin.type !== 'freehand') {
    return { ...origin, ...normalizeRectBounds(start, world, {
      keepSquare: modifiers.shiftKey, fromCenter: modifiers.altKey,
    }) };
  }
  const gap = distance(points[points.length - 1], world) * state().viewport.zoom;
  if (gap >= 2 || (final && gap > 0)) points.push(world);
  if (final) return { ...origin, ...normalizeFreehandPoints(points.map(roundPoint)) };
  // Keep the live path in world space. Normalize and simplify just once, on release.
  return { ...origin, x: 0, y: 0, points: points.slice() };
}

function connectElement(gesture: Gesture & { mode: 'connecting' }, world: Point, modifiers: Modifiers) {
  const { origin, endpoint, existing, start } = gesture;
  const anchor = nearestAnchor(world, modifiers.altKey);
  showAnchor(anchor);
  const fixed = endpoint === 'start' ? origin.endPoint : origin.startPoint;
  const pivot = !existing && modifiers.altKey ? start : fixed;
  const point = anchor ? coordinates(anchor) : modifiers.shiftKey ? snapDirection(pivot, world) : world;
  if (endpoint === 'start') return { ...origin, startPoint: point, startBinding: binding(anchor) };
  if (!existing && modifiers.altKey) {
    const reflected = { x: 2 * start.x - point.x, y: 2 * start.y - point.y };
    return { ...origin, startPoint: reflected, endPoint: point, startBinding: null, endBinding: null };
  }
  return { ...origin, endPoint: point, endBinding: binding(anchor) };
}

function connectorBox(el: ConnectorElement) {
  return { ...getElementAABB(el), rotation: 0 };
}

function transformedEndpoints(origin: ConnectorElement, start: Point, end: Point): ConnectorElement {
  return {
    ...origin, rotation: 0, startPoint: start, endPoint: end,
    startBinding: distance(start, origin.startPoint) < 1e-8 ? origin.startBinding : null,
    endBinding: distance(end, origin.endPoint) < 1e-8 ? origin.endBinding : null,
  };
}

function resizeElement(origin: CanvasElement, handle: ResizeHandle, delta: Point, keepAspect: boolean, fromCenter: boolean) {
  const before = isConnector(origin) ? connectorBox(origin) : origin;
  const box = computeResizedElement(before, handle, delta, { keepAspect, fromCenter });
  if (isConnector(origin)) {
    function map(point: Point, end: number) {
      return {
        x: box.x + box.width * (before.width ? (point.x - before.x) / before.width : end),
        y: box.y + box.height * (before.height ? (point.y - before.y) / before.height : end),
      };
    }
    return { ...transformedEndpoints(origin, map(origin.startPoint, 0), map(origin.endPoint, 1)),
      ...(origin.labelOffset ? { labelOffset: transformLabelOffset(origin.labelOffset,
        before.width ? box.width / before.width : 1, before.height ? box.height / before.height : 1) } : {}),
    };
  }
  if (origin.type === 'freehand') {
    return { ...origin, ...box, points: scaleFreehandPoints(
      origin.points, origin.width, origin.height, box.width, box.height,
    ) };
  }
  return { ...origin, ...box };
}

function marqueeSelection(box: Bounds, previousIds: string[]) {
  const elements = state().document.elements.filter(el => el.visible && !el.locked);
  const hits = elements.filter(el => boundsIntersect(box, getElementAABB(el)));
  const groups = new Set(hits.flatMap(el => el.groupId ? [el.groupId] : []));
  const ids = new Set([...previousIds, ...hits.map(el => el.id)]);
  for (const el of elements) if (el.groupId && groups.has(el.groupId)) ids.add(el.id);
  state().setSelectedIds([...ids]);
}

function transactional(g: Gesture) {
  return g.mode === 'dragging' || g.mode === 'rotating' || g.mode === 'resizing'
    || g.mode === 'moving-label'
    || g.mode === 'resizing-selection' || g.mode === 'rotating-selection'
    || (g.mode === 'connecting' && g.existing);
}

export function usePointerController(svgRef: RefObject<SVGSVGElement | null>) {
  const activeTool = useEditorStore(s => s.activeTool);
  const editing = useEditorStore(s => s.editingElementId !== null);
  const viewport = useEditorStore(s => s.viewport);
  const active = useRef<Gesture | null>(null);
  const lastPointer = useRef<PointerSample | null>(null);
  const updatePointer = useRef<(event: PointerSample, final: boolean) => void>(() => {});
  const space = useRef(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const [gestureMode, setGestureMode] = useState<PointerMode>('idle');
  const [draft, setDraft] = useState<CanvasElement | null>(null);
  const [marquee, setMarquee] = useState<Bounds | null>(null);
  const [screen, setScreen] = useState<Point | null>(null);
  const [rotationAngle, setRotationAngle] = useState<number | null>(null);
  const [transformFromCenter, setTransformFromCenter] = useState(false);
  const [transformCursor, setTransformCursor] = useState<string | null>(null);
  const [selectionTransformOverlay, setSelectionTransformOverlay] = useState<SelectionTransformOverlay | null>(null);

  const finish = useCallback((cancel: boolean) => {
    const g = active.current;
    if (!g) return;
    active.current = null;
    lastPointer.current = null;
    const store = state();
    if (g.ownsTransaction && store.history.pendingSnapshot !== null) {
      if (cancel) store.cancelTransaction();
      else store.commitTransaction();
    }
    if (cancel && g.mode === 'marquee') store.setSelectedIds(g.previousIds);
    if (cancel && g.mode === 'panning') store.setViewport(g.viewport);
    if (store.activeGuides.length) store.setActiveGuides([]);
    showAnchor(null);
    const svg = svgRef.current;
    if (svg?.hasPointerCapture(g.pointerId)) svg.releasePointerCapture(g.pointerId);
    setDraft(null);
    setMarquee(null);
    setRotationAngle(null);
    setTransformFromCenter(false);
    setTransformCursor(null);
    setSelectionTransformOverlay(null);
    setGestureMode('idle');
  }, [svgRef]);

  const navigation = useCanvasNavigation(svgRef, {
    cancelObjectGesture: () => finish(true), isObjectGestureActive: () => active.current !== null,
    onModeChange: setGestureMode, onPointerChange: setScreen,
  });
  const { cancel: cancelNavigation, isActive: navigationIsActive } = navigation;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    function keydown(event: KeyboardEvent) {
      if (event.target instanceof Element &&
        event.target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="dialog"]')) return;
      if ((event.key === 'Shift' || event.key === 'Alt') && active.current && lastPointer.current) {
        event.preventDefault();
        updatePointer.current({ ...lastPointer.current, shiftKey: event.shiftKey, altKey: event.altKey }, false);
      }
      if (event.code === 'Space' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (event.target instanceof Element && event.target.closest('button,a[href],[role="button"]')
          && (event.target.closest('[data-canvas-viewport]') || !svg?.matches(':hover'))) return;
        space.current = true;
        setSpaceDown(true);
        if (svg?.matches(':hover,:focus')) event.preventDefault();
      } else if (event.key === 'Escape' && (active.current || navigationIsActive())) {
        event.preventDefault();
        event.stopImmediatePropagation();
        finish(true);
        cancelNavigation();
        state().setActiveTool('select');
      }
    }
    function releaseSpace() {
      space.current = false;
      setSpaceDown(false);
    }
    function keyup(event: KeyboardEvent) {
      if (event.code === 'Space') releaseSpace();
      if ((event.key === 'Shift' || event.key === 'Alt') && active.current && lastPointer.current) {
        updatePointer.current({ ...lastPointer.current, shiftKey: event.shiftKey, altKey: event.altKey }, false);
      }
    }
    function blur() {
      releaseSpace();
      finish(true);
      cancelNavigation();
      showAnchor(null);
    }
    function onTouchMove(event: TouchEvent) {
      // Mark a captured drag as handled. Chromium otherwise suppresses the
      // compatibility click from the next tap, even if it lands on a toolbar button.
      if (active.current && event.cancelable) event.preventDefault();
    }
    svg.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('keydown', keydown, true);
    window.addEventListener('keyup', keyup, true);
    window.addEventListener('blur', blur);
    const unsubscribe = useEditorStore.subscribe((next, previous) => {
      // An undo/redo or document replacement can supersede a captured pointer.
      if ((active.current?.ownsTransaction && !next.history.pendingSnapshot)
        || next.documentSession !== previous.documentSession
        || (next.history !== previous.history && next.viewport !== previous.viewport)) {
        finish(false);
        cancelNavigation();
        showAnchor(null);
      } else if (next.activeTool !== previous.activeTool) {
        finish(true);
        cancelNavigation();
        showAnchor(null);
      }
    });
    return () => {
      unsubscribe();
      svg.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', keydown, true);
      window.removeEventListener('keyup', keyup, true);
      window.removeEventListener('blur', blur);
      finish(true);
      cancelNavigation();
      showAnchor(null);
    };
  }, [svgRef, finish, cancelNavigation, navigationIsActive]);

  function placeText(start: Point, target: CanvasElement | undefined, svg: SVGSVGElement) {
    const store = state();
    const editable = target && !target.locked && target.type !== 'freehand';
    const element = editable ? target : createCanvasElement('text', roundPoint(start), svg);
    if (!editable) store.addElement(element);
    else store.selectElementWithGroup(element.id, { bypassGroup: true });
    store.setActiveTool('select');
    store.setEditingElementId(element.id);
  }

  function onPointerDown(e: SvgPointer) {
    if (navigation.onPointerDown(e)) return;
    if (active.current || (e.button !== 0 && e.button !== 1)) return;
    e.preventDefault();
    // Blur commits the textarea synchronously, before the next history transaction.
    e.currentTarget.focus({ preventScroll: true });
    const store = state();
    const local = screenPoint(e.currentTarget, e);
    const start = screenToWorld(local, store.viewport);
    setScreen(local);
    store.setContextMenu(null);
    const target = targetElement(e.target);
    const tool = store.activeTool;
    function begin(data: GestureData) {
      active.current = { ...data, pointerId: e.pointerId, startScreen: local, start, moved: false,
        ownsTransaction: false, threshold: e.pointerType === 'touch' ? 6 : 3 };
      e.currentTarget.setPointerCapture(e.pointerId);
      setGestureMode(data.mode);
      const resizing = data.mode === 'resizing' || data.mode === 'resizing-selection';
      const rotating = data.mode === 'rotating' || data.mode === 'rotating-selection';
      const handleCursor = e.target instanceof Element ? e.target.closest('[data-handle]')?.getAttribute('cursor') : null;
      setTransformCursor(rotating ? 'grabbing' : resizing ? handleCursor ?? 'nwse-resize' : null);
      setTransformFromCenter(resizing && e.altKey);
    }
    if (e.button === 1 || tool === 'hand' || space.current) {
      begin({ mode: 'panning', viewport: store.viewport });
      return;
    }
    if (tool === 'text') {
      // A second finger can turn a touch tap into navigation. Defer text
      // creation until release so a pinch never leaves an empty text object.
      if (e.pointerType === 'touch') begin({ mode: 'placing-text', target });
      else placeText(start, target, e.currentTarget);
      return;
    }
    if (tool !== 'select') {
      const origin = createCanvasElement(tool, { ...start, width: 0, height: 0 }, e.currentTarget);
      if (isConnector(origin)) {
        const anchor = nearestAnchor(start, e.altKey);
        const point = anchor ? coordinates(anchor) : start;
        begin({ mode: 'connecting', endpoint: 'end', existing: false, origin: {
          ...origin, startPoint: point, endPoint: point, startBinding: binding(anchor),
        } });
        showAnchor(anchor);
      } else if (origin.type === 'freehand' || isConnectableShape(origin)) {
        begin({ mode: 'drawing', origin, points: [start] });
      }
      return;
    }
    const handle = e.target instanceof Element ? e.target.closest('[data-handle]')?.getAttribute('data-handle') : null;
    if (handle && store.selectedIds.length > 1) {
      const origins = store.document.elements;
      const movable = getEditableSelection(origins, store.selectedIds);
      const bounds = getUnionBounds(movable);
      if (!bounds) return;
      const ids = movable.map(el => el.id);
      if (handle === 'rotate') {
        begin({ mode: 'rotating-selection', origins, ids, bounds,
          rotation: createRotationGesture(getElementCenter(bounds), start, 0, store.viewport.zoom) });
        setRotationAngle(0);
      } else if (handle === 'nw' || handle === 'ne' || handle === 'sw' || handle === 'se') {
        begin({ mode: 'resizing-selection', origins, ids, bounds, handle });
      }
      setSelectionTransformOverlay({ bounds, rotation: 0 });
      return;
    }
    if (handle && store.selectedIds.length === 1) {
      const origin = store.document.elements.find(el => el.id === store.selectedIds[0] && el.visible && !el.locked);
      if (!origin) return;
      if (handle === 'label' && isConnector(origin) && origin.label?.text.trim()) {
        const current = computeConnectorSvgPath(origin, store.document.elements).midpoint;
        const base = computeConnectorLabelBase(origin, store.document.elements);
        begin({ mode: 'moving-label', origin, startOffset: { x: current.x - base.x, y: current.y - base.y } });
      } else if ((handle === 'start' || handle === 'end') && isConnector(origin)) {
        begin({ mode: 'connecting', origin, endpoint: handle, existing: true });
      } else if (handle === 'rotate') {
        const box = isConnector(origin) ? connectorBox(origin) : origin;
        begin({ mode: 'rotating', origin,
          rotation: createRotationGesture(getElementCenter(box), start, box.rotation, store.viewport.zoom) });
        setRotationAngle(box.rotation);
      } else if (isHandle(handle)) begin({ mode: 'resizing', origin, handle });
      return;
    }
    if (!target) {
      begin({ mode: 'marquee', previousIds: store.selectedIds, additive: e.shiftKey });
      if (!e.shiftKey) store.clearSelection();
      return;
    }
    const alreadySelected = store.selectedIds.includes(target.id);
    if (!alreadySelected || e.shiftKey) {
      store.selectElementWithGroup(target.id, { additive: e.shiftKey });
    }
    if (target.locked) return;
    const elements = store.document.elements;
    const movable = getEditableSelection(elements, state().selectedIds);
    const selected = new Set(movable.map(element => element.id));
    const bounds = getUnionBounds(movable);
    if (bounds) begin({
      mode: 'dragging', bounds, applied: { x: 0, y: 0 },
      axis: null,
      clickTarget: !e.shiftKey && store.selectedIds.length > 1 && store.selectedIds.includes(target.id)
        ? target.id : null,
      others: elements.filter(el => !selected.has(el.id) && !(isConnector(el)
        && (selected.has(el.startBinding?.elementId ?? '') || selected.has(el.endBinding?.elementId ?? '')))),
    });
  }

  function update(e: PointerSample, final: boolean) {
    const g = active.current;
    if (g && g.pointerId !== e.pointerId) return;
    if (g) lastPointer.current = {
      currentTarget: e.currentTarget, pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY,
      shiftKey: e.shiftKey, altKey: e.altKey,
    };
    const store = state();
    const local = screenPoint(e.currentTarget, e);
    const world = screenToWorld(local, store.viewport);
    setScreen(local);
    if (!g) {
      const connecting = store.activeTool === 'line' || store.activeTool === 'arrow';
      showAnchor(connecting ? nearestAnchor(world, e.altKey) : null);
      return;
    }
    const travel = distance(g.startScreen, local);
    const creating = g.mode === 'drawing' || (g.mode === 'connecting' && !g.existing);
    g.moved ||= travel > (creating ? 3 : g.threshold);
    if (g.mode === 'panning') {
      store.setViewport({
        panX: g.viewport.panX + local.x - g.startScreen.x, panY: g.viewport.panY + local.y - g.startScreen.y,
      });
      return;
    }
    if (!g.moved) return;
    if (transactional(g) && !g.ownsTransaction && !store.history.pendingSnapshot) {
      g.ownsTransaction = true;
      store.beginTransaction();
    }
    const delta = { x: world.x - g.start.x, y: world.y - g.start.y };
    switch (g.mode) {
      case 'drawing': {
        const drawn = drawElement(g, world, e, final);
        const next = final ? roundElementGeometry(drawn) : drawn;
        if (!final) setDraft(next);
        else if (next.type === 'freehand' ? (next.width > 0 || next.height > 0)
          : travel > 3 && next.width > 0 && next.height > 0) store.addElement(next);
        break;
      }
      case 'connecting': {
        const connection = connectElement(g, world, e);
        const next = final ? { ...connection, ...roundConnectorEndpoints(connection) } : connection;
        if (g.existing) store.updateElements([next.id], () => next, duringGesture);
        else if (!final) setDraft(next);
        else if (travel > 3 && distance(next.startPoint, next.endPoint) > 0) store.addElement(next);
        break;
      }
      case 'marquee': {
        const box = normalizeRectBounds(g.start, world);
        setMarquee(box);
        if (final) marqueeSelection(box, g.additive ? g.previousIds : []);
        break;
      }
      case 'dragging': {
        const canvas = store.document.canvas;
        const snap = canvas.snapEnabled && !e.altKey;
        // Keep the chosen axis until Shift is released, even near a diagonal.
        g.axis = e.shiftKey ? g.axis ?? (Math.abs(delta.x) >= Math.abs(delta.y) ? 'x' : 'y') : null;
        const result = computeDragSnap(g.bounds, delta, g.others, {
          zoom: store.viewport.zoom, gridSize: canvas.gridSize, gridEnabled: canvas.gridEnabled && snap, snapEnabled: snap,
          axis: g.axis,
          previous: g.snapMemory,
        });
        store.moveSelection(result.dx - g.applied.x, result.dy - g.applied.y, duringGesture);
        store.setActiveGuides(result.guides);
        g.applied = { x: result.dx, y: result.dy };
        g.snapMemory = result.memory;
        break;
      }
      case 'moving-label': {
        const offset = g.startOffset;
        const labelOffset = { x: offset.x + delta.x, y: offset.y + delta.y };
        const unchanged = delta.x === 0 && delta.y === 0;
        store.updateElements([g.origin.id], () => unchanged ? g.origin : {
          ...g.origin, labelOffset: final ? roundPoint(labelOffset) : labelOffset,
        }, duringGesture);
        break;
      }
      case 'resizing': {
        const keepAspect = e.shiftKey || (g.origin.type === 'image' && g.origin.aspectLocked !== false);
        const next = resizeElement(g.origin, g.handle, delta, keepAspect, e.altKey);
        setTransformFromCenter(e.altKey);
        // Keep the live geometry on release: independent rounding distorts the
        // aspect ratio and moves the fixed anchor, especially at high zoom.
        store.updateElements([next.id], () => next, duringTransform);
        break;
      }
      case 'resizing-selection':
      case 'rotating-selection': {
        let transform: SelectionTransform;
        if (g.mode === 'resizing-selection') {
          const resized = resizeSelection(g.bounds, g.handle, delta, { fromCenter: e.altKey });
          setTransformFromCenter(e.altKey);
          transform = resized.transform;
          setSelectionTransformOverlay({ bounds: resized.bounds, rotation: 0 });
        } else {
          const center = getElementCenter(g.bounds);
          g.rotation = updateRotationGesture(g.rotation, world, { zoom: store.viewport.zoom, snap: e.shiftKey });
          const angle = g.rotation.delta;
          transform = { pivot: center, rotation: angle };
          setRotationAngle(angle);
          setSelectionTransformOverlay({ bounds: g.bounds, rotation: angle });
        }
        const transformed = new Map(transformSelection(g.origins, g.ids, transform).map(el => [el.id, el]));
        store.updateElements(g.ids, element => transformed.get(element.id) ?? element, duringTransform);
        break;
      }
      case 'rotating': {
        const box = isConnector(g.origin) ? connectorBox(g.origin) : g.origin;
        const center = getElementCenter(box);
        g.rotation = updateRotationGesture(g.rotation, world, { zoom: store.viewport.zoom, snap: e.shiftKey });
        const angle = ((g.rotation.angle % 360) + 360) % 360;
        const origin = g.origin;
        const next = isConnector(origin)
          ? { ...transformedEndpoints(origin, rotatePoint(origin.startPoint, center, angle), rotatePoint(origin.endPoint, center, angle)),
            ...(origin.labelOffset ? { labelOffset: transformLabelOffset(origin.labelOffset, 1, 1, angle) } : {}),
          }
          : { ...origin, rotation: angle };
        store.updateElements([next.id], () => next, duringTransform);
        setRotationAngle(g.rotation.angle);
        break;
      }
    }
  }

  useLayoutEffect(() => { updatePointer.current = update; });

  function onPointerUp(e: SvgPointer) {
    if (navigation.onPointerUp(e)) return;
    const g = active.current;
    if (!g || g.pointerId !== e.pointerId) return;
    update(e, true);
    if (g.mode === 'placing-text') {
      finish(false);
      if (!g.moved) placeText(g.start, g.target, e.currentTarget);
      return;
    }
    if (g.mode === 'dragging' && !g.moved && g.clickTarget) state().selectElementWithGroup(g.clickTarget);
    finish(false);
  }

  function onCancel(e: SvgPointer) {
    if (navigation.onPointerCancel(e)) return;
    if (active.current?.pointerId === e.pointerId) finish(true);
  }

  function onDoubleClick(e: SvgMouse) {
    const store = state();
    if (store.activeTool !== 'select' || space.current || active.current) return;
    // Capture makes the SVG root the click target on some browsers.
    const el = targetElement(e.target) ?? targetElement(document.elementFromPoint(e.clientX, e.clientY));
    if (!el || el.locked) return;
    e.preventDefault();
    store.selectElementWithGroup(el.id, { bypassGroup: true });
    if (el.type !== 'freehand' && el.type !== 'image') store.setEditingElementId(el.id);
  }

  function onContextMenu(e: SvgMouse) {
    e.preventDefault();
    if (active.current) finish(true);
    cancelNavigation();
    const store = state();
    const target = targetElement(e.target);
    if (target && !store.selectedIds.includes(target.id)) store.selectElementWithGroup(target.id);
    const local = screenPoint(e.currentTarget, e);
    setScreen(local);
    store.setContextMenu({ screenX: e.clientX, screenY: e.clientY,
      worldPoint: screenToWorld(local, store.viewport), targetElementId: target?.id ?? null });
  }

  const mode: PointerMode = editing ? 'editing-text' : gestureMode;
  const cursor = transformCursor ?? (mode === 'panning' || mode === 'pinching' ? 'grabbing' : activeTool === 'hand' || spaceDown ? 'grab'
    : mode === 'dragging' ? 'move' : activeTool === 'text' ? 'text' : activeTool === 'select' ? 'default' : 'crosshair');
  return {
    mode, draft, marquee, rotationAngle, selectionTransformOverlay, transformFromCenter,
    worldPoint: screen && screenToWorld(screen, viewport), cursor,
    handlers: {
      onPointerDown, onPointerMove: (e: SvgPointer) => { if (!navigation.onPointerMove(e)) update(e, false); }, onPointerUp,
      onPointerCancel: onCancel,
      onLostPointerCapture: (e: SvgPointer) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) onCancel(e);
      },
      onDoubleClick, onContextMenu,
      onPointerLeave: () => {
        if (!active.current) {
          setScreen(null);
          showAnchor(null);
        }
      },
    },
  };
}
