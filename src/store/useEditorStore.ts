import { create } from 'zustand';
import { parseFlowchart } from '../core/mermaid/parse';
import { layoutFlowchart } from '../core/mermaid/layout';
import { isConnectableShape } from '../core/connectors/anchors';
import { getExtensionPlacement } from '../core/connectors/extend';
import { syncBoundConnectors } from '../core/connectors/router';
import { getElementCenter, getUnionBounds, screenToWorld } from '../core/geometry/bounds';
import {
  beginHistoryTransaction, cancelHistoryTransaction, commitHistoryTransaction,
  createHistoryState, pushHistory, redoHistory, undoHistory,
} from '../core/history/historyStack';
import { restoreDraftForTab, saveDraftToStorage } from '../core/io/serializer';
import { cloneFragment, validateFragment } from '../core/fragments/vectorFragment';
import { plainTextFragment } from '../core/fragments/plainText';
import { carryFrameTranslations, elementInsideFrame, expandFrameSelection, getFrameContentIds, normalizeFrameOrder, putFrameBehindMembers, translateElement } from '../core/frames/membership';
import { cloneElementsWithOffset, createDefaultDocument, createElement, createId } from '../core/model/factory';
import type {
  CanvasElement, DocumentSchema, DocumentSnapshot, ElementGroup, HistoryState, ViewportState,
} from '../core/model/types';
import { validateDocument } from '../core/model/validator';
import { alignElements, distributeElements } from '../core/snap/alignDistribute';
import type { EditorStoreState } from './editorStoreTypes';

const defaultName = '未命名示意图';
const initialViewport = (): ViewportState => ({ panX: 0, panY: 0, zoom: 1 });
const clampZoom = (zoom: number) => Math.min(5, Math.max(0.1, zoom));

type DocumentSettings = Omit<DocumentSchema, 'elements' | 'groups' | 'updatedAt' | 'schemaVersion'>;

function selectedElements({ selectedIds, document }: EditorStoreState) {
  const ids = new Set(selectedIds);
  return document.elements.filter(el => ids.has(el.id));
}

function validIds(ids: string[], elements: CanvasElement[]) {
  const existing = new Set(elements.map(el => el.id));
  return [...new Set(ids)].filter(id => existing.has(id));
}

// Older files and autosaves may still have bounds from the previous routing algorithm.
function syncLoadedDocument(doc: DocumentSchema): DocumentSchema {
  const ordered = normalizeFrameOrder(doc.elements);
  const elements = syncBoundConnectors(ordered, new Set(ordered.map(el => el.id)));
  return elements === doc.elements ? doc : { ...doc, elements };
}

// A deletion or regroup can leave one member behind in the original group.
function dissolveSmallGroups(
  elements: CanvasElement[], groups: Record<string, ElementGroup>, affected: Set<string>,
): DocumentSnapshot {
  const counts = new Map<string, number>();
  for (const { groupId } of elements) {
    if (groupId !== null) counts.set(groupId, (counts.get(groupId) ?? 0) + 1);
  }
  const removed = new Set([...affected].filter(id => (counts.get(id) ?? 0) < 2));
  if (!removed.size) return { elements, groups };
  const remaining = { ...groups };
  for (const id of removed) delete remaining[id];
  return {
    groups: remaining,
    elements: elements.map(el => el.groupId !== null && removed.has(el.groupId) ? { ...el, groupId: null } : el),
  };
}

function groupIds(elements: CanvasElement[]) {
  return new Set(elements.flatMap(el => el.groupId === null ? [] : [el.groupId]));
}

