import { memo, useRef, useState, type DragEvent } from 'react';
import {
  Circle, Database, Diamond, Eye, EyeOff, FileText, Frame, Hexagon, Image as ImageIcon, Lock, Minus,
  MoveUpRight, Pencil, RectangleHorizontal, Type, Unlock, type LucideIcon,
} from 'lucide-react';
import type { CanvasElement, ElementType } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';

export const layerTypes: Record<ElementType, { name: string; icon: LucideIcon }> = {
  image: { name: '图片', icon: ImageIcon },
  rect: { name: '矩形', icon: RectangleHorizontal },
  ellipse: { name: '椭圆', icon: Circle },
  diamond: { name: '菱形', icon: Diamond },
  cylinder: { name: '数据库', icon: Database },
  parallelogram: { name: '输入输出', icon: Hexagon },
  document: { name: '文档', icon: FileText },
  frame: { name: '模块容器', icon: Frame },
  line: { name: '直线', icon: Minus },
  arrow: { name: '箭头', icon: MoveUpRight },
  freehand: { name: '画笔', icon: Pencil },
  text: { name: '文本', icon: Type },
};

export const iconButton = 'inline-flex size-7 shrink-0 items-center justify-center rounded hover:bg-[var(--border)] focus-visible:outline-2 focus-visible:outline-[var(--primary)] disabled:pointer-events-none disabled:opacity-30';
const dragType = 'application/x-vectordraft-layer';

function dropSide(event: DragEvent<HTMLLIElement>) {
  const { top, height } = event.currentTarget.getBoundingClientRect();
  return event.clientY < top + height / 2 ? 'above' : 'below';
}

export const LayerRow = memo(function LayerRow({ element, selected }: { element: CanvasElement; selected: boolean }) {
  const [renaming, setRenaming] = useState(false);
  const [dropMark, setDropMark] = useState<'above' | 'below' | null>(null);
  const nameButton = useRef<HTMLButtonElement>(null);
  const { id, name, visible, locked } = element;
  const { icon: Icon, name: typeName } = layerTypes[element.type];
  const store = useEditorStore.getState;

  function startRename() {
    store().selectElementWithGroup(id, { bypassGroup: true });
    setRenaming(true);
  }

  function drop(event: DragEvent<HTMLLIElement>) {
    if (!event.dataTransfer.types.includes(dragType)) return;
    event.preventDefault();
    setDropMark(null);
    const source = event.dataTransfer.getData(dragType);
    const { elements } = store().document;
    const from = elements.findIndex(el => el.id === source && !el.locked);
    const to = elements.findIndex(el => el.id === id);
    if (from < 0 || to < 0 || from === to) return;
    const insertion = to + (dropSide(event) === 'above' ? 1 : 0);
    store().moveElementToIndex(source, insertion - (from < insertion ? 1 : 0));
  }

  const Visibility = visible ? Eye : EyeOff;
  const LockState = locked ? Lock : Unlock;
  const visibilityLabel = (visible ? '隐藏 ' : '显示 ') + name;
  const lockLabel = (locked ? '解锁 ' : '锁定 ') + name;
  return (
    <li
      className="relative flex min-h-8 items-center rounded-md border-y-2 border-transparent px-1 data-[selected=true]:bg-[color-mix(in_srgb,var(--primary)_13%,transparent)] data-[drop=above]:border-t-[var(--primary)] data-[drop=below]:border-b-[var(--primary)] hover:bg-[var(--surface)]"
      data-selected={selected}
      data-drop={dropMark}
      draggable={!renaming && !locked}
      onDragStart={event => {
        event.dataTransfer.setData(dragType, id);
        event.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={event => {
        if (event.dataTransfer.types.includes(dragType)) {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setDropMark(dropSide(event));
        }
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDropMark(null);
      }}
      onDragEnd={() => setDropMark(null)}
      onDrop={drop}
    >
      <button
        ref={nameButton}
        type="button"
        className={'flex h-7 min-w-0 flex-1 items-center gap-2 rounded px-1 text-left focus-visible:outline-2 focus-visible:outline-[var(--primary)] ' + (renaming ? 'hidden' : '')}
        style={{ opacity: visible ? 1 : 0.6 }}
        aria-label={name + '（' + typeName + '）'}
        aria-pressed={selected}
        title={name + ' · ' + typeName + '（双击或 F2 重命名）'}
        onClick={event => store().selectElementWithGroup(id, { additive: event.shiftKey, bypassGroup: true })}
        onDoubleClick={startRename}
        onKeyDown={event => {
          if (event.key === 'F2') {
            event.preventDefault();
            startRename();
          }
        }}
      >
        <Icon size={15} aria-hidden="true" className={selected ? 'shrink-0 text-[var(--primary)]' : 'shrink-0 opacity-65'} />
        <span className="truncate">{name}</span>
      </button>
      {renaming && (
        <input
          aria-label="图层名称"
          autoFocus
          defaultValue={name}
          className="h-7 min-w-0 flex-1 rounded border border-[var(--primary)] bg-[var(--surface)] px-1 outline-none"
          onFocus={event => event.currentTarget.select()}
          onBlur={event => {
            store().renameElement(id, event.currentTarget.value);
            setRenaming(false);
          }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
            event.preventDefault();
            event.stopPropagation();
            if (event.key === 'Escape') event.currentTarget.value = name;
            event.currentTarget.blur();
            requestAnimationFrame(() => nameButton.current?.focus());
          }}
        />
      )}
      <button type="button" className={iconButton} title={visibilityLabel} aria-label={visibilityLabel}
        onClick={() => store().toggleElementVisible(id)}>
        <Visibility size={14} aria-hidden="true" className={visible ? 'opacity-55' : 'text-[var(--primary)]'} />
      </button>
      <button type="button" className={iconButton} title={lockLabel} aria-label={lockLabel}
        onClick={() => store().toggleElementLocked(id)}>
        <LockState size={13} aria-hidden="true" className={locked ? 'text-[var(--primary)]' : 'opacity-55'} />
      </button>
    </li>
  );
});
