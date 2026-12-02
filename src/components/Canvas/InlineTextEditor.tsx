import { useLayoutEffect, useRef, useState } from 'react';
import { isConnectableShape } from '../../core/connectors/anchors';
import { getElementCenter, rotatePoint, worldToScreen } from '../../core/geometry/bounds';
import { FONT_FAMILY_STACKS } from '../../core/io/exportSvg';
import type { CanvasElement, TextElement, ViewportState } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { LINE_HEIGHT, textLayout } from './textLayout';
import type { EditableElement } from './textLayout';

interface EditorProps {
  element: CanvasElement;
  viewport: ViewportState;
}

// Keep the first line fixed when a rotated text box grows to fit its contents.
function fitTextBox(element: TextElement, text: string, measuredWidth: number): TextElement {
  const width = Math.max(element.width, measuredWidth);
  const lines = text.split('\n').length;
  const height = Math.max(element.height, (1 + (lines - 1) * LINE_HEIGHT) * element.fontSize);
  const anchor = textLayout(element).anchor;
  const dw = width - element.width;
  const dh = height - element.height;
  const centerShift = rotatePoint({ x: (0.5 - anchor) * dw, y: dh / 2 }, { x: 0, y: 0 }, element.rotation);
  return { ...element, text, width, height, x: element.x + centerShift.x - dw / 2, y: element.y + centerShift.y - dh / 2 };
}

function TextInput({ element, viewport }: { element: EditableElement; viewport: ViewportState }) {
  const { label, align, anchor, weight } = textLayout(element);
  const [value, setValue] = useState(label.text);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const center = worldToScreen(getElementCenter(element), viewport);
  const centered = element.type !== 'text';

  useLayoutEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, []);

  function finish(text: string) {
    const store = useEditorStore.getState();
    if (store.editingElementId !== element.id) return;
    if (text !== label.text.replace(/\r\n?/g, '\n')) {
      const measuredWidth = measureRef.current?.offsetWidth ?? element.width;
      store.updateElements([element.id], current => {
        if (current.type === 'text') return fitTextBox(current, text, measuredWidth);
        if (isConnectableShape(current)) return { ...current, label: { ...textLayout(current).label, text } };
        return current;
      });
    }
    store.setEditingElementId(null);
  }

  return (
    <div style={{
      position: 'absolute', left: center.x, top: center.y, width: element.width, height: element.height,
      transform: `translate(-50%, -50%) rotate(${element.rotation}deg) scale(${viewport.zoom})`,
      pointerEvents: 'none', fontFamily: FONT_FAMILY_STACKS[label.fontFamily], fontWeight: weight,
      fontSize: label.fontSize, lineHeight: LINE_HEIGHT, textAlign: align, color: label.color,
    }}>
      <div style={{
        position: 'absolute', width: 'max-content', minWidth: '100%',
        left: `${anchor * 100}%`, top: centered ? '50%' : `${(1 - LINE_HEIGHT) / 2}em`,
        transform: `translate(${-anchor * 100}%, ${centered ? -50 : 0}%)`,
      }}>
        <span aria-hidden="true" ref={measureRef} style={{ display: 'block', whiteSpace: 'pre', visibility: 'hidden' }}>
          {value + '\u200b'}
        </span>
        <textarea ref={inputRef} data-inline-editor="" aria-label={centered ? '编辑图形标签' : '编辑文本'}
          spellCheck={false} wrap="off" rows={1} value={value} onChange={event => setValue(event.target.value)}
          onBlur={event => finish(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
              event.preventDefault();
              event.stopPropagation();
              finish(event.currentTarget.value);
            }
          }}
          style={{
            position: 'absolute', inset: 0, width: '100%', height: '100%', boxSizing: 'border-box',
            resize: 'none', overflow: 'hidden', padding: 0, margin: 0, border: 0, borderRadius: 0,
            outline: `${1 / viewport.zoom}px solid var(--primary)`, background: 'transparent',
            color: 'inherit', font: 'inherit', textAlign: align, pointerEvents: 'auto', userSelect: 'text',
          }}
        />
      </div>
    </div>
  );
}

export function InlineTextEditor({ element, viewport }: EditorProps) {
  if (!element.visible || element.locked || (element.type !== 'text' && !isConnectableShape(element))) return null;
  return <TextInput key={element.id} element={element} viewport={viewport} />;
}
