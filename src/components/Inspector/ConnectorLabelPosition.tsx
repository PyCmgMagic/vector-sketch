import type { ConnectorElement } from '../../core/model/types';
import { computeConnectorLabelBase, computeConnectorSvgPath } from '../../core/connectors/router';
import { useEditorStore } from '../../store/useEditorStore';
import { button, NumberField } from './Fields';

export function ConnectorLabelPosition({ element }: { element: ConnectorElement }) {
  const update = useEditorStore(state => state.updateElements);
  const elements = useEditorStore(state => state.document.elements);
  if (!element.label?.text.trim()) return null;
  const base = computeConnectorLabelBase(element, elements);
  const center = computeConnectorSvgPath(element, elements).midpoint;
  const offset = element.labelOffset && (element.labelOffset.x || element.labelOffset.y)
    ? element.labelOffset : { x: center.x - base.x, y: center.y - base.y };
  function change(axis: 'x' | 'y', value: number) {
    update([element.id], current => {
      if (current.locked || (current.type !== 'arrow' && current.type !== 'line')) return current;
      const next = { ...offset, [axis]: value };
      if (next.x || next.y) return { ...current, labelOffset: next };
      const result = { ...current };
      delete result.labelOffset;
      return result;
    });
  }
  return <>
    <div className="grid grid-cols-2 gap-2">
      <NumberField label="标签偏移 X" value={offset.x} onCommit={value => change('x', value)} />
      <NumberField label="标签偏移 Y" value={offset.y} onCommit={value => change('y', value)} />
    </div>
    <button type="button" className={button + ' w-full'} disabled={element.locked || (!element.labelOffset?.x && !element.labelOffset?.y)}
      onClick={() => update([element.id], current => {
        if (current.locked || (current.type !== 'arrow' && current.type !== 'line') || !current.labelOffset) return current;
        const next = { ...current };
        delete next.labelOffset;
        return next;
      })}>恢复自动位置</button>
  </>;
}
