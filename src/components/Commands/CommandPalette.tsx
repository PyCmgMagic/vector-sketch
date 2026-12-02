import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { canExecuteEditorCommand, executeEditorCommand, queryEditorCommands, type EditorCommandContext } from '../../commands/editorCommands';
import { useCommandPaletteStore } from '../../store/useCommandPaletteStore';
import { useEditorStore } from '../../store/useEditorStore';
import { useStyleClipboardStore } from '../../store/useStyleClipboardStore';
import { AnchoredPopover } from '../Overlays/AnchoredPopover';

export function CommandPalette(props: EditorCommandContext) {
  const mounted = useCommandPaletteStore(state => state.mounted);
  return mounted ? <OpenCommandPalette {...props} /> : null;
}

function OpenCommandPalette({ onSearch, getCanvasSize }: EditorCommandContext) {
  const palette = useCommandPaletteStore();
  const editor = useEditorStore();
  useStyleClipboardStore(state => state.snapshot);
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const commands = useMemo(() => queryEditorCommands(query), [query]);
  const context = { onSearch, getCanvasSize };
  const enabled = commands.filter(command => canExecuteEditorCommand(command.id, context));
  const active = enabled.find(command => command.id === activeId) ?? enabled[0];

  useLayoutEffect(() => {
    if (!palette.closing) inputRef.current?.focus({ preventScroll: true });
  }, [palette.closing]);
  useLayoutEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active?.id]);

  function finishClose() {
    const state = useCommandPaletteStore.getState();
    if (!state.closing) return;
    const { anchor, restoreFocus } = state;
    state.finishClose();
    if (restoreFocus && anchor?.isConnected && !anchor.disabled) anchor.focus({ preventScroll: true });
  }

  function run(id: string) {
    if (useCommandPaletteStore.getState().closing) return;
    if (!canExecuteEditorCommand(id, context)) return;
    if (commands.find(command => command.id === id)?.opensSurface) {
      // Give the destination a durable return-focus target before removing us.
      palette.anchor?.focus({ preventScroll: true });
      palette.completeClose();
      executeEditorCommand(id, context);
      return;
    }
    if (executeEditorCommand(id, context)) palette.requestClose();
  }

  return <AnchoredPopover anchor={palette.anchor} closing={palette.closing}
    theme={editor.document.canvas.theme} onRequestClose={palette.requestClose} onClosed={finishClose}
    className="w-[380px] p-2" role="dialog" label="命令菜单" id="editor-command-palette">
    <div className="mb-1 flex items-center gap-2 border-b border-(--border) px-2 pb-2 pt-1">
      <Search size={16} aria-hidden="true" className="shrink-0 text-(--muted)" />
      <input ref={inputRef} type="text" inputMode="search" role="combobox" aria-label="搜索命令" placeholder="搜索命令"
        aria-autocomplete="list" aria-expanded="true" aria-controls={listId}
        aria-activedescendant={active ? `${listId}-${active.id}` : undefined}
        value={query} onChange={event => { setQuery(event.target.value); setActiveId(''); }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!enabled.length) return;
            const index = enabled.findIndex(command => command.id === active?.id);
            setActiveId(enabled[(index + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length].id);
          } else if (event.key === 'Enter') {
            event.preventDefault();
            if (active && !event.repeat) run(active.id);
          }
        }} className="h-8 min-w-0 flex-1 bg-transparent text-sm text-(--ink) outline-none placeholder:text-(--muted)" />
      <button type="button" aria-label="关闭命令菜单" onClick={() => palette.requestClose()}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-(--muted) hover:bg-(--border) focus-visible:outline-2 focus-visible:outline-(--primary)">
        <X size={16} aria-hidden="true" />
      </button>
    </div>
    <div ref={listRef} id={listId} role="listbox" aria-label="匹配命令" className="max-h-[min(360px,60dvh)] overflow-y-auto">
      {commands.map(command => {
        const available = canExecuteEditorCommand(command.id, context);
        const selected = active?.id === command.id;
        return <button key={command.id} id={`${listId}-${command.id}`} type="button" role="option"
          aria-selected={selected} aria-disabled={!available} disabled={!available} data-command-id={command.id}
          onClick={() => run(command.id)} onPointerMove={() => { if (available) setActiveId(command.id); }}
          className={`flex min-h-10 w-full items-center justify-between gap-3 rounded-md px-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-(--primary) focus-visible:outline-offset-[-2px] disabled:opacity-40 ${selected ? 'bg-(--primary)/10 text-(--primary)' : 'text-(--ink) enabled:hover:bg-(--border)/50'}`}>
          <span className="truncate">{command.label}</span>
          {command.shortcut && <kbd className="shrink-0 font-sans text-[10px] text-(--muted)">{command.shortcut}</kbd>}
        </button>;
      })}
      {!commands.length && <p role="status" className="px-2 py-6 text-center text-sm text-(--muted)">没有匹配的命令</p>}
    </div>
  </AnchoredPopover>;
}
