import { lazy, Suspense, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, ChevronDown, ChevronRight,
  Folder, FolderOpen, Group, Layers, LayoutGrid, Search, Ungroup, X, type LucideIcon,
} from 'lucide-react';
import type { CanvasElement, ElementGroup, ZOrderAction } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { LayerRow, iconButton, layerTypes } from './LayerRow';
import { reorderSelection } from './layerOrder';
import { SceneSearchPanel } from '../Search/SceneSearchPanel';
import { IconButton } from '../UI/IconButton';

const ComponentLibrary = lazy(() => import('./ComponentLibrary').then(module => ({ default: module.ComponentLibrary })));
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

function LayerOutline() {
  const elements = useEditorStore(state => state.document.elements);
  const groups = useEditorStore(state => state.document.groups);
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
    <>
      <header className="border-b border-[var(--border)] px-3 pb-3">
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
    </>
  );
}

const tabs = [
  { id: 'library', icon: LayoutGrid, label: '组件库' },
  { id: 'layers', icon: Layers, label: '图层' },
  { id: 'search', icon: Search, label: '查找' },
] as const;

function PanelContents() {
  const active = useEditorStore(state => state.leftPanelTab);
  const setActive = useEditorStore(state => state.setLeftPanelTab);
  const theme = useEditorStore(state => state.document.canvas.theme);
  const count = useEditorStore(state => state.document.elements.length);
  const prefix = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  return (
    <aside aria-label={active === 'layers' ? '图层大纲' : active === 'search' ? '画布查找' : '组件库'} data-theme={theme}
      className="editor-layers editor-surface flex min-h-0 flex-col text-xs text-(--ink)">
      <div className="flex shrink-0 items-center gap-1 px-2 py-2">
        <div role="tablist" aria-label="左侧面板" className="grid min-w-0 flex-1 grid-cols-3 gap-0.5 rounded-lg bg-(--control) p-0.5">
          {tabs.map(({ id, icon: Icon, label }, index) => (
            <button key={id} id={prefix + '-tab-' + id} role="tab" type="button"
              ref={button => { buttons.current[index] = button; }}
              aria-selected={active === id} aria-controls={prefix + '-panel-' + id}
              aria-label={id === 'layers' ? `${label} (${count})` : label}
              tabIndex={active === id ? 0 : -1}
              className="flex h-8 items-center justify-center gap-1.5 rounded-md font-medium hover:bg-[var(--surface)] focus-visible:outline-2 focus-visible:outline-[var(--primary)] aria-selected:bg-[var(--surface)] aria-selected:text-[var(--primary)] aria-selected:shadow-sm"
              onClick={() => setActive(id)}
              onKeyDown={event => {
                let next: number;
                switch (event.key) {
                  case 'ArrowLeft': next = (index - 1 + tabs.length) % tabs.length; break;
                  case 'ArrowRight': next = (index + 1) % tabs.length; break;
                  case 'Home': next = 0; break;
                  case 'End': next = tabs.length - 1; break;
                  default: return;
                }
                event.preventDefault();
                setActive(tabs[next].id);
                buttons.current[next]?.focus();
              }}>
              <Icon size={14} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <IconButton label="关闭左侧面板" icon={X} onClick={() => {
          useEditorStore.getState().setPanelOpen('left', false);
          document.querySelector<SVGSVGElement>('[aria-label="矢量绘图画布"]')?.focus();
        }} />
      </div>
      <section id={prefix + '-panel-library'} role="tabpanel" aria-labelledby={prefix + '-tab-library'}
        hidden={active !== 'library'} className="min-h-0 flex-1 overflow-y-auto">
        {active === 'library' && <Suspense fallback={null}><ComponentLibrary /></Suspense>}
      </section>
      <section id={prefix + '-panel-layers'} role="tabpanel" aria-labelledby={prefix + '-tab-layers'}
        hidden={active !== 'layers'} className="flex min-h-0 flex-1 flex-col">
        <LayerOutline />
      </section>
      <section id={prefix + '-panel-search'} role="tabpanel" aria-labelledby={prefix + '-tab-search'}
        hidden={active !== 'search'} className="flex min-h-0 flex-1 flex-col">
        {active === 'search' && <SceneSearchPanel />}
      </section>
    </aside>
  );
}

export function LayerPanel() {
  const open = useEditorStore(state => state.leftPanelOpen);
  return open ? <PanelContents /> : null;
}
