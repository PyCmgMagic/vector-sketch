import { useEffect } from 'react';
import type { ToolType } from '../core/model/types';
import { reorderSelection } from '../components/LayerPanel/layerOrder';
import { insertImageFiles, transferredFiles } from '../components/Canvas/imageImport';
import { useEditorStore } from '../store/useEditorStore';

interface KeyboardShortcutOptions {
  onSave: () => void;
  onOpen: () => void;
  getCanvasSize: () => { width: number; height: number };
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

// The native copy event writes useful text for other apps and replaces a
// previously copied system image. Keep our rich shapes in the editor clipboard.
export function copyCanvasSelection() {
  if (!document.execCommand('copy')) useEditorStore.getState().copySelection();
}

export function useKeyboardShortcuts({
  onSave, onOpen, getCanvasSize,
}: KeyboardShortcutOptions) {
  useEffect(() => {
    let toolBeforeSpace: ToolType | null = null;

    function releaseHand() {
      const state = useEditorStore.getState();
      if (toolBeforeSpace !== null && state.activeTool === 'hand') state.setActiveTool(toolBeforeSpace);
      toolBeforeSpace = null;
    }

    function copy(event: ClipboardEvent) {
      const state = useEditorStore.getState();
      if (event.defaultPrevented || isEditing(event.target) || isEditing(document.activeElement)
          || state.editingElementId !== null || state.exportModalOpen || state.templateModalOpen || state.mermaidModalOpen || state.shortcutModalOpen) return;
      if (!state.selectedIds.length || !event.clipboardData) return;
      state.copySelection();
      const { clipboard } = useEditorStore.getState();
      if (!clipboard) return;
      event.clipboardData.setData('text/plain', clipboard.elements.map(el => el.name).join('\n'));
      event.preventDefault();
    }

    function paste(event: ClipboardEvent) {
      const state = useEditorStore.getState();
      if (event.defaultPrevented || !event.clipboardData || isEditing(event.target) || isEditing(document.activeElement)
          || state.editingElementId !== null || state.exportModalOpen || state.templateModalOpen || state.mermaidModalOpen || state.shortcutModalOpen
          || state.contextMenu) return;
      const files = transferredFiles(event.clipboardData);
      if (files.length) {
        event.preventDefault();
        void insertImageFiles(files, getCanvasSize());
      } else if (state.clipboard) {
        event.preventDefault();
        state.pasteClipboard();
      }
    }

    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      const state = useEditorStore.getState();
      const { key } = event;
      const command = event.metaKey || event.ctrlKey;
      const input = isEditing(document.activeElement) || isEditing(event.target);
      const modal = state.shortcutModalOpen ? 'shortcut'
        : state.exportModalOpen ? 'export' : state.templateModalOpen ? 'template' : state.mermaidModalOpen ? 'mermaid' : null;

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
        // Let the platform send clipboardData on its normal paste shortcut.
        // Preserve the alternate Ctrl/⌘ shortcut for the editor clipboard.
        const nativePaste = /Mac|iPhone|iPad|iPod/.test(navigator.platform) ? event.metaKey : event.ctrlKey;
        if (letter === 'v' && nativePaste) return;
        const actions: Record<string, () => void> = {
          z: event.shiftKey ? state.redo : state.undo, y: state.redo,
          c: copyCanvasSelection, v: state.pasteClipboard, d: state.duplicateSelection,
          a: state.selectAll, g: event.shiftKey ? state.ungroupSelection : state.groupSelection,
          ']': () => reorderSelection('forward'), '[': () => reorderSelection('backward'),
          s: onSave, o: onOpen,
          '0': () => {
            const { width, height } = getCanvasSize();
            state.zoomToFit(width, height);
          },
          '1': () => {
            const { width, height } = getCanvasSize();
            state.zoomByFactor(1 / state.viewport.zoom, { x: width / 2, y: height / 2 });
          },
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
    window.addEventListener('copy', copy);
    window.addEventListener('paste', paste);
    window.addEventListener('blur', releaseHand);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('copy', copy);
      window.removeEventListener('paste', paste);
      window.removeEventListener('blur', releaseHand);
      releaseHand();
    };
  }, [onOpen, onSave, getCanvasSize]);
}
