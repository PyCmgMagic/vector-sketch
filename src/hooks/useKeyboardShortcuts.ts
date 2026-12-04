import { useEffect } from 'react';
import type { AnchorSide, ToolType } from '../core/model/types';
import { screenToWorld } from '../core/geometry/bounds';
import { captureFragment, FRAGMENT_MIME, readClipboardContent, serializeFragment } from '../core/fragments/vectorFragment';
import { canExecuteEditorCommand, executeEditorCommand } from '../commands/editorCommands';
import { insertImageFiles, transferredFiles } from '../components/Canvas/imageImport';
import { useEditorStore } from '../store/useEditorStore';
import { useCommandPaletteStore } from '../store/useCommandPaletteStore';
import { openSceneSearch } from '../store/useSceneSearchStore';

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
const arrowSides: Record<string, AnchorSide> = { ArrowUp: 'top', ArrowRight: 'right', ArrowDown: 'bottom', ArrowLeft: 'left' };

function isEditing(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('[data-editor-popover]')) return true;
  const editable = target.closest('[contenteditable]');
  return target.matches('input, textarea, select')
    || (target instanceof HTMLElement && target.isContentEditable)
    || (editable !== null && editable.getAttribute('contenteditable') !== 'false');
}

function canvasSize() {
  const canvas = document.querySelector<HTMLElement>('[data-canvas-viewport]');
  return { width: canvas?.clientWidth ?? 600, height: canvas?.clientHeight ?? 400 };
}

function canvasCenter() {
  const size = canvasSize();
  return screenToWorld({ x: size.width / 2, y: size.height / 2 }, useEditorStore.getState().viewport);
}

export function pasteCanvasText(text: string, structured = false, center = canvasCenter()): boolean {
  const content = readClipboardContent(text, structured);
  const state = useEditorStore.getState();
  if (content.kind === 'fragment') return state.insertFragment(content.fragment, center);
  if (content.kind === 'text') return state.pasteText(content.text, center);
  if (content.kind === 'invalid') state.pushToast('error', content.error);
  return false;
}

// Context-menu copy uses the system clipboard too. text/plain is the portable
// fallback when another browser/tab strips our custom MIME type.
export function copyCanvasSelection() {
  const state = useEditorStore.getState();
  try {
    const fragment = captureFragment(state.document, state.selectedIds);
    if (!fragment) return;
    const text = serializeFragment(fragment);
    state.copySelection();
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).catch(() => {
        if (!document.execCommand('copy')) state.pushToast('error', '复制失败，请按 Ctrl/⌘+C 重试');
      });
    } else if (!document.execCommand('copy')) state.pushToast('error', '复制失败，请按 Ctrl/⌘+C 重试');
  } catch (error) { state.pushToast('error', error instanceof Error ? error.message : '无法复制选区'); }
}

