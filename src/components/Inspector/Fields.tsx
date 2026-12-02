import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { roundCoord } from '../../core/geometry/bounds';
import type { DocumentSnapshot } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';

export const control = 'h-8 min-w-0 rounded-md border border-(--border) bg-(--surface) px-2 text-xs';
export const button = control + ' inline-flex items-center justify-center gap-1.5 hover:border-(--primary) disabled:opacity-40 disabled:hover:border-(--border)';
export const row = 'flex min-h-8 items-center justify-between gap-2';

export function SelectField(props: ComponentProps<'select'>) {
  return <span className="relative inline-grid min-w-0 items-center">
    <select {...props} className={control + ' appearance-none py-0 pr-7 leading-normal'} />
    <ChevronDown size={13} aria-hidden="true" className="pointer-events-none absolute right-2 opacity-65" />
  </span>;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-3 border-b border-(--border) px-3.5 py-3.5">
    <h3 className="text-xs font-semibold">{title}</h3>
    {children}
  </section>;
}

export function NumberField({ label, value, onCommit, min, unit, integer = false }: {
  label: string; value: number; onCommit: (value: number) => void; min?: number; unit?: string; integer?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return <label className={control + ' flex items-center gap-1.5 focus-within:border-(--primary)'}>
    <span className="shrink-0 opacity-75">{label}</span>
    <input type="number" step="any" min={min} value={draft ?? (integer ? roundCoord(value) : value)}
      className="w-full min-w-0 text-right font-mono tabular-nums" aria-label={label}
      onChange={e => setDraft(e.target.value)}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          e.stopPropagation();
          if (draft !== null) e.currentTarget.value = '';
          e.currentTarget.blur();
        }
      }}
      onBlur={e => {
        const input = e.currentTarget.valueAsNumber;
        const next = integer ? roundCoord(input) : input;
        if (draft !== null && Number.isFinite(next) && e.currentTarget.validity.valid && next !== value) {
          onCommit(next);
        }
        setDraft(null);
      }} />
    {unit && <span aria-hidden="true" className="opacity-65">{unit}</span>}
  </label>;
}

export function ColorField({ label, value, onChange }: {
  label: string; value?: string; onChange: (value: string) => void;
}) {
  const hex = value?.match(/^#([a-f\d]{3}|[a-f\d]{6})$/i)?.[1];
  const picker = hex?.length === 3 ? '#' + [...hex].map(c => c + c).join('') : '#' + (hex ?? '000000');
  return <label className="flex min-w-0 flex-1 items-center justify-between gap-2">
    <span>{label}</span>
    <span className={control + ' relative flex items-center gap-2 focus-within:outline-2 focus-within:outline-(--primary)'}>
      <span className="size-3.5 rounded-sm border border-(--border)" style={{ backgroundColor: value === 'none' ? 'transparent' : value }} />
      <span className="max-w-20 truncate font-mono text-[11px]">{value === 'none' ? '无填充' : value ?? '混合'}</span>
      <input type="color" aria-label={label} title={label} value={picker}
        onChange={e => onChange(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
    </span>
  </label>;
}

// Keep a continuous edit in one undo step, even if selection changes before blur.
export function useFieldTransaction() {
  const snapshot = useRef<DocumentSnapshot | null>(null);
  function begin() {
    const store = useEditorStore.getState();
    if (store.history.pendingSnapshot) return;
    store.beginTransaction();
    snapshot.current = useEditorStore.getState().history.pendingSnapshot;
  }
  function finish() {
    const store = useEditorStore.getState();
    if (snapshot.current && store.history.pendingSnapshot === snapshot.current) store.commitTransaction();
    snapshot.current = null;
  }
  useEffect(() => finish, []);
  return { begin, finish };
}

export function Slider({ label, value, min, max, unit, onChange }: {
  label: string; value?: number; min: number; max: number; unit: string; onChange: (value: number) => void;
}) {
  const { begin, finish } = useFieldTransaction();
  return <label className="block">
    <span className="flex justify-between">
      {label}<span className="font-mono text-[11px] tabular-nums">{value === undefined ? '混合' : value + unit}</span>
    </span>
    <input type="range" min={min} max={max} value={value ?? min}
      aria-label={label} aria-valuetext={value === undefined ? '混合' : value + unit}
      className="mt-1 block h-5 w-full accent-(--primary)"
      onPointerDown={e => {
        const store = useEditorStore.getState();
        if (!e.isPrimary || e.button !== 0 || store.history.pendingSnapshot) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        begin();
      }}
      onChange={e => onChange(e.currentTarget.valueAsNumber)}
      onPointerUp={finish} onLostPointerCapture={finish} onPointerCancel={finish} onBlur={finish} />
  </label>;
}
