import { forwardRef, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  shortcut?: string;
  icon: LucideIcon;
  active?: boolean;
  size?: 'normal' | 'tool';
}

/** A stable button target with the same accessible name in every toolbar. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton({
  label, shortcut, icon: Icon, active, size = 'normal', className = '', children,
  onPointerEnter, onPointerLeave, onPointerDown, onFocus, onBlur, disabled, ...props
}, forwardedRef) {
  const button = useRef<HTMLButtonElement | null>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const tooltipId = useId();
  const [hint, setHint] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const visible = hint && !dismissed && !disabled;

  useLayoutEffect(() => {
    if (!visible) return;
    function position() {
      const source = button.current;
      const target = tooltip.current;
      if (!source || !target) return;
      const rect = source.getBoundingClientRect();
      const width = target.offsetWidth;
      const height = target.offsetHeight;
      const x = Math.max(8, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 8));
      const y = rect.bottom + height + 8 < window.innerHeight ? rect.bottom + 8 : Math.max(8, rect.top - height - 8);
      target.style.left = `${x}px`;
      target.style.top = `${y}px`;
      target.dataset.theme = source.closest<HTMLElement>('[data-theme]')?.dataset.theme ?? 'light';
    }
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') setDismissed(true);
    }
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    window.addEventListener('keydown', dismiss, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('keydown', dismiss, true);
    };
  }, [visible]);

  return <>
    <button {...props} ref={node => {
      button.current = node;
      if (typeof forwardedRef === 'function') forwardedRef(node);
      else if (forwardedRef) forwardedRef.current = node;
    }} type={props.type ?? 'button'} aria-label={label}
      aria-pressed={active ?? props['aria-pressed']}
      aria-describedby={visible ? [props['aria-describedby'], tooltipId].filter(Boolean).join(' ') : props['aria-describedby']}
      disabled={disabled} className={`icon-button ${size === 'tool' ? 'tool-button' : ''} ${className}`}
      onPointerEnter={event => {
        if (event.pointerType !== 'touch') { setDismissed(false); setHint(true); }
        onPointerEnter?.(event);
      }}
      onPointerLeave={event => { setHint(false); setDismissed(false); onPointerLeave?.(event); }}
      onPointerDown={event => { setDismissed(true); onPointerDown?.(event); }}
      onFocus={event => {
        if (event.currentTarget.matches(':focus-visible')) { setDismissed(false); setHint(true); }
        onFocus?.(event);
      }}
      onBlur={event => { setHint(false); setDismissed(false); onBlur?.(event); }}>
      <Icon size={size === 'tool' ? 18 : 16} strokeWidth={1.7} aria-hidden="true" />
      {children}
    </button>
    {visible && createPortal(<div ref={tooltip} id={tooltipId} role="tooltip" className="editor-tooltip">
      <span>{label}</span>{shortcut && <kbd>{shortcut}</kbd>}
    </div>, document.body)}
  </>;
});
