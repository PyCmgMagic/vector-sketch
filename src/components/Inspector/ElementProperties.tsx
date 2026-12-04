import { AlignCenter, AlignLeft, AlignRight, Bold } from 'lucide-react';
import { convertSelectedShapes } from '../../commands/shapeCommands';
import { isConvertibleShape, isConvertibleShapeType, SHAPE_CONVERSIONS } from '../../core/model/shapeConversion';
import { isConnectableShape } from '../../core/connectors/anchors';
import { getElementCenter, rotatePoint } from '../../core/geometry/bounds';
import { resizeImageDimension } from '../../core/geometry/imageAspect';
import { scaleFreehandPoints } from '../../core/geometry/transform';
import { transformLabelOffset } from '../../core/geometry/labelOffset';
import { DEFAULT_CONNECTOR_LABEL_WIDTH, fitShapeToText, labelPadding, sizeShapeToLabel } from '../../core/text/layout';
import type {
  ArrowHead, Bounds, CanvasElement, ConnectableShapeElement, ConnectorElement, FontFamilyKey, Point, RouteMode, ShapeLabel,
} from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { button, ColorField, control, Disclosure, NumberField, row, Section, SelectField, useFieldTransaction } from './Fields';
import { ImageProperties } from './ImageProperties';
import { ConnectorLabelPosition } from './ConnectorLabelPosition';

type LabeledElement = ConnectableShapeElement | ConnectorElement;

export function ShapeTypeField({ selected }: { selected: CanvasElement[] }) {
  const busy = useEditorStore(state => state.editingElementId !== null || state.history.pendingSnapshot !== null);
  const shapes = selected.filter(element => element.visible && isConvertibleShape(element));
  if (!shapes.length) return null;
  const value = shapes.every(element => element.type === shapes[0].type) ? shapes[0].type : '';
  return <div className="px-4 pt-3.5">
    <label className={row}>图形类型
      <SelectField aria-label="图形类型" value={value} disabled={busy || shapes.every(element => element.locked)}
        onChange={event => {
          const type = event.target.value;
          if (isConvertibleShapeType(type)) convertSelectedShapes(type);
        }}>
        {value === '' && <option value="" disabled>多种类型</option>}
        {SHAPE_CONVERSIONS.map(shape => <option key={shape.type} value={shape.type}>{shape.label}</option>)}
      </SelectField>
    </label>
  </div>;
}

