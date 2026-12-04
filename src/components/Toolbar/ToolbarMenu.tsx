import { useLayoutEffect, useRef } from 'react';
import { Check, type LucideIcon } from 'lucide-react';
import { AnchoredPopover } from '../Overlays/AnchoredPopover';

export interface ToolbarMenuItem {
  id: string;
  label: string;
  icon: LucideIcon;
  shortcut?: string;
  checked?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
  mobileOnly?: boolean;
  opensSurface?: boolean;
  run: () => void;
}

interface ToolbarMenuProps {
  id: string;
  label: string;
  anchor: HTMLButtonElement;
  closing: boolean;
  focusLast: boolean;
  theme: 'light' | 'dark';
  items: ToolbarMenuItem[];
  onRequestClose: (restoreFocus: boolean) => void;
  onClosed: () => void;
  onSelect: (item: ToolbarMenuItem) => void;
}

/** One menu surface serves the document, view and extra-tool entry points. */
export function ToolbarMenu({ id, label, anchor, closing, focusLast, theme, items,
  onRequestClose, onClosed, onSelect }: ToolbarMenuProps) {
  const menu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (closing) return;
    const buttons = [...menu.current?.querySelectorAll<HTMLButtonElement>('button:enabled') ?? []].filter(button => button.getClientRects().length > 0);
    if (buttons?.length) (focusLast ? buttons[buttons.length - 1] : buttons[0]).focus({ preventScroll: true });
  }, [closing, focusLast]);

  return <AnchoredPopover anchor={anchor} closing={closing} theme={theme}
    onRequestClose={onRequestClose} onClosed={onClosed} className="editor-toolbar-menu w-60 p-1.5">
    <div ref={menu} id={id} role="menu" aria-label={label} onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      if (event.key === 'Tab') {
        // A portal sits after the workspace in DOM order. Continue from its
        // trigger instead of sending Tab past the entire editor.
        const controls = [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')]
          .filter(control => control.tabIndex >= 0 && !control.matches(':disabled')
            && !control.closest('[inert], [data-editor-popover]') && control.getClientRects().length > 0);
        const next = controls[controls.indexOf(anchor) + (event.shiftKey ? -1 : 1)];
        onRequestClose(false);
        anchor.focus({ preventScroll: true });
        if (next) { event.preventDefault(); next.focus({ preventScroll: true }); }
        return;
      }
      if (event.repeat && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); return; }
      const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')].filter(button => button.getClientRects().length > 0);
      if (!buttons.length) return;
      const current = buttons.findIndex(button => button === document.activeElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
        : event.key === 'ArrowDown' ? (current + 1) % buttons.length
          : event.key === 'ArrowUp' ? (current - 1 + buttons.length) % buttons.length : null;
      if (next === null) return;
      event.preventDefault();
      buttons[next].focus({ preventScroll: true });
    }}>
      {items.map(({ icon: Icon, ...item }) => <div key={item.id} className={item.mobileOnly ? 'editor-mobile-menu-item' : undefined}>
        {item.separatorBefore && <div role="separator" className="mx-2 my-1 border-t border-(--border)" />}
        <button type="button" role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
          aria-label={item.label} aria-checked={item.checked} disabled={item.disabled} tabIndex={-1}
          onClick={() => { if (!closing) onSelect({ ...item, icon: Icon }); }}
          className="flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-(--ink) outline-none hover:bg-(--chrome) focus-visible:bg-(--chrome) focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--primary) disabled:opacity-40 max-sm:min-h-11 pointer-coarse:min-h-11">
          <Icon size={16} strokeWidth={1.7} aria-hidden="true" className="shrink-0 text-(--muted)" />
          <span className="min-w-0 flex-1">{item.label}</span>
          {item.checked && <Check size={14} aria-hidden="true" className="shrink-0 text-(--primary)" />}
          {item.shortcut && <kbd className="shrink-0 font-sans text-[10px] text-(--muted)">{item.shortcut}</kbd>}
        </button>
      </div>)}
    </div>
  </AnchoredPopover>;
}
