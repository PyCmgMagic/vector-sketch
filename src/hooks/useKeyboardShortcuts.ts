import { useEffect } from 'react';
import type { ToolType } from '../core/model/types';
import { reorderSelection } from '../components/LayerPanel/layerOrder';
import { openLocalDocument, saveLocalDocument } from '../components/Toolbar/documentFiles';
import { useEditorStore } from '../store/useEditorStore';

interface KeyboardShortcutOptions {
  onSave?: () => void;
  onOpen?: () => void;
  getCanvasSize?: () => { width: number; height: number };
}

const toolsByKey = new Map<string, ToolType>([
  ['v', 'select'], ['h', 'hand'], ['r', 'rect'], ['o', 'ellipse'], ['d', 'diamond'],
  ['l', 'line'], ['a', 'arrow'], ['p', 'freehand'], ['t', 'text'],
]);

const arrows = new Map([
  ['ArrowUp', [0, -1]], ['ArrowDown', [0, 1]],
  ['ArrowLeft', [-1, 0]], ['ArrowRight', [1, 0]],
]);

function isEditing(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const editable = target.closest('[contenteditable]');
  return target.matches('input, textarea, select')
    || (target instanceof HTMLElement && target.isContentEditable)
    || (editable !== null && editable.getAttribute('contenteditable') !== 'false');
}

function measureCanvas() {
  const canvas = document.querySelector('[data-canvas-viewport], .canvas-no-select');
  const bounds = canvas?.getBoundingClientRect();
  return bounds?.width && bounds.height ? bounds : { width: window.innerWidth, height: window.innerHeight };
}

export function useKeyboardShortcuts({
  onSave = saveLocalDocument, onOpen = openLocalDocument, getCanvasSize = measureCanvas,
}: KeyboardShortcutOptions = {}) {
  useEffect(() => {
    let toolBeforeSpace: ToolType | null = null;

    function releaseHand() {
      const state = useEditorStore.getState();
      if (toolBeforeSpace !== null && state.activeTool === 'hand') state.setActiveTool(toolBeforeSpace);
      toolBeforeSpace = null;
    }

    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      const state = useEditorStore.getState();
      const { key } = event;
      const command = event.metaKey || event.ctrlKey;
      const input = isEditing(document.activeElement) || isEditing(event.target);
      const modal = state.shortcutModalOpen ? 'shortcut'
        : state.exportModalOpen ? 'export' : state.templateModalOpen ? 'template' : null;

      if (key === 'Escape') {
        if (event.repeat) return;
        event.preventDefault();
        releaseHand();
        if (modal) state.setModalOpen(modal, false);
        else if (state.contextMenu) state.setContextMenu(null);
        else if (input || state.editingElementId !== null) {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          if (state.editingElementId !== null) state.setEditingElementId(null);
        } else {
          state.cancelTransaction();
          state.clearSelection();
          state.setActiveTool('select');
          state.setActiveGuides([]);
          state.setHoveredAnchor(null);
        }
        return;
      }

      if (input || state.editingElementId !== null || event.altKey) return;
      if (!command && key === '?' && (!modal || modal === 'shortcut')) {
        event.preventDefault();
        if (!event.repeat) state.setModalOpen('shortcut', !state.shortcutModalOpen);
        return;
      }
      if (modal || state.contextMenu) return;

      if (command) {
        const letter = key.toLowerCase();
        if (event.shiftKey && letter !== 'z' && letter !== 'g') return;
        const actions: Record<string, () => void> = {
          z: event.shiftKey ? state.redo : state.undo, y: state.redo,
          c: state.copySelection, v: state.pasteClipboard, d: state.duplicateSelection,
          a: state.selectAll, g: event.shiftKey ? state.ungroupSelection : state.groupSelection,
          ']': () => reorderSelection('forward'), '[': () => reorderSelection('backward'),
          s: onSave, o: onOpen,
          '0': () => {
            const { width, height } = getCanvasSize();
            state.zoomToFit(width, height);
          },
          '1': () => state.setViewport({ zoom: 1 }),
        };
        if (Object.hasOwn(actions, letter)) {
          event.preventDefault();
          if (!event.repeat) actions[letter]();
        }
        return;
      }

      const direction = arrows.get(key);
      if (direction) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        state.moveSelection(direction[0] * step, direction[1] * step);
        return;
      }
      if (event.shiftKey) return;
      if (key === 'Delete' || key === 'Backspace') {
        event.preventDefault();
        state.deleteElements();
      } else if (key === ' ') {
        // Keep Space activation on keyboard-focused buttons and links.
        if (document.activeElement?.closest('button, a[href], [role="button"]')) return;
        event.preventDefault();
        if (!event.repeat && toolBeforeSpace === null) {
          toolBeforeSpace = state.activeTool;
          state.setActiveTool('hand');
        }
      } else {
        const tool = toolsByKey.get(key.toLowerCase());
        if (tool) {
          event.preventDefault();
          toolBeforeSpace = null;
          state.setActiveTool(tool);
        }
      }
      // Shift and Alt are read directly from the canvas pointer events.
    }

    function keyup(event: KeyboardEvent) {
      if (event.key === ' ') releaseHand();
    }

    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', releaseHand);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', releaseHand);
      releaseHand();
    };
  }, [onOpen, onSave, getCanvasSize]);
}
