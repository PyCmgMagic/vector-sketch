import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const collapsed = 'inset(var(--origin-y) calc(100% - var(--origin-x)) calc(100% - var(--origin-y)) var(--origin-x) round 8px)';
const expanded = 'inset(0px 0px 0px 0px round 8px)';

export interface AnchoredPopoverProps {
  anchor: HTMLButtonElement | null;
  closing: boolean;
  theme: 'light' | 'dark';
  onRequestClose: (restoreFocus: boolean) => void;
  onClosed: () => void;
  children: ReactNode;
  className?: string;
  role?: 'dialog' | 'group';
  label?: string;
  id?: string;
}

// The background changes shape, while controls retain their size. Keeping the
// element mounted during closing lets a quick reopen reverse the live transition.
export function AnchoredPopover({ anchor, closing, theme, onRequestClose, onClosed, children,
  className = 'w-60 p-3', role, label, id }: AnchoredPopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onRequestClose, onClosed });
  callbacks.current = { onRequestClose, onClosed };

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const content = contentRef.current;
    if (!panel || !content || !anchor) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer: ReturnType<typeof setTimeout> | undefined;
    function position() {
      if (!panel || !anchor?.isConnected) return;
      const source = anchor.getBoundingClientRect();
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      const x = Math.max(8, Math.min(source.left, window.innerWidth - width - 8));
      const below = source.bottom + 6;
      const y = Math.max(8, Math.min(below + height <= window.innerHeight - 8 ? below : source.top - height - 6, window.innerHeight - height - 8));
      panel.style.left = `${x}px`; panel.style.top = `${y}px`;
      panel.style.setProperty('--origin-x', `${Math.max(0, Math.min(width, source.left + source.width / 2 - x))}px`);
      panel.style.setProperty('--origin-y', `${Math.max(0, Math.min(height, source.top + source.height / 2 - y))}px`);
    }
    position();
    if (!panel.style.clipPath) {
      panel.style.clipPath = collapsed;
      panel.getBoundingClientRect();
    }
    panel.style.transitionDuration = closing ? '120ms' : '155ms';
    panel.style.pointerEvents = closing ? 'none' : 'auto';
    panel.style.clipPath = closing ? collapsed : expanded;
    content.style.opacity = closing ? '0' : '1';
    if (closing) timer = setTimeout(() => callbacks.current.onClosed(), reduced.matches ? 0 : 125);
    function preferenceChanged() {
      if (closing && reduced.matches) { clearTimeout(timer); callbacks.current.onClosed(); }
    }
    function outside(event: PointerEvent) {
      if (!closing && event.target instanceof Node && !panel?.contains(event.target) && !anchor?.contains(event.target)) callbacks.current.onRequestClose(false);
    }
    function key(event: KeyboardEvent) {
      if (event.isComposing || event.keyCode === 229) return;
      if (!closing && event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation(); callbacks.current.onRequestClose(true);
      }
    }
    function focusLeft(event: FocusEvent) {
      if (!closing && event.target instanceof Node && !panel?.contains(event.target) && !anchor?.contains(event.target)) callbacks.current.onRequestClose(false);
    }
    const observer = new ResizeObserver(position);
    observer.observe(panel);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    window.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', focusLeft);
    reduced.addEventListener('change', preferenceChanged);
    return () => {
      clearTimeout(timer); observer.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', focusLeft);
      reduced.removeEventListener('change', preferenceChanged);
    };
  }, [anchor, closing]);

  return createPortal(<div ref={panelRef} id={id} role={role} aria-label={label}
    aria-modal={role === 'dialog' ? false : undefined} data-theme={theme} data-editor-popover
    onKeyDown={event => event.stopPropagation()} onKeyUp={event => event.stopPropagation()}
    className={`fixed z-40 max-h-[calc(100dvh-16px)] max-w-[calc(100vw-16px)] overflow-y-auto rounded-lg border border-(--border) bg-(--surface) text-(--ink) shadow-xl transition-[clip-path] ease-out motion-reduce:transition-none ${className}`}>
    <div ref={contentRef} className="opacity-0 transition-opacity duration-100 motion-reduce:transition-none">{children}</div>
  </div>, document.body);
}