export async function pasteCanvasClipboard(center = canvasCenter()) {
  const { documentSession, viewport, pushToast } = useEditorStore.getState();
  const active = () => useEditorStore.getState().documentSession === documentSession;
  try {
    let text: string | undefined;
    if (navigator.clipboard?.read) {
      try {
        const items = await navigator.clipboard.read();
        const files: File[] = [];
        for (const item of items) {
          const imageType = item.types.find(type => type.startsWith('image/'));
          if (imageType) files.push(new File([await item.getType(imageType)], '剪贴板图片', { type: imageType }));
          if (text === undefined && item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text();
        }
        if (!active()) return;
        if (files.length) {
          await insertImageFiles(files, canvasSize(), { x: center.x * viewport.zoom + viewport.panX, y: center.y * viewport.zoom + viewport.panY });
          return;
        }
      } catch { /* Some browsers expose read(), but only permit readText(). */ }
    }
    text ??= await navigator.clipboard.readText();
    if (!active()) return;
    if (!text.trim()) { pushToast('info', '剪贴板没有可粘贴的内容'); return; }
    pasteCanvasText(text, false, center);
  } catch {
    if (active()) pushToast('error', '无法读取剪贴板，请在画布上按 Ctrl/⌘+V');
  }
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
      if (event.defaultPrevented || useCommandPaletteStore.getState().mounted || isEditing(event.target) || isEditing(document.activeElement)
          || state.editingElementId !== null || state.exportModalOpen || state.templateModalOpen || state.mermaidModalOpen || state.shortcutModalOpen) return;
      if (!state.selectedIds.length || !event.clipboardData) return;
      try {
        const fragment = captureFragment(state.document, state.selectedIds);
        if (!fragment) return;
        const text = serializeFragment(fragment);
        event.clipboardData.setData('text/plain', text);
        try { event.clipboardData.setData(FRAGMENT_MIME, text); } catch { /* Plain text carries the full fragment. */ }
        state.copySelection();
        event.preventDefault();
      } catch (error) {
        event.preventDefault();
        state.pushToast('error', error instanceof Error ? error.message : '无法复制选区');
      }
    }

    function paste(event: ClipboardEvent) {
      const state = useEditorStore.getState();
      if (event.defaultPrevented || useCommandPaletteStore.getState().mounted || !event.clipboardData || isEditing(event.target) || isEditing(document.activeElement)
          || state.editingElementId !== null || state.exportModalOpen || state.templateModalOpen || state.mermaidModalOpen || state.shortcutModalOpen
          || state.contextMenu) return;
      const files = transferredFiles(event.clipboardData);
      if (files.length) {
        event.preventDefault();
        void insertImageFiles(files, getCanvasSize());
      } else {
        const structured = event.clipboardData.getData(FRAGMENT_MIME);
        const text = structured || event.clipboardData.getData('text/plain');
        if (text) {
          event.preventDefault();
          pasteCanvasText(text, Boolean(structured));
        }
      }
    }

    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || useCommandPaletteStore.getState().mounted) return;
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

      if (input || state.editingElementId !== null) return;
      // A captured transform owns its selection and coordinate system until it
      // finishes. Undo remains available and cancels the in-flight transaction.
      if (state.history.pendingSnapshot !== null && !(command && ['z', 'y'].includes(key.toLowerCase()))) {
        event.preventDefault();
        return;
      }
      if (command && event.altKey && !event.shiftKey && !modal && !state.contextMenu) {
        // Use physical keys too: Option can change event.key on macOS.
        const styleKey = event.code === 'KeyC' ? 'c' : event.code === 'KeyV' ? 'v' : key.toLowerCase();
        if (styleKey === 'c' || styleKey === 'v') {
          event.preventDefault();
          if (!event.repeat && state.history.pendingSnapshot === null) {
            executeEditorCommand(styleKey === 'c' ? 'copy-style' : 'paste-style');
          }
          return;
        }
      }
      const flowSide = arrowSides[key];
      if (flowSide && !event.shiftKey && !modal && !state.contextMenu && (command !== event.altKey)) {
        event.preventDefault();
        if (!event.repeat) executeEditorCommand(`${command ? 'extend' : 'navigate'}-${flowSide}`);
        return;
      }
      if (event.altKey) return;
      if (!command && key === '?' && (!modal || modal === 'shortcut')) {
        event.preventDefault();
        if (!event.repeat) state.setModalOpen('shortcut', !state.shortcutModalOpen);
        return;
      }
      if (modal || state.contextMenu) return;

      if (!command && !event.shiftKey && key === 'Enter') {
        // Enter on an actual control must keep its native activation behavior.
        if (document.activeElement?.closest('button, a[href], [role="button"]')) return;
        if (canExecuteEditorCommand('edit-label')) {
          event.preventDefault();
          if (!event.repeat) executeEditorCommand('edit-label');
        }
        return;
      }

      if (command) {
        const letter = key.toLowerCase();
        if (event.shiftKey && letter !== 'z' && letter !== 'g') return;
        // Native clipboard events carry data synchronously and avoid permission
        // prompts. Alternate-platform shortcuts use the same system clipboard.
        const nativeClipboard = /Mac|iPhone|iPad|iPod/.test(navigator.platform) ? event.metaKey : event.ctrlKey;
        if ((letter === 'v' || letter === 'c') && nativeClipboard) return;
        const runCommand = (id: string) => { executeEditorCommand(id, { onSearch: openSceneSearch, getCanvasSize }); };
        const actions: Record<string, () => void> = {
          f: () => runCommand('search-scene'),
          z: () => runCommand(event.shiftKey ? 'redo' : 'undo'), y: () => runCommand('redo'),
          c: copyCanvasSelection, v: () => { void pasteCanvasClipboard(); }, d: () => runCommand('duplicate'),
          a: state.selectAll, g: () => runCommand(event.shiftKey ? 'ungroup' : 'group'),
          ']': () => runCommand('bring-forward'), '[': () => runCommand('send-backward'),
          s: onSave, o: onOpen,
          '0': () => runCommand('fit-content'),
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
        executeEditorCommand('delete');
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
      // The pointer controller also reapplies Shift/Alt at the last pointer position.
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
