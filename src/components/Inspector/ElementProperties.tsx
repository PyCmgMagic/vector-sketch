import { useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Bold } from 'lucide-react';
import { isConnectableShape } from '../../core/connectors/anchors';
import { getElementCenter, rotatePoint } from '../../core/geometry/bounds';
import { scaleFreehandPoints } from '../../core/geometry/transform';
import type {
  ArrowHead, Bounds, CanvasElement, ConnectableShapeElement, ConnectorElement, FontFamilyKey, Point, ShapeLabel,
} from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { button, ColorField, control, NumberField, row, Section } from './Fields';

export function shapeLabel(element: ConnectableShapeElement): ShapeLabel {
  return element.label ?? {
    text: '', fontFamily: 'sans', fontSize: 16,
    color: element.style.stroke === 'none' ? '#0F172A' : element.style.stroke,
  };
}

type Dimension = keyof Bounds | 'rotation';

function transformConnector(el: ConnectorElement, field: Dimension, value: number): ConnectorElement {
  // Connectors render from world endpoints. Editing a bound endpoint explicitly releases its anchor.
  function transform(point: Point, end: boolean): Point {
    if (field === 'rotation') {
      const delta = (value - el.rotation) % 360;
      return delta === 0 ? point : rotatePoint(point, getElementCenter(el), delta);
    }
    if (field === 'x' || field === 'y') return { ...point, [field]: point[field] + (value - el[field]) };
    const axis = field === 'width' ? 'x' : 'y';
    const first = Math.min(el.startPoint[axis], el.endPoint[axis]);
    const span = Math.abs(el.endPoint[axis] - el.startPoint[axis]);
    const fraction = span === 0 ? Number(end) : (point[axis] - first) / span;
    return { ...point, [axis]: el[axis] + value * fraction };
  }
  const startPoint = transform(el.startPoint, false);
  const endPoint = transform(el.endPoint, true);
  return {
    ...el, [field]: value, startPoint, endPoint,
    startBinding: startPoint.x === el.startPoint.x && startPoint.y === el.startPoint.y ? el.startBinding : null,
    endBinding: endPoint.x === el.endPoint.x && endPoint.y === el.endPoint.y ? el.endBinding : null,
  };
}

function transformElement(el: CanvasElement, field: Dimension, value: number): CanvasElement {
  if (el[field] === value) return el;
  if (el.type === 'line' || el.type === 'arrow') return transformConnector(el, field, value);
  if (el.type === 'freehand' && (field === 'width' || field === 'height')) {
    const resized = { ...el, [field]: value };
    resized.points = scaleFreehandPoints(el.points, el.width, el.height, resized.width, resized.height);
    return resized;
  }
  return { ...el, [field]: value };
}

export function TransformFields({ element }: { element: CanvasElement }) {
  const fields = [
    ['x', 'X'], ['y', 'Y'], ['width', 'W'], ['height', 'H'], ['rotation', '旋转'],
  ] as const;
  const update = useEditorStore(s => s.updateElements);
  return <Section title="位置与变换">
    <div className="grid grid-cols-2 gap-2">
      {fields.map(([field, label]) => <NumberField key={field} label={label} value={element[field]}
        unit={field === 'rotation' ? '°' : undefined} min={field === 'width' || field === 'height' ? 0 : undefined}
        onCommit={value => update([element.id], el => transformElement(el, field, value))} />)}
      {element.type === 'rect' && <NumberField label="圆角" min={0} value={element.cornerRadius}
        onCommit={cornerRadius => update([element.id], el => el.type === 'rect' ? { ...el, cornerRadius } : el)} />}
    </div>
    {(element.type === 'line' || element.type === 'arrow') && (element.startBinding || element.endBinding)
      && <p className="text-[11px] opacity-75">移动连线端点会解除该端点的锚点绑定。</p>}
  </Section>;
}

