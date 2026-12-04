import { useId } from 'react';
import type { FontFamilyKey } from '../../core/model/types';
import { FONT_FAMILY_STACKS } from '../../core/text/fonts';

const choices: readonly { value: FontFamilyKey; label: string }[] = [
  { value: 'sans', label: '无衬线' },
  { value: 'serif', label: '衬线' },
  { value: 'mono', label: '等宽' },
];

interface FontFamilyPickerProps {
  label: string;
  value: FontFamilyKey;
  onChange: (value: FontFamilyKey) => void;
  disabled?: boolean;
}

/** Native radios provide arrow-key selection while the cards show real glyphs. */
export function FontFamilyPicker({ label, value, onChange, disabled = false }: FontFamilyPickerProps) {
  const name = useId();
  return <div role="radiogroup" aria-label={label} aria-orientation="horizontal" className="grid grid-cols-3 gap-1.5">
    {choices.map(choice => <label key={choice.value} className="relative min-w-0">
      <input type="radio" name={name} value={choice.value} checked={value === choice.value} disabled={disabled}
        aria-label={choice.label} onChange={() => onChange(choice.value)}
        className="peer absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default" />
      <span className="pointer-events-none flex min-h-16 flex-col items-center justify-center gap-1 rounded-lg border border-(--border) bg-(--surface) px-1 py-2 text-(--ink) peer-hover:border-(--primary) peer-checked:border-(--primary) peer-checked:bg-(--primary-soft) peer-checked:text-(--primary-ink) peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--primary) peer-disabled:opacity-40">
        <span aria-hidden="true" className="text-[18px] leading-6" style={{ fontFamily: FONT_FAMILY_STACKS[choice.value] }}>Aa 字</span>
        <span className="font-sans text-xs leading-4">{choice.label}</span>
      </span>
    </label>)}
  </div>;
}