export function shapeLabel(element: LabeledElement): ShapeLabel {
  return element.label ?? {
    text: '', fontFamily: 'sans', fontSize: element.type === 'frame' || element.type === 'line' || element.type === 'arrow' ? 14 : 16,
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
  const labelOffset = field === 'rotation' ? transformLabelOffset(el.labelOffset, 1, 1, value - el.rotation)
    : field === 'width' ? transformLabelOffset(el.labelOffset, el.width ? value / el.width : 1, 1)
      : field === 'height' ? transformLabelOffset(el.labelOffset, 1, el.height ? value / el.height : 1)
        : el.labelOffset;
  return {
    ...el, [field]: value, startPoint, endPoint, ...(labelOffset ? { labelOffset } : {}),
    startBinding: startPoint.x === el.startPoint.x && startPoint.y === el.startPoint.y ? el.startBinding : null,
    endBinding: endPoint.x === el.endPoint.x && endPoint.y === el.endPoint.y ? el.endBinding : null,
  };
}

function transformElement(el: CanvasElement, field: Dimension, value: number): CanvasElement {
  if (el[field] === value) return el;
  if (el.type === 'line' || el.type === 'arrow') return transformConnector(el, field, value);
  if (el.type === 'image' && (field === 'width' || field === 'height')) return resizeImageDimension(el, field, value);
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
  return <Disclosure title="位置与变换">
    <div className="grid grid-cols-2 gap-2">
      {fields.map(([field, label]) => <NumberField key={field} label={label} value={element[field]} integer
        unit={field === 'rotation' ? '°' : undefined} min={field === 'width' || field === 'height' ? 0 : undefined}
        onCommit={value => update([element.id], el => transformElement(el, field, value),
          { carryFrameMembers: field === 'x' || field === 'y' })} />)}
      {(element.type === 'rect' || element.type === 'frame') && <NumberField label="圆角" min={0} value={element.cornerRadius} integer
        onCommit={cornerRadius => update([element.id], el => el.type === 'rect' || el.type === 'frame'
          ? { ...el, cornerRadius } : el)} />}
    </div>
    {(element.type === 'line' || element.type === 'arrow') && (element.startBinding || element.endBinding)
      && <p className="text-[11px] opacity-75">移动连线端点会解除该端点的锚点绑定。</p>}
  </Disclosure>;
}

function FontFields({ style, onChange }: { style: ShapeLabel; onChange: (patch: Partial<ShapeLabel>) => void }) {
  return <>
    <div className="grid grid-cols-2 gap-2">
      <SelectField aria-label="字体族" value={style.fontFamily}
        onChange={e => onChange({ fontFamily: e.target.value as FontFamilyKey })}>
        <option value="sans">无衬线</option><option value="serif">衬线</option><option value="mono">等宽</option>
      </SelectField>
      <NumberField label="字号" value={style.fontSize} min={0.01} onCommit={fontSize => onChange({ fontSize })} />
    </div>
    <ColorField label="文字颜色" value={style.color} onChange={color => onChange({ color })} />
  </>;
}

const textAlignments = [
  ['left', '左对齐', AlignLeft], ['center', '居中对齐', AlignCenter], ['right', '右对齐', AlignRight],
] as const;

function LabelFields({ element }: { element: LabeledElement }) {
  const update = useEditorStore(s => s.updateElements);
  const transaction = useFieldTransaction();
  const connector = element.type === 'line' || element.type === 'arrow';
  const title = connector ? '连线标签' : element.type === 'frame' ? '容器标题' : '图形标签';
  const label = shapeLabel(element);
  function updateLabel(patch: Partial<ShapeLabel>) {
    update([element.id], el => isConnectableShape(el) || el.type === 'line' || el.type === 'arrow'
      ? { ...el, label: { ...shapeLabel(el), ...patch } } : el);
  }
  return <Section title={title}>
    <textarea aria-label={title === '图形标签' ? '标签文字' : title} rows={2}
      placeholder={element.type === 'frame' ? element.name : '输入标签文字'}
      className={control + ' block h-auto min-h-12 w-full resize-y py-1.5'} value={label.text}
      onChange={e => {
        transaction.begin();
        updateLabel({ text: e.target.value });
      }} onBlur={transaction.finish} onKeyDown={e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
      }} />
    <FontFields style={label} onChange={updateLabel} />
    {!connector && element.type !== 'frame' && <button type="button" className={button + ' w-full'} disabled={!label.text.trim()}
        onClick={() => update([element.id], el => isConnectableShape(el) ? fitShapeToText(el) : el)}>适应文字</button>
    }
    {element.type !== 'frame' && <Disclosure compact title={connector ? '标签位置与宽度' : '文字布局'}>
      {connector ? <NumberField label="标签最大宽度" value={label.maxWidth ?? DEFAULT_CONNECTOR_LABEL_WIDTH} min={1}
        onCommit={maxWidth => updateLabel({ maxWidth })} />
        : <>
          <NumberField label="内边距" value={labelPadding(label)} min={0} onCommit={padding => updateLabel({ padding })} />
          <button type="button" className={button + ' w-full'} disabled={!label.text.trim()}
            title="按当前文字、字号和内边距重新计算宽高，保持图形中心"
            onClick={() => update([element.id], el => isConnectableShape(el) ? sizeShapeToLabel(el) : el)}>按文字适配尺寸</button>
        </>}
      {(element.type === 'line' || element.type === 'arrow') && <ConnectorLabelPosition element={element} />}
    </Disclosure>}
  </Section>;
}

export function TypeFields({ element }: { element: CanvasElement }) {
  const update = useEditorStore(s => s.updateElements);
  const ids = [element.id];
  if (isConnectableShape(element)) return <LabelFields element={element} />;
  if (element.type === 'image') return <ImageProperties element={element} />;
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
  return <>
    <LabelFields element={element} />
    <Section title="连线">
      <label className={row}>路由模式
        <SelectField value={element.routeMode} onChange={e => {
          const routeMode = e.target.value as RouteMode;
          update(ids, el => el.type === 'line' || el.type === 'arrow' ? { ...el, routeMode } : el);
        }}>
          <option value="straight">直线</option><option value="orthogonal">正交</option><option value="curved">曲线</option>
        </SelectField>
      </label>
      <Disclosure compact title="端点样式">
        <div className="grid grid-cols-2 gap-2">
        {(['startHead', 'endHead'] as const).map(field => <label key={field} className="grid gap-1">
          {field === 'startHead' ? '起点样式' : '终点样式'}
          <SelectField value={element[field]} onChange={e => {
            const head = e.target.value as ArrowHead;
            update(ids, el => el.type === 'line' || el.type === 'arrow' ? { ...el, [field]: head } : el);
          }}><option value="none">无</option><option value="arrow">箭头</option><option value="dot">圆点</option></SelectField>
        </label>)}
        </div>
      </Disclosure>
    </Section>
  </>;
}
