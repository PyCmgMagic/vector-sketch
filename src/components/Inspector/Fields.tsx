import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { roundCoord } from '../../core/geometry/bounds';
import type { DocumentSnapshot } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { MAX_CANVAS_COORDINATE } from '../../core/model/validator';

export const control = 'h-8 min-w-0 rounded-lg border border-transparent bg-(--control) px-2.5 text-[13px] text-(--ink) outline-none focus-visible:border-(--primary) focus-visible:ring-2 focus-visible:ring-(--primary-soft)';
export const button = control + ' inline-flex items-center justify-center gap-1.5 transition-colors hover:bg-(--hover) disabled:pointer-events-none disabled:opacity-40 aria-pressed:bg-(--primary-soft) aria-pressed:text-(--primary) motion-reduce:transition-none';
export const row = 'flex min-h-8 items-center justify-between gap-2';

export function SelectField(props: ComponentProps<'select'>) {
  return <span className="relative inline-grid min-w-0 items-center">
    <select {...props} className={control + ' appearance-none py-0 pr-7 leading-normal'} />
    <ChevronDown size={13} aria-hidden="true" className="pointer-events-none absolute right-2 opacity-65" />
  </span>;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-3 px-4 py-3.5">
    <h3 className="editor-section-title">{title}</h3>
    {children}
  </section>;
}

export function Disclosure({ title, children, compact = false, defaultOpen = false }: {
  title: string; children: ReactNode; compact?: boolean; defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return <details open={open} onToggle={event => setOpen(event.currentTarget.open)}
    className={compact ? '' : 'border-t border-(--border)/70'}>
    <summary aria-label={title} onKeyDown={event => {
      if (['Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) event.stopPropagation();
    }}
      className={`editor-disclosure-title flex cursor-pointer list-none items-center justify-between gap-2 text-(--muted) outline-none hover:text-(--ink) focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--primary) [&::-webkit-details-marker]:hidden ${compact ? 'min-h-7 rounded-md' : 'min-h-11 px-4'}`}>
      {title}<ChevronDown size={13} aria-hidden="true" className={'shrink-0' + (open ? ' rotate-180' : '')} />
    </summary>
    <div className={compact ? 'space-y-3 pt-2' : 'space-y-3 px-4 pb-4'}>{children}</div>
  </details>;
}

export function NumberField({ label, value, onCommit, min, unit, integer = false }: {
  label: string; value: number; onCommit: (value: number) => void; min?: number; unit?: string; integer?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return <label className={control + ' flex items-center gap-1.5 focus-within:border-(--primary)'}>
    <span className="shrink-0 text-(--muted)">{label}</span>
    <input type="number" step="any" min={min} value={draft ?? (integer ? roundCoord(value) : value)}
      className="w-full min-w-0 bg-transparent text-right font-mono text-xs tabular-nums outline-none" aria-label={label}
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
        const input = Math.max(-MAX_CANVAS_COORDINATE, Math.min(MAX_CANVAS_COORDINATE, e.currentTarget.valueAsNumber));
        const next = integer ? roundCoord(input) : input;
        if (draft !== null && Number.isFinite(next) && e.currentTarget.validity.valid && next !== value) {
          onCommit(next);
        }
        setDraft(null);
      }} />
    {unit && <span aria-hidden="true" className="opacity-65">{unit}</span>}
  </label>;
}

export function ColorField({ label, value, onChange, swatches }: {
  label: string; value?: string; onChange: (value: string) => void; swatches?: readonly string[];
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const hex = value?.match(/^#([a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/i)?.[1];
  const picker = hex && hex.length <= 4 ? '#' + [...hex.slice(0, 3)].map(c => c + c).join('') : '#' + (hex?.slice(0, 6) ?? '000000');
  function commit() {
    const candidate = draft?.trim();
    if (draft === null) return;
    if (candidate && /^#?([a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/i.test(candidate)) {
      const digits = candidate.replace(/^#/, '');
      const next = '#' + (digits.length <= 4 ? [...digits].map(char => char + char).join('') : digits).toUpperCase();
      if (next !== value?.toUpperCase()) onChange(next);
      setDraft(null); setInvalid(false);
    } else setInvalid(true);
  }
  return <div className="min-w-0 flex-1 space-y-2">
    <div className="flex min-w-0 items-center justify-between gap-2">
      <span>{label}</span>
      <span className={control + ' flex w-[120px] items-center gap-2 px-2 focus-within:border-(--primary)'}>
        <label className="relative size-6 shrink-0 cursor-pointer overflow-hidden rounded border border-(--border)"
          style={{ backgroundColor: value === 'none' ? 'transparent' : value }}>
          {value === 'none' && <span aria-hidden="true" className="absolute top-1/2 -left-1 h-px w-6 -rotate-45 bg-(--muted)" />}
          <input type="color" aria-label={label} title={label} value={picker}
            onChange={e => { setDraft(null); setInvalid(false); onChange(e.target.value); }} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
        <input type="text" aria-label={label + '数值'} aria-invalid={invalid} spellCheck={false} value={draft ?? (value === 'none' ? '无填充' : value ?? '混合')}
          className="w-full min-w-0 bg-transparent font-mono text-[11px] uppercase outline-none"
          onFocus={event => event.currentTarget.select()} onChange={event => { setDraft(event.target.value); setInvalid(false); }} onBlur={commit}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') { event.stopPropagation(); setDraft(null); setInvalid(false); }
          }} />
      </span>
    </div>
    {invalid && <span role="alert" className="block text-[11px] text-red-600 dark:text-red-400">请输入颜色，如 #336699</span>}
    {swatches && <div role="group" aria-label={label + '常用颜色'} className="flex gap-1.5">
      {swatches.map(color => <button key={color} type="button" aria-label={`${label} ${color}`}
        aria-pressed={value?.toUpperCase() === color.toUpperCase()} title={color}
        className="h-6 min-w-0 flex-1 rounded-md border border-(--border) outline-none outline-offset-2 hover:outline hover:outline-1 hover:outline-(--muted) focus-visible:outline-2 focus-visible:outline-(--primary) aria-pressed:outline-2 aria-pressed:outline-(--primary)"
        style={{ backgroundColor: color }} onClick={() => { setDraft(null); setInvalid(false); onChange(color); }} />)}
    </div>}
  </div>;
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
      {label}<span className="font-mono text-xs tabular-nums">{value === undefined ? '混合' : value + unit}</span>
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
