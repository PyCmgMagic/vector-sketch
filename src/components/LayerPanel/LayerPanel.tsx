import { useMemo, useState } from 'react';
import {
  ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, ChevronDown, ChevronRight,
  Folder, FolderOpen, Group, Layers, Search, Ungroup, type LucideIcon,
} from 'lucide-react';
import type { CanvasElement, ElementGroup, ZOrderAction } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { LayerRow, iconButton, layerTypes } from './LayerRow';
import { reorderSelection } from './layerOrder';

const orderButtons: { action: ZOrderAction; label: string; icon: LucideIcon }[] = [
  { action: 'front', label: '置顶', icon: ArrowUpToLine },
  { action: 'forward', label: '上移一层', icon: ArrowUp },
  { action: 'backward', label: '下移一层', icon: ArrowDown },
  { action: 'back', label: '置底', icon: ArrowDownToLine },
];

type GroupBranch = { kind: 'group'; group: ElementGroup; members: CanvasElement[] };
type Entry = GroupBranch | { kind: 'element'; element: CanvasElement };

function buildOutline(elements: CanvasElement[], groups: Record<string, ElementGroup>) {
  const outline: Entry[] = [];
  const branches = new Map<string, GroupBranch>();
  for (let i = elements.length - 1; i >= 0; i--) {
    const element = elements[i];
    const group = element.groupId !== null && groups[element.groupId];
    if (!group) {
      outline.push({ kind: 'element', element });
      continue;
    }
    let branch = branches.get(group.id);
    if (!branch) {
      branch = { kind: 'group', group, members: [] };
      branches.set(group.id, branch);
      outline.push(branch);
    }
    branch.members.push(element);
  }
  return outline;
}

