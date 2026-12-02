import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown, ArrowUp, BringToFront, Check, ClipboardPaste, Copy, CopyPlus,
  Download, Grid2X2, Group, LayoutTemplate, LockKeyhole, LockKeyholeOpen,
  Magnet, Minus, Scan, SendToBack, SquareDashed, SquareStack, Trash2, Ungroup, type LucideIcon,
} from 'lucide-react';
import type { ContextMenuState } from '../../core/model/types';
import { copyCanvasSelection, pasteCanvasClipboard } from '../../hooks/useKeyboardShortcuts';
import { useEditorStore } from '../../store/useEditorStore';
import { executeEditorCommand } from '../../commands/editorCommands';

interface MenuCommand {
  label: string;
  icon: LucideIcon;
  run: () => void;
  disabled?: boolean;
  checked?: boolean | 'mixed';
  destructive?: boolean;
}

const collapsedClip = 'inset(var(--anchor-y) calc(100% - var(--anchor-x)) calc(100% - var(--anchor-y)) var(--anchor-x) round 12px)';
const expandedClip = 'inset(0px 0px 0px 0px round 12px)';
const enabledItems = 'button:not(:disabled)';

function navigate(event: KeyboardEvent<HTMLDivElement>) {
  event.stopPropagation();
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(enabledItems)];
  const index = buttons.findIndex(button => button === document.activeElement);
  let next: number;
  switch (event.key) {
    case 'ArrowDown': next = (index + 1) % buttons.length; break;
    case 'ArrowUp': next = (index - 1 + buttons.length) % buttons.length; break;
    case 'Home': next = 0; break;
    case 'End': next = buttons.length - 1; break;
    default: return;
  }
  event.preventDefault();
  buttons[next]?.focus();
}

