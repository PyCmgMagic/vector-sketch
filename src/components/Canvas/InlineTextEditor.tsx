import { useLayoutEffect, useRef, useState } from 'react';
import { isConnectableShape } from '../../core/connectors/anchors';
import { computeConnectorSvgPath } from '../../core/connectors/router';
import { getElementCenter, rotatePoint, roundCoord, worldToScreen } from '../../core/geometry/bounds';
import { FONT_FAMILY_STACKS } from '../../core/io/exportSvg';
import { createElement } from '../../core/model/factory';
import type { CanvasElement, ConnectableShapeElement, TextElement, ViewportState } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { LINE_HEIGHT, textLayout } from './textLayout';
import type { EditableElement } from './textLayout';

interface EditorProps {
  background: string;
  element: CanvasElement;
  elements: CanvasElement[];
  viewport: ViewportState;
}

// Keep the first line fixed when a rotated text box grows to fit its contents.
function fitTextBox(element: TextElement, text: string, measuredWidth: number): TextElement {
  const width = roundCoord(Math.max(element.width, measuredWidth));
  const lines = text.split('\n').length;
  const height = roundCoord(Math.max(element.height, (1 + (lines - 1) * LINE_HEIGHT) * element.fontSize));
  const anchor = textLayout(element).anchor;
  const dw = width - element.width;
  const dh = height - element.height;
  const centerShift = rotatePoint({ x: (0.5 - anchor) * dw, y: dh / 2 }, { x: 0, y: 0 }, element.rotation);
  return { ...element, text, width, height,
    x: roundCoord(element.x + centerShift.x - dw / 2), y: roundCoord(element.y + centerShift.y - dh / 2),
  };
}

function updatedShapeName(element: ConnectableShapeElement, text: string): string {
  const defaultName = createElement(element.type, { id: element.id, x: 0, y: 0 }).name;
  const defaultNumbered = element.name.startsWith(defaultName)
    && /^\s*\d*$/.test(element.name.slice(defaultName.length));
  if (defaultNumbered || element.name === element.label?.text) return text.trim() || defaultName;
  return element.name;
}

function TextInput({ element, elements, viewport, background }: EditorProps & { element: EditableElement }) {
  const connector = element.type === 'line' || element.type === 'arrow';
  const midpoint = connector ? computeConnectorSvgPath(element, elements).midpoint : undefined;
  const originalLabel = textLayout(element, midpoint).label;
  const [value, setValue] = useState(originalLabel.text);
  const draft = element.type === 'text' ? { ...element, text: value }
    : { ...element, label: { ...originalLabel, text: value } };
  const { label, align, anchor, weight, box, capsule, lines } = textLayout(draft, midpoint);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const rotation = connector ? 0 : element.rotation;
  const center = worldToScreen(rotatePoint(getElementCenter(box), getElementCenter(element), rotation), viewport);
  const centered = element.type !== 'text';

  useLayoutEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, []);

  function finish(text: string) {
    const store = useEditorStore.getState();
    if (store.editingElementId !== element.id) return;
    if (text !== originalLabel.text.replace(/\r\n?/g, '\n')) {
      const measuredWidth = measureRef.current?.offsetWidth ?? element.width;
      store.updateElements([element.id], current => {
        if (current.type === 'text') return fitTextBox(current, text, measuredWidth);
        if (current.type === 'freehand' || current.type === 'image') return current;
        const nextLabel = { ...textLayout(current).label, text };
        const name = isConnectableShape(current) ? updatedShapeName(current, text) : current.name;
        return { ...current, name, label: nextLabel };
      });
    }
    store.setEditingElementId(null);
  }

  return (
    <div style={{
      position: 'absolute', left: center.x, top: center.y, width: box.width, height: box.height,
      transform: `translate(-50%, -50%) rotate(${rotation}deg) scale(${viewport.zoom})`,
      pointerEvents: 'none', fontFamily: FONT_FAMILY_STACKS[label.fontFamily], fontWeight: weight,
      fontSize: label.fontSize, lineHeight: LINE_HEIGHT, textAlign: align, color: label.color,
    }}>
      <div style={{
        position: 'absolute', width: centered ? Math.max(label.fontSize, box.width - (capsule ? 16 : 0)) : 'max-content',
        minWidth: centered ? undefined : '100%',
        left: `${anchor * 100}%`, top: centered ? '50%' : `${(1 - LINE_HEIGHT) / 2}em`,
        transform: `translate(${-anchor * 100}%, ${centered ? -50 : 0}%)`,
      }}>
        <span aria-hidden="true" ref={measureRef} style={{ display: 'block', whiteSpace: 'pre', visibility: 'hidden' }}>
          {(centered ? lines.join('\n') : value) + '\u200b'}
        </span>
        <textarea ref={inputRef} data-inline-editor="" aria-label={connector ? '编辑连线标签' : centered ? '编辑图形标签' : '编辑文本'}
          spellCheck={false} wrap={centered ? 'soft' : 'off'} rows={1} value={value} onChange={event => setValue(event.target.value)}
          onBlur={event => finish(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            const submitEnter = centered ? !event.shiftKey : event.ctrlKey || event.metaKey;
            if (event.key === 'Escape' || (event.key === 'Enter' && submitEnter)) {
              event.preventDefault();
              event.stopPropagation();
              finish(event.currentTarget.value);
            }
          }}
          style={{
            position: 'absolute', inset: 0, width: '100%', height: '100%', boxSizing: 'border-box',
            resize: 'none', overflow: 'auto', overflowWrap: centered ? 'anywhere' : undefined,
            whiteSpace: centered ? 'pre-wrap' : 'pre', padding: 0, margin: 0, border: 0, borderRadius: 0,
            outline: `${1 / viewport.zoom}px solid var(--canvas-accent)`, background: capsule ? background : 'transparent',
            color: 'inherit', font: 'inherit', textAlign: align, pointerEvents: 'auto', userSelect: 'text',
          }}
        />
      </div>
    </div>
  );
}

export function InlineTextEditor(props: EditorProps) {
  const { element } = props;
  if (!element.visible || element.locked || element.type === 'freehand' || element.type === 'image') return null;
  return <TextInput key={element.id} {...props} element={element} />;
}