function PanelContents() {
  const elements = useEditorStore(state => state.document.elements);
  const groups = useEditorStore(state => state.document.groups);
  const theme = useEditorStore(state => state.document.canvas.theme);
  const selectedIds = useEditorStore(state => state.selectedIds);
  const [search, setSearch] = useState('');
  const [foldedMatches, setFoldedMatches] = useState<Set<string>>(() => new Set());
  const query = search.trim().toLowerCase();
  const outline = useMemo(() => buildOutline(elements, groups), [elements, groups]);
  const selection = new Set(selectedIds);
  const selected = elements.filter(element => selection.has(element.id));
  const movable = selected.filter(element => !element.locked);
  const frontStart = elements.length - movable.length;
  const canRaise = movable.some((element, i) => element !== elements[frontStart + i]);
  const canLower = movable.some((element, i) => element !== elements[i]);
  const store = useEditorStore.getState;

  function matches(element: CanvasElement) {
    return element.name.toLowerCase().includes(query)
      || element.type.includes(query) || layerTypes[element.type].name.includes(query);
  }
  function renderElement(element: CanvasElement) {
    return <LayerRow key={'element-' + element.id} element={element} selected={selection.has(element.id)} />;
  }
  function toggle(group: ElementGroup) {
    if (!query) {
      store().toggleGroupCollapsed(group.id);
      return;
    }
    // A search reveals matching children without changing saved fold states.
    setFoldedMatches(previous => {
      const next = new Set(previous);
      if (next.has(group.id)) next.delete(group.id);
      else next.add(group.id);
      return next;
    });
  }
  const rows = outline.map(entry => {
    if (entry.kind === 'element') return matches(entry.element) ? renderElement(entry.element) : null;
    const { group, members } = entry;
    const matching = group.name.toLowerCase().includes(query) ? members : members.filter(matches);
    if (!matching.length) return null;
    const collapsed = query ? foldedMatches.has(group.id) : group.collapsed;
    const selectable = members.filter(element => element.visible && !element.locked);
    const selectedGroup = selectable.length > 0 && selectable.every(element => selection.has(element.id));
    const Chevron = collapsed ? ChevronRight : ChevronDown;
    const FolderIcon = collapsed ? Folder : FolderOpen;
    const toggleLabel = (collapsed ? '展开 ' : '折叠 ') + group.name;
    return (
      <li key={'group-' + group.id}>
        <div className="flex h-8 items-center rounded-md data-[selected=true]:bg-[color-mix(in_srgb,var(--primary)_13%,transparent)]"
          data-selected={selectedGroup}>
          <button type="button" className={iconButton} aria-expanded={!collapsed}
            aria-label={toggleLabel} title={toggleLabel} onClick={() => toggle(group)}>
            <Chevron size={14} aria-hidden="true" />
          </button>
          <button type="button" className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded pr-2 text-left font-medium focus-visible:outline-2 focus-visible:outline-[var(--primary)]"
            aria-label={'选择分组 ' + group.name} title={group.name} aria-pressed={selectedGroup}
            disabled={!selectable.length}
            onClick={event => store().selectElementWithGroup(selectable[0].id, { additive: event.shiftKey })}>
            <FolderIcon size={15} aria-hidden="true" className="shrink-0 opacity-65" />
            <span className="truncate">{group.name}</span>
            <span className="ml-auto text-[11px] tabular-nums opacity-60">{members.length}</span>
          </button>
        </div>
        {!collapsed && <ul aria-label={group.name} className="ml-3 border-l border-[var(--border)] pl-1">{matching.map(renderElement)}</ul>}
      </li>
    );
  }).filter(row => row !== null);

  return (
    <aside aria-label="图层大纲" data-theme={theme}
      className="flex h-full min-h-0 w-[248px] max-w-full shrink-0 flex-col border-r border-[var(--border)] bg-[var(--chrome)] text-xs text-[var(--ink)]">
      <header className="border-b border-[var(--border)] px-3 py-3">
        <div className="mb-2.5 flex items-center gap-2">
          <Layers size={15} aria-hidden="true" />
          <h2 className="font-semibold">图层</h2>
          <span aria-label={'共 ' + elements.length + ' 个元素'} className="ml-auto tabular-nums opacity-65">{elements.length}</span>
        </div>
        <label className="flex h-8 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 focus-within:border-[var(--primary)]">
          <Search size={14} aria-hidden="true" className="shrink-0 opacity-60" />
          <input type="search" aria-label="搜索图层名称或类型" placeholder="搜索图层" value={search}
            className="min-w-0 flex-1 bg-transparent outline-none" onChange={event => {
              setSearch(event.currentTarget.value);
              setFoldedMatches(new Set());
            }} />
        </label>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {rows.length ? <ul aria-label="图层列表">{rows}</ul>
          : <p role="status" className="py-5 text-center opacity-65">{query ? '无匹配图层' : '暂无图层'}</p>}
      </div>
      <div role="group" aria-label="图层操作" className="flex shrink-0 items-center justify-between gap-1 border-t border-[var(--border)] px-3 py-2">
        {orderButtons.map(({ action, label, icon: Icon }) => (
          <button key={action} type="button" className={iconButton} title={label} aria-label={label}
            disabled={action === 'front' || action === 'forward' ? !canRaise : !canLower}
            onClick={() => reorderSelection(action)}>
            <Icon size={15} aria-hidden="true" />
          </button>
        ))}
        <span aria-hidden="true" className="mx-1 h-4 border-l border-[var(--border)]" />
        <button type="button" className={iconButton} title="成组" aria-label="成组"
          disabled={movable.length < 2} onClick={() => store().groupSelection()}>
          <Group size={15} aria-hidden="true" />
        </button>
        <button type="button" className={iconButton} title="解组" aria-label="解组"
          disabled={!selected.some(el => el.groupId !== null)} onClick={() => store().ungroupSelection()}>
          <Ungroup size={15} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}

export function LayerPanel() {
  const open = useEditorStore(state => state.leftPanelOpen);
  return open ? <PanelContents /> : null;
}