function OpenMenu({ menu }: { menu: ContextMenuState }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const canvas = useEditorStore(state => state.document.canvas);
  const elements = useEditorStore(state => state.document.elements);
  const selectedIds = useEditorStore(state => state.selectedIds);
  const actions = useEditorStore.getState();
  const targetIndex = elements.findIndex(el => el.id === menu.targetElementId);
  const target = elements[targetIndex];

  useLayoutEffect(() => {
    if (menu.targetElementId === null) return;
    const state = useEditorStore.getState();
    if (!state.document.elements.some(el => el.id === menu.targetElementId)) {
      state.setContextMenu(null);
    } else if (!state.selectedIds.includes(menu.targetElementId)) {
      state.selectElementWithGroup(menu.targetElementId);
    }
  }, [menu, target]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const content = contentRef.current;
    if (!panel || !content) return;
    const previousFocus = document.activeElement;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let closing = false;
    let closeTimer: ReturnType<typeof setTimeout> | undefined;

    function position() {
      if (!panel) return;
      const { width, height } = panel.getBoundingClientRect();
      const left = Math.max(8, Math.min(menu.screenX, window.innerWidth - width - 8));
      const top = Math.max(8, Math.min(menu.screenY, window.innerHeight - height - 8));
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
      panel.style.setProperty('--anchor-x', `${Math.min(width, Math.max(0, menu.screenX - left))}px`);
      panel.style.setProperty('--anchor-y', `${Math.min(height, Math.max(0, menu.screenY - top))}px`);
    }
    function finish() {
      const state = useEditorStore.getState();
      if (state.contextMenu === menu) state.setContextMenu(null);
    }
    function close(immediate: boolean) {
      if (immediate || reduced.matches) {
        finish();
        return;
      }
      if (closing || !panel || !content) return;
      closing = true;
      panel.style.pointerEvents = 'none';
      panel.style.transitionDuration = '100ms';
      panel.style.clipPath = collapsedClip;
      content.style.opacity = '0';
      closeTimer = setTimeout(finish, 100);
    }
    function outside(event: Event) {
      if (event.target instanceof Node && !panel?.contains(event.target)) close(false);
    }
    function handleKey(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        close(true);
      } else if (event.key === 'Tab') {
        close(true);
      }
    }
    function preferenceChanged() {
      if (closing && reduced.matches) finish();
    }

    position();
    // Flush the collapsed shape once so that opening and reversal start at
    // the current visual bounds without scaling labels or icons.
    if (!panel.style.clipPath) {
      panel.style.clipPath = collapsedClip;
      panel.getBoundingClientRect();
    }
    panel.style.transitionDuration = '155ms';
    panel.style.pointerEvents = 'auto';
    panel.style.clipPath = expandedClip;
    content.style.opacity = '1';
    (panel.querySelector<HTMLButtonElement>(enabledItems) ?? panel).focus({ preventScroll: true });
    const observer = new ResizeObserver(position);
    observer.observe(panel);
    window.addEventListener('resize', position);
    window.addEventListener('keydown', handleKey, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('click', outside, true);
    reduced.addEventListener('change', preferenceChanged);
    return () => {
      clearTimeout(closeTimer);
      observer.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('keydown', handleKey, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('click', outside, true);
      reduced.removeEventListener('change', preferenceChanged);
      if (panel.contains(document.activeElement)
          && (previousFocus instanceof HTMLElement || previousFocus instanceof SVGElement)
          && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [menu]);

  const paste: MenuCommand = {
    label: '粘贴', icon: ClipboardPaste, run: () => { void pasteCanvasClipboard(menu.worldPoint); },
  };
  let groups: MenuCommand[][];
  if (target) {
    const selection = new Set(selectedIds);
    const selected = elements.filter(el => selection.has(el.id));
    const editable = selected.filter(el => !el.locked);
    const shadowTargets = editable.length ? editable : selected;
    const shadowCount = shadowTargets.filter(el => el.style.shadow).length;
    const allShadowed = shadowCount > 0 && shadowCount === shadowTargets.length;
    const atTop = target.locked || targetIndex === elements.length - 1;
    const atBottom = target.locked || targetIndex === 0;
    groups = [
      [
        { label: '复制', icon: Copy, run: copyCanvasSelection },
        paste,
        { label: '复刻', icon: CopyPlus, run: () => { executeEditorCommand('duplicate'); } },
      ],
      [
        { label: '置于顶层', icon: BringToFront, run: () => actions.reorderElement(target.id, 'front'), disabled: atTop },
        { label: '上移一层', icon: ArrowUp, run: () => actions.reorderElement(target.id, 'forward'), disabled: atTop },
        { label: '下移一层', icon: ArrowDown, run: () => actions.reorderElement(target.id, 'backward'), disabled: atBottom },
        { label: '置于底层', icon: SendToBack, run: () => actions.reorderElement(target.id, 'back'), disabled: atBottom },
      ],
      [
        {
          label: '柔和投影', icon: SquareStack, disabled: !editable.length,
          checked: shadowCount > 0 && !allShadowed ? 'mixed' : allShadowed,
          run: () => actions.updateElements(selectedIds, el => el.style.shadow === !allShadowed
            ? el : { ...el, style: { ...el.style, shadow: !allShadowed } }),
        },
        { label: '成组', icon: Group, run: () => { executeEditorCommand('group'); }, disabled: editable.length < 2 },
        { label: '解组', icon: Ungroup, run: () => { executeEditorCommand('ungroup'); }, disabled: !selected.some(el => el.groupId !== null) },
        { label: target.locked ? '解锁' : '锁定', icon: target.locked ? LockKeyholeOpen : LockKeyhole, run: () => actions.toggleElementLocked(target.id) },
      ],
      [
        { label: '仅导出选中项', icon: Download, run: () => { executeEditorCommand('export-selection'); } },
        { label: '删除', icon: Trash2, run: () => { executeEditorCommand('delete'); }, disabled: !editable.length, destructive: true },
      ],
    ];
  } else {
    groups = [
      [paste, { label: '全选', icon: SquareDashed, run: actions.selectAll }],
      [
        { label: '重置为 100%', icon: Scan, run: () => actions.setViewport({ zoom: 1 }) },
        { label: '切换网格', icon: Grid2X2, checked: canvas.gridEnabled, run: () => { executeEditorCommand('toggle-grid'); } },
        { label: '切换智能吸附', icon: Magnet, checked: canvas.snapEnabled, run: () => { executeEditorCommand('toggle-snap'); } },
      ],
      [{ label: '打开模板库', icon: LayoutTemplate, run: () => actions.setModalOpen('template', true) }],
    ];
  }

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-40 drop-shadow-xl" data-theme={canvas.theme}>
      <div
        ref={panelRef}
        role="menu"
        aria-label={target ? '元素菜单' : '画布菜单'}
        tabIndex={-1}
        onKeyDown={navigate}
        onKeyUp={event => event.stopPropagation()}
        onContextMenu={event => event.preventDefault()}
        className="pointer-events-auto absolute max-h-[calc(100dvh-16px)] w-48 max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-xl border border-(--border) bg-(--surface) p-1 text-(--ink) outline-none transition-[clip-path] ease-out motion-reduce:transition-none"
      >
        <div ref={contentRef} className="divide-y divide-(--border) opacity-0 transition-opacity duration-100 motion-reduce:transition-none">
          {groups.map(group => (
            <div key={group[0].label} role="group" className="py-1 first:pt-0 last:pb-0">
              {group.map(({ label, icon: Icon, run, disabled, checked, destructive }) => (
                <button
                  key={label}
                  type="button"
                  role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                  aria-checked={checked}
                  disabled={disabled}
                  tabIndex={-1}
                  onClick={() => {
                    actions.setContextMenu(null);
                    run();
                  }}
                  className={`flex min-h-8 w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left text-sm outline-none hover:bg-(--chrome) focus-visible:bg-(--chrome) focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-(--primary) disabled:opacity-40 pointer-coarse:min-h-10 ${destructive ? 'text-red-600 [[data-theme=dark]_&]:text-red-400' : ''}`}
                >
                  <Icon aria-hidden="true" size={15} strokeWidth={1.7} />
                  {label}
                  {checked === true && <Check aria-hidden="true" size={14} className="ml-auto text-(--primary)" />}
                  {checked === 'mixed' && <Minus aria-hidden="true" size={14} className="ml-auto text-(--primary)" />}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function ContextMenu() {
  const menu = useEditorStore(state => state.contextMenu);
  return menu ? <OpenMenu menu={menu} /> : null;
}
