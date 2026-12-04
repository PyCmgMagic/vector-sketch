import { Check, X } from 'lucide-react';
import { useId, useLayoutEffect, useRef } from 'react';
import { INTERFACE_PALETTES } from '../../presets/interfacePalettes';
import { useAppearanceStore } from '../../store/useAppearanceStore';
import { AnchoredPopover } from '../Overlays/AnchoredPopover';
import { IconButton } from './IconButton';

interface AppearancePickerProps {
  anchor: HTMLButtonElement;
  closing: boolean;
  onRequestClose: (restoreFocus: boolean) => void;
  onClosed: () => void;
  theme: 'light' | 'dark';
}

export function AppearancePicker({ anchor, closing, onRequestClose, onClosed, theme }: AppearancePickerProps) {
  const accent = useAppearanceStore(state => state.accent);
  const setAccent = useAppearanceStore(state => state.setAccent);
  const group = useRef<HTMLDivElement>(null);
  const radioName = useId();
  useLayoutEffect(() => {
    if (closing) return;
    group.current?.querySelector<HTMLInputElement>('input:checked')?.focus();
  }, [anchor, closing]);

  return <AnchoredPopover anchor={anchor} closing={closing} onRequestClose={onRequestClose} onClosed={onClosed}
    theme={theme} role="dialog" label="界面配色" id="editor-appearance-picker" className="w-72 p-3">
    <div className="mb-2 flex items-center justify-between pl-1">
      <h2 className="text-sm font-medium">界面配色</h2>
      <IconButton icon={X} label="关闭界面配色" onClick={() => onRequestClose(true)} />
    </div>
    <div ref={group} role="radiogroup" aria-label="界面强调色" className="grid grid-cols-2 gap-2">
      {INTERFACE_PALETTES.map(palette => {
        const colors = palette[theme];
        const selected = palette.id === accent;
        return <label key={palette.id} className="appearance-option">
          <input className="absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0" type="radio" name={radioName} value={palette.id}
            aria-label={palette.name}
            checked={selected} onChange={() => setAccent(palette.id)} />
          <span aria-hidden="true" className="appearance-option-preview" style={{ background: colors.primarySoft }}>
            <span className="size-6 rounded-md" style={{ background: colors.primary }} />
            <span className="text-sm font-medium" style={{ color: colors.primaryInk }}>Aa</span>
          </span>
          <span className="flex items-center justify-between px-2.5 py-2 text-xs">
            {palette.name}{selected && <Check size={14} aria-hidden="true" className="text-(--primary-ink)" />}
          </span>
        </label>;
      })}
    </div>
    <a href="https://www.radix-ui.com/colors" target="_blank" rel="noreferrer"
      className="mt-3 inline-block px-1 text-xs text-(--muted) underline decoration-(--border) underline-offset-4 focus-visible:outline-2 focus-visible:outline-(--primary)">
      Radix Colors
    </a>
  </AnchoredPopover>;
}
