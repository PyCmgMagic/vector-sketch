import type { CanvasElement, DocumentSchema, ElementType } from '../model/types';

export interface SearchResult {
  elementId: string;
  name: string;
  kind: ElementType;
  fieldLabel: string;
  text: string;
  /** UTF-16 offsets into the original `text`, suitable for String.slice(). */
  matchStart: number;
  matchLength: number;
  frameName?: string;
  visible: boolean;
  locked: boolean;
}

const typeNames: Record<ElementType, string> = {
  rect: '矩形', ellipse: '椭圆', diamond: '菱形', cylinder: '数据库',
  parallelogram: '输入输出', document: '文档', frame: '模块容器',
  line: '直线', arrow: '箭头', freehand: '画笔', text: '文本', image: '图片',
};

interface SearchField { label: string; text: string }

function fieldsFor(element: CanvasElement, document: DocumentSchema): SearchField[] {
  const fields: SearchField[] = [];
  if (element.type === 'text') fields.push({ label: '正文', text: element.text });
  else if ('label' in element && element.label) {
    const label = element.type === 'frame' ? '容器标题'
      : element.type === 'line' || element.type === 'arrow' ? '连线标签' : '节点标签';
    fields.push({ label, text: element.label.text });
  }
  fields.push({ label: '名称', text: element.name });
  const group = element.groupId === null ? undefined : document.groups[element.groupId];
  if (group) fields.push({ label: '分组', text: group.name });
  fields.push({ label: '类型', text: typeNames[element.type] }, { label: '类型', text: element.type });
  return fields;
}

function findMatch(text: string, query: string): { matchStart: number; matchLength: number } | null {
  const folded = text.toLowerCase();
  const index = folded.indexOf(query);
  if (index < 0) return null;
  if (folded.length === text.length) return { matchStart: index, matchLength: query.length };

  // Unicode lowercasing can expand a character (İ → i + combining dot).
  // Keep highlights in the original string instead of shifting every later hit.
  const starts: number[] = [];
  const ends: number[] = [];
  let offset = 0;
  for (const character of text) {
    for (let unit = 0; unit < character.toLowerCase().length; unit++) {
      starts.push(offset);
      ends.push(offset + character.length);
    }
    offset += character.length;
  }
  return { matchStart: starts[index], matchLength: ends[index + query.length - 1] - starts[index] };
}

/** One result per element, in document Z order. Search never changes selection or visibility. */
export function searchScene(document: DocumentSchema, query: string): SearchResult[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const frames = new Map(document.elements.filter(element => element.type === 'frame').map(frame => [
    frame.id, frame.label?.text.trim() || frame.name,
  ]));
  const results: SearchResult[] = [];
  for (const element of document.elements) {
    for (const field of fieldsFor(element, document)) {
      const match = findMatch(field.text, needle);
      if (!match) continue;
      const frameName = element.frameId == null ? undefined : frames.get(element.frameId);
      results.push({
        elementId: element.id, name: element.name, kind: element.type,
        fieldLabel: field.label, text: field.text, ...match,
        ...(frameName === undefined ? {} : { frameName }),
        visible: element.visible, locked: element.locked,
      });
      break;
    }
  }
  return results;
}
