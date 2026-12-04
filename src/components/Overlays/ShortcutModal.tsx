import { useId, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Clipboard, Layers, Maximize, MousePointer2, PanelsTopLeft, X } from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

let dialogCount = 0;
let restoreEditor: (() => void) | undefined;

// All three dialogs share focus handling, scroll locking and the canvas palette.
export function OverlayDialog({ title, onClose, children, className = '' }: DialogProps) {
  const titleId = useId();
  const theme = useEditorStore(state => state.document.canvas.theme);
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const backdropPressed = useRef(false);

  useLayoutEffect(() => {
    const trigger = document.activeElement;
    if (dialogCount++ === 0) {
      const root = document.getElementById('root');
      const previousInert = root?.inert ?? false;
      const previousOverflow = document.body.style.overflow;
      if (root) root.inert = true;
      document.body.style.overflow = 'hidden';
      restoreEditor = () => {
        if (root) root.inert = previousInert;
        document.body.style.overflow = previousOverflow;
      };
    }
    heading.current?.focus({ preventScroll: true });
    return () => {
      if (--dialogCount === 0) {
        restoreEditor?.();
        restoreEditor = undefined;
      }
      if ((trigger instanceof HTMLElement || trigger instanceof SVGElement) && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, []);

  useLayoutEffect(() => {
    function onEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing) return;
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (dialogs[dialogs.length - 1] !== panel.current) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onClose();
    }
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, [onClose]);

  return createPortal(
    <div
      data-theme={theme}
      className="fixed inset-0 z-40 grid place-items-center bg-black/45 p-3 text-(--ink) sm:p-6"
      onPointerDown={event => { backdropPressed.current = event.target === event.currentTarget; }}
      onClick={event => {
        if (event.target === event.currentTarget && backdropPressed.current) onClose();
      }}
      onKeyDown={event => {
        // Editor shortcuts must not mutate the drawing behind a dialog.
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Tab') {
          const controls = Array.from(panel.current?.querySelectorAll<HTMLElement>(
            'button:enabled, input:enabled, select:enabled, textarea:enabled, a[href], [tabindex="0"]',
          ) ?? []).filter(el => el.tabIndex >= 0 && el.getClientRects().length > 0);
          const first = controls[0];
          const last = controls.at(-1);
          if (event.shiftKey && (document.activeElement === first || document.activeElement === heading.current)) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }
      }}
      onKeyUp={event => event.stopPropagation()}
    >
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-hidden rounded-2xl border border-(--border) bg-(--surface) shadow-2xl outline-none sm:max-h-[calc(100dvh-3rem)] ${className}`}
      >
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-(--border) px-5 py-3">
          <h2 id={titleId} ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">{title}</h2>
          <button
            type="button"
            aria-label={`关闭${title}`}
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-(--chrome) focus-visible:outline-2 focus-visible:outline-(--primary)"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

// Each nested key list is one chord. Multiple chords are alternatives.
type Shortcut = [action: string, ...alternatives: string[][]];
const tools: Shortcut[] = [
  ['选择', ['V']], ['抓手', ['H']], ['矩形', ['R']], ['椭圆', ['O']], ['菱形', ['D']],
  ['直线', ['L']], ['箭头', ['A']], ['画笔', ['P']], ['文本', ['T']],
];

function ShortcutGroup({ title, icon, rows }: { title: string; icon: ReactNode; rows: Shortcut[] }) {
  return (
    <section className="mb-5 break-inside-avoid">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <span className="text-(--primary)" aria-hidden="true">{icon}</span>{title}
      </h3>
      <dl className="divide-y divide-(--border) rounded-xl border border-(--border) bg-(--chrome) px-3">
        {rows.map(([action, ...alternatives]) => (
          <div key={action} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2 text-sm">
            <dt>{action}</dt>
            <dd className="flex flex-wrap items-center gap-1">
              {alternatives.map((keys, index) => (
                <span key={keys.join('+')} className="inline-flex items-center gap-0.5">
                  {index > 0 && <span className="mr-0.5 text-xs opacity-70">或</span>}
                  {keys.map(key => (
                    <kbd key={key} className="min-w-6 rounded border border-b-2 border-(--border) bg-(--surface) px-1 py-0.5 text-center font-mono text-xs font-medium">{key}</kbd>
                  ))}
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ShortcutModal() {
  const open = useEditorStore(state => state.shortcutModalOpen);
  const setModalOpen = useEditorStore(state => state.setModalOpen);
  if (!open) return null;
  const mod = /Mac|iPad|iPhone/i.test(navigator.platform) ? '⌘' : 'Ctrl';
  return (
    <OverlayDialog title="键盘快捷键" onClose={() => setModalOpen('shortcut', false)} className="max-w-5xl">
      <div className="columns-1 gap-5 px-5 pt-5 sm:columns-2 lg:columns-3">
        <ShortcutGroup title="绘图工具" icon={<MousePointer2 size={16} />} rows={tools} />
        <ShortcutGroup title="编辑与剪贴板" icon={<Clipboard size={16} />} rows={[
          ['撤销', [mod, 'Z']], ['重做', [mod, 'Shift', 'Z'], [mod, 'Y']],
          ['复制', [mod, 'C']], ['粘贴（偏移 16 px）', [mod, 'V']],
          ['复制样式', [mod, 'Alt', 'C']], ['粘贴样式', [mod, 'Alt', 'V']],
          ['复刻', [mod, 'D']], ['全选可见且未锁定的对象', [mod, 'A']],
          ['删除选中项', ['Delete'], ['Backspace']],
          ['取消绘制或清空选区，切回选择工具', ['Esc']],
        ]} />
        <ShortcutGroup title="变换与对齐" icon={<Maximize size={16} />} rows={[
          ['延伸相连节点', [mod, '方向键']], ['沿方向选择节点', ['Alt', '方向键']],
          ['编辑选中文字或标签', ['Enter']],
          ['移动 1 px', ['↑ ↓ ← →']], ['移动 10 px', ['Shift', '方向键']],
          ['锁定水平或垂直拖动', ['Shift', '拖动']],
          ['等比缩放或按 15° / 45° 吸附', ['Shift']],
          ['从中心绘制／缩放，移动时关闭吸附', ['Alt']],
        ]} />
        <ShortcutGroup title="层级与成组" icon={<Layers size={16} />} rows={[
          ['上移一层', [mod, ']']], ['下移一层', [mod, '[']],
          ['成组', [mod, 'G']], ['解组', [mod, 'Shift', 'G']],
        ]} />
        <ShortcutGroup title="文件与视图" icon={<PanelsTopLeft size={16} />} rows={[
          ['保存 JSON', [mod, 'S']], ['打开 JSON', [mod, 'O']],
          ['查找画布内容', [mod, 'F']],
          ['命令菜单', [mod, 'K']],
          ['适应画布', [mod, '0']], ['重置为 100%', [mod, '1']],
          ['平移画布', ['滚轮／双指滑动']], ['水平平移', ['Shift', '滚轮']],
          ['围绕指针缩放', [mod, '滚轮']], ['触屏缩放与平移', ['双指捏合']],
          ['临时抓手平移', ['Space']], ['快捷键面板', ['?']],
        ]} />
      </div>
    </OverlayDialog>
  );
}