export const useEditorStore = create<EditorStoreState>((set, get) => {
  // Only crossing a document replacement restores document metadata and paper settings.
  // Ordinary element edits keep their existing snapshot semantics.
  const replacementSettings = new WeakMap<DocumentSnapshot, DocumentSettings>();
  function rememberSettings(snapshot: DocumentSnapshot | undefined, document: DocumentSchema) {
    if (snapshot) {
      const metadata = { ...document } as Partial<DocumentSchema>;
      delete metadata.elements; delete metadata.groups; delete metadata.updatedAt; delete metadata.schemaVersion;
      replacementSettings.set(snapshot, structuredClone(metadata) as DocumentSettings);
    }
  }

  function edit(
    patch: Partial<DocumentSnapshot>,
    options: {
      changedIds?: Set<string>;
      recordHistory?: boolean;
      finishPendingTransaction?: boolean;
      selection?: string[];
      editingElementId?: string | null;
      carryFrameMembers?: boolean;
    } = {},
  ) {
    const { document, history: currentHistory } = get();
    let elements = normalizeFrameOrder(patch.elements ?? document.elements);
    if (elements.length === document.elements.length && elements.every((element, index) => element === document.elements[index])) elements = document.elements;
    const groups = patch.groups ?? document.groups;
    if (elements === document.elements && groups === document.groups) return;
    let changedIds = options.changedIds;
    if (changedIds && options.carryFrameMembers !== false) {
      const carried = carryFrameTranslations(document.elements, elements, changedIds);
      if (carried !== elements) {
        changedIds = new Set(changedIds);
        carried.forEach((element, index) => { if (element !== elements[index]) changedIds!.add(element.id); });
        elements = carried;
      }
    }
    const history = options.finishPendingTransaction ? commitHistoryTransaction(currentHistory, document) : currentHistory;
    set({
      document: {
        ...document, groups, updatedAt: new Date().toISOString(),
        elements: changedIds ? syncBoundConnectors(elements, changedIds, document.elements) : elements,
      },
      history: history.pendingSnapshot === null && options.recordHistory !== false
        ? pushHistory(history, document) : history,
      ...(options.selection && { selectedIds: options.selection }),
      ...(options.editingElementId !== undefined && { editingElementId: options.editingElementId }),
    });
  }

  function updateById(
    ids: string[], updater: (el: CanvasElement) => CanvasElement, recordHistory = true, carryFrameMembers = true,
  ) {
    const targets = new Set(ids);
    const changedIds = new Set<string>();
    const elements = get().document.elements.map(el => {
      if (!targets.has(el.id)) return el;
      const updated = updater(el);
      if (updated !== el) changedIds.add(el.id);
      return updated;
    });
    if (changedIds.size) edit({ elements }, { changedIds, recordHistory, carryFrameMembers });
  }

  function layout(elements: CanvasElement[]) {
    const previous = get().document.elements;
    if (elements === previous) return;
    const changedIds = new Set(elements.filter((el, i) => el !== previous[i]).map(el => el.id));
    edit({ elements }, { changedIds });
  }

  function insertCopies(source: DocumentSnapshot) {
    if (!source.elements.length) return;
    const copies = cloneElementsWithOffset(source.elements, source.groups);
    insertSnapshot(copies);
  }

  function insertSnapshot(copies: DocumentSnapshot) {
    const { document } = get();
    const selection = copies.elements.map(el => el.id);
    edit({
      elements: [...document.elements, ...copies.elements],
      groups: { ...document.groups, ...copies.groups },
    }, { selection, changedIds: new Set(selection), editingElementId: null, finishPendingTransaction: true });
  }

  function restore(history: HistoryState, snapshot: DocumentSnapshot | null, settings?: DocumentSettings) {
    const { document, selectedIds } = get();
    set({
      history, editingElementId: null,
      ...(settings && { documentSession: get().documentSession + 1 }),
      selectedIds: validIds(selectedIds, snapshot?.elements ?? document.elements),
      ...(snapshot && { document: {
        ...(settings ? { schemaVersion: 1 as const, ...structuredClone(settings) } : document),
        ...snapshot, updatedAt: new Date().toISOString(),
      } }),
    });
  }

  function travelHistory(direction: 'undo' | 'redo') {
    const { history, document } = get();
    const committed = commitHistoryTransaction(history, document);
    const undoing = direction === 'undo';
    const target = (undoing ? committed.past : committed.future).at(-1);
    const result = (undoing ? undoHistory : redoHistory)(committed, document);
    const settings = target && replacementSettings.get(target);
    if (settings) rememberSettings((undoing ? result.history.future : result.history.past).at(-1), document);
    restore(result.history, result.snapshot, settings);
  }

  function openDocument(document: DocumentSchema, history = createHistoryState()) {
    set({
      document, history, selectedIds: [], editingElementId: null,
      documentSession: get().documentSession + 1,
      viewport: initialViewport(), activeTool: 'select', activeGuides: [], hoveredAnchor: null,
      contextMenu: null, templateModalOpen: false, mermaidModalOpen: false, exportModalOpen: false, shortcutModalOpen: false,
    });
  }

  return {
    document: syncLoadedDocument(restoreDraftForTab(() => createDefaultDocument(defaultName))),
    documentSession: 0,
    history: createHistoryState(), selectedIds: [], activeTool: 'select', viewport: initialViewport(),
    grayscalePreview: false, setGrayscalePreview: grayscalePreview => set({ grayscalePreview }),
    editingElementId: null, clipboard: null, activeGuides: [], hoveredAnchor: null,
    contextMenu: null, toasts: [], draftSaveStatus: null, leftPanelOpen: false, leftPanelTab: 'layers', rightPanelOpen: true,
    mermaidModalOpen: false, exportModalOpen: false, templateModalOpen: false, shortcutModalOpen: false,

    newDocument: () => openDocument(createDefaultDocument(defaultName)),
    loadDocument(doc, options) {
      const result = validateDocument(doc);
      if (!result.ok) {
        get().pushToast('error', result.error);
        return;
      }
      let history: HistoryState | undefined;
      if (!options?.silent) {
        const previous = get();
        history = pushHistory(commitHistoryTransaction(previous.history, previous.document), previous.document);
        rememberSettings(history.past.at(-1), previous.document);
      }
      openDocument(syncLoadedDocument(result.data), history);
      if (!options?.silent) get().pushToast('success', `已打开「${doc.name}」`);
    },
    renameDocument(name) {
      const { document } = get();
      if (name.trim() && name.trim() !== document.name) {
        set({ document: { ...document, name: name.trim(), updatedAt: new Date().toISOString() } });
      }
    },
    updateCanvasSettings(patch) {
      const { document } = get();
      const canvas = { ...document.canvas, ...patch };
      // Once artwork exists its paper color is part of the composition and the export.
      if (!document.elements.length && canvas.theme !== document.canvas.theme && patch.background === undefined
          && ['#FFFFFF', '#111827'].includes(document.canvas.background.toUpperCase())) {
        canvas.background = canvas.theme === 'light' ? '#FFFFFF' : '#111827';
      }
      set({ document: { ...document, canvas, updatedAt: new Date().toISOString() } });
    },

    importFlowchart(source) {
      const graph = parseFlowchart(source);
      const { elements } = get().document;
      const existing = getUnionBounds(elements);
      const origin = existing ? { x: existing.x, y: existing.y + existing.height + 96 } : { x: 0, y: 0 };
      const added = layoutFlowchart(graph, origin);
      const ids = added.map(el => el.id);
      edit({ elements: [...elements, ...added] }, {
        changedIds: new Set(ids), selection: ids, editingElementId: null, finishPendingTransaction: true,
      });
      set({ activeTool: 'select' });
      return added;
    },
    addElement(el, options) {
      get().addElements([el], options);
    },
    addElements(incoming, options) {
      const { elements } = get().document;
      const newIds = new Set(incoming.map(el => el.id));
      for (const element of elements) newIds.delete(element.id);
      const added = incoming.filter(el => newIds.delete(el.id));
      if (!added.length) return;
      const ids = added.map(el => el.id);
      edit({ elements: [...elements, ...added] }, {
        changedIds: new Set(ids), recordHistory: options?.recordHistory,
        selection: options?.select === false ? undefined : ids,
      });
    },
    updateElements(ids, updater, options) {
      updateById(ids, el => el.locked ? el : updater(el), options?.recordHistory, options?.carryFrameMembers);
    },
    deleteElements(ids = get().selectedIds) {
      const { document, selectedIds, editingElementId } = get();
      const targets = new Set(ids);
      const removed = document.elements.filter(el => targets.has(el.id) && !el.locked);
      if (!removed.length) return;
      const removedIds = new Set(removed.map(el => el.id));
      const removedFrames = new Set(removed.filter(el => el.type === 'frame').map(el => el.id));
      const changedIds = new Set(removedIds);
      const elements = document.elements.filter(el => !removedIds.has(el.id)).map(el => {
        if (el.frameId == null || !removedFrames.has(el.frameId)) return el;
        changedIds.add(el.id);
        return { ...el, frameId: null };
      });
      edit(dissolveSmallGroups(elements, document.groups, groupIds(removed)), {
        changedIds, selection: selectedIds.filter(id => !removedIds.has(id)),
        editingElementId: editingElementId && removedIds.has(editingElementId) ? null : editingElementId,
      });
    },
    copySelection() {
      const { document, selectedIds } = get();
      const ids = new Set(expandFrameSelection(document.elements, selectedIds));
      const elements = document.elements.filter(el => ids.has(el.id));
      if (elements.length) {
        set({ clipboard: cloneElementsWithOffset(elements, get().document.groups, { x: 0, y: 0 }) });
      }
    },
    pasteClipboard() {
      const { clipboard } = get();
      if (clipboard) insertCopies(clipboard);
    },
    insertFragment(fragment, center) {
      const checked = validateFragment(fragment);
      if (!checked.ok) { get().pushToast('error', checked.error); return false; }
      if (center && (!Number.isFinite(center.x) || !Number.isFinite(center.y))) return false;
      insertSnapshot(cloneFragment(checked.data, center));
      set({ activeTool: 'select', contextMenu: null });
      return true;
    },
    pasteText(text, center) {
      const point = center ?? screenToWorld({ x: 300, y: 200 }, get().viewport);
      const fragment = plainTextFragment(text, get().document.canvas.background, point);
      return fragment ? get().insertFragment(fragment, point) : false;
    },
    duplicateSelection() {
      const { document, selectedIds } = get();
      const ids = new Set(expandFrameSelection(document.elements, selectedIds));
      insertCopies({ elements: document.elements.filter(el => ids.has(el.id)), groups: document.groups });
    },
    assignSelectionToFrame(frameId) {
      const { document, selectedIds } = get();
      const frame = frameId === null ? null : document.elements.find(el => el.id === frameId && el.type === 'frame');
      if (frameId !== null && (!frame || frame.locked)) return;
      const selected = new Set(selectedIds);
      const changedIds = new Set<string>();
      const assigned = document.elements.map(el => {
        if (!selected.has(el.id) || el.type === 'frame' || el.locked || (el.frameId ?? null) === frameId) return el;
        changedIds.add(el.id);
        return { ...el, frameId };
      });
      if (!changedIds.size) return;
      const elements = frameId === null ? assigned : putFrameBehindMembers(assigned, frameId);
      edit({ elements }, { changedIds });
    },
    collectFrameMembers(frameId) {
      const { document } = get();
      const frame = document.elements.find(el => el.id === frameId && el.type === 'frame');
      if (!frame || frame.type !== 'frame' || frame.locked) return;
      const changedIds = new Set<string>();
      const assigned = document.elements.map(el => {
        if (el.locked || !el.visible || el.frameId != null || !elementInsideFrame(el, frame)) return el;
        changedIds.add(el.id);
        return { ...el, frameId };
      });
      if (!changedIds.size) return;
      edit({ elements: putFrameBehindMembers(assigned, frameId) }, { changedIds });
    },
    selectFrameContent(frameId, includeFrame = true) {
      const { elements } = get().document;
      const ids = new Set(getFrameContentIds(elements, frameId, includeFrame));
      set({ selectedIds: elements.filter(el => ids.has(el.id) && el.visible && !el.locked).map(el => el.id), activeTool: 'select' });
    },
    extendFromAnchor(sourceId, side) {
      const { elements } = get().document;
      const source = elements.find(el => el.id === sourceId);
      if (!source || source.locked || !isConnectableShape(source)) return null;

      const { x, y, startSide, endSide } = getExtensionPlacement(source, side, elements);
      const node = {
        ...structuredClone(source), id: createId(source.type), groupId: null, visible: true, x, y,
      };
      const arrow = createElement('arrow', {
        x: source.x, y: source.y, routeMode: 'orthogonal',
        ...(source.frameId === undefined ? {} : { frameId: source.frameId }),
        startBinding: { elementId: sourceId, side: startSide }, endBinding: { elementId: node.id, side: endSide },
      });
      edit({ elements: [...elements, arrow, node] }, {
        changedIds: new Set([arrow.id, node.id]), selection: [node.id], editingElementId: null, finishPendingTransaction: true,
      });
      return node.id;
    },

    moveSelection(dx, dy, options) {
      if ((!dx && !dy) || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
      const { document, selectedIds } = get();
      const selected = new Set(selectedIds);
      const movable = document.elements.filter(el => selected.has(el.id) && !el.locked).map(el => el.id);
      get().updateElements(expandFrameSelection(document.elements, movable), el => translateElement(el, { x: dx, y: dy }), options);
    },
    alignSelection(direction) {
      const { document, selectedIds } = get();
      layout(alignElements(document.elements, selectedIds, direction));
    },
    distributeSelection(axis) {
      const { document, selectedIds } = get();
      layout(distributeElements(document.elements, selectedIds, axis));
    },
    reorderElement(id, action) {
      const { elements } = get().document;
      const index = elements.findIndex(el => el.id === id);
      if (index < 0) return;
      const targets = { back: 0, front: elements.length - 1, backward: index - 1, forward: index + 1 };
      get().moveElementToIndex(id, targets[action]);
    },
    moveElementToIndex(id, targetIndex) {
      const { elements } = get().document;
      const from = elements.findIndex(el => el.id === id);
      const to = Math.min(elements.length - 1, Math.max(0, Math.trunc(targetIndex)));
      if (from < 0 || from === to || !Number.isFinite(to)) return;
      const reordered = [...elements];
      reordered.splice(from, 1);
      reordered.splice(to, 0, elements[from]);
      edit({ elements: reordered });
    },
    toggleElementVisible: id => updateById([id], el => ({ ...el, visible: !el.visible })),
    toggleElementLocked: id => updateById([id], el => ({ ...el, locked: !el.locked })),
    renameElement(id, name) {
      if (name.trim()) updateById([id], el => el.name === name.trim() ? el : { ...el, name: name.trim() });
    },
    groupSelection() {
      const { document } = get();
      const members = selectedElements(get()).filter(el => !el.locked);
      if (members.length < 2) return;
      const memberIds = new Set(members.map(el => el.id));
      const id = createId('group');
      const elements = document.elements.map(el => memberIds.has(el.id) ? { ...el, groupId: id } : el);
      const groups = { ...document.groups, [id]: { id, name: '分组', collapsed: false } };
      edit(dissolveSmallGroups(elements, groups, groupIds(members)));
    },
    ungroupSelection() {
      const { document } = get();
      const removed = groupIds(selectedElements(get()));
      if (!removed.size) return;
      const elements = document.elements.map(el =>
        el.groupId !== null && removed.has(el.groupId) ? { ...el, groupId: null } : el);
      const occupied = groupIds(elements);
      const groups = Object.fromEntries(Object.entries(document.groups).filter(([id]) => occupied.has(id)));
      edit({ elements, groups });
    },
    toggleGroupCollapsed(groupId) {
      const { groups } = get().document;
      if (!Object.hasOwn(groups, groupId)) return;
      const group = groups[groupId];
      edit({ groups: { ...groups, [groupId]: { ...group, collapsed: !group.collapsed } } });
    },

    beginTransaction() {
      const { history, document } = get();
      set({ history: beginHistoryTransaction(history, document) });
    },
    commitTransaction() {
      const { history, document } = get();
      set({ history: commitHistoryTransaction(history, document) });
    },
    cancelTransaction() {
      const result = cancelHistoryTransaction(get().history);
      if (result.restoreSnapshot) restore(result.history, result.restoreSnapshot);
    },
    undo: () => travelHistory('undo'),
    redo: () => travelHistory('redo'),

    setActiveTool: activeTool => set({ activeTool }),
    setSelectedIds: ids => set({ selectedIds: validIds(ids, get().document.elements) }),
    selectElementWithGroup(id, options) {
      const { document, selectedIds } = get();
      const target = document.elements.find(el => el.id === id);
      if (!target) return;
      const ids = target.groupId !== null && !target.locked && !options?.bypassGroup
        ? document.elements.filter(el => el.groupId === target.groupId && el.visible && !el.locked).map(el => el.id)
        : [id];
      set({ selectedIds: options?.additive ? [...new Set([...selectedIds, ...ids])] : ids });
    },
    selectAll() {
      set({ selectedIds: get().document.elements.filter(el => el.visible && !el.locked).map(el => el.id) });
    },
    clearSelection: () => set({ selectedIds: [] }),
    setViewport(patch) {
      const { panX, panY, zoom } = { ...get().viewport, ...patch };
      if ([panX, panY, zoom].every(Number.isFinite)) {
        set({ viewport: { panX, panY, zoom: clampZoom(zoom) } });
      }
    },
    zoomByFactor(factor, focalScreenPoint) {
      if (!Number.isFinite(factor)) return;
      const viewport = get().viewport;
      const zoom = clampZoom(viewport.zoom * factor);
      if (!focalScreenPoint) {
        set({ viewport: { ...viewport, zoom } });
        return;
      }
      const world = screenToWorld(focalScreenPoint, viewport);
      set({ viewport: {
        zoom, panX: focalScreenPoint.x - world.x * zoom, panY: focalScreenPoint.y - world.y * zoom,
      } });
    },
    zoomToFit(width, height, elements = get().document.elements) {
      const bounds = getUnionBounds(elements.filter(el => el.visible));
      if (!bounds) {
        set({ viewport: initialViewport() });
        return;
      }
      const padding = 48;
      const scaleX = bounds.width ? (width - 2 * padding) / bounds.width : Infinity;
      const scaleY = bounds.height ? (height - 2 * padding) / bounds.height : Infinity;
      const zoom = clampZoom(Math.min(scaleX, scaleY));
      const center = getElementCenter(bounds);
      set({ viewport: { zoom, panX: width / 2 - center.x * zoom, panY: height / 2 - center.y * zoom } });
    },
    setEditingElementId: editingElementId => set({ editingElementId }),

    setActiveGuides: activeGuides => set({ activeGuides }),
    setHoveredAnchor: hoveredAnchor => set({ hoveredAnchor }),
    setContextMenu: contextMenu => set({ contextMenu }),
    pushToast(type, message) {
      const toast = { id: createId('toast'), type, message };
      set(state => ({ toasts: [...state.toasts, toast] }));
    },
    dismissToast: id => set(state => ({ toasts: state.toasts.filter(toast => toast.id !== id) })),
    setPanelOpen(side, open) {
      set(side === 'left' ? { leftPanelOpen: open } : { rightPanelOpen: open });
    },
    setLeftPanelTab: leftPanelTab => set({ leftPanelTab }),
    setModalOpen(modal, open) {
      const keys = { mermaid: 'mermaidModalOpen', template: 'templateModalOpen', export: 'exportModalOpen', shortcut: 'shortcutModalOpen' } as const;
      set({ [keys[modal]]: open });
    },
  };
});

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let committedDraft = useEditorStore.getState().document;
export function retryDraftSave() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  const { draftSaveStatus } = useEditorStore.getState();
  const status = saveDraftToStorage(committedDraft);
  if (status !== draftSaveStatus) useEditorStore.setState({ draftSaveStatus: status });
}
function flushDraft() {
  if (saveTimer !== undefined) retryDraftSave();
}

const unsubscribe = useEditorStore.subscribe(({ document, history }) => {
  if (history.pendingSnapshot !== null || document === committedDraft) return;
  committedDraft = document;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushDraft, 500);
  if (typeof saveTimer === 'object') saveTimer.unref?.();
});

if (typeof window !== 'undefined') window.addEventListener('pagehide', flushDraft);
import.meta.hot?.dispose(() => {
  unsubscribe();
  if (typeof window !== 'undefined') window.removeEventListener('pagehide', flushDraft);
  flushDraft();
});