function FontFields({ style, onChange }: { style: ShapeLabel; onChange: (patch: Partial<ShapeLabel>) => void }) {
  return <>
    <div className="grid grid-cols-2 gap-2">
      <select aria-label="字体族" className={control} value={style.fontFamily}
        onChange={e => onChange({ fontFamily: e.target.value as FontFamilyKey })}>
        <option value="sans">无衬线</option><option value="serif">衬线</option><option value="mono">等宽</option>
      </select>
      <NumberField label="字号" value={style.fontSize} min={0.01} onCommit={fontSize => onChange({ fontSize })} />
    </div>
    <ColorField label="文字颜色" value={style.color} onChange={color => onChange({ color })} />
  </>;
}

const textAlignments = [
  ['left', '左对齐', AlignLeft], ['center', '居中对齐', AlignCenter], ['right', '右对齐', AlignRight],
] as const;

function LabelText({ value, onCommit }: { value: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <textarea aria-label="标签文字" rows={2} placeholder="输入标签文字"
    className={control + ' block h-auto min-h-12 w-full resize-y py-1.5'} value={draft ?? value}
    onChange={e => setDraft(e.target.value)}
    onBlur={e => {
      if (e.target.value !== value) onCommit(e.target.value);
      setDraft(null);
    }} onKeyDown={e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
    }} />;
}

export function TypeFields({ element }: { element: CanvasElement }) {
  const update = useEditorStore(s => s.updateElements);
  const ids = [element.id];
  if (isConnectableShape(element)) {
    const label = shapeLabel(element);
    function updateLabel(patch: Partial<ShapeLabel>) {
      update(ids, el => isConnectableShape(el) ? { ...el, label: { ...shapeLabel(el), ...patch } } : el);
    }
    return <Section title="图形标签">
      <LabelText value={label.text} onCommit={text => updateLabel({ text })} />
      <FontFields style={label} onChange={updateLabel} />
    </Section>;
  }
  if (element.type === 'text') {
    return <Section title="文字排版">
      <FontFields style={element} onChange={patch => update(ids, el => el.type === 'text' ? { ...el, ...patch } : el)} />
      <div className="flex gap-1">
        <button type="button" aria-label="加粗" title="加粗" aria-pressed={element.fontWeight === 'bold'}
          className={button + ' mr-auto'} onClick={() => update(ids, el => el.type === 'text'
            ? { ...el, fontWeight: el.fontWeight === 'normal' ? 'bold' : 'normal' } : el)}><Bold size={15} /></button>
        {textAlignments.map(([textAlign, label, Icon]) => <button type="button" key={textAlign} title={label}
          aria-label={label} aria-pressed={element.textAlign === textAlign} className={button}
          onClick={() => update(ids, el => el.type === 'text' ? { ...el, textAlign } : el)}><Icon size={15} /></button>)}
      </div>
    </Section>;
  }
  if (element.type !== 'line' && element.type !== 'arrow') return null;
  return <Section title="连线">
    <label className={row}>路由模式
      <select className={control} value={element.routeMode} onChange={e => {
        const routeMode = e.target.value === 'orthogonal' ? 'orthogonal' : 'straight';
        update(ids, el => el.type === 'line' || el.type === 'arrow' ? { ...el, routeMode } : el);
      }}><option value="straight">直线</option><option value="orthogonal">正交折线</option></select>
    </label>
    <div className="grid grid-cols-2 gap-2">
      {(['startHead', 'endHead'] as const).map(field => <label key={field} className="grid gap-1">
        {field === 'startHead' ? '起点样式' : '终点样式'}
        <select className={control} value={element[field]} onChange={e => {
          const head = e.target.value as ArrowHead;
          update(ids, el => el.type === 'line' || el.type === 'arrow' ? { ...el, [field]: head } : el);
        }}><option value="none">无</option><option value="arrow">箭头</option><option value="dot">圆点</option></select>
      </label>)}
    </div>
  </Section>;
}
